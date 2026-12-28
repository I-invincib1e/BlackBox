import { $ } from "./api.js";

const STEPS = {
  call: {
    badge: "Step 1 / 6 · Incoming Alert",
    title: "Triage before acting",
    text: "Read the urgent symptom and accept the call. Reliable SREs gather hard evidence before restarting or scaling resources.",
    actionLabel: "",
  },
  evidence: {
    badge: "Step 2 / 6 · Inspect Evidence (Logs · Metrics · Code)",
    title: "Distinguish symptoms from root cause",
    text: "Logs show failing exceptions (TimeoutError), Metrics quantify resource saturation (pool 10/10 vs 12% CPU), and Code pinpoints the leak. Open Logs to start.",
    actionLabel: "Open Logs",
  },
  wrong_fix: {
    badge: "Step 3 / 6 · Decision-Making & Trade-Offs",
    title: "Observe why band-aid fixes backfire",
    text: "Expanding a leaked pool (10→100) stalls without releasing connections, starving DB CPU. Select 'Expand DB pool max connections from 10 to 100' and Deploy Fix.",
    actionLabel: "Select 10->100 & Go to Fix",
  },
  consequences: {
    badge: "Step 4 / 6 · Inspect Degraded Production State",
    title: "Production worsened to 100/100 pool",
    text: "Notice server logs, health gauge, and CLI terminal all reflect the new degraded state. Run 'top' in CLI Shell or open Metrics to verify.",
    actionLabel: "Run top in Shell",
  },
  right_fix: {
    badge: "Step 5 / 6 · Root-Cause Fix & Reasoning",
    title: "Deploy the structural fix & explain why",
    text: "Select 'Return DB connection in try/finally block' and explain which branch skips pool.put so connections stop leaking.",
    actionLabel: "Go to Fix & Explain",
  },
  defence: {
    badge: "Step 6 / 6 · Safe Rollout Defence",
    title: "Defend monitoring & rollback signals",
    text: "Name the exact telemetry metrics you will watch after deploy (e.g. DB pool saturation & /checkout 5xx rate) and what threshold triggers an instant rollback.",
    actionLabel: "",
  },
};

const EVIDENCE_NOTES = {
  logs: "Logs show TimeoutError on pool.get() during /checkout traffic. Check Metrics next to measure saturation or Code to locate the leak.",
  metrics: "Metrics confirm DB pool pinned at 10/10 while API CPU is only 12% — proving exhaustion, not compute saturation. Check Code to see why connections aren't returned.",
  code: "Code reveals checkout() returning early when cart is empty before pool.put(conn) executes. You have isolated the root cause.",
};

export function createGuide({ onSwitchPane, onSwitchTermMode, onInspectLogs, onSelectPool100, onRunTop }) {
  let active = false;
  let stage = "call";

  function setPrimer(text = "") {
    const primer = $("telemetryPrimer");
    if (!primer) return;
    if (!active || !text) {
      primer.hidden = true;
      primer.textContent = "";
    } else {
      primer.textContent = text;
      primer.hidden = false;
    }
  }

  function render() {
    const banner = $("coachBanner");
    const callHint = $("callGuideHint");
    const workspace = $("game");
    if (workspace) workspace.classList.toggle("guided-mode", active);
    if (!banner) return;
    if (!active) {
      banner.hidden = true;
      if (callHint) callHint.hidden = true;
      setPrimer("");
      return;
    }
    const cfg = STEPS[stage] || STEPS.evidence;
    if (stage === "call") {
      banner.hidden = true;
      setPrimer("");
      if (callHint) {
        callHint.textContent = `${cfg.badge} — ${cfg.text}`;
        callHint.hidden = false;
      }
      return;
    }
    if (callHint) callHint.hidden = true;
    banner.hidden = false;
    $("coachStep").textContent = cfg.badge;
    $("coachTitle").textContent = cfg.title;
    $("coachText").textContent = cfg.text;
    const actionBtn = $("coachAction");
    if (cfg.actionLabel) {
      actionBtn.textContent = cfg.actionLabel;
      actionBtn.hidden = false;
    } else {
      actionBtn.hidden = true;
    }
  }

  function setStage(next) {
    if (!active) return;
    stage = next;
    if (stage === "evidence") {
      onSwitchPane("paneTelemetry");
    } else if (stage === "wrong_fix" || stage === "right_fix" || stage === "defence") {
      onSwitchPane("paneTerminal");
      onSwitchTermMode("fix");
    } else if (stage === "consequences") {
      onSwitchPane("paneTerminal");
      onSwitchTermMode("shell");
    }
    render();
  }

  return {
    isActive: () => active,
    getStage: () => stage,
    start() {
      active = true;
      stage = "call";
      render();
    },
    stop() {
      active = false;
      stage = "call";
      render();
    },
    setStage,
    onCallAccepted() {
      if (active) setStage("evidence");
    },
    onEvidenceOpened(kind = "") {
      if (!active) return;
      if (kind && EVIDENCE_NOTES[kind]) setPrimer(EVIDENCE_NOTES[kind]);
      if (stage === "evidence") setStage("wrong_fix");
    },
    onWrongFixDeployed() {
      if (active && (stage === "evidence" || stage === "wrong_fix")) setStage("consequences");
    },
    onShellOrMetricsAfterConsequence() {
      if (active && stage === "consequences") setStage("right_fix");
    },
    onRightFixAccepted() {
      if (active) setStage("defence");
    },
    onActionClick() {
      if (!active) return;
      if (stage === "evidence") onInspectLogs();
      else if (stage === "wrong_fix") {
        onSelectPool100();
        onSwitchPane("paneTerminal");
        onSwitchTermMode("fix");
      } else if (stage === "consequences") {
        onSwitchPane("paneTerminal");
        onSwitchTermMode("shell");
        onRunTop();
      } else if (stage === "right_fix") {
        onSwitchPane("paneTerminal");
        onSwitchTermMode("fix");
      }
    },
  };
}
