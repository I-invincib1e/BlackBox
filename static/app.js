import { $, createSessionId, getJson, post } from "./js/api.js";
import { createGuide } from "./js/guide.js";
import {
  CORE_SKILLS,
  SCENARIO_IDS,
  clearAllHistory,
  getLocalHistory,
  pickRecommendedNext,
  recordCompletedRun,
  recordMastery,
  renderHistoryPanel,
  syncHistoryFromServer,
} from "./js/history.js";
import { fmtTime, renderFixes, renderLinesInto, shellText } from "./js/terminal.js";
import {
  addMessage,
  playAudio,
  replayLastAudio,
  resetAudioState,
  speakerName,
  stopAudio,
  toggleMic,
} from "./js/voice.js";

let sessionId = createSessionId();
let level = 0, isCustomRun = false, customTopic = "", total = 5;
let hints = 0, hintsLeft = 0, totalHints = 0, wrong = 0, incidentWrong = 0, score = 0;
let gradedCount = 0, ungradedCount = 0, ungradedInterviewCount = 0, pendingUngradedNote = "";
let isGuidedRun = false, inDefensePhase = false;
let selectedFix = 0, seen = new Set(), history = [], shellLog = [], rubrics = [];
let currentKind = "", currentText = "", translatedText = "", showingTranslation = false, currentCallText = "";
let serviceHealth = 48, errorRate = 62, currentTitle = "";
let timelineEvents = [], decisionLog = [], reasoningEntries = [], interviewFeedbacks = [], checkinFeedbacks = [], pendingScenario = null;
let activeCheckin = null;
let busy = false, shiftStart = 0, clockTimer = null, slaTicks = 0, debriefAudio = null;

function setCheckinMode(checkin = null) {
  activeCheckin = checkin;
  const banner = $("checkinBanner");
  if (banner) banner.hidden = !checkin;
  $("askInput").placeholder = checkin ? "Speak or type check-in status..." : "Ask teammate...";
  $("askBtn").textContent = checkin ? "Send Update" : "Ask";
}

function syncTimerHudLabel() {
  const paused = Boolean($("noTimer")?.checked);
  const btn = $("toggleTimerHud");
  if (btn) btn.textContent = paused ? "Resume Timer" : "Pause Timer";
  if (paused) $("clock").textContent = "No Limit";
}

function resetRunMetrics({ custom = false, guided = false, topic = "" } = {}) {
  sessionId = createSessionId();
  isCustomRun = custom;
  isGuidedRun = guided;
  customTopic = topic;
  if (!guided) guide.stop();
  level = 0; wrong = 0; totalHints = 0; score = 0;
  gradedCount = 0; ungradedCount = 0; ungradedInterviewCount = 0;
  setCheckinMode(null);
  rubrics = []; timelineEvents = []; decisionLog = []; reasoningEntries = []; interviewFeedbacks = []; checkinFeedbacks = [];
  setResult("");
}

function elapsedSec() {
  return shiftStart ? Math.max(0, Math.floor((Date.now() - shiftStart) / 1000)) : 0;
}

function logTimeline(event) {
  timelineEvents.push({ time: fmtTime(elapsedSec()), event });
}

function updateHealthUI() {
  $("healthLabel").textContent = `HEALTH ${serviceHealth}%`;
  $("errLabel").textContent = `ERR ${errorRate}%`;
  const fill = $("healthFill");
  fill.style.width = `${serviceHealth}%`;
  fill.style.background = serviceHealth >= 75 ? "var(--green)" : serviceHealth >= 40 ? "var(--amber)" : "var(--red)";
}

function mutateHealth(hDelta, eDelta) {
  serviceHealth = Math.max(5, Math.min(100, serviceHealth + hDelta));
  errorRate = Math.max(0, Math.min(99, errorRate + eDelta));
  updateHealthUI();
}

function applyServerState(state) {
  if (!state || typeof state !== "object") return;
  if (typeof state.health === "number") serviceHealth = state.health;
  if (typeof state.error_rate === "number") errorRate = state.error_rate;
  updateHealthUI();
  if (currentKind === "logs" && typeof state.logs === "string") {
    currentText = state.logs;
    if (!showingTranslation) renderLinesInto($("out"), currentText, "logs");
  } else if (currentKind === "metrics" && typeof state.metrics === "string") {
    currentText = state.metrics;
    if (!showingTranslation) renderLinesInto($("out"), currentText, "metrics");
  }
}

function startClock() {
  if (clockTimer) clearInterval(clockTimer);
  shiftStart = Date.now();
  slaTicks = 0;
  syncTimerHudLabel();
  if (!$("noTimer")?.checked) $("clock").textContent = "00:00";
  clockTimer = setInterval(() => {
    const sec = elapsedSec();
    if ($("noTimer")?.checked) {
      $("clock").textContent = "No Limit";
      return;
    }
    $("clock").textContent = fmtTime(sec);
    if (!$("game").hidden && $("defensePane").hidden && sec > 0 && Math.floor(sec / 15) > slaTicks) {
      slaTicks = Math.floor(sec / 15);
      post("/tick", { level, session_id: sessionId, sla_ticks: slaTicks })
        .then(r => applyServerState(r.state))
        .catch(() => mutateHealth(-3, 2));
    }
  }, 1000);
}

