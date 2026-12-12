// Timeline of "Cây Cầu Phần Mềm" (Công nghệ Phần mềm intro short), timed precisely to /home/antigravity/se-intro-short/voice/words.json.
// 13 shots, 1785 frames (59.50 s @ 30 fps). Continuous slow push-ins (no static hold >= 4 f), symmetric smootherstep glides (18-40 f),
// hard cuts on big reframes, 7-frame flip kicks on impacts, 4-4.6 deg rolls, DOF on ~40% of screen time, FOREGROUND props on ~35%.
export const FPS = 30;
export const TOTAL = 1785;
export const D0 = 6.0; // plaza / bank top height (m)
export const HALF = 27; // bridge piers at z = +-27, span 54 m
export const FILES = [-1.65, -0.55, 0.55, 1.65];
export const ROW_GAP = 1.3;
export const COUNT = 0;
export const PARK: V3 = [70, D0, -75];
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

// ---------------- cue timestamps (seconds, 0-3 frames before words.json onset) ----------------
export const BLAST_T = 55 / FPS; // f55 (2 frames before "nổ tung" @ f57)
export const CRATE_T: [number, number, number] = [463 / FPS, 488 / FPS, 512 / FPS]; // "giỏ hàng", "thanh toán", "trò chuyện"
export const WRENCH_T = 713 / FPS; // f713 (2 frames before "hỏng" @ f715)
export const BUGS_T = 772 / FPS; // f772 (2 frames before "sinh sôi" @ f774)
export const PRESS_T = 860 / FPS; // f860 (1 frame before "bấm" @ f861)
export const SNAP = 30.3; // f909 (2 frames before "sụp đổ" @ f911)
export const DROP0 = 30.3;
export const DROP1 = 30.95;
export const PILLAR_T: [number, number, number, number, number] = [
  1278 / FPS, 1310 / FPS, 1361 / FPS, 1375 / FPS, 1416 / FPS,
];
export const LAUNCH_T = 1633 / FPS; // f1633 ("chạy êm" @ f1639)

export const front = (tau: number) => 26 - 1.6 * (tau - 4.4);
export const marchPhase = (tau: number) => ((tau % 1) + 1) % 1;
export const shapeZ = (z: number) => (Math.abs(z) < HALF ? Math.cos((Math.PI * z) / (2 * HALF)) : 0);
export const dropW = (z: number) => smooth((20 - z) / 26);
export const dropU = (tau: number) => (tau < DROP0 ? 0 : Math.min(1, ((tau - DROP0) / (DROP1 - DROP0)) ** 2));
export const DROP_H = 5.4;

export type BridgeState = { bounce: number; drop: number; snap: number; collapsed: boolean };
export const deckY = (z: number, b: BridgeState) => D0 + b.bounce * shapeZ(z) - b.drop * DROP_H * dropW(z);

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type Crowd = "hook" | "desk" | "starter" | "creep" | "team" | "bugs" | "snap" | "laptop" | "projector" | "golden_wide" | "pillars" | "consequence" | "callback";
export type ShotDef = { id: number; a: number; b: number; light: Light; crowd: Crowd; tau: (t: number) => number; sunAz?: number; sunEl?: number };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 167, light: "day", crowd: "hook", tau: (t) => t, sunAz: 62, sunEl: 46 },
  { id: 2, a: 167, b: 273, light: "day", crowd: "desk", tau: (t) => t, sunAz: 65, sunEl: 48 },
  { id: 3, a: 273, b: 354, light: "day", crowd: "starter", tau: (t) => t, sunAz: 65, sunEl: 48 },
  { id: 4, a: 354, b: 538, light: "day", crowd: "creep", tau: (t) => t },
  { id: 5, a: 538, b: 677, light: "day", crowd: "team", tau: (t) => t },
  { id: 6, a: 677, b: 804, light: "day", crowd: "bugs", tau: (t) => t },
  { id: 7, a: 804, b: 937, light: "day", crowd: "snap", tau: (t) => t, sunAz: 60, sunEl: 48 },
  { id: 8, a: 937, b: 1026, light: "day", crowd: "laptop", tau: (t) => t, sunAz: 55, sunEl: 48 },
  { id: 9, a: 1026, b: 1115, light: "day", crowd: "projector", tau: (t) => t, sunAz: 60, sunEl: 48 },
  { id: 10, a: 1115, b: 1221, light: "golden", crowd: "golden_wide", tau: (t) => t, sunAz: -24, sunEl: 9 },
  { id: 11, a: 1221, b: 1434, light: "golden", crowd: "pillars", tau: (t) => t, sunAz: -20, sunEl: 10 },
  { id: 12, a: 1434, b: 1601, light: "day", crowd: "consequence", tau: (t) => t, sunAz: 72, sunEl: 48 },
  { id: 13, a: 1601, b: TOTAL, light: "day", crowd: "callback", tau: (t) => t, sunAz: 60, sunEl: 48 },
];

