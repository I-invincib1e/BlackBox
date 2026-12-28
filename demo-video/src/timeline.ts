export const FPS = 60;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const DURATION_FRAMES = 3840; // 64.0s @ 60fps aligned to Gemini 3.8 Flash TTS

export const APP_W = 1440;
export const APP_H = 820;

export const COLORS = {
  bg: "#09090B",
  panel: "#141416",
  panel2: "#1A1A1D",
  border: "#27272A",
  ink: "#FAFAFA",
  muted: "#A1A1AA",
  red: "#FF453A",
  amber: "#FFB224",
  green: "#30D158",
  blue: "#589BFF",
  termBg: "#060608",
} as const;

export const SCENES = {
  introTypo: { from: 0, end: 185 },
  introHero: { from: 185, end: 580 },
  guided: { from: 580, end: 945 },
  call: { from: 945, end: 1340 },
  telemetry: { from: 1340, end: 1765 },
  consequence: { from: 1765, end: 2320 },
  recover: { from: 2320, end: 2790 },
  checkin: { from: 2790, end: 3260 },
  debrief: { from: 3260, end: 3585 },
  outro: { from: 3585, end: 3840 },
} as const;

export const VO_CLIPS = [
  { file: "vo/vo_01_intro.wav", from: 12, duration: 554 },
  { file: "vo/vo_02_guided.wav", from: 590, duration: 350 },
  { file: "vo/vo_03_call.wav", from: 955, duration: 376 },
  { file: "vo/vo_04_telemetry.wav", from: 1352, duration: 390 },
  { file: "vo/vo_05_consequence.wav", from: 1775, duration: 518 },
  { file: "vo/vo_06_fix.wav", from: 2330, duration: 438 },
  { file: "vo/vo_07_checkin.wav", from: 2800, duration: 442 },
  { file: "vo/vo_08_end.wav", from: 3272, duration: 522 },
] as const;

export const TARGETS = {
  guidedBtn: { x: 336, y: 363 },
  acceptCallBtn: { x: 824, y: 554 },
  logsTab: { x: 48, y: 184 },
  codeTab: { x: 206, y: 184 },
  fixOptWrong100: { x: 735, y: 440 },
  deployFixBtn: { x: 658, y: 613 },
  shellTab: { x: 662, y: 184 },
  cmdInput: { x: 660, y: 548 },
  cmdRunBtn: { x: 941, y: 548 },
  shellOutputFocus: { x: 735, y: 345 },
  fixTab: { x: 546, y: 184 },
  fixOptRightTry: { x: 735, y: 328 },
  reasonInput: { x: 735, y: 541 },
  checkinBtn: { x: 1309, y: 649 },
  sendUpdateBtn: { x: 1372, y: 697 },
  bridgeFocus: { x: 1220, y: 470 },
} as const;

export interface CursorWaypoint {
  frame: number;
  x: number;
  y: number;
  curveY?: number;
}

export interface ClickEvent {
  id: string;
  frame: number;
  x: number;
  y: number;
}

export interface ZoomSegment {
  from: number;
  zoom: number;
  tx: number;
  ty: number;
}

export interface StageCalloutCue {
  from: number;
  to: number;
  step: string;
  title: string;
  sub: string;
  corner: "top-right" | "bottom-left" | "bottom-right" | "top-left" | "bottom-center";
  accent: string;
}

export const CLICKS: readonly ClickEvent[] = [
  { id: "guided", frame: 626, ...TARGETS.guidedBtn },
  { id: "accept", frame: 1158, ...TARGETS.acceptCallBtn },
  { id: "logs", frame: 1380, ...TARGETS.logsTab },
  { id: "code", frame: 1546, ...TARGETS.codeTab },
  { id: "opt100", frame: 1814, ...TARGETS.fixOptWrong100 },
  { id: "deployBad", frame: 1864, ...TARGETS.deployFixBtn },
  { id: "shellTab", frame: 1998, ...TARGETS.shellTab },
  { id: "runTop", frame: 2078, ...TARGETS.cmdRunBtn },
  { id: "fixTab", frame: 2354, ...TARGETS.fixTab },
  { id: "optRight", frame: 2390, ...TARGETS.fixOptRightTry },
  { id: "deployGood", frame: 2504, ...TARGETS.deployFixBtn },
  { id: "checkin", frame: 2828, ...TARGETS.checkinBtn },
  { id: "sendCheckin", frame: 2968, ...TARGETS.sendUpdateBtn },
];