function stopClock() {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

function translateTarget() {
  const v = $("lang").value || "en-IN";
  return v === "en-IN" ? "hi-IN" : v;
}

function updateTranslateBtn() {
  const btn = $("translateBtn");
  if (!btn) return;
  if (showingTranslation) {
    btn.textContent = "Show Original";
    btn.setAttribute("aria-pressed", "true");
    return;
  }
  const target = translateTarget();
  const opt = [...$("lang").options].find(o => o.value === target);
  const label = opt ? opt.textContent.split(" ")[0] : target;
  btn.textContent = `Translate → ${label}`;
  btn.setAttribute("aria-pressed", "false");
}

function setResult(text, kind = "") {
  const el = $("result");
  el.textContent = text;
  el.className = kind ? `feedback-banner ${kind}` : "feedback-banner";
}

function setGlobalErr(text = "") {
  $("globalErr").textContent = text;
}

function setFocusMode(mode = null) {
  const gameEl = $("game");
  const isTel = mode === "telemetry" && !gameEl.classList.contains("focus-telemetry");
  const isTerm = mode === "terminal" && !gameEl.classList.contains("focus-terminal");
  gameEl.classList.toggle("focus-telemetry", isTel);
  gameEl.classList.toggle("focus-terminal", isTerm);
  $("expandTelemetry").setAttribute("aria-pressed", String(isTel));
  $("expandTelemetry").textContent = isTel ? "Collapse" : "Expand";
  $("expandTerminal").setAttribute("aria-pressed", String(isTerm));
  $("expandTerminal").textContent = isTerm ? "Collapse" : "Expand";
}

function updateHud(completed = isCustomRun ? 0 : level) {
  $("score").textContent = String(score);
  $("failsCounter").textContent = `Fails: ${wrong}`;
  $("bridgeLabel").textContent = `${speakerName()} · ${$("lang").value}`;
  $("interviewBadge").hidden = !$("interviewMode").checked;
  const segCount = isCustomRun ? 1 : total;
  $("steps").replaceChildren(
    ...Array.from({ length: segCount }, (_, i) => {
      const el = document.createElement("div");
      el.className = "step-seg";
      if (i < completed) el.classList.add("done");
      else if (i === completed) el.classList.add("current");
      return el;
    })
  );
}

function updateHintControls() {
  if (hintsLeft <= 0) {
    $("hint").disabled = true;
    $("hint").textContent = hints === 0 ? "No Hints Available" : "Hints Exhausted";
    $("hintStatus").textContent = hints === 0 ? "Zero-hint incident" : "0 left";
  } else {
    $("hint").disabled = busy;
    $("hint").textContent = `Request Hint (${hintsLeft} left)`;
    $("hintStatus").textContent = `${hintsLeft} remaining`;
  }
}

function setPaneMobile(targetPane, termMode = null) {
  setFocusMode(null);
  document.querySelectorAll(".mobile-tabs [data-pane]").forEach(b => {
    const matchPane = b.dataset.pane === targetPane;
    const matchTerm = !b.dataset.termMode || b.dataset.termMode === (termMode || ($("shellSection").hidden ? "fix" : "shell"));
    b.setAttribute("aria-pressed", String(matchPane && matchTerm));
  });
  ["paneTelemetry", "paneTerminal", "paneBridge"].forEach(id => {
    $(id).classList.toggle("collapsed", id !== targetPane);
  });
}

function setTermMode(mode = "fix") {
  const isShell = mode === "shell";
  $("shellSection").hidden = !isShell;
  $("solvePane").hidden = isShell || inDefensePhase;
  $("defensePane").hidden = isShell || !inDefensePhase;
  $("termModeFix").setAttribute("aria-pressed", String(!isShell));
  $("termModeShell").setAttribute("aria-pressed", String(isShell));
  if (!$("paneTerminal").classList.contains("collapsed")) {
    setPaneMobile("paneTerminal", mode);
  }
}

const guide = createGuide({
  onSwitchPane: pane => setPaneMobile(pane, pane === "paneTerminal" ? ($("shellSection").hidden ? "fix" : "shell") : null),
  onSwitchTermMode: mode => setTermMode(mode),
  onInspectLogs: () => document.querySelector('[data-k="logs"]')?.click(),
  onSelectPool100: () => {
    const cards = [...$("fixList").children];
    const targetIdx = cards.findIndex(el => el.textContent.includes("10 to 100"));
    if (targetIdx >= 0) cards[targetIdx].click();
  },
  onRunTop: () => runShellCommand("top -b -n 1"),
});

function setBusy(state) {
  busy = state;
  $("start").disabled = state;
  $("startGuided").disabled = state;
  $("genBtn").disabled = state;
  if ($("pdfDrillBtn")) $("pdfDrillBtn").disabled = state;
  $("apply").disabled = state;
  $("continueUngraded").disabled = state;
  $("submitDefense").disabled = state;
  $("continueDefenseUngraded").disabled = state;
  $("execBtn").disabled = state;
  $("askBtn").disabled = state;
  $("hint").disabled = state || hintsLeft <= 0;
}

function enterIncidentUI(s, playCallAudio = true) {
  total = s.total;
  level = s.level;
  hints = 0;
  incidentWrong = 0;
  inDefensePhase = false;
  pendingUngradedNote = "";
  setCheckinMode(null);
  syncTimerHudLabel();
  hintsLeft = s.hints_left;
  seen.clear();
  history = [];
  shellLog = [];
  currentKind = "";
  currentText = "";
  translatedText = "";
  showingTranslation = false;
  serviceHealth = s.state?.health ?? 48;
  errorRate = s.state?.error_rate ?? 62;
  updateHealthUI();
  currentTitle = s.title || "";
  resetAudioState();
  setFocusMode(null);
  $("pager").hidden = true;
  $("debrief").hidden = true;
  $("callModal").hidden = true;
  $("game").hidden = false;
  setTermMode("fix");
  setPaneMobile("paneTelemetry");
  $("continueUngraded").hidden = true;
  $("continueDefenseUngraded").hidden = true;
  $("sevBadge").textContent = s.severity || "SEV-1";
  $("sevBadge").className = "sev-badge";
  $("svcBadge").textContent = s.service || "prod-api";
  $("incTitle").textContent = s.title;
  $("beacon").className = "state-dot alert";
  $("reason").value = "";
  $("defenseInput").value = "";
  $("cmdInput").value = "";
  $("feed").replaceChildren();
  document.querySelectorAll("[data-k]").forEach(b => b.setAttribute("aria-pressed", "false"));
  const ph = document.createElement("div");
  ph.style.color = "var(--muted)";
  ph.textContent = "Select Logs, Metrics, or Code to inspect telemetry.";
  $("out").replaceChildren(ph);
  const shPh = document.createElement("div");
  shPh.style.color = "var(--muted)";
  shPh.textContent = "$ run diagnostic commands to probe live system state...";
  $("shellOut").replaceChildren(shPh);
  currentCallText = s.text || "";
  renderFixes(s.fixes, idx => { selectedFix = idx; });
  updateHud(isCustomRun ? 0 : level);
  updateHintControls();
  updateTranslateBtn();
  logTimeline(`Call accepted: ${s.service} (${s.title})`);
  addMessage("teammate", `${speakerName()} · Incoming Call`, s.text, s.audio, "", playCallAudio);
  history.push({ role: "assistant", content: s.text });
}

function showIncomingCallModal(s) {
  pendingScenario = s;
  $("modalSev").textContent = s.severity || "SEV-1";
  $("callerName").textContent = speakerName();
  $("callerRole").textContent = `On-Call Teammate · ${s.service || "prod-api"}`;
  $("callPreview").textContent = s.text || s.call;
  $("callModal").hidden = false;
  $("beacon").className = "state-dot alert";
}

async function checkHealth() {
  try {
    const data = await getJson("/health");
    if (Array.isArray(data.languages)) {
      const current = $("lang").value;
      $("lang").replaceChildren(...data.languages.map(l => new Option(l.name, l.code)));
      if (data.languages.some(l => l.code === current)) $("lang").value = current;
    }
    if (Array.isArray(data.speakers)) {
      const current = $("speaker").value;
      $("speaker").replaceChildren(
        ...data.speakers.map(s => new Option(typeof s === "string" ? s : s.label, typeof s === "string" ? s : s.id))
      );
      if (data.speakers.some(s => (typeof s === "string" ? s : s.id) === current)) $("speaker").value = current;
    }
    updateTranslateBtn();
    const pill = $("modePill");
    if (data.sarvam) {
      pill.textContent = "Sarvam Active";
      pill.className = "sys-tag ok";
      $("beacon").className = "state-dot ready";
    } else {
      pill.textContent = "Text Mode";
      pill.className = "sys-tag warn";
    }
  } catch {
    $("modePill").textContent = "Offline";
  }
}

async function loadBuiltIn(idx, withIncomingModal = false) {
  setBusy(true);
  $("start").textContent = "Connecting...";
  setGlobalErr("");
  try {
    const s = await post("/start", { level: idx, session_id: sessionId, lang: $("lang").value, speaker: $("speaker").value });
    if (withIncomingModal) showIncomingCallModal(s);
    else enterIncidentUI(s, true);
  } catch (err) {
    setGlobalErr(err.message || "Failed to connect to incident bridge.");
  } finally {
    $("start").textContent = "Start Incident";
    setBusy(false);
    updateHintControls();
  }
}

async function launchCustom(topic) {
  const clean = topic.trim();
  if (clean.length < 2 || busy) return;
  setBusy(true);
  $("genBtn").textContent = "Generating...";
  setGlobalErr("");
  resetRunMetrics({ custom: true, topic: clean });
  try {
    const s = await post("/generate", {
      topic: clean,
      seniority: $("seniority").value,
      session_id: sessionId,
      lang: $("lang").value,
      speaker: $("speaker").value,
    });
    showIncomingCallModal(s);
  } catch (err) {
    setGlobalErr(err.message || "Could not generate custom scenario.");
  } finally {
    $("genBtn").textContent = "Generate Drill";
    setBusy(false);
    updateHintControls();
  }
}

function goHome() {
  stopClock();
  stopAudio();
  pendingScenario = null;
  isGuidedRun = false;
  guide.stop();
  setFocusMode(null);
  $("callModal").hidden = true;
  $("game").hidden = true;
  $("debrief").hidden = true;
  $("pager").hidden = false;
  $("beacon").className = "state-dot ready";
  setResult("");
  setGlobalErr("");
  renderHistoryPanel();
}

function computeAvgRubric() {
  if (!rubrics.length) return null;
  const avg = key => (rubrics.reduce((sum, r) => sum + (r[key] || 3), 0) / rubrics.length).toFixed(1);
  const d = avg("diagnosis"), s = avg("production_safety"), c = avg("communication");
  const mean = (Number(d) + Number(s) + Number(c)) / 3;
  const verdict = mean >= 4.2 ? "Strong Hire" : mean >= 3.2 ? "Hire" : "Needs Practice";
  return { diagnosis: d, production_safety: s, communication: c, verdict };
}

async function showDebrief() {
  stopClock();
  updateHud(isCustomRun ? 1 : total);
  const elapsed = elapsedSec();
  const resolvedCount = gradedCount + ungradedCount;
  const totalCount = isCustomRun || isGuidedRun ? 1 : total;
  const grade = gradedCount === 0 ? "Ungraded" : (wrong === 0 && totalHints <= 2 && ungradedCount === 0 ? "S" : wrong <= 2 ? "A" : "B");
  const avgRubric = computeAvgRubric();

  const { runs: existingRuns } = getLocalHistory();
  const prevBest = existingRuns.reduce((mx, r) => Math.max(mx, Number(r.score || 0)), 0);
  $("personalBestBadge").hidden = !(score > prevBest && gradedCount > 0);
  const customCat = `custom_${customTopic.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
  await recordCompletedRun({
    id: Date.now(),
    ts: Date.now(),
    mode: isGuidedRun ? "guided" : (avgRubric ? "interview" : (isCustomRun ? "custom" : "shift")),
    category: isCustomRun ? customCat : (isGuidedRun ? "guided" : "shift"),
    topic: isCustomRun ? customTopic : (isGuidedRun ? "Guided First Incident" : "5-Incident Shift"),
    grade,
    score,
    elapsed_s: elapsed,
    hints: totalHints,
    wrong,
    solved: gradedCount,
    verdict: avgRubric ? avgRubric.verdict : (ungradedInterviewCount > 0 ? "Ungraded" : ""),
    rubric: avgRubric,
  });

  setFocusMode(null);
  $("game").hidden = true;
  $("debrief").hidden = false;
  $("beacon").className = "state-dot recovered";
  $("debriefEyebrow").textContent = gradedCount === 0
    ? "Postmortem · Complete (Ungraded)"
    : (isGuidedRun ? "Postmortem · Guided First Incident Complete" : (isCustomRun ? `Postmortem · ${customTopic}` : "Postmortem · 5-Incident Shift Complete"));
  $("debriefHeading").textContent = "Engineering Postmortem Report";
  $("finalGrade").textContent = grade;
  $("finalScore").textContent = String(score);
  $("finalTime").textContent = fmtTime(elapsed);
  $("finalRatio").textContent = `${totalHints} / ${wrong}`;

  const verifiedReasoning = reasoningEntries.filter(e => e.status === "verified");
  const ungradedReasoning = reasoningEntries.filter(e => e.status === "ungraded");
  let reasoningVerdict = "Not Assessed";
  if (verifiedReasoning.length && !ungradedReasoning.length) {
    reasoningVerdict = "AI Verified";
  } else if (verifiedReasoning.length && ungradedReasoning.length) {
    reasoningVerdict = "Mixed";
  } else if (ungradedReasoning.length) {
    reasoningVerdict = "Ungraded";
  }
  $("reasoningVerdict").textContent = reasoningVerdict;
  $("reasoningCount").textContent = `${verifiedReasoning.length}/${totalCount}`;
  if (verifiedReasoning.length) {
    const latest = verifiedReasoning[verifiedReasoning.length - 1];
    $("reasoningNote").textContent = latest.note || "Causal mechanism verified by Sarvam AI judge.";
  } else if (ungradedReasoning.length) {
    const latest = ungradedReasoning[ungradedReasoning.length - 1];
    $("reasoningNote").textContent = latest.note
      ? `Ungraded self-check: ${latest.note}`
      : "Completed offline in ungraded self-assessment mode (no pass or bonus awarded).";
  } else {
    $("reasoningNote").textContent = "No root-cause explanations submitted.";
  }

  if (avgRubric) {
    $("readinessEmpty").hidden = true;
    $("rubricGrid").hidden = false;
    $("readinessVerdict").textContent = avgRubric.verdict;
    $("rubricDiag").textContent = `${avgRubric.diagnosis}/5`;
    $("rubricSafe").textContent = `${avgRubric.production_safety}/5`;
    $("rubricComm").textContent = `${avgRubric.communication}/5`;
  } else if (ungradedInterviewCount > 0) {
    $("readinessEmpty").hidden = true;
    $("rubricGrid").hidden = false;
    $("readinessVerdict").textContent = "Ungraded";
    $("rubricDiag").textContent = "—";
    $("rubricSafe").textContent = "—";
    $("rubricComm").textContent = "—";
  } else {
    $("rubricGrid").hidden = true;
    $("readinessEmpty").hidden = false;
  }

  $("reportTimeline").replaceChildren(
    ...timelineEvents.slice(-8).map(ev => {
      const li = document.createElement("li");
      const t = document.createElement("span");
      t.className = "tl-t";
      t.textContent = ev.time;
      const d = document.createElement("span");
      d.textContent = ev.event;
      li.append(t, d);
      return li;
    })
  );

  $("reportDecisions").replaceChildren(
    ...decisionLog.map(dec => {
      const li = document.createElement("li");
      const t = document.createElement("span");
      t.className = "tl-t";
      t.style.color = dec.ok ? "var(--green)" : "var(--red)";
      t.textContent = dec.ok ? "FIX" : "FAIL";
      const d = document.createElement("span");
      d.textContent = dec.text;
      li.append(t, d);
      return li;
    })
  );

  if (avgRubric && (interviewFeedbacks.length || checkinFeedbacks.length)) {
    $("reportCompetency").textContent = [...checkinFeedbacks, ...interviewFeedbacks].join(" ");
  } else if (checkinFeedbacks.length) {
    $("reportCompetency").textContent = checkinFeedbacks.join(" ");
  } else if (gradedCount === 0 && ungradedCount > 0) {
    $("reportCompetency").textContent = `Completed ${ungradedCount} ungraded incident(s) without Sarvam AI judging (0 pts awarded). Run with SARVAM_API_KEY for graded feedback and bonus scoring.`;
  } else {
    const cleanPct = wrong === 0 ? "100% first-attempt precision" : `${wrong} failed deploy${wrong === 1 ? "" : "s"} before mitigation`;
    $("reportCompetency").textContent = `Resolved ${resolvedCount}/${totalCount} incident(s) in ${fmtTime(elapsed)} with ${cleanPct} and ${totalHints} hint(s).`;
  }

  const nextRec = pickRecommendedNext();
  $("nextRecTitle").textContent = nextRec.label;
  $("launchNextRec").onclick = () => launchCustom(nextRec.topic);

  $("debriefText").textContent = "Compiling Sarvam postmortem...";
  $("replayDebrief").hidden = true;
  try {
    const r = await post("/debrief", {
      lang: $("lang").value,
      speaker: $("speaker").value,
      stats: {
        mode: avgRubric ? "interview" : (isCustomRun ? "custom" : "shift"),
        solved: gradedCount,
        total: totalCount,
        elapsed_s: elapsed,
        hints: totalHints,
        wrong,
        score,
        rubric: avgRubric,
      },
    });
    $("debriefText").textContent = r.text;
    debriefAudio = r.audio || null;
    $("replayDebrief").hidden = !debriefAudio;
    if (debriefAudio) playAudio(debriefAudio);
  } catch {
    $("debriefText").textContent = `Completed ${resolvedCount}/${totalCount} incidents in ${fmtTime(elapsed)} with score ${score}.`;
  }
}

$("start").onclick = () => {
  resetRunMetrics();
  loadBuiltIn(0, true);
};

$("startGuided").onclick = () => {
  resetRunMetrics({ guided: true });
  $("interviewMode").checked = true;
  guide.start();
  loadBuiltIn(0, true);
};

$("acceptCall").onclick = () => {
  if (!pendingScenario) return;
  const s = pendingScenario;
  pendingScenario = null;
  startClock();
  enterIncidentUI(s, true);
  guide.onCallAccepted();
};
$("declineCall").onclick = goHome;

$("genForm").onsubmit = e => { e.preventDefault(); launchCustom($("topicInput").value); };
document.querySelectorAll("[data-topic]").forEach(btn => {
  btn.onclick = () => { $("topicInput").value = btn.dataset.topic; launchCustom(btn.dataset.topic); };
});

async function launchPostmortemPdf(file) {
  if (!file || busy) return;
  if (file.size > 4_000_000) {
    setGlobalErr("PDF must be 4 MB or smaller.");
    return;
  }
  setBusy(true);
  $("pdfDrillBtn").textContent = "Parsing PDF (Sarvam Doc AI)...";
  setGlobalErr("");
  resetRunMetrics({ custom: true, topic: file.name.replace(/\.pdf$/i, "").slice(0, 60) || "Postmortem PDF" });
  try {
    const qs = new URLSearchParams({
      seniority: $("seniority").value,
      lang: $("lang").value,
      speaker: $("speaker").value,
      session_id: sessionId,
    });
    const res = await fetch(`/postmortem-drill?${qs.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: file,
    });
    const s = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(s.error || "Could not parse PDF.");
    showIncomingCallModal(s);
  } catch (err) {
    setGlobalErr(err.message || "Could not build drill from PDF.");
  } finally {
    $("pdfDrillBtn").textContent = "Drill from Postmortem PDF (max 4 MB)";
    if ($("pdfInput")) $("pdfInput").value = "";
    setBusy(false);
    updateHintControls();
  }
}