export const XFADE: Record<number, number> = { 10: 8, 12: 8 };
export const FLASH_AT = 167;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

export const bridgeState = (id: number, t: number): BridgeState => {
  if (id === 8 || id === 9) return { bounce: 0, drop: 1, snap: 1, collapsed: true };
  if (id === 7) {
    const pre = t < SNAP ? 0.14 * Math.sin(t * 11) : 0;
    const u = t < SNAP ? 0 : smooth((t - SNAP) / 0.65);
    return { bounce: pre, drop: u, snap: clamp01((t - SNAP) / 0.5), collapsed: t >= DROP1 };
  }
  if (id === 6) return { bounce: 0.08 * Math.sin(t * 9), drop: 0, snap: 0, collapsed: false };
  if (id === 10) return { bounce: 0.03 * Math.sin(t * 2), drop: 0, snap: 0, collapsed: false };
  return { bounce: 0, drop: 0, snap: 0, collapsed: false };
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3,
  look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k,
  roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
const T = (f: number) => f / FPS;
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });

export const ANCHOR: V3 = [-2.7, D0 + 0.62, -37];
export const snapEnd = (snap: number): V3 => {
  const u = easeOut(snap);
  return [ANCHOR[0] - 0.6 * u, ANCHOR[1] + 5.5 * u - 2.0 * u * u, ANCHOR[2] + 4.5 * u];
};

// ---- shot framings ----
// S1 (Hook): Zone A Launchpad (-220, D0, -220), rocket + gantry + panicked engineer
const S1a = (f: number) => dolly([-209.8, D0 + 1.8, -235.6], [-219.5, D0 + 4.4, -220.0], pushK(f, 0, 0.0032), { fov: 48, roll: 0.03 });
const S1b = (f: number) => dolly([-211.0, D0 + 2.0, -233.6], [-219.5, D0 + 4.8, -220.0], pushK(f, 44, 0.0035, 0.006, 25), { fov: 46, roll: 0.07 });

// S2 (Setting 1): Dev Desk (-8, D0, -36), Nam typing happily, starter bridge behind
const S2a = (f: number) => dolly([-10.2, D0 + 1.55, -39.6], [-7.7, D0 + 1.32, -35.2], pushK(f, 167, 0.0025), { fov: 41 });

// S3 (Setting 2): Glide closer to Nam leaning back proud + starter tower behind desk
const S3a = (f: number) => dolly([-10.0, D0 + 1.52, -38.8], [-5.2, D0 + 1.45, -29.8], pushK(f, 264, 0.0025, 0.0045, 30), { fov: 40 });

// S4 (Action 1): Feature crates drop onto z ~ -15.7; Nam on starter deck at (-1.5, D0, -21.2)
const S4a = (f: number) => dolly([-3.2, D0 + 1.65, -25.6], [-0.8, D0 + 1.55, -18.2], pushK(f, 354, 0.0022), { fov: 40 });
const S4b = (f: number) => dolly([-3.8, D0 + 1.65, -26.0], [-0.4, D0 + 2.1, -16.6], pushK(f, 452, 0.0015), { fov: 50, roll: 0.073 });