// Crisp, fast 0.25-0.35s hops with clean pre-click settles and post-click holds
export const CURSOR_PATH: readonly CursorWaypoint[] = [
  { frame: 598, x: 760, y: 540 },
  { frame: 618, ...TARGETS.guidedBtn, curveY: -42 },
  { frame: 700, ...TARGETS.guidedBtn },
  { frame: 944, ...TARGETS.guidedBtn },
  { frame: 1134, x: 640, y: 455 },
  { frame: 1152, ...TARGETS.acceptCallBtn, curveY: -26 },
  { frame: 1210, ...TARGETS.acceptCallBtn },
  { frame: 1340, x: 320, y: 300 },
  { frame: 1372, ...TARGETS.logsTab, curveY: -36 },
  { frame: 1410, ...TARGETS.logsTab },
  { frame: 1520, ...TARGETS.logsTab },
  { frame: 1540, ...TARGETS.codeTab, curveY: 18 },
  { frame: 1640, ...TARGETS.codeTab },
  { frame: 1790, x: 460, y: 410 },
  { frame: 1808, ...TARGETS.fixOptWrong100, curveY: -24 },
  { frame: 1842, ...TARGETS.fixOptWrong100 },
  { frame: 1858, ...TARGETS.deployFixBtn, curveY: 16 },
  { frame: 1974, ...TARGETS.deployFixBtn },
  { frame: 1992, ...TARGETS.shellTab, curveY: -50 },
  { frame: 2006, ...TARGETS.shellTab },
  { frame: 2022, ...TARGETS.cmdInput, curveY: 28 },
  { frame: 2058, ...TARGETS.cmdInput },
  { frame: 2072, ...TARGETS.cmdRunBtn, curveY: -14 },
  { frame: 2332, ...TARGETS.cmdRunBtn },
  { frame: 2348, ...TARGETS.fixTab, curveY: -42 },
  { frame: 2366, ...TARGETS.fixTab },
  { frame: 2384, ...TARGETS.fixOptRightTry, curveY: 16 },
  { frame: 2402, ...TARGETS.reasonInput, curveY: 14 },
  { frame: 2476, ...TARGETS.reasonInput },
  { frame: 2496, ...TARGETS.deployFixBtn, curveY: 10 },
  { frame: 2798, ...TARGETS.deployFixBtn },
  { frame: 2820, ...TARGETS.checkinBtn, curveY: -26 },
  { frame: 2890, ...TARGETS.checkinBtn },
  { frame: 2948, ...TARGETS.checkinBtn },
  { frame: 2962, ...TARGETS.sendUpdateBtn, curveY: 12 },
  { frame: 3258, ...TARGETS.sendUpdateBtn },
];

export const ZOOM_KEYFRAMES: readonly ZoomSegment[] = [
  { from: 0, zoom: 1.0, tx: 720, ty: 410 },
  { from: 575, zoom: 1.04, tx: 720, ty: 410 },
  { from: 610, zoom: 1.54, tx: TARGETS.guidedBtn.x + 60, ty: TARGETS.guidedBtn.y - 10 },
  { from: 810, zoom: 1.08, tx: 720, ty: 410 },
  { from: 945, zoom: 1.56, tx: 720, ty: 430 },
  { from: 1338, zoom: 1.54, tx: 225, ty: 285 },
  { from: 1528, zoom: 1.66, tx: 235, ty: 385 },
  { from: 1765, zoom: 1.52, tx: 735, ty: 495 },
  { from: 1978, zoom: 1.56, tx: 735, ty: 415 },
  { from: 2076, zoom: 1.82, tx: TARGETS.shellOutputFocus.x, ty: TARGETS.shellOutputFocus.y },
  { from: 2320, zoom: 1.52, tx: 730, ty: 475 },
  { from: 2786, zoom: 1.58, tx: TARGETS.bridgeFocus.x, ty: TARGETS.bridgeFocus.y },
  { from: 3256, zoom: 1.08, tx: 720, ty: 410 },
  { from: 3580, zoom: 1.0, tx: 720, ty: 410 },
];

export const FOCUS_BLUR_RANGE = {
  from: 2086,
  to: 2310,
  maxBlurPx: 5.5,
} as const;

