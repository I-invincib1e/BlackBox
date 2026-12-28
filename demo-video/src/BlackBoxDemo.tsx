import React from "react";
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CursorOverlay } from "./components/CursorOverlay";
import { EditorialIntro } from "./components/EditorialIntro";
import {
  AppStatusColor,
  CallModalScreen,
  type FontBundle,
  HomeScreen,
  OutroLogoOverlay,
  PostmortemScreen,
  TopBar,
  WorkspaceScreen,
} from "./components/Screens";
import { StageCallout } from "./components/StageCallout";
import { getCameraTransform, getFocusBlurPx, springNoBounce } from "./motion";
import {
  APP_H,
  APP_W,
  CLICKS,
  COLORS,
  KEYSTROKE_FRAMES,
  SCENES,
  VO_CLIPS,
  WHOOSH_FRAMES,
} from "./timeline";

let fontsRequested = false;
if (!fontsRequested && typeof document !== "undefined") {
  fontsRequested = true;
  const handle = delayRender("Loading BlackBox self-hosted fonts");
  const specs: Array<[string, string, string]> = [
    ["Geist", staticFile("fonts/Geist.woff2"), "100 900"],
    ["Space Grotesk", staticFile("fonts/SpaceGrotesk.woff2"), "300 700"],
    ["Geist Mono", staticFile("fonts/GeistMono.woff2"), "100 900"],
    ["JetBrains Mono", staticFile("fonts/JetBrainsMono.woff2"), "100 800"],
  ];
  Promise.all(
    specs.map(async ([family, url, weight]) => {
      const face = new FontFace(family, `url(${url}) format("woff2")`, {
        weight,
        style: "normal",
      });
      await face.load();
      document.fonts.add(face);
    })
  )
    .then(() => continueRender(handle))
    .catch(() => continueRender(handle));
}

const FONTS: FontBundle = {
  sans: `"Geist", system-ui, sans-serif`,
  display: `"Space Grotesk", "Geist", sans-serif`,
  mono: `"Geist Mono", "JetBrains Mono", monospace`,
  term: `"JetBrains Mono", "Geist Mono", monospace`,
};

const DEPLOY_GOOD_FRAME = CLICKS.find((c) => c.id === "deployGood")?.frame ?? 2504;