$("pdfDrillBtn").onclick = () => $("pdfInput")?.click();
$("pdfInput").onchange = e => {
  const file = e.target.files?.[0];
  if (file) launchPostmortemPdf(file);
};

$("backLabHud").onclick = goHome;
$("backLabEnd").onclick = goHome;
$("replay").onclick = replayLastAudio;
$("replayDebrief").onclick = () => playAudio(debriefAudio);
$("expandTelemetry").onclick = () => setFocusMode("telemetry");
$("expandTerminal").onclick = () => setFocusMode("terminal");
$("termModeFix").onclick = () => setTermMode("fix");
$("termModeShell").onclick = () => setTermMode("shell");
$("coachAction").onclick = () => guide.onActionClick();
$("skipCoach").onclick = () => { isGuidedRun = false; guide.stop(); };

document.querySelectorAll("[data-pane]").forEach(btn => {
  btn.onclick = () => {
    if (btn.dataset.termMode) setTermMode(btn.dataset.termMode);
    setPaneMobile(btn.dataset.pane, btn.dataset.termMode || null);
  };
});

document.querySelectorAll("[data-k]").forEach(btn => {
  btn.onclick = async () => {
    const kind = btn.dataset.k;
    document.querySelectorAll("[data-k]").forEach(b => b.setAttribute("aria-pressed", "false"));
    btn.setAttribute("aria-pressed", "true");
    seen.add(kind);
    logTimeline(`Inspected ${kind}`);
    try {
      const r = await post("/evidence", { level, kind, session_id: sessionId });
      applyServerState(r.state);
      currentKind = kind;
      currentText = r.text;
      translatedText = "";
      showingTranslation = false;
      updateTranslateBtn();
      renderLinesInto($("out"), r.text, kind);
      guide.onEvidenceOpened(kind);
      if (kind === "metrics") guide.onShellOrMetricsAfterConsequence();
    } catch (err) {
      setResult(err.message, "err");
    }
  };
});