export const TYPING = {
  shellCmd: {
    text: "top -b -n 1",
    startFrame: 2028,
    endFrame: 2056,
  },
  reasonText: {
    text: "Empty carts return early before pool.put(conn), leaking connections until pool exhaustion.",
    startFrame: 2418,
    endFrame: 2478,
  },
  checkinText: {
    text: "Mitigated via try/finally; watching 10% canary DB pool saturation & /checkout 5xx.",
    startFrame: 2894,
    endFrame: 2946,
  },
} as const;

export const STAGE_CALLOUTS: readonly StageCalloutCue[] = [
  {
    from: 590,
    to: 935,
    step: "01 · SAFE DRILL",
    title: "Guided SEV-1 Simulation",
    sub: "Rehearse live failures safely outside production.",
    corner: "bottom-right",
    accent: COLORS.blue,
  },
  {
    from: 955,
    to: 1325,
    step: "02 · PAGER ALERT",
    title: "Live Teammate Handoff",
    sub: "Incoming voice alert sets customer symptoms & urgency.",
    corner: "top-left",
    accent: COLORS.red,
  },
  {
    from: 1350,
    to: 1750,
    step: "03 · ROOT-CAUSE TRACE",
    title: "Logs & Code Correlation",
    sub: "Match Checkout TimeoutError directly to skipped pool.put().",
    corner: "bottom-right",
    accent: COLORS.amber,
  },
  {
    from: 1775,
    to: 2305,
    step: "04 · REAL CONSEQUENCES",
    title: "100/100 Pool Exhaustion",
    sub: "Band-aid scaling cascades into 94% Postgres CPU in CLI top.",
    corner: "bottom-left",
    accent: COLORS.red,
  },
  {
    from: 2330,
    to: 2770,
    step: "05 · CAUSAL RECOVERY",
    title: "Sarvam Reasoning Judge",
    sub: "Health turns emerald only when causal understanding passes.",
    corner: "bottom-left",
    accent: COLORS.green,
  },
  {
    from: 2800,
    to: 3245,
    step: "06 · ON-CALL CHECK-IN",
    title: "5-Axis Communication Check",
    sub: "Defend canary metrics & rollback signals by voice or text.",
    corner: "bottom-left",
    accent: COLORS.blue,
  },
  {
    from: 3272,
    to: 3568,
    step: "07 · HONEST SCORING",
    title: "Three Independent Axes",
    sub: "Resolution, Reasoning, and Interview Readiness scored fairly.",
    corner: "bottom-center",
    accent: COLORS.green,
  },
];

export const SCENARIO_DATA = {
  severity: "SEV-1",
  service: "checkout-api",
  title: "Checkout is failing",
  caller: "Ishita",
  callerRole: "On-Call Engineer · checkout-api",
  callPreview: "Hey, checkout is throwing errors for every customer. I need you on this now.",
  logs: [
    "11:58:04 INFO  deploy v42 finished (commit 8f31c2a)",
    "12:01:11 ERROR /checkout TimeoutError: no free DB connection (pool 10/10)",
    "12:01:13 ERROR /checkout TimeoutError: no free DB connection (pool 10/10)",
    "12:01:19 WARN  healthcheck /ready slow (2140ms)",
  ],
  code: [
    "def checkout(cart):",
    "    conn = pool.get()",
    "    total = price(conn, cart)",
    "    if total == 0:",
    "        return 'empty'",
    "    save(conn, cart, total)",
    "    pool.put(conn)",
  ],
  fixes: [
    "Restart checkout API containers on failure",
    "Return DB connection in try/finally block",
    "Double checkout API vCPU allocation 2 to 4",
    "Expand DB pool max connections from 10 to 100",
  ],
  shellBefore: [
    "$ top -b -n 1",
    "PID   SERVICE        CPU   DB_POOL         HEALTH  ERR",
    "4012  checkout-api   26%   100/100 (EXH)   33%     95%",
    "1048  postgres-pri   94%   slots=100/100   DEGRADED",
    "",
    "12:04:20 WARN  pool max_size bumped 10 -> 100",
    "12:04:31 ERROR PostgresFATAL: slots reserved (100/100)",
  ],
} as const;

export const KEYSTROKE_FRAMES: readonly number[] = [
  ...Array.from({ length: 6 }, (_, i) => TYPING.shellCmd.startFrame + i * 4),
  ...Array.from({ length: 12 }, (_, i) => TYPING.reasonText.startFrame + i * 4),
  ...Array.from({ length: 10 }, (_, i) => TYPING.checkinText.startFrame + i * 4),
];

export const WHOOSH_FRAMES: readonly number[] = [184, 578, 942, 1336, 1762, 2318, 2788, 3258, 3582];
