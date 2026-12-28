import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { springSnappy } from "../motion";
import { COLORS, SCENES } from "../timeline";
import type { FontBundle } from "./Screens";

export const EditorialIntro: React.FC<{
  frame: number;
  fps: number;
  fonts: FontBundle;
}> = ({ frame, fps, fonts }) => {
  if (frame >= SCENES.guided.from + 10) return null;

  const isPhase1 = frame < SCENES.introHero.from;
  const p1Spring = springSnappy(frame, fps, 18);
  const p1Line2 = springSnappy(Math.max(0, frame - 14), fps, 18);
  const p1Sub = springSnappy(Math.max(0, frame - 32), fps, 18);
  const p1Exit = interpolate(frame, [168, 185], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const p2Local = Math.max(0, frame - SCENES.introHero.from);
  const p2Enter = springSnappy(p2Local, fps, 20);
  const p2Exit = interpolate(frame, [SCENES.guided.from - 14, SCENES.guided.from + 8], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const capabilities = [
    ["Sarvam AI Voice", "11 Indian languages + Auto-Mic", COLORS.blue],
    ["Live State Engine", "Wrong fixes cascade to CLI & logs", COLORS.amber],
    ["Causal Judging", "Never passes keyword guesses", COLORS.green],
    ["3-Axis Report", "Resolution, Reasoning & Interview", COLORS.ink],
  ] as const;

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 100 }}>
      {/* ACT 1A (0..185): Pure Bold Typographic Statement — What Problem It Solves */}
      {isPhase1 && (
        <AbsoluteFill
          style={{
            backgroundColor: COLORS.bg,
            alignItems: "center",
            justifyContent: "center",
            opacity: p1Exit,
            transform: `scale(${0.98 + 0.02 * p1Spring})`,
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(ellipse 65% 55% at 50% 45%, rgba(255, 69, 58, 0.14) 0%, rgba(9,9,11,0) 70%)",
            }}
          />
          <div style={{ textAlign: "center", maxWidth: 1280, padding: "0 60px" }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "7px 14px",
                borderRadius: 6,
                border: "1px solid rgba(255, 69, 58, 0.45)",
                backgroundColor: "rgba(255, 69, 58, 0.1)",
                fontFamily: fonts.mono,
                fontSize: 13,
                fontWeight: 600,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: COLORS.red,
                marginBottom: 28,
                opacity: p1Spring,
                transform: `translateY(${(1 - p1Spring) * 16}px)`,
              }}
            >
              <span>● SEV-1 PRODUCTION EMERGENCY</span>
            </div>

            <div
              style={{
                fontFamily: fonts.display,
                fontSize: 96,
                fontWeight: 700,
                lineHeight: 0.98,
                letterSpacing: "-0.04em",
                color: COLORS.ink,
                opacity: p1Spring,
                transform: `translateY(${(1 - p1Spring) * 28}px)`,
              }}
            >
              OUTAGES HIT TEAMS
            </div>
            <div
              style={{
                fontFamily: fonts.display,
                fontSize: 96,
                fontWeight: 700,
                lineHeight: 1.05,
                letterSpacing: "-0.04em",
                color: COLORS.muted,
                opacity: p1Line2,
                transform: `translateY(${(1 - p1Line2) * 28}px)`,
                marginBottom: 34,
              }}
            >
              HARDER THAN BROKEN CODE.
            </div>

            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 18,
                padding: "12px 24px",
                borderRadius: 8,
                backgroundColor: COLORS.panel,
                border: `1px solid ${COLORS.border}`,
                fontFamily: fonts.mono,
                fontSize: 16,
                color: COLORS.muted,
                opacity: p1Sub,
                transform: `translateY(${(1 - p1Sub) * 16}px)`,
              }}
            >
              <span style={{ color: COLORS.red }}>ERR 62%</span>
              <span>·</span>
              <span style={{ color: COLORS.amber }}>DB POOL 10/10</span>
              <span>·</span>
              <span>LATENCY 2,140ms</span>
              <span>·</span>
              <span style={{ color: COLORS.ink }}>TEAMMATE PAGING LIVE</span>
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* ACT 1B (185..580): Product Identity + Feature Split Stage */}
      {frame >= SCENES.introHero.from && (
        <AbsoluteFill
          style={{
            backgroundColor: "rgba(9, 9, 11, 0.94)",
            opacity: p2Enter * p2Exit,
            padding: "88px 104px",
            display: "grid",
            gridTemplateColumns: "1.08fr 0.92fr",
            gap: 56,
            alignItems: "center",
          }}
        >
          {/* Left Typographic Narrative */}
          <div>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 22,
                opacity: p2Enter,
                transform: `translateY(${(1 - p2Enter) * 18}px)`,
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: COLORS.green,
                  boxShadow: "0 0 18px rgba(48, 209, 88, 0.75)",
                }}
              />
              <span
                style={{
                  fontFamily: fonts.display,
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  color: COLORS.ink,
                }}
              >
                BLACKBOX
              </span>
              <span
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 12,
                  padding: "4px 10px",
                  borderRadius: 4,
                  border: "1px solid rgba(88, 155, 255, 0.4)",
                  color: COLORS.blue,
                  backgroundColor: "rgba(88, 155, 255, 0.1)",
                }}
              >
                SARVAM AI ENGINE
              </span>
            </div>

            <h2
              style={{
                fontFamily: fonts.sans,
                fontSize: 60,
                fontWeight: 700,
                lineHeight: 1.06,
                letterSpacing: "-0.035em",
                color: COLORS.ink,
                margin: "0 0 20px",
                opacity: p2Enter,
                transform: `translateY(${(1 - p2Enter) * 24}px)`,
              }}
            >
              Voice-driven production outage training.
            </h2>

            <p
              style={{
                fontFamily: fonts.sans,
                fontSize: 22,
                lineHeight: 1.48,
                color: COLORS.muted,
                margin: "0 0 34px",
              }}
            >
              Investigate live failures, run diagnostics, defend decisions in your own language — across 11 Indian languages.
            </p>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {capabilities.map(([title, sub, col], idx) => {
                const cSp = springSnappy(Math.max(0, p2Local - 16 - idx * 24), fps, 16);
                return (
                  <div
                    key={title}
                    style={{
                      padding: "14px 16px",
                      borderRadius: 8,
                      backgroundColor: COLORS.panel,
                      border: `1px solid ${COLORS.border}`,
                      opacity: cSp,
                      transform: `translateY(${(1 - cSp) * 16}px)`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: fonts.mono,
                        fontSize: 12,
                        fontWeight: 600,
                        color: col,
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        marginBottom: 4,
                      }}
                    >
                      {title}
                    </div>
                    <div style={{ fontFamily: fonts.sans, fontSize: 14, color: COLORS.muted }}>{sub}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 2.5D Layered Console Preview Cards */}
          <div style={{ perspective: 1200, display: "flex", justifyContent: "center" }}>
            <div
              style={{
                width: 680,
                borderRadius: 12,
                border: `1px solid ${COLORS.border}`,
                backgroundColor: COLORS.panel,
                padding: 24,
                boxShadow: "0 44px 110px rgba(0,0,0,0.82), 0 0 0 1px rgba(255,255,255,0.04)",
                transform: `rotateY(${-12 + p2Enter * 4}deg) rotateX(6deg) scale(${0.92 + 0.08 * p2Enter})`,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingBottom: 14,
                  marginBottom: 16,
                  borderBottom: `1px solid ${COLORS.border}`,
                  fontFamily: fonts.mono,
                  fontSize: 12,
                }}
              >
                <span style={{ color: COLORS.red }}>● SEV-1 · checkout-api</span>
                <span style={{ color: COLORS.muted }}>11 LANGUAGES · SARVAM 105B</span>
              </div>

              <div
                style={{
                  backgroundColor: COLORS.termBg,
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: 8,
                  padding: 16,
                  fontFamily: fonts.term,
                  fontSize: 14.5,
                  lineHeight: 1.7,
                  color: COLORS.ink,
                  marginBottom: 16,
                }}
              >
                <div style={{ color: COLORS.blue }}>11:58:04 INFO deploy v42 finished</div>
                <div style={{ color: COLORS.red }}>12:01:11 ERROR /checkout TimeoutError (pool 10/10)</div>
                <div style={{ color: COLORS.amber }}>12:01:19 WARN healthcheck /ready slow (2140ms)</div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                {[
                  ["Voice Stack", "Saaras v4 + Bulbul v4"],
                  ["CLI Diagnostics", "Live Mutating State"],
                  ["Grading", "Fair Self-Check Fallback"],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    style={{
                      backgroundColor: COLORS.bg,
                      border: `1px solid ${COLORS.border}`,
                      borderRadius: 6,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontFamily: fonts.mono, fontSize: 10.5, color: COLORS.muted, marginBottom: 4 }}>
                      {k}
                    </div>
                    <div style={{ fontFamily: fonts.sans, fontSize: 13.5, fontWeight: 600, color: COLORS.ink }}>
                      {v}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
