import { $, deleteJson, getClientId, getJson, post } from "./api.js";
import { fmtTime } from "./terminal.js";

export const SCENARIO_IDS = ["pool", "slow", "cache", "retry", "oom"];

export const CORE_SKILLS = [
  { id: "pool", domainLabel: "Database Pool", label: "Connection Leaks", topic: "Checkout connection pool leak" },
  { id: "slow", domainLabel: "SQL Querying", label: "SQL Indexing", topic: "Postgres slow query unindexed table" },
  { id: "cache", domainLabel: "Caching", label: "Cache Keys", topic: "Redis shared cache key collision" },
  { id: "retry", domainLabel: "Reliability", label: "Retry Storms", topic: "Payment gateway retry storm 429" },
  { id: "oom", domainLabel: "Runtime Memory", label: "Memory Leaks", topic: "Unbounded in-memory buffer OOMKilled" },
];

const RUNS_KEY = "blackbox_runs_v1";
const MASTERY_KEY = "blackbox_mastery_v1";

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

export function getLocalHistory() {
  return {
    runs: loadStore(RUNS_KEY, []),
    mastery: loadStore(MASTERY_KEY, {}),
  };
}

export async function syncHistoryFromServer() {
  try {
    const data = await getJson(`/history?client_id=${encodeURIComponent(getClientId())}`);
    if (Array.isArray(data.runs)) saveStore(RUNS_KEY, data.runs);
    if (data.mastery && typeof data.mastery === "object") saveStore(MASTERY_KEY, data.mastery);
  } catch {
    // Offline/localStorage cache remains usable.
  }
  renderHistoryPanel();
}

export async function recordMastery(skillId, label, clean, scoreDelta = 0, solved = true) {
  const m = loadStore(MASTERY_KEY, {});
  const cur = m[skillId] || { label, attempts: 0, passes: 0, clean: 0 };
  cur.label = label;
  cur.attempts += 1;
  if (solved) cur.passes = (cur.passes || 0) + 1;
  if (solved && clean) cur.clean += 1;
  m[skillId] = cur;
  saveStore(MASTERY_KEY, m);
  try {
    const res = await post("/history", {
      client_id: getClientId(),
      mastery_only: true,
      category: skillId,
      categoryLabel: label,
      score: solved ? scoreDelta : 0,
      solved: solved ? 1 : 0,
      hints: clean ? 0 : 1,
      wrong: 0,
      breakdown: [{ id: skillId, label, solved, clean: solved && clean, score: solved ? scoreDelta : 0 }],
    });
    if (res.mastery) saveStore(MASTERY_KEY, res.mastery);
  } catch {
    // Local cache already saved.
  }
}

export async function recordCompletedRun(entry) {
  const { runs } = getLocalHistory();
  saveStore(RUNS_KEY, [entry, ...runs].slice(0, 25));
  try {
    const res = await post("/history", {
      client_id: getClientId(),
      ts: new Date(entry.ts).toISOString(),
      title: entry.topic,
      category: entry.category || "shift",
      categoryLabel: entry.topic,
      mode: entry.mode,
      grade: entry.grade,
      verdict: entry.verdict || "",
      score: entry.score,
      hints: entry.hints,
      wrong: entry.wrong,
      elapsed: entry.elapsed_s,
      solved: entry.solved,
      breakdown: [],
    });
    if (Array.isArray(res.runs)) saveStore(RUNS_KEY, res.runs);
    if (res.mastery) saveStore(MASTERY_KEY, res.mastery);
  } catch {
    // Keep local run if server unavailable.
  }
  renderHistoryPanel();
}

export async function clearAllHistory() {
  try {
    localStorage.removeItem(RUNS_KEY);
    localStorage.removeItem(MASTERY_KEY);
  } catch {}
  try {
    await deleteJson(`/history?client_id=${encodeURIComponent(getClientId())}`);
  } catch {}
  renderHistoryPanel();
}

export function pickRecommendedNext() {
  const { mastery } = getLocalHistory();
  const weak = CORE_SKILLS.find(sk => {
    const m = mastery[sk.id];
    return !m || m.clean === 0;
  });
  if (!weak) return { label: "Staff Kubernetes CrashLoopBackOff", topic: "Kubernetes CrashLoopBackOff" };
  const attempted = Boolean(mastery[weak.id]?.attempts);
  return {
    label: attempted ? `${weak.label} (Deep Dive)` : `${weak.domainLabel} Drill (Senior)`,
    topic: weak.topic,
  };
}

export function renderHistoryPanel() {
  const { runs, mastery } = getLocalHistory();
  const details = $("historyDetails");
  if (details && runs.length > 0 && !details.dataset.userToggled) {
    details.open = true;
  }
  $("historySummary").textContent = `${runs.length} Run${runs.length === 1 ? "" : "s"}`;
  $("clearHistoryBtn").hidden = runs.length === 0 && Object.keys(mastery).length === 0;
  $("kpiRuns").textContent = String(runs.length);
  $("kpiBest").textContent = String(runs.reduce((mx, r) => Math.max(mx, Number(r.score || 0)), 0));
  const masteryEntries = Object.values(mastery);
  const totalAttempts = masteryEntries.reduce((s, e) => s + (e.attempts || 0), 0);
  const totalClean = masteryEntries.reduce((s, e) => s + (e.clean || 0), 0);
  $("kpiClean").textContent = totalAttempts ? `${Math.round((totalClean / totalAttempts) * 100)}%` : "0%";
  const latestWithVerdict = runs.find(r => r.verdict);
  $("kpiReadiness").textContent = latestWithVerdict ? latestWithVerdict.verdict : "Not Assessed";

  const extraSkills = Object.entries(mastery)
    .filter(([id]) => !CORE_SKILLS.some(c => c.id === id))
    .map(([id, info]) => ({ id, label: info.label || id, domainLabel: info.label || id }));
  const allSkills = [...CORE_SKILLS, ...extraSkills];

  $("masteryList").replaceChildren(
    ...allSkills.map(sk => {
      const info = mastery[sk.id];
      const tag = document.createElement("span");
      tag.className = "mastery-tag";
      if (info && info.attempts > 0) {
        tag.classList.add(info.clean > 0 ? "ok" : "warn");
        tag.textContent = `${sk.label} (${info.clean || 0}/${info.attempts})`;
      } else {
        // Hide solution-revealing labels until the player attempts the incident.
        tag.textContent = sk.domainLabel;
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

  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const tbl = document.createElement("table");
  tbl.className = "data-table";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  ["Time", "Scenario", "Incident Grade", "Score", "Duration", "Fails", "Interview Readiness"].forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  const tbody = document.createElement("tbody");
  runs.slice(0, 5).forEach(r => {
    const tr = document.createElement("tr");
    const parsedTs = new Date(r.ts);
    const when = Number.isNaN(parsedTs.getTime()) ? String(r.ts || "") : parsedTs.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const topicText = r.topic || r.title || "Incident";
    const gradeText = r.grade || r.categoryLabel || "—";
    const dur = typeof r.elapsed_s === "number" ? r.elapsed_s : Number(r.elapsed || 0);
    [when, topicText, gradeText, String(r.score), fmtTime(dur), String(r.wrong), r.verdict || "Not Assessed"].forEach(v => {
      const td = document.createElement("td");
      td.textContent = v;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  tbl.append(thead, tbody);
  wrap.appendChild(tbl);
  body.replaceChildren(wrap);
}