async function runShellCommand(cmd) {
  const clean = cmd.trim();
  if (!clean || busy) return;
  $("cmdInput").value = "";
  setBusy(true);
  $("execBtn").textContent = "...";
  try {
    const r = await post("/exec", { level, session_id: sessionId, command: clean, history: shellLog });
    applyServerState(r.state);
    shellLog.push({ command: r.command, output: r.output });
    seen.add("shell");
    logTimeline(`CLI: ${r.command}`);
    renderLinesInto($("shellOut"), shellText(shellLog), "shell");
    if (clean.toLowerCase().includes("top")) guide.onShellOrMetricsAfterConsequence();
  } catch (err) {
    setResult(err.message || "Shell command failed.", "err");
  } finally {
    $("execBtn").textContent = "Run";
    setBusy(false);
    updateHintControls();
  }
}

$("execForm").onsubmit = e => { e.preventDefault(); runShellCommand($("cmdInput").value); };
document.querySelectorAll("[data-cmd]").forEach(btn => {
  btn.onclick = () => runShellCommand(btn.dataset.cmd);
});

$("translateBtn").onclick = async () => {
  if (showingTranslation) {
    showingTranslation = false;
    updateTranslateBtn();
    if (currentText) renderLinesInto($("out"), currentText, currentKind);
    return;
  }
  const sourceText = currentText || currentCallText;
  if (!sourceText) return;
  const btn = $("translateBtn");
  btn.disabled = true;
  btn.textContent = "Translating...";
  try {
    if (!translatedText) {
      const r = await post("/translate", { text: sourceText, target: translateTarget(), mode: "code-mixed" });
      translatedText = r.text;
    }
    showingTranslation = true;
    renderLinesInto($("out"), translatedText, currentKind || "logs");
  } catch (err) {
    setResult(err.message || "Translation unavailable.", "err");
  } finally {
    btn.disabled = false;
    updateTranslateBtn();
  }
};

