const $ = id => document.getElementById(id);
const MAX_RECORD_SECONDS = 28;
const SCENARIO_IDS = ["pool", "slow", "cache", "retry", "oom"];
const CORE_SKILLS = [
  { id: "pool", label: "Connection Leaks", topic: "Checkout connection pool leak" },
  { id: "slow", label: "SQL Indexing", topic: "Postgres slow query unindexed table" },
  { id: "cache", label: "Cache Keys", topic: "Redis shared cache key collision" },
  { id: "retry", label: "Retry Storms", topic: "Payment gateway retry storm 429" },
  { id: "oom", label: "Memory Leaks", topic: "Unbounded in-memory buffer OOMKilled" },
];
const RUNS_KEY = "blackbox_runs_v1";
const MASTERY_KEY = "blackbox_mastery_v1";

let level = 0, isCustomRun = false, customTopic = "", total = 5;
let hints = 0, hintsLeft = 0, totalHints = 0, wrong = 0, incidentWrong = 0, score = 0;
let selectedFix = 0, seen = new Set(), history = [], shellLog = [], rubrics = [];
let currentKind = "", currentText = "", translatedText = "", showingTranslation = false, currentCallText = "";
let serviceHealth = 48, errorRate = 62, extraLogs = [], dynamicMetrics = "", currentTitle = "";
let timelineEvents = [], decisionLog = [], interviewFeedbacks = [], pendingScenario = null;
let busy = false, shiftStart = 0, clockTimer = null, slaTicks = 0;
let activeAudio = null, lastAudio = null, debriefAudio = null;
let recorder = null, recordTimer = null, recordTarget = null;

