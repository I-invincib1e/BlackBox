import React from "react";
import { interpolate, interpolateColors } from "remotion";
import { getTypedText, springNoBounce } from "../motion";
import { APP_H, APP_W, CLICKS, COLORS, SCENARIO_DATA, SCENES, TYPING } from "../timeline";

export interface FontBundle {
  sans: string;
  display: string;
  mono: string;
  term: string;
}

const CLICK_AT = Object.fromEntries(CLICKS.map((c) => [c.id, c.frame])) as Record<string, number>;
const REACT_AT = Object.fromEntries(CLICKS.map((c) => [c.id, c.frame + 4])) as Record<string, number>;

export const TopBar: React.FC<{
  beaconColor: string;
  modeText: string;
  modeOk?: boolean;
  fonts: FontBundle;
}> = ({ beaconColor, modeText, modeOk = true, fonts }) => {
  return (
    <div
      style={{
        height: 54,
        padding: "0 24px",
        borderBottom: `1px solid ${COLORS.border}`,
        backgroundColor: COLORS.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontFamily: fonts.display,
            fontWeight: 700,
            fontSize: 16,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: COLORS.ink,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: beaconColor,
              boxShadow: beaconColor === COLORS.red ? "0 0 8px rgba(255,69,58,0.65)" : "none",
            }}
          />
          <span>BlackBox</span>
        </div>
        <span
          style={{
            fontFamily: fonts.mono,
            fontSize: 11,
            fontWeight: 500,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            padding: "4px 8px",
            borderRadius: 4,
            border: `1px solid ${modeOk ? "rgba(48, 209, 88, 0.35)" : COLORS.border}`,
            color: modeOk ? COLORS.green : COLORS.muted,
            backgroundColor: COLORS.panel,
          }}
        >
          {modeText}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {[
          ["Lang", "English"],
          ["Voice", "Ishita (Bilingual)"],
        ].map(([lbl, val]) => (
          <div
            key={lbl}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontFamily: fonts.mono,
              fontSize: 11,
              color: COLORS.muted,
              textTransform: "uppercase",
            }}
          >
            <span>{lbl}</span>
            <span
              style={{
                backgroundColor: COLORS.panel,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 6,
                padding: "5px 10px",
                fontSize: 12,
                color: COLORS.ink,
              }}
            >
              {val}
            </span>
          </div>
        ))}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 10px",
            border: `1px solid ${COLORS.border}`,
            borderRadius: 6,
            backgroundColor: COLORS.panel,
            fontFamily: fonts.mono,
            fontSize: 11,
            color: COLORS.ink,
            textTransform: "uppercase",
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 2,
              backgroundColor: COLORS.blue,
              display: "inline-block",
            }}
          />
          <span>Auto-Mic</span>
        </div>
      </div>
    </div>
  );
};