async function triggerCheckin() {
  if (busy) return;
  setBusy(true);
  try {
    const r = await post("/checkin", {
      phase: "ask",
      level,
      session_id: sessionId,
      lang: $("lang").value,
      speaker: $("speaker").value,
    });
    applyServerState(r.state);
    setCheckinMode({ question: r.text, topic: r.topic || "" });
    addMessage("teammate", `${speakerName()} · Check-in`, r.text, r.audio, "alert");
    history.push({ role: "assistant", content: r.text });
    $("askInput").focus();
  } catch (err) {
    setResult(err.message || "Check-in unavailable.", "err");
  } finally {
    setBusy(false);
    updateHintControls();
  }
}

async function askTeammate(question, overrideLang = null) {
  const q = question.trim();
  if (!q || busy) return;
  if (activeCheckin) {
    addMessage("you", "You · Check-in", q);
    $("askInput").value = "";
    setBusy(true);
    try {
      const r = await post("/checkin", {
        phase: "answer",
        level,
        session_id: sessionId,
        topic: activeCheckin.topic,
        question: activeCheckin.question,
        answer: q,
        lang: overrideLang || $("lang").value,
        auto_lang: !overrideLang && $("autoMic").checked,
      });
      applyServerState(r.state);
      if (r.status === "rejected") {
        addMessage("teammate", `${speakerName()} · Needs Detail`, r.feedback, null, "alert");
        setResult(r.feedback, "err");
      } else if (r.ungraded) {
        const msg = `${r.feedback} ${r.self_check || ""}`.trim();
        addMessage("teammate", `${speakerName()} · Check-in (Ungraded)`, msg, null, "checkin");
        checkinFeedbacks.push(`Check-in (Ungraded): ${r.self_check || r.feedback}`);
        setCheckinMode(null);
      } else if (r.rubric) {
        const rb = r.rubric;
        const dims = `Evidence ${rb.evidence_used}/5 · Accuracy ${rb.technical_accuracy}/5 · Uncertainty ${rb.handling_uncertainty}/5 · Safety ${rb.decision_safety}/5 · Clarity ${rb.communication_clarity}/5`;
        addMessage("teammate", `${speakerName()} · Check-in Review`, `${dims}\n${r.feedback}`, null, "checkin");
        checkinFeedbacks.push(`Check-in (${r.passed ? "Pass" : "Review"}): ${r.feedback}`);
        setCheckinMode(null);
      }
      logTimeline("Check-in update submitted");
    } catch (err) {
      setResult(err.message || "Could not evaluate check-in.", "err");
    } finally {
      setBusy(false);
      updateHintControls();
    }
    return;
  }
  addMessage("you", "You", q);
  $("askInput").value = "";
  setBusy(true);
  try {
    const r = await post("/ask", {
      level,
      session_id: sessionId,
      question: q,
      lang: overrideLang || $("lang").value,
      auto_lang: !overrideLang && $("autoMic").checked,
      speaker: $("speaker").value,
      history,
    });
    applyServerState(r.state);
    history.push({ role: "user", content: q }, { role: "assistant", content: r.text });
    const badge = r.lang && r.lang !== $("lang").value ? `${speakerName()} · ${r.lang}` : speakerName();
    addMessage("teammate", badge, r.text, r.audio);
  } catch (err) {
    setResult(err.message || "Teammate unreachable.", "err");
  } finally {
    setBusy(false);
    updateHintControls();
  }
}

