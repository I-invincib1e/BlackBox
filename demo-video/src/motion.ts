import { Easing, interpolate, spring } from "remotion";
import {
  APP_H,
  APP_W,
  CLICKS,
  CURSOR_PATH,
  FOCUS_BLUR_RANGE,
  HEIGHT,
  WIDTH,
  ZOOM_KEYFRAMES,
} from "./timeline";

export function springSnappy(frame: number, fps: number, durationInFrames = 18) {
  return spring({
    frame,
    fps,
    config: { damping: 200, stiffness: 310, mass: 0.8 },
    durationInFrames,
  });
}

export function springNoBounce(frame: number, fps: number, durationInFrames = 20) {
  return spring({
    frame,
    fps,
    config: { damping: 200, stiffness: 260, mass: 0.85 },
    durationInFrames,
  });
}

export function getCursorState(frame: number) {
  const first = CURSOR_PATH[0];
  if (frame < first.frame) {
    return { x: first.x, y: first.y, visible: false, opacity: 0, scale: 1 };
  }
  const last = CURSOR_PATH[CURSOR_PATH.length - 1];
  let x = last.x;
  let y = last.y;
  for (let i = 0; i < CURSOR_PATH.length - 1; i++) {
    const a = CURSOR_PATH[i];
    const b = CURSOR_PATH[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const t = Easing.inOut(Easing.cubic)((frame - a.frame) / span);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 + (b.curveY ?? 0);
      const u = 1 - t;
      x = u * u * a.x + 2 * u * t * mx + t * t * b.x;
      y = u * u * a.y + 2 * u * t * my + t * t * b.y;
      break;
    }
  }

  let scale = 1;
  for (const c of CLICKS) {
    if (frame >= c.frame - 2 && frame <= c.frame + 10) {
      scale = interpolate(
        frame,
        [c.frame - 2, c.frame + 2, c.frame + 10],
        [1, 0.88, 1],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
      );
      break;
    }
  }

  const fadeIn = interpolate(frame, [first.frame, first.frame + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(frame, [3246, 3260], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return { x, y, visible: frame >= first.frame && frame <= 3262, opacity: Math.min(fadeIn, fadeOut), scale };
}

export function getActiveRipples(frame: number) {
  const rippleDuration = 24; // 0.4s @ 60fps
  return CLICKS.filter((c) => frame >= c.frame && frame <= c.frame + rippleDuration).map((c) => {
    const p = (frame - c.frame) / rippleDuration;
    return {
      id: c.id,
      x: c.x,
      y: c.y,
      progress: Easing.out(Easing.quad)(p),
      opacity: interpolate(p, [0, 0.2, 1], [0.85, 0.6, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    };
  });
}

export function getCameraTransform(frame: number, fps: number) {
  let zoom = ZOOM_KEYFRAMES[0].zoom;
  let tx = ZOOM_KEYFRAMES[0].tx;
  let ty = ZOOM_KEYFRAMES[0].ty;

  for (let i = 1; i < ZOOM_KEYFRAMES.length; i++) {
    const prev = ZOOM_KEYFRAMES[i - 1];
    const curr = ZOOM_KEYFRAMES[i];
    if (frame >= curr.from) {
      const t = springSnappy(frame - curr.from, fps, 22);
      zoom = zoom + (curr.zoom - prev.zoom) * t;
      tx = tx + (curr.tx - prev.tx) * t;
      ty = ty + (curr.ty - prev.ty) * t;
    }
  }

  const cursor = getCursorState(Math.max(0, frame - 5));
  const followWeight = interpolate(zoom, [1.0, 1.45], [0, 0.14], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const targetX = tx + (cursor.x - tx) * followWeight;
  const targetY = ty + (cursor.y - ty) * followWeight;

  const dx = targetX - APP_W / 2;
  const dy = targetY - APP_H / 2;
  const zoomFactor = interpolate(zoom, [1.0, 1.25], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const rawPanX = -zoom * dx * zoomFactor;
  const rawPanY = -zoom * dy * zoomFactor;

  const maxPanX = Math.max(0, (APP_W * zoom - WIDTH) / 2);
  const maxPanY = Math.max(0, (APP_H * zoom - HEIGHT) / 2);

  const panX = Math.max(-maxPanX, Math.min(maxPanX, rawPanX));
  const panY = Math.max(-maxPanY, Math.min(maxPanY, rawPanY));

  return { zoom, panX, panY };
}

export function getTypedText(frame: number, spec: { text: string; startFrame: number; endFrame: number }) {
  if (frame < spec.startFrame) return "";
  if (frame >= spec.endFrame) return spec.text;
  const count = Math.floor(
    interpolate(frame, [spec.startFrame, spec.endFrame], [0, spec.text.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  return spec.text.slice(0, count);
}

export function getFocusBlurPx(frame: number) {
  if (frame < FOCUS_BLUR_RANGE.from || frame > FOCUS_BLUR_RANGE.to) return 0;
  return interpolate(
    frame,
    [FOCUS_BLUR_RANGE.from, FOCUS_BLUR_RANGE.from + 12, FOCUS_BLUR_RANGE.to - 12, FOCUS_BLUR_RANGE.to],
    [0, FOCUS_BLUR_RANGE.maxBlurPx, FOCUS_BLUR_RANGE.maxBlurPx, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
}
