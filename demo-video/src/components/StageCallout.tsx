import React from "react";
import { interpolate } from "remotion";
import { springSnappy } from "../motion";
import { COLORS, STAGE_CALLOUTS } from "../timeline";
import type { FontBundle } from "./Screens";

export const StageCallout: React.FC<{
  frame: number;
  fps: number;
  fonts: FontBundle;
}> = ({ frame, fps, fonts }) => {
  const cue = STAGE_CALLOUTS.find((c) => frame >= c.from && frame <= c.to);
  if (!cue) return null;

  const enter = springSnappy(frame - cue.from, fps, 16);
  const exit = interpolate(frame, [cue.to - 10, cue.to], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const isBottomCenter = cue.corner === "bottom-center";
  const posStyle: React.CSSProperties = isBottomCenter
    ? { bottom: 26, left: 0, right: 0, display: "flex", justifyContent: "center" }
    : cue.corner === "top-left"
    ? { top: 28, left: 32 }
    : cue.corner === "top-right"
    ? { top: 28, right: 32 }
    : cue.corner === "bottom-left"
    ? { bottom: 30, left: 32 }
    : { bottom: 30, right: 32 };

  return (
    <div
      style={{
        position: "absolute",
        ...posStyle,
        zIndex: 130,
        pointerEvents: "none",
        opacity: enter * exit,
        transform: `translateY(${(1 - enter) * 14}px)`,
      }}
    >
      <div
        style={{
          maxWidth: 410,
          padding: "14px 18px",
          borderRadius: 10,
          backgroundColor: "rgba(9, 9, 11, 0.88)",
          border: `1px solid rgba(255, 255, 255, 0.14)`,
          borderLeft: `3px solid ${cue.accent}`,
          boxShadow: "0 20px 48px rgba(0, 0, 0, 0.72)",
          backdropFilter: "blur(14px)",
        }}
      >
        <div
          style={{
            fontFamily: fonts.mono,
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: cue.accent,
            marginBottom: 4,
          }}
        >
          {cue.step}
        </div>
        <div
          style={{
            fontFamily: fonts.display,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: "-0.025em",
            lineHeight: 1.15,
            color: COLORS.ink,
            marginBottom: 4,
          }}
        >
          {cue.title}
        </div>
        <div
          style={{
            fontFamily: fonts.sans,
            fontSize: 13.5,
            lineHeight: 1.4,
            color: COLORS.muted,
          }}
        >
          {cue.sub}
        </div>
      </div>
    </div>
  );
};