async function post(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function fmtTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function elapsedSec() {
  return shiftStart ? Math.max(0, Math.floor((Date.now() - shiftStart) / 1000)) : 0;
}

function logTimeline(event) {
  timelineEvents.push({ time: fmtTime(elapsedSec()), event });
}

function startClock() {
  if (clockTimer) clearInterval(clockTimer);
  shiftStart = Date.now();
  slaTicks = 0;
  $("clock").textContent = "00:00";
  clockTimer = setInterval(() => {
    const sec = elapsedSec();
    $("clock").textContent = fmtTime(sec);
    if (!$("game").hidden && $("defensePane").hidden && sec > 0 && Math.floor(sec / 15) > slaTicks) {
      slaTicks = Math.floor(sec / 15);
      mutateHealth(-3, 2);
    }
  }, 1000);
}

function stopClock() {
  if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
}

function speakerName() {
  const s = ($("speaker").value || "ishita_enhi_companion").split("_")[0];
  return s.charAt(0).toUpperCase() + s.slice(1);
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

function playAudio(b64) {
  if (activeAudio) { activeAudio.pause(); activeAudio = null; }
  $("wave").classList.remove("speaking");
  if (!b64) return;
  lastAudio = b64;
  $("replay").hidden = false;
  activeAudio = new Audio("data:audio/wav;base64," + b64);
  activeAudio.onplay = () => $("wave").classList.add("speaking");
  activeAudio.onended = () => $("wave").classList.remove("speaking");
  activeAudio.onpause = () => $("wave").classList.remove("speaking");
  activeAudio.play().catch(() => $("wave").classList.remove("speaking"));
}

function addMessage(role, label, text, audioB64 = null, kind = "", autoplay = true) {
  const item = document.createElement("div");
  item.className = `msg ${role} ${kind}`.trim();
  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const who = document.createElement("span");
  who.textContent = label;
  meta.appendChild(who);
  if (audioB64) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Play";
    btn.onclick = () => playAudio(audioB64);
    meta.appendChild(btn);
  }
  const body = document.createElement("div");
  body.textContent = text;
  item.append(meta, body);
  $("feed").appendChild(item);
  $("feed").scrollTop = $("feed").scrollHeight;
  if (audioB64 && autoplay) playAudio(audioB64);
}

function renderLinesInto(container, text, kind) {
  container.replaceChildren();
  String(text || "").split("\n").forEach((line, idx) => {
    const row = document.createElement("div");
    row.className = "line-row";
    row.style.animationDelay = `${Math.min(idx * 22, 220)}ms`;
    const num = document.createElement("span");
    num.className = "line-num";
    num.textContent = String(idx + 1).padStart(2, "0");
    const span = document.createElement("span");
    span.className = "line-txt";
    if (line.startsWith("$ ")) span.classList.add("cmd");
    else if (kind === "logs" || kind === "shell") {
      if (line.includes("ERROR") || line.includes("FATAL") || line.includes("503") || line.includes("CRIT")) span.classList.add("err");
      else if (line.includes("WARN")) span.classList.add("warn");
      else if (line.includes("INFO") || line.includes("200")) span.classList.add("info");
    }
    span.textContent = line;
    row.append(num, span);
    container.appendChild(row);
  });
  container.scrollTop = container.scrollHeight;
}

function shellText() {
  return shellLog.map(item => `$ ${item.command}\n${item.output}`).join("\n\n");
}

function renderFixes(fixes) {
  selectedFix = 0;
  const labels = ["A", "B", "C", "D"];
  $("fixList").replaceChildren(
    ...fixes.map((text, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fix-card";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", idx === 0 ? "true" : "false");
      const k = document.createElement("span");
      k.className = "fix-key";
      k.textContent = labels[idx] || String(idx + 1);
      const t = document.createElement("span");
      t.textContent = text;
      btn.append(k, t);
      btn.onclick = () => {
        selectedFix = idx;
        [...$("fixList").children].forEach((el, j) => el.setAttribute("aria-checked", j === idx ? "true" : "false"));
      };
      return btn;
    })
  );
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

function setBusy(state) {
  busy = state;
  $("start").disabled = state;
  $("genBtn").disabled = state;
  $("apply").disabled = state;
  $("submitDefense").disabled = state;
  $("execBtn").disabled = state;
  $("askBtn").disabled = state;
  $("hint").disabled = state || hintsLeft <= 0;
}

function loadStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveStore(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

function recordMastery(skillId, label, clean) {
  const m = loadStore(MASTERY_KEY, {});
  const cur = m[skillId] || { label, attempts: 0, clean: 0 };
  cur.label = label;
  cur.attempts += 1;
  if (clean) cur.clean += 1;
  m[skillId] = cur;
  saveStore(MASTERY_KEY, m);
}

function renderHistoryPanel() {
  const runs = loadStore(RUNS_KEY, []);
  const mastery = loadStore(MASTERY_KEY, {});
  $("historySummary").textContent = `${runs.length} Run${runs.length === 1 ? "" : "s"}`;
  $("clearHistoryBtn").hidden = runs.length === 0 && Object.keys(mastery).length === 0;
  $("kpiRuns").textContent = String(runs.length);
  $("kpiBest").textContent = String(runs.reduce((mx, r) => Math.max(mx, Number(r.score || 0)), 0));
  const masteryEntries = Object.values(mastery);
  const totalAttempts = masteryEntries.reduce((s, e) => s + (e.attempts || 0), 0);
  const totalClean = masteryEntries.reduce((s, e) => s + (e.clean || 0), 0);
  $("kpiClean").textContent = totalAttempts ? `${Math.round((totalClean / totalAttempts) * 100)}%` : "0%";
  const latestWithVerdict = runs.find(r => r.verdict);
  $("kpiReadiness").textContent = latestWithVerdict ? latestWithVerdict.verdict : "—";

  const extraSkills = Object.entries(mastery)
    .filter(([id]) => !CORE_SKILLS.some(c => c.id === id))
    .map(([id, info]) => ({ id, label: info.label }));
  const allSkills = [...CORE_SKILLS, ...extraSkills];

  $("masteryList").replaceChildren(
    ...allSkills.map(sk => {
      const info = mastery[sk.id];
      const tag = document.createElement("span");
      tag.className = "mastery-tag";
      if (info && info.clean > 0) {
        tag.classList.add("ok");
        tag.textContent = `${sk.label} (${info.clean}/${info.attempts})`;
      } else if (info && info.attempts > 0) {
        tag.classList.add("warn");
        tag.textContent = `${sk.label} (0/${info.attempts})`;
      } else {
        tag.textContent = sk.label;
      }
      return tag;
    })
  );

  const body = $("historyBody");
  if (!runs.length) {
    const empty = document.createElement("div");
    empty.style.cssText = "color:var(--muted);font-size:0.84rem";
    empty.textContent = "Complete an incident shift or custom drill to track your engineering performance history.";
    body.replaceChildren(empty);
    return;
  }

  const tbl = document.createElement("table");
  tbl.className = "data-table";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  ["Time", "Scenario", "Grade", "Score", "Duration", "Fails", "Readiness"].forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  const tbody = document.createElement("tbody");
  runs.slice(0, 5).forEach(r => {
    const tr = document.createElement("tr");
    const when = new Date(r.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    [when, r.topic, r.grade, String(r.score), fmtTime(r.elapsed_s), String(r.wrong), r.verdict || "—"].forEach(v => {
      const td = document.createElement("td");
      td.textContent = v;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tbl.append(thead, tbody);
  body.replaceChildren(tbl);
}

function enterIncidentUI(s, playCallAudio = true) {
  total = s.total;
  level = s.level;
  hints = 0;
  incidentWrong = 0;
  hintsLeft = s.hints_left;
  seen.clear();
  history = [];
  shellLog = [];
  extraLogs = [];
  dynamicMetrics = "";
  currentKind = "";
  currentText = "";
  translatedText = "";
  showingTranslation = false;
  serviceHealth = 48;
  errorRate = 62;
  updateHealthUI();
  currentTitle = s.title || "";
  lastAudio = null;
  $("replay").hidden = true;
  $("pager").hidden = true;
  $("debrief").hidden = true;
  $("callModal").hidden = true;
  $("game").hidden = false;
  $("solvePane").hidden = false;
  $("defensePane").hidden = true;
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
  renderFixes(s.fixes);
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
    const res = await fetch("/health");
    const data = await res.json();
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
    const s = await post("/start", { level: idx, lang: $("lang").value, speaker: $("speaker").value });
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
  isCustomRun = true;
  customTopic = clean;
  wrong = 0; totalHints = 0; score = 0; rubrics = [];
  timelineEvents = []; decisionLog = []; interviewFeedbacks = [];
  setResult("");
  try {
    const s = await post("/generate", {
      topic: clean,
      seniority: $("seniority").value,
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
  pendingScenario = null;
  if (activeAudio) { activeAudio.pause(); activeAudio = null; }
  $("wave").classList.remove("speaking");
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

function pickRecommendedNext() {
  const mastery = loadStore(MASTERY_KEY, {});
  const weak = CORE_SKILLS.find(sk => {
    const m = mastery[sk.id];
    return !m || m.clean === 0;
  });
  return weak || { label: "Staff Kubernetes CrashLoopBackOff", topic: "Kubernetes CrashLoopBackOff" };
}

async function showDebrief() {
  stopClock();
  updateHud(isCustomRun ? 1 : total);
  const elapsed = elapsedSec();
  const solvedCount = isCustomRun ? 1 : total;
  const grade = wrong === 0 && totalHints <= 2 ? "S" : wrong <= 2 ? "A" : "B";
  const avgRubric = computeAvgRubric();

  const existingRuns = loadStore(RUNS_KEY, []);
  const prevBest = existingRuns.reduce((mx, r) => Math.max(mx, Number(r.score || 0)), 0);
  $("personalBestBadge").hidden = !(score > prevBest);
  const runEntry = {
    id: Date.now(),
    ts: Date.now(),
    mode: avgRubric ? "interview" : (isCustomRun ? "custom" : "shift"),
    topic: isCustomRun ? customTopic : "5-Incident Shift",
    grade,
    score,
    elapsed_s: elapsed,
    hints: totalHints,
    wrong,
    verdict: avgRubric ? avgRubric.verdict : "",
    rubric: avgRubric,
  };
  saveStore(RUNS_KEY, [runEntry, ...existingRuns].slice(0, 25));
  renderHistoryPanel();

  $("game").hidden = true;
  $("debrief").hidden = false;
  $("beacon").className = "state-dot recovered";
  $("debriefEyebrow").textContent = isCustomRun
    ? `Postmortem · ${customTopic}`
    : "Postmortem · 5-Incident Shift Complete";
  $("debriefHeading").textContent = avgRubric ? "Engineering & Interview Report" : "Engineering Postmortem Report";
  $("finalGrade").textContent = grade;
  $("finalScore").textContent = String(score);
  $("finalTime").textContent = fmtTime(elapsed);
  $("finalRatio").textContent = `${totalHints} / ${wrong}`;

  if (avgRubric) {
    $("rubricGrid").hidden = false;
    $("readinessVerdict").textContent = avgRubric.verdict;
    $("rubricDiag").textContent = `${avgRubric.diagnosis}/5`;
    $("rubricSafe").textContent = `${avgRubric.production_safety}/5`;
    $("rubricComm").textContent = `${avgRubric.communication}/5`;
  } else {
    $("rubricGrid").hidden = true;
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

  if (avgRubric && interviewFeedbacks.length) {
    $("reportCompetency").textContent = interviewFeedbacks.join(" ");
  } else {
    const cleanPct = wrong === 0 ? "100% first-attempt precision" : `${wrong} failed deploy${wrong === 1 ? "" : "s"} before mitigation`;
    $("reportCompetency").textContent = `Resolved ${solvedCount} incident(s) in ${fmtTime(elapsed)} with ${cleanPct} and ${totalHints} hint(s).`;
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
        solved: solvedCount,
        total: solvedCount,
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
    $("debriefText").textContent = `Resolved ${solvedCount}/${solvedCount} incidents in ${fmtTime(elapsed)} with score ${score}.`;
  }
}

$("start").onclick = () => {
  isCustomRun = false; customTopic = "";
  level = 0; wrong = 0; totalHints = 0; score = 0; rubrics = [];
  timelineEvents = []; decisionLog = []; interviewFeedbacks = [];
  setResult("");
  loadBuiltIn(0, true);
};

$("acceptCall").onclick = () => {
  if (!pendingScenario) return;
  const s = pendingScenario;
  pendingScenario = null;
  startClock();
  enterIncidentUI(s, true);
};
$("declineCall").onclick = goHome;

$("genForm").onsubmit = e => { e.preventDefault(); launchCustom($("topicInput").value); };
document.querySelectorAll("[data-topic]").forEach(btn => {
  btn.onclick = () => { $("topicInput").value = btn.dataset.topic; launchCustom(btn.dataset.topic); };
});

$("backLabHud").onclick = goHome;
$("backLabEnd").onclick = goHome;
$("replay").onclick = () => playAudio(lastAudio);
$("replayDebrief").onclick = () => playAudio(debriefAudio);

document.querySelectorAll("[data-pane]").forEach(btn => {
  btn.onclick = () => {
    const target = btn.dataset.pane;
    document.querySelectorAll("[data-pane]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pane === target)));
    ["paneTelemetry", "paneTerminal", "paneBridge"].forEach(id => {
      $(id).classList.toggle("collapsed", id !== target);
    });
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
      let text;
      if (kind === "metrics" && dynamicMetrics) {
        text = dynamicMetrics;
      } else {
        const r = await post("/evidence", { level, kind });
        text = r.text;
        if (kind === "logs" && extraLogs.length) text += "\n" + extraLogs.join("\n");
      }
      currentKind = kind;
      currentText = text;
      translatedText = "";
      showingTranslation = false;
      updateTranslateBtn();
      renderLinesInto($("out"), text, kind);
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
    const r = await post("/exec", {
      level,
      command: clean,
      history: shellLog,
      extra_logs: extraLogs.join("\n"),
      current_metrics: dynamicMetrics,
    });
    shellLog.push({ command: r.command, output: r.output });
    seen.add("shell");
    logTimeline(`CLI: ${r.command}`);
    renderLinesInto($("shellOut"), shellText(), "shell");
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

async function askTeammate(question, overrideLang = null) {
  const q = question.trim();
  if (!q || busy) return;
  addMessage("you", "You", q);
  $("askInput").value = "";
  setBusy(true);
  try {
    const r = await post("/ask", {
      level,
      question: q,
      lang: overrideLang || $("lang").value,
      auto_lang: !overrideLang && $("autoMic").checked,
      speaker: $("speaker").value,
      history,
      extra_logs: extraLogs.join("\n"),
      current_metrics: dynamicMetrics,
    });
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
  if (isCustomRun) {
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
  const chosenLabel = [...$("fixList").children][selectedFix]?.querySelector("span:last-child")?.textContent || "";
  try {
    const r = await post("/fix", {
      level,
      fix: selectedFix,
      reason: $("reason").value,
      lang: $("lang").value,
    });
    if (!r.solved) {
      wrong++;
      incidentWrong++;
      updateHud();
      if (!r.right) {
        const c = r.consequence;
        logTimeline(`Wrong deploy: ${chosenLabel}`);
        decisionLog.push({ ok: false, text: `${chosenLabel} → ${c?.reaction || "outage persisted"}` });
        if (c) {
          mutateHealth(c.health_delta || -15, c.error_delta || 14);
          if (c.log) extraLogs.push(c.log);
          if (c.metrics) dynamicMetrics = c.metrics;
          if (currentKind === "logs") {
            showingTranslation = false; translatedText = ""; updateTranslateBtn();
            currentText = (currentText ? currentText + "\n" : "") + (c.log || "");
            renderLinesInto($("out"), currentText, "logs");
          } else if (currentKind === "metrics" && dynamicMetrics) {
            showingTranslation = false; translatedText = ""; updateTranslateBtn();
            currentText = dynamicMetrics;
            renderLinesInto($("out"), currentText, "metrics");
          }
          if (c.reaction) {
            addMessage("teammate", `${speakerName()} · Alert`, c.reaction, null, "alert");
            history.push({ role: "assistant", content: c.reaction });
          }
          setResult(c.reaction || "Deploy worsened production state.", "err");
        } else {
          setResult("Production still failing.", "err");
        }
      } else {
        setResult(r.feedback ? `Right fix — ${r.feedback}` : "Right fix. Explain the root cause clearly.", "err");
      }
      return;
    }

    serviceHealth = 100;
    errorRate = 0;
    updateHealthUI();
    $("sevBadge").className = "sev-badge recovered";
    $("beacon").className = "state-dot recovered";
    logTimeline(`Mitigated ${currentTitle}`);
    decisionLog.push({ ok: true, text: `${chosenLabel} — ${$("reason").value.trim()}` });
    const skillId = isCustomRun ? `custom_${customTopic.toLowerCase().replace(/[^a-z0-9]+/g, "_")}` : (SCENARIO_IDS[level] || String(level));
    const skillLabel = isCustomRun ? customTopic : (CORE_SKILLS[level]?.label || currentTitle);
    recordMastery(skillId, skillLabel, incidentWrong === 0 && hints === 0);
    const gained = Math.max(250, 1000 - hints * 150 - incidentWrong * 75);
    score += gained;
    updateHud();
    const note = `Mitigated (+${gained} pts).` + (r.feedback ? ` ${r.feedback}` : "");

    if ($("interviewMode").checked) {
      setResult(note + " Preparing follow-up...", "ok");
      const probe = await post("/interview", {
        phase: "probe",
        level,
        fix: selectedFix,
        reason: $("reason").value,
        lang: $("lang").value,
        speaker: $("speaker").value,
      });
      $("solvePane").hidden = true;
      $("defensePane").hidden = false;
      $("probeText").textContent = probe.text;
      addMessage("teammate", `${speakerName()} · Interview Lead`, probe.text, probe.audio, "alert");
      setResult("Answer the rollout defense question below.", "ok");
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

$("submitDefense").onclick = async () => {
  const defense = $("defenseInput").value.trim();
  if (!defense || busy) return setResult("Speak or type your rollout defense first.", "err");
  setBusy(true);
  $("submitDefense").textContent = "Grading...";
  try {
    const g = await post("/interview", {
      phase: "grade",
      level,
      fix: selectedFix,
      defense,
      lang: $("lang").value,
    });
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

function stopRecordTimer() {
  if (recordTimer) { clearInterval(recordTimer); recordTimer = null; }
}

function resetRecLabels() {
  $("recReason").textContent = "Speak";
  $("recDefense").textContent = "Speak Defense";
  $("recAsk").textContent = "Mic";
  [$("recReason"), $("recDefense"), $("recAsk")].forEach(b => {
    b.classList.remove("recording");
    b.disabled = false;
  });
}

async function toggleMic(target) {
  if (recorder?.state === "recording") {
    stopRecordTimer();
    recorder.stop();
    return;
  }
  recordTarget = target;
  const map = { ask: $("recAsk"), reason: $("recReason"), defense: $("recDefense") };
  const btn = map[target];
  Object.values(map).forEach(el => { if (el !== btn) el.disabled = true; });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const parts = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => { if (e.data && e.data.size > 0) parts.push(e.data); };
    recorder.onstop = async () => {
      stopRecordTimer();
      stream.getTracks().forEach(t => t.stop());
      const mime = recorder.mimeType || "audio/webm";
      const blob = new Blob(parts, { type: mime });
      if (!blob.size) {
        resetRecLabels();
        return setResult("No audio captured.", "err");
      }
      btn.disabled = true;
      btn.classList.remove("recording");
      btn.textContent = "...";
      try {
        const lang = encodeURIComponent($("autoMic").checked ? "unknown" : $("lang").value);
        const res = await fetch(`/transcribe?lang=${lang}&level=${encodeURIComponent(level)}`, {
          method: "POST",
          headers: { "Content-Type": mime },
          body: blob,
        });
        const r = await res.json().catch(() => ({}));
        if (!res.ok || !r.text) {
          setResult(r.error || "Could not transcribe audio.", "err");
        } else if (recordTarget === "ask") {
          $("askInput").value = r.text;
          resetRecLabels();
          await askTeammate(r.text, r.detected_lang || null);
          return;
        } else if (recordTarget === "defense") {
          $("defenseInput").value = r.text;
          setResult(r.detected_name ? `Detected ${r.detected_name} speech.` : "");
        } else {
          $("reason").value = r.text;
          setResult(r.detected_name ? `Detected ${r.detected_name} speech.` : "");
        }
      } catch {
        setResult("Transcription failed.", "err");
      } finally {
        resetRecLabels();
      }
    };
    let secs = 0;
    recorder.start();
    btn.classList.add("recording");
    btn.textContent = target === "ask" ? "Stop 0s" : `Stop (${secs}/${MAX_RECORD_SECONDS}s)`;
    recordTimer = setInterval(() => {
      secs++;
      btn.textContent = target === "ask" ? `Stop ${secs}s` : `Stop (${secs}/${MAX_RECORD_SECONDS}s)`;
      if (secs >= MAX_RECORD_SECONDS && recorder?.state === "recording") recorder.stop();
    }, 1000);
  } catch {
    resetRecLabels();
    setResult("Microphone unavailable.", "err");
  }
}

$("recReason").onclick = () => toggleMic("reason");
$("recDefense").onclick = () => toggleMic("defense");
$("recAsk").onclick = () => toggleMic("ask");

$("copyReport").onclick = async () => {
  const avg = computeAvgRubric();
  const lines = [
    "BlackBox // Engineering Postmortem Report",
    `Mode: ${avg ? "Mock Interview" : (isCustomRun ? `Custom (${customTopic})` : "5-Incident Shift")}`,
    `Grade: ${$("finalGrade").textContent} | Score: ${score} | Time: ${$("finalTime").textContent}`,
    `Hints: ${totalHints} | Fails: ${wrong}`,
  ];
  if (avg) lines.push(`Readiness: ${avg.verdict} (Diagnosis ${avg.diagnosis}/5, Safety ${avg.production_safety}/5, Comm ${avg.communication}/5)`);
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
  isCustomRun = false; customTopic = "";
  level = 0; wrong = 0; totalHints = 0; score = 0; rubrics = [];
  timelineEvents = []; decisionLog = []; interviewFeedbacks = [];
  setResult("");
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
$("clearHistoryBtn").onclick = () => {
  try { localStorage.removeItem(RUNS_KEY); localStorage.removeItem(MASTERY_KEY); } catch {}
  renderHistoryPanel();
};
renderHistoryPanel();
checkHealth();