export const BlackBoxDemo: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const { zoom, panX, panY } = getCameraTransform(frame, fps);
  const focusBlurPx = getFocusBlurPx(frame);
  const beaconColor = AppStatusColor.interpolateStateColor(frame);

  // Subtle 2.5D intro lift when transitioning out of Editorial Intro -> Guided Mission Control (560..612)
  // and 2.5D outro pullback (3585..3840)
  const guideEnter =
    frame >= SCENES.guided.from - 24
      ? springNoBounce(frame - (SCENES.guided.from - 24), fps, 28)
      : 0;
  const outroT =
    frame >= SCENES.outro.from
      ? springNoBounce(frame - SCENES.outro.from, fps, 32)
      : 0;

  const tiltX = (1 - guideEnter) * 7 + outroT * 7;
  const tiltY = (1 - guideEnter) * -9 + outroT * 11;
  const windowIntroScale = 0.94 + 0.06 * guideEnter - outroT * 0.22;
  const windowOpacity =
    interpolate(frame, [SCENES.guided.from - 24, SCENES.guided.from], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }) *
    (1 - outroT * 0.91);

  const showHome = frame >= SCENES.guided.from - 24 && frame < SCENES.call.from + 12;
  const showCall = frame >= SCENES.call.from - 6 && frame < SCENES.telemetry.from + 14;
  const showWorkspace = frame >= SCENES.telemetry.from - 14 && frame < SCENES.debrief.from + 14;
  const showDebrief = frame >= SCENES.debrief.from - 10;

  const modeLabel =
    frame >= DEPLOY_GOOD_FRAME || frame >= SCENES.debrief.from
      ? "Sarvam AI Online"
      : frame >= SCENES.call.from
      ? "Live Incident"
      : "Sarvam AI Ready";

  const glowColor =
    frame >= DEPLOY_GOOD_FRAME
      ? "rgba(48, 209, 88, 0.10)"
      : frame >= SCENES.call.from
      ? "rgba(255, 69, 58, 0.09)"
      : "rgba(88, 155, 255, 0.08)";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.bg,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 75% 65% at 50% 44%, ${glowColor} 0%, rgba(9, 9, 11, 0) 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "radial-gradient(circle at center, black 35%, transparent 85%)",
        }}
      />

      {/* Gemini 3.8 Flash TTS Voiceover Segments */}
      {VO_CLIPS.map((v) => (
        <Sequence key={v.file} from={v.from} durationInFrames={v.duration}>
          <Audio src={staticFile(v.file)} volume={0.96} />
        </Sequence>
      ))}

      {/* Ducked Synced UI Sound Design */}
      {CLICKS.map((c) => (
        <Sequence key={`sfx-clk-${c.id}`} from={c.frame} durationInFrames={16}>
          <Audio src={staticFile("sfx/click.wav")} volume={0.34} />
        </Sequence>
      ))}
      {KEYSTROKE_FRAMES.map((kf, idx) => (
        <Sequence key={`sfx-key-${idx}-${kf}`} from={kf} durationInFrames={8}>
          <Audio src={staticFile("sfx/key.wav")} volume={0.14} />
        </Sequence>
      ))}
      {WHOOSH_FRAMES.map((wf, idx) => (
        <Sequence key={`sfx-whoosh-${idx}-${wf}`} from={wf} durationInFrames={22}>
          <Audio src={staticFile("sfx/whoosh.wav")} volume={0.20} />
        </Sequence>
      ))}
      {[952, 1868].map((af) => (
        <Sequence key={`sfx-alert-${af}`} from={af} durationInFrames={28}>
          <Audio src={staticFile("sfx/alert.wav")} volume={0.24} />
        </Sequence>
      ))}
      {[2508, 2972, 3610].map((sf) => (
        <Sequence key={`sfx-ok-${sf}`} from={sf} durationInFrames={36}>
          <Audio src={staticFile("sfx/success.wav")} volume={0.28} />
        </Sequence>
      ))}

      {/* Smart-Zoom & Pan Camera Stage */}
      {frame >= SCENES.guided.from - 24 && (
        <div
          style={{
            width: APP_W,
            height: APP_H,
            transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
            transformOrigin: "center center",
            perspective: 1400,
          }}
        >
          <div
            style={{
              position: "relative",
              width: APP_W,
              height: APP_H,
              borderRadius: 12,
              border: `1px solid ${COLORS.border}`,
              backgroundColor: COLORS.bg,
              overflow: "hidden",
              opacity: windowOpacity,
              boxShadow:
                "0 44px 110px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.04)",
              transform: `scale(${windowIntroScale}) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`,
            }}
          >
            <TopBar
              beaconColor={beaconColor}
              modeText={modeLabel}
              modeOk={frame < SCENES.call.from || frame >= DEPLOY_GOOD_FRAME}
              fonts={FONTS}
            />

            <div style={{ position: "relative", width: APP_W, height: APP_H - 54 }}>
              {showHome && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    opacity:
                      frame >= SCENES.call.from
                        ? interpolate(frame, [SCENES.call.from, SCENES.call.from + 10], [1, 0], {
                            extrapolateLeft: "clamp",
                            extrapolateRight: "clamp",
                          })
                        : 1,
                  }}
                >
                  <HomeScreen frame={frame} fonts={FONTS} />
                </div>
              )}

              {showCall && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 20,
                    opacity:
                      frame >= SCENES.telemetry.from - 6
                        ? interpolate(frame, [SCENES.telemetry.from - 6, SCENES.telemetry.from + 10], [1, 0], {
                            extrapolateLeft: "clamp",
                            extrapolateRight: "clamp",
                          })
                        : 1,
                  }}
                >
                  <CallModalScreen frame={frame} fps={fps} fonts={FONTS} />
                </div>
              )}

              {showWorkspace && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 10,
                    opacity:
                      frame >= SCENES.debrief.from - 4
                        ? interpolate(frame, [SCENES.debrief.from - 4, SCENES.debrief.from + 12], [1, 0], {
                            extrapolateLeft: "clamp",
                            extrapolateRight: "clamp",
                          })
                        : 1,
                  }}
                >
                  <WorkspaceScreen
                    frame={frame}
                    fps={fps}
                    focusBlurPx={focusBlurPx}
                    fonts={FONTS}
                  />
                </div>
              )}

              {showDebrief && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 30,
                    opacity: interpolate(frame, [SCENES.debrief.from - 10, SCENES.debrief.from + 8], [0, 1], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                    }),
                  }}
                >
                  <PostmortemScreen frame={frame} fps={fps} fonts={FONTS} />
                </div>
              )}
            </div>

            <CursorOverlay frame={frame} />
          </div>
        </div>
      )}

      {/* Act 1 Editorial Launch Sequence */}
      <EditorialIntro frame={frame} fps={fps} fonts={FONTS} />

      {/* Editorial Stage Callout Badges (Steps 01-07) */}
      <StageCallout frame={frame} fps={fps} fonts={FONTS} />

      {/* Final Act 3 Outro Lockup */}
      {frame >= SCENES.outro.from && (
        <OutroLogoOverlay frame={frame} fps={fps} fonts={FONTS} />
      )}
    </AbsoluteFill>
  );
};