$("checkinBtn")?.addEventListener("click", triggerCheckin);
$("cancelCheckin")?.addEventListener("click", () => setCheckinMode(null));
$("noTimer")?.addEventListener("change", syncTimerHudLabel);
$("toggleTimerHud")?.addEventListener("click", () => {
  if ($("noTimer")) $("noTimer").checked = !$("noTimer").checked;
  syncTimerHudLabel();
});
$("askForm").onsubmit = e => { e.preventDefault(); askTeammate($("askInput").value); };
document.querySelectorAll("[data-q]").forEach(btn => {
  btn.onclick = () => askTeammate(btn.dataset.q);
});

$("hint").onclick = async () => {
  if (busy || hintsLeft <= 0) return;
  setBusy(true);
  $("hint").textContent = "Calling...";
  try {
    const usedNow = hints;
    const r = await post("/hint", { level, used: usedNow, lang: $("lang").value, speaker: $("speaker").value });
    hints = usedNow + 1;
    totalHints++;
    hintsLeft = typeof r.hints_left === "number" ? r.hints_left : Math.max(0, hintsLeft - 1);
    updateHud();
    logTimeline("Requested teammate hint");
    addMessage("teammate", `${speakerName()} · Hint`, r.text, r.audio, "alert");
    history.push({ role: "assistant", content: r.text });
  } catch (err) {
    setResult(err.message, "err");
  } finally {
    setBusy(false);
    updateHintControls();
  }
};

