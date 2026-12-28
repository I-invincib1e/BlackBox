import { $ } from "./api.js";

const STEPS = {
  call: {
    badge: "Step 1 / 6 · Incoming Alert",
    title: "Your teammate just paged you",
    text: "Read the urgent symptom and accept the call to enter the checkout-api workspace.",
    actionLabel: "",
  },
  evidence: {
    badge: "Step 2 / 6 · Inspect Evidence",
    title: "Check Telemetry before guessing",
    text: "Open Logs, Metrics, or Code on the Telemetry tab to see why checkout is failing.",
    actionLabel: "Open Logs",
  },
  wrong_fix: {
    badge: "Step 3 / 6 · Observe Bad Fix Impact",
    title: "See why band-aid fixes backfire",
    text: "Before fixing the leak, try selecting 'Expand DB pool max connections from 10 to 100' and click Deploy Fix.",
    actionLabel: "Select 10->100 & Go to Fix",
  },
  consequences: {
    badge: "Step 4 / 6 · Inspect Degraded State",
    title: "Production worsened to 100/100 pool",
    text: "Run 'top' in CLI Shell or open Metrics to verify that server logs, health, and terminal share the degraded state.",
    actionLabel: "Run top in Shell",
  },
  right_fix: {
    badge: "Step 5 / 6 · Root-Cause Fix",
    title: "Deploy the actual fix & explain why",
    text: "Select 'Return DB connection in try/finally block' and write why empty carts leak connections.",
    actionLabel: "Go to Fix & Explain",
  },
  defence: {
    badge: "Step 6 / 6 · Rollout Defence",
    title: "Defend safe rollout & rollback",
    text: "Explain which metric you will monitor after deploy (e.g. DB pool usage & /checkout 5xx rate) and when to roll back.",
    actionLabel: "",
  },
};

export function createGuide({ onSwitchPane, onSwitchTermMode, onInspectLogs, onSelectPool100, onRunTop }) {
  let active = false;
  let stage = "call";

  function render() {
    const banner = $("coachBanner");
    const callHint = $("callGuideHint");
    if (!banner) return;
    if (!active) {
      banner.hidden = true;
      if (callHint) callHint.hidden = true;
      return;
    }
    const cfg = STEPS[stage] || STEPS.evidence;
    if (stage === "call") {
      banner.hidden = true;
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
    onEvidenceOpened() {
      if (active && stage === "evidence") setStage("wrong_fix");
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