export const HomeScreen: React.FC<{ frame: number; fonts: FontBundle }> = ({ frame, fonts }) => {
  const guidedClicked = frame >= CLICK_AT.guided;
  const guidedPressScale =
    frame >= CLICK_AT.guided && frame < CLICK_AT.guided + 10
      ? interpolate(frame, [CLICK_AT.guided, CLICK_AT.guided + 3, CLICK_AT.guided + 10], [1, 0.96, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  return (
    <div style={{ width: APP_W, height: APP_H - 54, padding: "64px 56px", backgroundColor: COLORS.bg }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.35fr 0.9fr",
          gap: 36,
          alignItems: "start",
          paddingBottom: 34,
          borderBottom: `1px solid ${COLORS.border}`,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: fonts.mono,
              fontSize: 12,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: COLORS.muted,
              marginBottom: 14,
            }}
          >
            Production Incident Console · Sarvam AI
          </div>
          <h1
            style={{
              fontFamily: fonts.sans,
              fontSize: 44,
              fontWeight: 600,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: COLORS.ink,
              margin: "0 0 16px",
            }}
          >
            Your first production outage shouldn&apos;t happen in production.
          </h1>
          <p
            style={{
              fontFamily: fonts.sans,
              fontSize: 17,
              lineHeight: 1.55,
              color: COLORS.muted,
              margin: "0 0 28px",
              maxWidth: 620,
            }}
          >
            Investigate failures, diagnose root causes and defend your decisions alongside an AI teammate. Practice in 11 languages.
          </p>

          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div
              style={{
                width: 146,
                height: 46,
                borderRadius: 6,
                backgroundColor: COLORS.ink,
                color: COLORS.bg,
                fontFamily: fonts.sans,
                fontSize: 15,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              Start Shift
            </div>
            <div
              style={{
                width: 240,
                height: 46,
                borderRadius: 6,
                backgroundColor: guidedClicked ? "rgba(88, 155, 255, 0.28)" : "rgba(88, 155, 255, 0.14)",
                border: `1px solid ${guidedClicked ? COLORS.blue : "rgba(88, 155, 255, 0.45)"}`,
                color: COLORS.blue,
                fontFamily: fonts.sans,
                fontSize: 15,
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `scale(${guidedPressScale})`,
                boxShadow: guidedClicked ? "0 0 20px rgba(88, 155, 255, 0.24)" : "none",
              }}
            >
              Guided First Incident
            </div>
            <div
              style={{
                height: 46,
                padding: "0 14px",
                borderRadius: 6,
                border: `1px solid ${COLORS.border}`,
                backgroundColor: COLORS.panel,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontFamily: fonts.sans,
                fontSize: 13.5,
                color: COLORS.muted,
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 3,
                  backgroundColor: COLORS.blue,
                  display: "inline-block",
                }}
              />
              <span>
                <strong style={{ color: COLORS.ink, fontWeight: 500 }}>Interview Mode</strong> · Rollout defense
              </span>
            </div>
          </div>
        </div>

        {/* Right: Custom Incident Lab */}
        <div
          style={{
            backgroundColor: COLORS.panel,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 6,
            padding: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontFamily: fonts.mono,
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: COLORS.muted,
              marginBottom: 12,
            }}
          >
            <span>Custom Incident Lab</span>
            <span>sarvam-105b</span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            {["Kubernetes", "Postgres Deadlock", "Redis Stampede", "Stripe Webhooks"].map((t) => (
              <span
                key={t}
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 11,
                  padding: "5px 8px",
                  borderRadius: 4,
                  border: `1px solid ${COLORS.border}`,
                  backgroundColor: COLORS.bg,
                  color: COLORS.muted,
                }}
              >
                {t}
              </span>
            ))}
          </div>
          <div
            style={{
              backgroundColor: COLORS.bg,
              border: `1px solid ${COLORS.border}`,
              borderRadius: 6,
              padding: "9px 11px",
              fontFamily: fonts.sans,
              fontSize: 14,
              color: "#52525B",
              marginBottom: 10,
            }}
          >
            Any stack or outage (e.g. Kafka consumer lag)
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <div
              style={{
                flex: 1,
                backgroundColor: COLORS.bg,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 6,
                padding: "8px 10px",
                fontFamily: fonts.sans,
                fontSize: 13.5,
                color: COLORS.ink,
              }}
            >
              Difficulty: Senior
            </div>
            <div
              style={{
                padding: "8px 14px",
                borderRadius: 6,
                backgroundColor: "rgba(88, 155, 255, 0.14)",
                border: `1px solid rgba(88, 155, 255, 0.45)`,
                color: COLORS.blue,
                fontFamily: fonts.sans,
                fontSize: 13.5,
                fontWeight: 500,
              }}
            >
              Generate Drill
            </div>
          </div>
          <div style={{ borderTop: `1px solid ${COLORS.border}`, paddingTop: 10 }}>
            <div
              style={{
                textAlign: "center",
                backgroundColor: COLORS.panel2,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 6,
                padding: "9px 12px",
                fontFamily: fonts.sans,
                fontSize: 13,
                color: COLORS.ink,
              }}
            >
              Drill from Postmortem PDF (max 4 MB)
            </div>
          </div>
        </div>
      </div>

      {/* Collapsed progressive history bar */}
      <div
        style={{
          marginTop: 28,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 6,
          backgroundColor: "rgba(20, 20, 22, 0.55)",
          padding: "14px 18px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: fonts.mono,
          fontSize: 11.5,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: COLORS.muted,
        }}
      >
        <span>Performance &amp; Learning History</span>
        <span>0 Runs · Click to expand mastery tracks</span>
      </div>
    </div>
  );
};

export const CallModalScreen: React.FC<{ frame: number; fps: number; fonts: FontBundle }> = ({
  frame,
  fps,
  fonts,
}) => {
  const local = frame - SCENES.call.from;
  const enter = springNoBounce(local, fps, 22);
  const accepted = frame >= CLICK_AT.accept;
  const acceptScale =
    frame >= CLICK_AT.accept && frame < CLICK_AT.accept + 10
      ? interpolate(frame, [CLICK_AT.accept, CLICK_AT.accept + 3, CLICK_AT.accept + 10], [1, 0.95, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  return (
    <div
      style={{
        position: "relative",
        width: APP_W,
        height: APP_H - 54,
        backgroundColor: "rgba(9, 9, 11, 0.94)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Subtle dimmed background workspace hint behind backdrop */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 42%, rgba(255, 69, 58, 0.08) 0%, rgba(9, 9, 11, 0.85) 60%)",
        }}
      />
      <div
        style={{
          position: "relative",
          width: 460,
          height: 360,
          padding: 28,
          borderRadius: 10,
          backgroundColor: "rgba(20, 20, 22, 0.86)",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.72)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          transform: `scale(${0.95 + 0.05 * enter})`,
          opacity: enter,
        }}
      >
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontFamily: fonts.mono,
              fontSize: 11.5,
              fontWeight: 600,
              textTransform: "uppercase",
              color: COLORS.red,
              marginBottom: 14,
            }}
          >
            <span>● Incoming Incident Call</span>
            <span>{SCENARIO_DATA.severity}</span>
          </div>
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontFamily: fonts.sans,
                fontSize: 22,
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: COLORS.ink,
                marginBottom: 3,
              }}
            >
              {SCENARIO_DATA.caller}
            </div>
            <div style={{ fontFamily: fonts.mono, fontSize: 12.5, color: COLORS.muted }}>
              {SCENARIO_DATA.callerRole}
            </div>
          </div>

          {/* Reactive audio waveform (frame-driven) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              height: 44,
              margin: "12px 0",
              padding: 8,
              borderRadius: 6,
              backgroundColor: "rgba(255, 255, 255, 0.03)",
              border: "1px solid rgba(255, 255, 255, 0.06)",
            }}
          >
            {Array.from({ length: 12 }).map((_, i) => {
              const wave = 0.5 + 0.5 * Math.sin(frame * 0.22 + i * 0.75);
              const barH = 7 + wave * 22;
              return (
                <div
                  key={i}
                  style={{
                    width: 3,
                    height: barH,
                    borderRadius: 2,
                    backgroundColor: COLORS.blue,
                    opacity: 0.45 + 0.55 * wave,
                  }}
                />
              );
            })}
          </div>

          <div
            style={{
              fontFamily: fonts.sans,
              fontSize: 13.5,
              lineHeight: 1.45,
              color: COLORS.muted,
              padding: "10px 12px",
              borderLeft: `2px solid ${COLORS.red}`,
              backgroundColor: "rgba(255, 255, 255, 0.025)",
            }}
          >
            &ldquo;{SCENARIO_DATA.callPreview}&rdquo;
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14 }}>
          <div
            style={{
              height: 44,
              borderRadius: 6,
              backgroundColor: "rgba(255, 69, 58, 0.12)",
              border: "1px solid rgba(255, 69, 58, 0.4)",
              color: COLORS.red,
              fontFamily: fonts.sans,
              fontSize: 14,
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            Decline
          </div>
          <div
            style={{
              height: 44,
              borderRadius: 6,
              backgroundColor: accepted ? "#42DB68" : COLORS.green,
              color: "#051409",
              fontFamily: fonts.sans,
              fontSize: 14,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${acceptScale})`,
              boxShadow: accepted ? "0 0 22px rgba(48, 209, 88, 0.4)" : "none",
            }}
          >
            Accept Call
          </div>
        </div>
      </div>
    </div>
  );
};

export const WorkspaceScreen: React.FC<{
  frame: number;
  fps: number;
  focusBlurPx: number;
  fonts: FontBundle;
}> = ({ frame, fps, focusBlurPx, fonts }) => {
  const wrongDeployed = frame >= REACT_AT.deployBad;
  const fixedGood = frame >= REACT_AT.deployGood;
  const logsClicked = frame >= REACT_AT.logs;
  const codeClicked = frame >= REACT_AT.code;
  const shellTabActive = frame >= REACT_AT.shellTab && frame < REACT_AT.fixTab;
  const shellExecuted = frame >= REACT_AT.runTop;
  const checkinAsked = frame >= REACT_AT.checkin;
  const checkinSubmitted = frame >= REACT_AT.sendCheckin;

  const selectedFix =
    frame >= REACT_AT.optRight ? 1 : frame >= REACT_AT.opt100 ? 3 : 0;

  const healthVal = Math.round(
    fixedGood
      ? interpolate(frame, [REACT_AT.deployGood, REACT_AT.deployGood + 24], [33, 88], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : wrongDeployed
      ? interpolate(frame, [REACT_AT.deployBad, REACT_AT.deployBad + 18], [48, 33], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 48
  );

  const errVal = Math.round(
    fixedGood
      ? interpolate(frame, [REACT_AT.deployGood, REACT_AT.deployGood + 24], [95, 8], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : wrongDeployed
      ? interpolate(frame, [REACT_AT.deployBad, REACT_AT.deployBad + 18], [62, 95], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 62
  );

  const scoreVal = fixedGood
    ? Math.round(
        interpolate(frame, [REACT_AT.deployGood, REACT_AT.deployGood + 28], [0, 925], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      )
    : 0;

  const elapsedS = Math.min(48, Math.floor(Math.max(0, frame - SCENES.telemetry.from) / 38) + 4);
  const clockStr = `00:${String(elapsedS).padStart(2, "0")}`;

  const healthColor =
    healthVal >= 75 ? COLORS.green : healthVal >= 40 ? COLORS.amber : COLORS.red;

  let guideBadge = "Step 2 / 6 · Inspect Evidence (Logs · Metrics · Code)";
  let guideTitle = "Distinguish symptoms from root cause";
  let guideText = "Logs show failing exceptions (TimeoutError) and Code reveals where connections leak.";
  if (fixedGood) {
    guideBadge = "Step 6 / 6 · Safe Rollout & Communication";
    guideTitle = "Verify recovery with Lead Check-in";
    guideText = "State confirmed telemetry, remaining uncertainty, and your safe rollback signal.";
  } else if (frame >= CLICK_AT.fixTab) {
    guideBadge = "Step 5 / 6 · Root-Cause Fix & Reasoning";
    guideTitle = "Deploy the structural fix & explain why";
    guideText = "Return DB connections in try/finally and explain why empty carts leaked.";
  } else if (shellExecuted) {
    guideBadge = "Step 4 / 6 · Inspect Degraded Production State";
    guideTitle = "Production worsened to 100/100 pool";
    guideText = "Health dropped to 33% and DB CPU spiked 94% across telemetry and CLI.";
  } else if (logsClicked) {
    guideBadge = "Step 3 / 6 · Decision-Making & Trade-Offs";
    guideTitle = "Observe why band-aid fixes backfire";
    guideText = "Notice what happens when pool max_connections is expanded from 10 to 100.";
  }

  const typedReason = getTypedText(frame, TYPING.reasonText);
  const typedShell = getTypedText(frame, TYPING.shellCmd);
  const typedCheckin = checkinSubmitted ? "" : getTypedText(frame, TYPING.checkinText);

  const surroundStyle: React.CSSProperties =
    focusBlurPx > 0
      ? {
          filter: `blur(${focusBlurPx}px)`,
          opacity: interpolate(focusBlurPx, [0, 5.5], [1, 0.32]),
        }
      : {};

  return (
    <div style={{ width: APP_W, height: APP_H - 54, display: "flex", flexDirection: "column" }}>
      {/* Guided Coach Banner: height 62px */}
      <div
        style={{
          height: 62,
          padding: "8px 24px",
          borderBottom: "1px solid rgba(88, 155, 255, 0.4)",
          backgroundColor: "rgba(88, 155, 255, 0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
          ...surroundStyle,
        }}
      >
        <div>
          <div
            style={{
              fontFamily: fonts.mono,
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: COLORS.blue,
              marginBottom: 2,
            }}
          >
            {guideBadge}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <strong style={{ fontFamily: fonts.sans, fontSize: 14.5, color: COLORS.ink }}>{guideTitle}</strong>
            <span style={{ fontFamily: fonts.sans, fontSize: 13.5, color: COLORS.muted }}>{guideText}</span>
          </div>
        </div>
        <div
          style={{
            padding: "6px 12px",
            borderRadius: 6,
            border: "1px solid rgba(88, 155, 255, 0.45)",
            backgroundColor: "rgba(88, 155, 255, 0.14)",
            color: COLORS.blue,
            fontFamily: fonts.sans,
            fontSize: 12.5,
            fontWeight: 500,
          }}
        >
          Guided Active
        </div>
      </div>

      {/* Status Bar: height 44px */}
      <div
        style={{
          height: 44,
          padding: "0 20px",
          backgroundColor: COLORS.panel,
          borderBottom: `1px solid ${COLORS.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontFamily: fonts.mono,
          fontSize: 12,
          fontVariantNumeric: "tabular-nums",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              padding: "3px 7px",
              borderRadius: 4,
              fontWeight: 600,
              color: fixedGood ? COLORS.green : COLORS.red,
              border: `1px solid ${fixedGood ? "rgba(48,209,88,0.4)" : "rgba(255,69,58,0.4)"}`,
              backgroundColor: fixedGood ? "rgba(48,209,88,0.1)" : "rgba(255,69,58,0.1)",
            }}
          >
            {fixedGood ? "MITIGATED" : SCENARIO_DATA.severity}
          </span>
          <span style={{ color: COLORS.blue }}>{SCENARIO_DATA.service}</span>
          <strong style={{ fontFamily: fonts.sans, fontSize: 14, color: COLORS.ink }}>
            {SCENARIO_DATA.title}
          </strong>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: COLORS.ink }}>HEALTH {healthVal}%</span>
            <div
              style={{
                width: 84,
                height: 6,
                backgroundColor: COLORS.border,
                borderRadius: 3,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${healthVal}%`,
                  height: "100%",
                  backgroundColor: healthColor,
                }}
              />
            </div>
            <span style={{ color: fixedGood ? COLORS.green : COLORS.red }}>ERR {errVal}%</span>
          </div>
          <span style={{ color: COLORS.muted }}>
            SLA <strong style={{ color: COLORS.ink }}>{clockStr}</strong>
          </span>
          <span style={{ color: COLORS.muted }}>
            SCORE <strong style={{ color: COLORS.ink }}>{scoreVal}</strong>
          </span>
        </div>
      </div>

      {/* 3-Pane Workspace Grid: 470px | 530px | 440px, height 660px */}
      <div
        style={{
          height: 660,
          display: "grid",
          gridTemplateColumns: "470px 530px 440px",
          backgroundColor: COLORS.bg,
        }}
      >
        {/* LEFT PANE: TELEMETRY */}
        <div
          style={{
            borderRight: `1px solid ${COLORS.border}`,
            display: "flex",
            flexDirection: "column",
            ...surroundStyle,
          }}
        >
          <div
            style={{
              height: 48,
              padding: "0 14px",
              borderBottom: `1px solid ${COLORS.border}`,
              backgroundColor: COLORS.panel,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "inline-flex", gap: 6 }}>
              {[
                { label: "Logs", w: 68, active: logsClicked && !codeClicked },
                { label: "Metrics", w: 78, active: false },
                { label: "Code", w: 68, active: codeClicked },
              ].map((t) => (
                <div
                  key={t.label}
                  style={{
                    width: t.w,
                    height: 30,
                    borderRadius: 4,
                    fontFamily: fonts.mono,
                    fontSize: 12,
                    fontWeight: 500,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: t.active ? COLORS.ink : COLORS.panel2,
                    color: t.active ? COLORS.bg : COLORS.ink,
                    border: `1px solid ${t.active ? COLORS.ink : COLORS.border}`,
                  }}
                >
                  {t.label}
                </div>
              ))}
            </div>
            <span
              style={{
                fontFamily: fonts.mono,
                fontSize: 11,
                color: COLORS.muted,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 4,
                padding: "4px 8px",
              }}
            >
              Translate → Hindi
            </span>
          </div>

          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
            {logsClicked && (
              <div
                style={{
                  padding: "9px 11px",
                  borderRadius: 6,
                  border: "1px solid rgba(255, 178, 36, 0.45)",
                  backgroundColor: COLORS.panel,
                  fontFamily: fonts.sans,
                  fontSize: 13,
                  color: COLORS.amber,
                }}
              >
                {codeClicked
                  ? "Code reveals checkout() returning early on empty cart before pool.put(conn)."
                  : "Logs confirm TimeoutError on pool.get() during /checkout traffic. Inspect Code next."}
              </div>
            )}

            <div
              style={{
                flex: 1,
                backgroundColor: COLORS.termBg,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 6,
                padding: 14,
                fontFamily: fonts.term,
                fontSize: 13.5,
                lineHeight: 1.7,
              }}
            >
              {!logsClicked && (
                <div style={{ color: COLORS.muted }}>Select Logs, Metrics, or Code to inspect telemetry.</div>
              )}

              {logsClicked && !codeClicked && (
                <div>
                  {SCENARIO_DATA.logs.map((ln, idx) => {
                    const vis = springNoBounce(Math.max(0, frame - REACT_AT.logs - idx * 4), fps, 14);
                    const color = ln.includes("ERROR")
                      ? COLORS.red
                      : ln.includes("WARN")
                      ? COLORS.amber
                      : COLORS.blue;
                    return (
                      <div
                        key={ln}
                        style={{
                          display: "flex",
                          gap: 10,
                          opacity: vis,
                          transform: `translateY(${(1 - vis) * 4}px)`,
                        }}
                      >
                        <span style={{ color: "#52525B", minWidth: 18 }}>{String(idx + 1).padStart(2, "0")}</span>
                        <span style={{ color, whiteSpace: "pre-wrap" }}>{ln}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {codeClicked && (
                <div>
                  {SCENARIO_DATA.code.map((ln, idx) => {
                    const vis = springNoBounce(Math.max(0, frame - REACT_AT.code - idx * 3), fps, 14);
                    const isBugLine = idx === 4;
                    return (
                      <div
                        key={ln}
                        style={{
                          display: "flex",
                          gap: 10,
                          opacity: vis,
                          backgroundColor: isBugLine ? "rgba(255, 69, 58, 0.14)" : "transparent",
                          borderRadius: 4,
                          padding: "1px 4px",
                        }}
                      >
                        <span style={{ color: "#52525B", minWidth: 18 }}>{String(idx + 1).padStart(2, "0")}</span>
                        <span
                          style={{
                            color: isBugLine ? COLORS.red : COLORS.ink,
                            whiteSpace: "pre",
                            fontWeight: isBugLine ? 600 : 400,
                          }}
                        >
                          {ln}
                          {isBugLine ? "   // skips pool.put(conn)!" : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CENTER PANE: FIX & EXPLAIN / CLI SHELL */}
        <div
          style={{
            borderRight: `1px solid ${COLORS.border}`,
            display: "flex",
            flexDirection: "column",
            backgroundColor: COLORS.bg,
          }}
        >
          <div
            style={{
              height: 48,
              padding: "0 14px",
              borderBottom: `1px solid ${COLORS.border}`,
              backgroundColor: COLORS.panel,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "inline-flex", gap: 6 }}>
              {[
                { label: "Fix & Explain", w: 124, active: !shellTabActive },
                { label: "CLI Shell", w: 96, active: shellTabActive },
              ].map((t) => (
                <div
                  key={t.label}
                  style={{
                    width: t.w,
                    height: 30,
                    borderRadius: 4,
                    fontFamily: fonts.mono,
                    fontSize: 12,
                    fontWeight: 500,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: t.active ? COLORS.ink : COLORS.panel2,
                    color: t.active ? COLORS.bg : COLORS.ink,
                    border: `1px solid ${t.active ? COLORS.ink : COLORS.border}`,
                  }}
                >
                  {t.label}
                </div>
              ))}
            </div>
            <span style={{ fontFamily: fonts.mono, fontSize: 11.5, color: wrongDeployed && !fixedGood ? COLORS.red : COLORS.muted }}>
              Fails: {wrongDeployed ? 1 : 0}
            </span>
          </div>

          <div style={{ padding: 16, flex: 1 }}>
            {!shellTabActive ? (
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontFamily: fonts.mono,
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: COLORS.muted,
                    marginBottom: 8,
                  }}
                >
                  <span>Deploy Fix</span>
                  <span>Choose 1 option</span>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  {SCENARIO_DATA.fixes.map((txt, idx) => {
                    const checked = selectedFix === idx;
                    const labels = ["A", "B", "C", "D"];
                    return (
                      <div
                        key={txt}
                        style={{
                          height: 48,
                          padding: "0 13px",
                          borderRadius: 6,
                          border: `1px solid ${checked ? COLORS.ink : COLORS.border}`,
                          backgroundColor: checked ? COLORS.panel2 : COLORS.bg,
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          fontFamily: fonts.sans,
                          fontSize: 14,
                          color: COLORS.ink,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: fonts.mono,
                            fontSize: 11.5,
                            fontWeight: 600,
                            padding: "4px 7px",
                            borderRadius: 4,
                            border: `1px solid ${checked ? COLORS.ink : COLORS.border}`,
                            backgroundColor: checked ? COLORS.ink : "transparent",
                            color: checked ? COLORS.bg : COLORS.muted,
                          }}
                        >
                          {labels[idx]}
                        </span>
                        <span>{txt}</span>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontFamily: fonts.mono,
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: COLORS.muted,
                    margin: "14px 0 6px",
                  }}
                >
                  <span>Root Cause Explanation</span>
                  <span>Sarvam 105B Judge</span>
                </div>

                <div
                  style={{
                    height: 82,
                    padding: "9px 11px",
                    borderRadius: 6,
                    border: `1px solid ${frame >= CLICK_AT.optRight && !fixedGood ? COLORS.ink : COLORS.border}`,
                    backgroundColor: COLORS.bg,
                    fontFamily: fonts.sans,
                    fontSize: 14,
                    lineHeight: 1.45,
                    color: typedReason ? COLORS.ink : "#52525B",
                  }}
                >
                  {typedReason || "Explain why production failed (English, Hindi, or any Indian language)..."}
                  {frame >= TYPING.reasonText.startFrame && frame <= TYPING.reasonText.endFrame + 12 && (
                    <span style={{ color: COLORS.blue }}>|</span>
                  )}
                </div>

                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <div
                    style={{
                      width: 96,
                      height: 42,
                      borderRadius: 6,
                      border: `1px solid ${COLORS.border}`,
                      backgroundColor: COLORS.panel2,
                      fontFamily: fonts.sans,
                      fontSize: 14,
                      fontWeight: 500,
                      color: COLORS.ink,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    Speak
                  </div>
                  <div
                    style={{
                      width: 136,
                      height: 42,
                      borderRadius: 6,
                      backgroundColor: COLORS.ink,
                      color: COLORS.bg,
                      fontFamily: fonts.sans,
                      fontSize: 14,
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    Deploy Fix
                  </div>
                </div>

                {wrongDeployed && !fixedGood && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: "8px 10px",
                      borderRadius: 6,
                      border: "1px solid rgba(255, 69, 58, 0.45)",
                      backgroundColor: COLORS.panel,
                      fontFamily: fonts.sans,
                      fontSize: 13,
                      color: COLORS.red,
                    }}
                  >
                    Raising pool size to 100 just pushed Postgres to 100/100 connections and 94% CPU!
                  </div>
                )}

                {fixedGood && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: "8px 10px",
                      borderRadius: 6,
                      border: "1px solid rgba(48, 209, 88, 0.45)",
                      backgroundColor: COLORS.panel,
                      fontFamily: fonts.sans,
                      fontSize: 13,
                      color: COLORS.green,
                    }}
                  >
                    Mitigated (+925 pts). Causal leak mechanism verified cleanly by Sarvam 105B judge.
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div
                  style={{
                    height: 290,
                    backgroundColor: COLORS.termBg,
                    border: `1px solid ${focusBlurPx > 0 ? "rgba(255, 69, 58, 0.6)" : COLORS.border}`,
                    borderRadius: 6,
                    padding: 14,
                    fontFamily: fonts.term,
                    fontSize: 12.2,
                    lineHeight: 1.65,
                    boxShadow: focusBlurPx > 0 ? "0 0 36px rgba(255, 69, 58, 0.16)" : "none",
                  }}
                >
                  {!shellExecuted ? (
                    <div style={{ color: COLORS.muted }}>$ run diagnostic commands to probe live system state...</div>
                  ) : (
                    SCENARIO_DATA.shellBefore.map((ln, idx) => {
                      const vis = springNoBounce(Math.max(0, frame - REACT_AT.runTop - idx * 3), fps, 12);
                      const col = ln.startsWith("$")
                        ? COLORS.green
                        : ln.includes("EXH") || ln.includes("ERROR") || ln.includes("DEGRADED")
                        ? COLORS.red
                        : ln.includes("WARN")
                        ? COLORS.amber
                        : COLORS.ink;
                      return (
                        <div key={idx} style={{ color: col, opacity: vis, whiteSpace: "pre" }}>
                          {ln || " "}
                        </div>
                      );
                    })
                  )}
                </div>

                <div
                  style={{
                    marginTop: 12,
                    height: 44,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    backgroundColor: COLORS.termBg,
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: 6,
                    padding: "0 10px",
                  }}
                >
                  <span style={{ fontFamily: fonts.term, fontWeight: 700, color: COLORS.green }}>$</span>
                  <span
                    style={{
                      flex: 1,
                      fontFamily: fonts.term,
                      fontSize: 13.5,
                      color: typedShell && !shellExecuted ? COLORS.ink : "#52525B",
                    }}
                  >
                    {shellExecuted ? "git log -n 3, top, curl /health..." : typedShell || "git log -n 3, top..."}
                  </span>
                  <div
                    style={{
                      width: 78,
                      height: 32,
                      borderRadius: 6,
                      backgroundColor: COLORS.panel2,
                      border: `1px solid ${COLORS.border}`,
                      color: COLORS.ink,
                      fontFamily: fonts.sans,
                      fontSize: 13,
                      fontWeight: 500,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    Run
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: TEAMMATE BRIDGE */}
        <aside
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: COLORS.bg,
            ...surroundStyle,
          }}
        >
          <div
            style={{
              height: 48,
              padding: "0 14px",
              borderBottom: `1px solid ${COLORS.border}`,
              backgroundColor: COLORS.panel,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 3, height: 14 }}>
                {[0, 1, 2, 3].map((b) => {
                  const speaking = frame >= CLICK_AT.checkin && frame <= CLICK_AT.checkin + 60;
                  const h = speaking ? 5 + 9 * Math.abs(Math.sin(frame * 0.25 + b)) : 5;
                  return (
                    <span
                      key={b}
                      style={{
                        width: 2.5,
                        height: h,
                        borderRadius: 2,
                        backgroundColor: speaking ? COLORS.blue : COLORS.muted,
                      }}
                    />
                  );
                })}
              </div>
              <span
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 11.5,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: COLORS.muted,
                }}
              >
                Teammate Bridge · Ishita
              </span>
            </div>
            <span
              style={{
                fontFamily: fonts.mono,
                fontSize: 11,
                color: COLORS.muted,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 4,
                padding: "3px 8px",
              }}
            >
              Replay
            </span>
          </div>

          <div style={{ padding: 16, display: "flex", flexDirection: "column", flex: 1 }}>
            {/* Feed: 396px */}
            <div style={{ height: 396, display: "flex", flexDirection: "column", gap: 8, overflow: "hidden" }}>
              <div
                style={{
                  padding: "9px 11px",
                  borderRadius: 6,
                  border: `1px solid ${COLORS.border}`,
                  backgroundColor: COLORS.panel,
                  fontFamily: fonts.sans,
                  fontSize: 13,
                  color: COLORS.ink,
                }}
              >
                <div style={{ fontFamily: fonts.mono, fontSize: 10.5, color: COLORS.muted, marginBottom: 4 }}>
                  ISHITA · INCOMING CALL
                </div>
                {SCENARIO_DATA.callPreview}
              </div>

              {wrongDeployed && (
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 6,
                    border: "1px solid rgba(255, 178, 36, 0.45)",
                    backgroundColor: "rgba(255, 178, 36, 0.06)",
                    fontFamily: fonts.sans,
                    fontSize: 13,
                    color: COLORS.ink,
                  }}
                >
                  <div style={{ fontFamily: fonts.mono, fontSize: 10.5, color: COLORS.amber, marginBottom: 4 }}>
                    ISHITA · ALERT
                  </div>
                  Raising pool size to 100 pushed Postgres to 100/100 and 94% CPU!
                </div>
              )}

              {checkinAsked && (
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 6,
                    border: "1px solid rgba(255, 178, 36, 0.45)",
                    backgroundColor: "rgba(255, 178, 36, 0.06)",
                    fontFamily: fonts.sans,
                    fontSize: 13,
                    color: COLORS.ink,
                  }}
                >
                  <div style={{ fontFamily: fonts.mono, fontSize: 10.5, color: COLORS.amber, marginBottom: 4 }}>
                    ISHITA · CHECK-IN
                  </div>
                  Metrics show RECOVERING at 88%. How will you verify recovery safely?
                </div>
              )}

              {checkinSubmitted && (
                <>
                  <div
                    style={{
                      alignSelf: "flex-end",
                      maxWidth: "90%",
                      padding: "8px 11px",
                      borderRadius: 6,
                      border: "1px solid rgba(88, 155, 255, 0.35)",
                      backgroundColor: "rgba(88, 155, 255, 0.08)",
                      fontFamily: fonts.sans,
                      fontSize: 12.5,
                      color: COLORS.ink,
                    }}
                  >
                    {TYPING.checkinText.text}
                  </div>
                  <div
                    style={{
                      padding: "9px 11px",
                      borderRadius: 6,
                      border: "1px solid rgba(48, 209, 88, 0.45)",
                      backgroundColor: "rgba(48, 209, 88, 0.07)",
                      fontFamily: fonts.sans,
                      fontSize: 12.5,
                      color: COLORS.ink,
                    }}
                  >
                    <div style={{ fontFamily: fonts.mono, fontSize: 10.5, color: COLORS.green, marginBottom: 4 }}>
                      SARVAM · CHECK-IN REVIEW
                    </div>
                    <div style={{ fontFamily: fonts.mono, fontSize: 11, color: COLORS.green, marginBottom: 3 }}>
                      Evidence 5/5 · Accuracy 5/5 · Safety 5/5 · Clarity 5/5
                    </div>
                    Clear canary threshold grounded in live DB pool telemetry.
                  </div>
                </>
              )}
            </div>

            {/* Chips Row: y = 632..666 */}
            <div style={{ display: "flex", gap: 8, marginTop: 12, height: 34, alignItems: "center" }}>
              {[
                { label: "Recent deploy?", w: 118, blue: false },
                { label: "CPU / Mem?", w: 96, blue: false },
                { label: "Lead Check-in", w: 126, blue: true },
              ].map((c) => (
                <div
                  key={c.label}
                  style={{
                    width: c.w,
                    height: 32,
                    borderRadius: 4,
                    border: `1px solid ${c.blue ? "rgba(88, 155, 255, 0.45)" : COLORS.border}`,
                    backgroundColor: c.blue ? "rgba(88, 155, 255, 0.14)" : COLORS.panel,
                    color: c.blue ? COLORS.blue : COLORS.muted,
                    fontFamily: fonts.mono,
                    fontSize: 11.5,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {c.label}
                </div>
              ))}
            </div>

            {/* Ask Form: y = 676..718 */}
            <div style={{ display: "flex", gap: 6, marginTop: 10, height: 42, alignItems: "center" }}>
              <div
                style={{
                  flex: 1,
                  height: 40,
                  borderRadius: 6,
                  border: `1px solid ${checkinAsked && !checkinSubmitted ? COLORS.blue : COLORS.border}`,
                  backgroundColor: COLORS.bg,
                  padding: "0 10px",
                  display: "flex",
                  alignItems: "center",
                  fontFamily: fonts.sans,
                  fontSize: 12.5,
                  color: typedCheckin ? COLORS.ink : "#52525B",
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                }}
              >
                {typedCheckin || (checkinAsked && !checkinSubmitted ? "Speak or type check-in..." : "Ask teammate...")}
              </div>
              <div
                style={{
                  width: 52,
                  height: 40,
                  borderRadius: 6,
                  border: `1px solid ${COLORS.border}`,
                  backgroundColor: COLORS.panel2,
                  fontFamily: fonts.sans,
                  fontSize: 12.5,
                  color: COLORS.ink,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                Mic
              </div>
              <div
                style={{
                  width: 104,
                  height: 40,
                  borderRadius: 6,
                  backgroundColor: "rgba(88, 155, 255, 0.16)",
                  border: "1px solid rgba(88, 155, 255, 0.45)",
                  color: COLORS.blue,
                  fontFamily: fonts.sans,
                  fontSize: 12.5,
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {checkinAsked && !checkinSubmitted ? "Send Update" : "Ask"}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export const PostmortemScreen: React.FC<{ frame: number; fps: number; fonts: FontBundle }> = ({
  frame,
  fps,
  fonts,
}) => {
  const local = frame - SCENES.debrief.from;
  const enter = springNoBounce(local, fps, 22);

  const cards = [
    {
      title: "1. Incident Resolution",
      sub: "Fix accuracy, speed & mitigation",
      accent: COLORS.border,
      metrics: [
        ["Resolution Grade", "A", COLORS.green],
        ["Resolution Score", "1,175", COLORS.ink],
        ["Resolution Time", "00:48", COLORS.ink],
        ["Hints / Fails", "0 / 1", COLORS.ink],
      ],
    },
    {
      title: "2. Technical Reasoning",
      sub: "Causal explanation & self-check",
      accent: COLORS.border,
      metrics: [
        ["Reasoning Verdict", "AI Verified", COLORS.green],
        ["Verified Causes", "1/1", COLORS.ink],
      ],
      note: "Causal leak on empty cart returning early before pool.put verified cleanly.",
    },
    {
      title: "3. Interview Performance",
      sub: "Canary rollout & communication",
      accent: "rgba(88, 155, 255, 0.4)",
      metrics: [
        ["Readiness", "Strong Hire", COLORS.blue],
        ["Diagnosis", "5/5", COLORS.ink],
        ["Prod Safety", "5/5", COLORS.ink],
        ["Communication", "5/5", COLORS.ink],
      ],
    },
  ];

  return (
    <div
      style={{
        width: APP_W,
        height: APP_H - 54,
        backgroundColor: COLORS.bg,
        padding: "44px 72px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          backgroundColor: COLORS.panel,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 8,
          padding: 28,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 14}px)`,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span
            style={{
              fontFamily: fonts.mono,
              fontSize: 11.5,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: COLORS.green,
            }}
          >
            Postmortem · Guided First Incident Complete
          </span>
          <span
            style={{
              fontFamily: fonts.mono,
              fontSize: 11,
              color: COLORS.green,
              border: "1px solid rgba(48, 209, 88, 0.35)",
              borderRadius: 4,
              padding: "4px 8px",
            }}
          >
            New Personal Best
          </span>
        </div>

        <h2
          style={{
            fontFamily: fonts.sans,
            fontSize: 28,
            fontWeight: 600,
            margin: "0 0 6px",
            color: COLORS.ink,
          }}
        >
          Engineering Postmortem Report
        </h2>
        <p style={{ fontFamily: fonts.sans, fontSize: 14.5, color: COLORS.muted, margin: "0 0 20px" }}>
          Resolved checkout-api pool leak in 00:48 with verified causal reasoning and 10% canary rollback criteria.
        </p>

        {/* 3 Separate Assessment Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16 }}>
          {cards.map((card, idx) => {
            const cSpring = springNoBounce(Math.max(0, local - idx * 6), fps, 18);
            const focusWin: [number, number] = idx === 0 ? [36, 108] : idx === 1 ? [108, 188] : [188, 295];
            const isSpotlight = local >= focusWin[0] && local <= focusWin[1];
            const hlCol = idx === 0 ? COLORS.green : idx === 1 ? COLORS.green : COLORS.blue;
            return (
              <div
                key={card.title}
                style={{
                  backgroundColor: COLORS.bg,
                  border: `1px solid ${isSpotlight ? hlCol : card.accent}`,
                  borderRadius: 8,
                  padding: 16,
                  opacity: cSpring,
                  boxShadow: isSpotlight ? `0 0 28px ${idx === 2 ? "rgba(88,155,255,0.22)" : "rgba(48,209,88,0.18)"}` : "none",
                  transform: `translateY(${(1 - cSpring) * 14}px) scale(${isSpotlight ? 1.02 : 1})`,
                }}
              >
                <div
                  style={{
                    fontFamily: fonts.mono,
                    fontSize: 11.5,
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: COLORS.ink,
                    marginBottom: 3,
                  }}
                >
                  {card.title}
                </div>
                <div style={{ fontFamily: fonts.sans, fontSize: 12.5, color: COLORS.muted, marginBottom: 12 }}>
                  {card.sub}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                  {card.metrics.map(([lbl, val, col], mIdx) => {
                    const mSpring = springNoBounce(Math.max(0, local - idx * 7 - mIdx * 4 - 4), fps, 16);
                    return (
                      <div
                        key={lbl}
                        style={{
                          backgroundColor: COLORS.panel,
                          border: `1px solid ${COLORS.border}`,
                          borderRadius: 6,
                          padding: "10px 12px",
                          opacity: mSpring,
                          transform: `translateY(${(1 - mSpring) * 6}px)`,
                        }}
                      >
                        <div
                          style={{
                            fontFamily: fonts.mono,
                            fontSize: 10,
                            textTransform: "uppercase",
                            color: COLORS.muted,
                            marginBottom: 5,
                          }}
                        >
                          {lbl}
                        </div>
                        <div style={{ fontFamily: fonts.mono, fontSize: 19, fontWeight: 600, color: col }}>{val}</div>
                      </div>
                    );
                  })}
                </div>
                {card.note && (
                  <div
                    style={{
                      marginTop: 12,
                      fontFamily: fonts.sans,
                      fontSize: 12.5,
                      color: COLORS.muted,
                      lineHeight: 1.45,
                    }}
                  >
                    {card.note}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const OutroLogoOverlay: React.FC<{ frame: number; fps: number; fonts: FontBundle }> = ({
  frame,
  fps,
  fonts,
}) => {
  const local = Math.max(0, frame - SCENES.outro.from);
  const logoSpring = springNoBounce(Math.max(0, local - 18), fps, 28);
  const subSpring = springNoBounce(Math.max(0, local - 34), fps, 26);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        pointerEvents: "none",
        zIndex: 90,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 16,
          opacity: logoSpring,
          transform: `translateY(${(1 - logoSpring) * 20}px) scale(${0.94 + 0.06 * logoSpring})`,
          marginBottom: 18,
        }}
      >
        <span
          style={{
            width: 16,
            height: 16,
            borderRadius: "50%",
            backgroundColor: COLORS.green,
            boxShadow: "0 0 24px rgba(48, 209, 88, 0.75)",
          }}
        />
        <span
          style={{
            fontFamily: fonts.display,
            fontSize: 64,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: COLORS.ink,
          }}
        >
          BlackBox
        </span>
      </div>

      <div
        style={{
          fontFamily: fonts.sans,
          fontSize: 24,
          fontWeight: 500,
          color: COLORS.muted,
          letterSpacing: "-0.02em",
          marginBottom: 28,
          opacity: subSpring,
          transform: `translateY(${(1 - subSpring) * 14}px)`,
        }}
      >
        Your first production outage shouldn&apos;t happen in production.
      </div>

      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 14,
          padding: "13px 26px",
          borderRadius: 999,
          backgroundColor: "rgba(20, 20, 22, 0.92)",
          border: `1px solid ${COLORS.border}`,
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.65)",
          opacity: subSpring,
          transform: `translateY(${(1 - subSpring) * 14}px)`,
        }}
      >
        <span style={{ fontFamily: fonts.mono, fontSize: 16, fontWeight: 600, color: COLORS.ink }}>
          blackbox-console-lake.vercel.app
        </span>
        <span style={{ color: COLORS.border }}>|</span>
        <span style={{ fontFamily: fonts.mono, fontSize: 14, color: COLORS.blue }}>
          Built on Sarvam AI · 11 Languages
        </span>
      </div>
    </div>
  );
};

export const AppStatusColor = {
  interpolateStateColor(frame: number) {
    if (frame >= CLICK_AT.deployGood) {
      return interpolateColors(
        Math.min(24, frame - CLICK_AT.deployGood),
        [0, 24],
        [COLORS.red, COLORS.green]
      );
    }
    if (frame >= SCENES.call.from) return COLORS.red;
    return COLORS.green;
  },
};