async function advanceAfterSolve(note) {
  if (isCustomRun || isGuidedRun) {
    const wasGuided = isGuidedRun;
    isGuidedRun = false;
    if (wasGuided) guide.stop();
    await showDebrief();
    return;
  }
  if (++level < total) {
    await loadBuiltIn(level, false);
    setResult(note, "ok");
  } else {
    await showDebrief();
  }
}

$("apply").onclick = async () => {
  if (busy) return;
  if (!seen.size) return setResult("Inspect Logs, Metrics, Code, or run a CLI command first.", "err");
  setBusy(true);
  $("apply").textContent = "Deploying...";
  $("continueUngraded").hidden = true;
  const chosenLabel = [...$("fixList").children][selectedFix]?.querySelector("span:last-child")?.textContent || "";
  try {
    const r = await post("/fix", {
      level,
      session_id: sessionId,
      fix: selectedFix,
      reason: $("reason").value,
      lang: $("lang").value,
    });
    if (r.ungraded) {
      ungradedCount++;
      logTimeline(`Right fix (ungraded): ${currentTitle}`);
      decisionLog.push({ ok: true, text: `${chosenLabel} — Ungraded (0 pts)` });
      reasoningEntries.push({ status: "ungraded", title: currentTitle, note: r.self_check || "" });
      const skillId = isCustomRun ? `custom_${customTopic.toLowerCase().replace(/[^a-z0-9]+/g, "_")}` : (SCENARIO_IDS[level] || String(level));
      const skillLabel = isCustomRun ? customTopic : (CORE_SKILLS[level]?.label || currentTitle);
      await recordMastery(skillId, skillLabel, false, 0, false);
      const selfCheck = r.self_check ? ` Self-check: ${r.self_check}` : "";
      const note = `Right fix — Ungraded (+0 pts, AI judge unavailable).${selfCheck}`;
      setResult(note, "warn");
      pendingUngradedNote = "Ungraded (no pass, no bonus).";
      if ($("interviewMode").checked) {
        const probe = await post("/interview", {
          phase: "probe",
          level,
          session_id: sessionId,
          fix: selectedFix,
          reason: $("reason").value,
          lang: $("lang").value,
          speaker: $("speaker").value,
        });
        inDefensePhase = true;
        setTermMode("fix");
        $("probeText").textContent = probe.text;
        addMessage("teammate", `${speakerName()} · Interview Lead`, probe.text, probe.audio, "alert");
        guide.onRightFixAccepted();
      } else {
        $("continueUngraded").hidden = false;
      }
      return;
    }

    if (!r.solved) {
      wrong++;
      incidentWrong++;
      updateHud();
      if (!r.right) {
        const c = r.consequence;
        logTimeline(`Wrong deploy: ${chosenLabel}`);
        decisionLog.push({ ok: false, text: `${chosenLabel} → ${c?.reaction || "outage persisted"}` });
        if (r.state) {
          showingTranslation = false;
          translatedText = "";
          updateTranslateBtn();
          applyServerState(r.state);
        }
        if (c?.reaction) {
          addMessage("teammate", `${speakerName()} · Alert`, c.reaction, null, "alert");
          history.push({ role: "assistant", content: c.reaction });
        }
        setResult(c?.reaction || "Deploy worsened production state.", "err");
        guide.onWrongFixDeployed();
      } else {
        setResult(r.feedback ? `Right fix — ${r.feedback}` : "Right fix. Explain the root cause clearly.", "err");
      }
      return;
    }

    gradedCount++;
    if (r.state) {
      applyServerState(r.state);
    } else {
      serviceHealth = 100;
      errorRate = 0;
      updateHealthUI();
    }
    $("sevBadge").className = "sev-badge recovered";
    $("beacon").className = "state-dot recovered";
    logTimeline(`Mitigated ${currentTitle}`);
    decisionLog.push({ ok: true, text: `${chosenLabel} — ${$("reason").value.trim()}` });
    reasoningEntries.push({ status: "verified", title: currentTitle, note: r.feedback || "" });
    const gained = Math.max(250, 1000 - hints * 150 - incidentWrong * 75);
    score += gained;
    updateHud();
    const skillId = isCustomRun ? `custom_${customTopic.toLowerCase().replace(/[^a-z0-9]+/g, "_")}` : (SCENARIO_IDS[level] || String(level));
    const skillLabel = isCustomRun ? customTopic : (CORE_SKILLS[level]?.label || currentTitle);
    await recordMastery(skillId, skillLabel, incidentWrong === 0 && hints === 0, gained, true);
    const note = `Mitigated (+${gained} pts).` + (r.feedback ? ` ${r.feedback}` : "");

    if ($("interviewMode").checked) {
      setResult(note + " Preparing follow-up...", "ok");
      const probe = await post("/interview", {
        phase: "probe",
        level,
        session_id: sessionId,
        fix: selectedFix,
        reason: $("reason").value,
        lang: $("lang").value,
        speaker: $("speaker").value,
      });
      inDefensePhase = true;
      setTermMode("fix");
      $("probeText").textContent = probe.text;
      addMessage("teammate", `${speakerName()} · Interview Lead`, probe.text, probe.audio, "alert");
      setResult("Answer the rollout defense question below.", "ok");
      guide.onRightFixAccepted();
      return;
    }
    await advanceAfterSolve(note);
  } catch (err) {
    setResult(err.message || "Deployment check failed.", "err");
  } finally {
    $("apply").textContent = "Deploy Fix";
    setBusy(false);
    updateHintControls();
  }
};