// S5 (Action 2): Wide-MS tracking glide between bridge piers (x=-1.8..+1.8) across 3 teammates + Nam + chaotic bridge
const S5a = (f: number) => dolly([-1.8, D0 + 2.45, -33.0], [0, D0 + 2.0, -19.0], pushK(f, 538, 0.002), { fov: 46 });
const S5b = (f: number) => dolly([1.8, D0 + 2.55, -32.6], [0, D0 + 2.0, -18.5], pushK(f, 585, 0.0024), { fov: 46, roll: -0.05 });

// S6 (Action 3): MS from bridge approach (z=-32.4) keeping Nam + wrench + dazed teammate + bugs clearly visible
const S6a = (f: number) => dolly([0.9, D0 + 2.15, -32.4], [0.0, D0 + 1.85, -20.5], pushK(f, 677, 0.002), { fov: 46, roll: -0.075 });

// S7 (Snap): Low-angle MS framing Zone C podium (10, D0, -35) + Nam + Lecturer + full collapsing tower behind
const S7a = (f: number) => dolly([12.8, D0 + 1.9, -41.8], [6.2, D0 + 2.4, -26.0], pushK(f, 804, 0.0025), { fov: 48 });
const S7b = (f: number) => dolly([12.8, D0 + 2.0, -41.8], [5.8, D0 + 2.2, -25.5], pushK(f, 905, 0.003), { fov: 48, roll: 0.078 });

// S8 (Deadpan 1): Tight CU on Nam beside/above smoking laptop at podium
const S8a = (f: number) => dolly([9.85, D0 + 1.75, -37.2], [9.82, D0 + 1.52, -34.4], pushK(f, 937, 0.0022), { fov: 35 });

// S9 (Deadpan 2): Smootherstep pull-back revealing full giant red-error projector + lecturer + Nam + single clean spectator row
const S9a = (f: number) => dolly([12.2, D0 + 2.75, -51.5], [14.4, D0 + 3.1, -33.5], pushK(f, 1026, 0.0022), { fov: 54, roll: -0.065 });

// S10 (Explanation 1): Golden sunset wide hero establishing shot (Lecturer + Nam full body with margins + Blueprint Bridge)
const S10a = (f: number) => dolly([12.4, D0 + 2.2, -39.2], [0.0, D0 + 2.4, -8.0], pushK(f, 1115, 0.002), { fov: 46 });
const S10b = (f: number) => dolly([12.3, D0 + 2.0, -40.2], [0.2, D0 + 1.95, -8.0], pushK(f, 1135, 0.0012), { fov: 46 });

// S11 (Explanation 2): Smooth tracking glide along golden deck past the 5 SE pillars
const pillarZAt = (f: number) => {
  if (f < 1278) return -26.5 + 3.0 * glide((f - 1221) / 57);
  if (f < 1361) return -23.5 + 16.0 * ((f - 1278) / 83);
  return -7.5 + 18.0 * smooth((f - 1361) / 73);
};
const S11a = (f: number): Shot => {
  const zc = pillarZAt(f);
  return { pos: [1.65, D0 + 1.95, zc], look: [-0.2, D0 + 2.05, zc + 8.5], fov: 42, roll: 0 };
};

// S12 (Consequence): Elevated balcony overlooking operational bridge + all 4 teammates + stream of users
const S12a = (f: number) => dolly([-21.0, D0 + 3.8, -38.8], [-6.3, D0 + 2.5, -18.0], pushK(f, 1434, 0.002), { fov: 46 });
const S12b = (f: number) => dolly([-21.8, D0 + 4.0, -39.5], [-6.3, D0 + 2.5, -18.0], pushK(f, 1450, 0.0022), { fov: 46 });