$("continueUngraded").onclick = async () => {
  if (busy) return;
  $("continueUngraded").hidden = true;
  await advanceAfterSolve(pendingUngradedNote || "Continued ungraded (+0 pts).");
};

$("continueDefenseUngraded").onclick = async () => {
  if (busy) return;
  $("continueDefenseUngraded").hidden = true;
  await advanceAfterSolve("Interview defense ungraded (+0 bonus).");
};

$("submitDefense").onclick = async () => {
  const defense = $("defenseInput").value.trim();
  if (!defense || busy) return setResult("Speak or type your rollout defense first.", "err");
  setBusy(true);
  $("submitDefense").textContent = "Grading...";
  $("continueDefenseUngraded").hidden = true;
  try {
    const g = await post("/interview", {
      phase: "grade",
      level,
      session_id: sessionId,
      fix: selectedFix,
      defense,
      lang: $("lang").value,
    });
    if (g.ungraded) {
      ungradedInterviewCount++;
      logTimeline("Interview defense: Ungraded");
      addMessage("you", "You · Defense", defense);
      const selfCheck = g.self_check ? ` Self-check: ${g.self_check}` : "";
      if (g.self_check) interviewFeedbacks.push(`Self-check: ${g.self_check}`);
      setResult(`Interview Ungraded (+0 bonus, AI interviewer unavailable).${selfCheck}`, "warn");
      $("continueDefenseUngraded").hidden = false;
      return;
    }
    if (g.rubric) rubrics.push(g.rubric);
    if (g.feedback) interviewFeedbacks.push(g.feedback);
    score += g.bonus || 0;
    logTimeline(`Interview defense: ${g.passed ? "Passed" : "Reviewed"}`);
    addMessage("you", "You · Defense", defense);
    const note = `Interview ${g.passed ? "Passed" : "Reviewed"} (+${g.bonus || 0} pts): ${g.feedback}`;
    await advanceAfterSolve(note);
  } catch (err) {
    setResult(err.message || "Could not grade defense.", "err");
  } finally {
    $("submitDefense").textContent = "Submit Defense";
    setBusy(false);
    updateHintControls();
  }
};

const micOpts = {
  getLevel: () => level,
  onResult: (msg, kind = "") => setResult(msg, kind),
  onAskTranscript: (txt, lang) => askTeammate(txt, lang),
};
$("recReason").onclick = () => toggleMic("reason", micOpts);
$("recDefense").onclick = () => toggleMic("defense", micOpts);
$("recAsk").onclick = () => toggleMic("ask", micOpts);

$("copyReport").onclick = async () => {
  const avg = computeAvgRubric();
  const lines = [
    "BlackBox // Engineering Postmortem Report",
    `Mode: ${avg ? "Mock Interview" : (isCustomRun ? `Custom (${customTopic})` : "5-Incident Shift")}`,
    `Incident Resolution: ${$("finalGrade").textContent} | Score: ${score} | Time: ${$("finalTime").textContent} | Hints/Fails: ${$("finalRatio").textContent}`,
    `Technical Reasoning: ${$("reasoningVerdict").textContent} (${$("reasoningCount").textContent}) — ${$("reasoningNote").textContent}`,
  ];
  if (avg) lines.push(`Interview Performance: ${avg.verdict} (Diagnosis ${avg.diagnosis}/5, Safety ${avg.production_safety}/5, Comm ${avg.communication}/5)`);
  else lines.push(`Interview Performance: ${ungradedInterviewCount > 0 ? "Ungraded" : "Not Assessed"}`);
  lines.push(`Summary: ${$("debriefText").textContent}`);
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    $("copyReport").textContent = "Copied!";
    setTimeout(() => { $("copyReport").textContent = "Copy Report"; }, 1800);
  } catch {
    $("copyReport").textContent = "Clipboard blocked";
  }
};

$("restart").onclick = () => {
  resetRunMetrics();
  loadBuiltIn(0, true);
};

$("lang").onchange = () => {
  translatedText = "";
  showingTranslation = false;
  updateTranslateBtn();
  if (!$("game").hidden) {
    updateHud();
    if (currentText) renderLinesInto($("out"), currentText, currentKind);
  }
};
$("speaker").onchange = () => { if (!$("game").hidden) updateHud(); };
$("clearHistoryBtn").onclick = e => {
  e.preventDefault();
  e.stopPropagation();
  clearAllHistory();
};
$("historyDetails")?.addEventListener("toggle", () => {
  $("historyDetails").dataset.userToggled = "1";
});

renderHistoryPanel();
syncHistoryFromServer();
checkHealth();