// S13 (Callback Twist): Nam presses green button, Lecturer thumbs-up, mini rocket launches smoothly, then tilts down to celebrating team
const S13a = (f: number) => dolly([10.8, D0 + 2.0, -42.2], [9.5, D0 + 2.0, -34.5], pushK(f, 1601, 0.0022), { fov: 46 });
const S13b = (f: number) => dolly([10.0, D0 + 1.95, -41.4], [9.5, D0 + 2.3, -34.5], pushK(f, 1626, 0.003), { fov: 46 });
const S13c = (f: number) => dolly([9.8, D0 + 2.0, -43.2], [9.6, D0 + 4.4, -34.5], pushK(f, 1645, 0.0032), { fov: 50 });
const S13d = (f: number) => dolly([9.8, D0 + 2.05, -42.5], [9.7, D0 + 2.25, -34.0], pushK(f, 1690, 0.0022), { fov: 48 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 44, dur: 22, s: S1b },
  ],
  2: [{ f: 167, s: S2a }],
  3: [{ f: 264, dur: 22, s: S3a }],
  4: [
    { f: 354, s: S4a },
    { f: 452, dur: 26, s: S4b },
  ],
  5: [
    { f: 538, s: S5a },
    { f: 585, dur: 30, s: S5b },
  ],
  6: [{ f: 677, s: S6a }],
  7: [
    { f: 804, s: S7a },
    { f: 905, dur: 18, s: S7b },
  ],
  8: [{ f: 937, s: S8a }],
  9: [{ f: 1020, dur: 22, s: S9a }],
  10: [
    { f: 1110, s: S10a },
    { f: 1135, dur: 32, s: S10b },
  ],
  11: [{ f: 1221, s: S11a }],
  12: [
    { f: 1430, s: S12a },
    { f: 1450, dur: 28, s: S12b },
  ],
  13: [
    { f: 1601, s: S13a },
    { f: 1626, dur: 20, s: S13b },
    { f: 1645, dur: 45, s: S13c },
    { f: 1690, dur: 34, s: S13d },
  ],
};

// Impact flip-kicks (7 frames decaying, flipping sign every frame)
const KICKS: [number, number][] = [
  [1.833, 1.4],   // f55 rocket blast
  [15.433, 0.5],  // f463 crate 1
  [16.267, 0.55], // f488 crate 2
  [17.067, 0.65], // f512 crate 3
  [23.767, 0.9],  // f713 wrench hit
  [SNAP, 1.6],    // f909 tower collapse
];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};

export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

export const keyEnd = (id: number, f: number) => {
  let e = 0;
  for (const k of CAMS[id]) if (f >= k.f) e = k.f + (k.cut ? 0 : k.dur ?? 24);
  return Math.max(f, e);
};

// ---------------- depth of field + foreground framing ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 7, focus: () => [-220, D0 + 4.8, -220] },
  { f: 167, cInf: 10, focus: () => [-8.05, D0 + 1.55, -35.25] },
  { f: 273, dur: 18, cInf: 12, focus: () => [-8.05, D0 + 1.55, -35.25] },
  { f: 354, cInf: 0 },
  { f: 538, cInf: 0 },
  { f: 677, cInf: 8, focus: () => [-0.5, D0 + 1.55, -25.4] },
  { f: 804, cInf: 0 },
  { f: 937, cInf: 14, focus: () => [9.95, D0 + 1.65, -34.25] },
  { f: 1026, dur: 16, cInf: 0 },
  { f: 1115, cInf: 0 },
  { f: 1221, cInf: 3.0, focus: (f) => [0, D0 + 1.65, pillarZAt(f) + 3.4] },
  { f: 1434, cInf: 0 },
  { f: 1601, cInf: 10, focus: () => [9.5, D0 + 1.6, -34.2] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [
  // Shot 7 (Demo snap): orange hazard cone on cobble plaza corner > 4.0 m from lens
  { a: 804, b: 937, kit: "hazard_cone", pos: [11.6, D0, -37.8], s: 1.05, yaw: 0.3 },
  // Shot 10 (Golden bridge): stone bollard bottom-right > 4.0 m from lens
  { a: 1115, b: 1221, kit: "bollard_stone", pos: [6.4, D0, -33.8], s: 1.05, yaw: 0.1 },
];
