// Timeline of "Nỗi Khổ Dân UA Check Camp Mỗi Ngày" (UACampShort), timed precisely to videos/UACampShort/voice/words.json.
// 5 shots, 841 frames (28.033 s @ 30 fps). Every hold creeps (pushK), symmetric smootherstep glides,
// hard cuts between bedroom / UA desk / plaza / meeting room, 7-frame flip kicks landing 0-3 frames before cue words.
export const FPS = 30;
export const TOTAL = 841;
export const D0 = 6.0;    // ground / floor height (m)
export const BX = -80.0;  // isolated bedroom X center (away from campus plaza at x = 0)
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
export const glide = (u: number) => {
  const x = clamp01(u);
  return x * x * x * (x * (6 * x - 15) + 10);
};

// ---------------- bridge geometry helpers (kept for build.ts compatibility) ----------------
export const HALF = 27;
export const shapeZ = (z: number) => (Math.abs(z) < HALF ? Math.cos((Math.PI * z) / (2 * HALF)) : 0);
export const dropW = (z: number) => smooth((20 - z) / 26);
export const DROP_H = 5.4;
export type BridgeState = { bounce: number; drop: number; snap: number; collapsed: boolean };
export const deckY = (z: number, b: BridgeState) => D0 + b.bounce * shapeZ(z) - b.drop * DROP_H * dropW(z);

// ---------------- cue timestamps (seconds, 0-3 frames before words.json onset) ----------------
export const CHECK_T = 63 / FPS;       // f63 (2f before "UA" @ 2.161s / f65)
export const MONEY_FLY_T = 124 / FPS;  // f124 (2f before "tiền" @ 4.194s / f126)
export const SCALE_T = 220 / FPS;      // f220 (1f before "tăng ngân sách" @ 7.378s / f221)
export const CRASH_T = 300 / FPS;      // f300 (2f before "cả bảng đỏ lòm" @ 10.061s / f302)
export const ALARM2_T = 332 / FPS;     // f332 (2f before "chuông réo" @ 11.124s / f334)
export const CRATE_DROP_T = 413 / FPS; // f413 (2f before "chết yểu" @ 13.849s / f415)
export const STARS_T = 468 / FPS;      // f468 (2f before "đầu óc" @ 15.672s / f470)
export const BUGS_T = 502 / FPS;       // f502 (3f before "đàn bọ" @ 16.828s / f505)
export const SNAP_T = 599 / FPS;       // f599 (2f before "Xui" @ 20.041s / f601)
export const TWIST_T = 766 / FPS;      // f766 (2f before "Hai giờ sáng" @ 25.594s / f768)
export const BLINK_TAIL_F = 822;       // f822..825 deadpan blink on trailing beat

// Analog clock hour: 6:00 AM in Shot 1, 2:00 AM in Shot 5
export const clockHourAt = (id: number, t: number): number => {
  if (id === 1) return 6.0 + (t % 1) * 0.002;
  if (id === 5) return 2.0 + (t % 1) * 0.002;
  return 10.0 + (t % 1) * 0.01;
};

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type BeatMode = "morning_check" | "scale_crash" | "plaza_chaos" | "meeting_snap" | "night_twist";
export type ShotDef = {
  id: number;
  a: number;
  b: number;
  light: Light;
  mode: BeatMode;
  tau: (t: number) => number;
  sunAz?: number;
  sunEl?: number;
};
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 161, light: "golden", mode: "morning_check", tau: (t) => t, sunAz: 16, sunEl: 11 },
  { id: 2, a: 161, b: 372, light: "day", mode: "scale_crash", tau: (t) => t, sunAz: 62, sunEl: 46 },
  { id: 3, a: 372, b: 527, light: "day", mode: "plaza_chaos", tau: (t) => t, sunAz: 68, sunEl: 48 },
  { id: 4, a: 527, b: 693, light: "day", mode: "meeting_snap", tau: (t) => t, sunAz: 64, sunEl: 48 },
  { id: 5, a: 693, b: TOTAL, light: "night", mode: "night_twist", tau: (t) => t, sunAz: 22, sunEl: 20 },
];

export const XFADE: Record<number, number> = {};
export const FLASH_AT = -99;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) {
      return [
        { id: s.id - 1, alpha: 1 },
        { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) },
      ];
    }
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };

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
  if (punch > rate) {
    for (let i = 0; i < Math.min(x, n); i++) {
      s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
    }
  }
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot => ({
  pos: [
    look[0] + (pos[0] - look[0]) * k,
    look[1] + (pos[1] - look[1]) * k,
    look[2] + (pos[2] - look[2]) * k,
  ],
  look,
  ...rest,
});

// ---- shot framings (all primary subjects framed comfortably ABOVE lower-third subtitle safe zone) ----
// S1 (6:00 AM Sunrise Bedroom): Nam in bed (BX-1.05) leaning toward bedside laptop + 6:00 clock on nightstand (BX+0.40)
const S1a = (f: number) => dolly([BX - 0.30, D0 + 1.82, -3.45], [BX - 0.30, D0 + 1.38, 1.85], pushK(f, 0, 0.0020), { fov: 52, roll: 0.025 });
const S1b = (f: number) => dolly([BX - 0.25, D0 + 1.78, -2.95], [BX - 0.28, D0 + 1.40, 1.85], pushK(f, 63, 0.0022), { fov: 50, roll: -0.03 });

// S2 (UA Desk + Giant Dashboard Scale -> Crash!): Desk at [-10, D0, -36], Giant Dashboard at [-10, D0+2.55, -33.2]
const S2a = (f: number) => dolly([-10.1, D0 + 1.88, -42.0], [-10.0, D0 + 1.72, -34.2], pushK(f, 161, 0.0018), { fov: 50, roll: 0.02 });
const S2b = (f: number) => dolly([-9.95, D0 + 1.84, -41.2], [-10.0, D0 + 1.86, -34.0], pushK(f, 300, 0.0024, 0.004, 18), { fov: 52, roll: -0.045 });

// S3 (Plaza Campaign Chaos): Campus walkway, Nam dizzy + bugs + teammates + tipping coin/warning crates
const S3a = (f: number) => dolly([0.35, D0 + 1.85, -32.4], [0.35, D0 + 1.48, -23.8], pushK(f, 372, 0.0018), { fov: 50, roll: -0.035 });
const S3b = (f: number) => dolly([0.40, D0 + 1.80, -31.5], [0.35, D0 + 1.52, -23.8], pushK(f, 468, 0.0022), { fov: 49, roll: 0.045 });

// S4 (Meeting Room Deadpan Double Line): Tight CU on Nam + Boss -> smooth pull-back revealing giant red projector!
// Podium at [9.35, D0, -34.5], Giant Projector at [10.8, D0+3.15, -31.2]
const S4a = (f: number) => dolly([9.4, D0 + 1.75, -39.2], [9.45, D0 + 1.55, -34.4], pushK(f, 527, 0.0016), { fov: 44, roll: 0 });
const S4b = (f: number) => dolly([10.25, D0 + 2.35, -45.5], [10.15, D0 + 2.15, -32.8], pushK(f, 599, 0.0016), { fov: 53, roll: -0.035 });

// S5 (Callback Twist — 2:00 AM Night Desk): Hard cut to night bedroom desk (BX+2.15), glowing mixed chart + 3 coffee mugs + 2:00 clock
const S5a = (f: number) => dolly([BX + 1.88, D0 + 1.62, -2.65], [BX + 2.08, D0 + 1.28, 1.45], pushK(f, 693, 0.0018), { fov: 48, roll: 0.03 });
const S5b = (f: number) => dolly([BX + 1.92, D0 + 1.58, -2.28], [BX + 2.08, D0 + 1.32, 1.45], pushK(f, 766, 0.0022), { fov: 46, roll: -0.03 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 63, dur: 22, s: S1b },
  ],
  2: [
    { f: 161, s: S2a },
    { f: 300, dur: 18, s: S2b },
  ],
  3: [
    { f: 372, s: S3a },
    { f: 468, dur: 22, s: S3b },
  ],
  4: [
    { f: 527, s: S4a },
    { f: 599, dur: 22, s: S4b },
  ],
  5: [
    { f: 693, s: S5a },
    { f: 766, dur: 20, s: S5b },
  ],
};

// Impact flip-kicks (7 frames decaying, flipping sign every frame)
const KICKS: [number, number][] = [
  [CRASH_T, 1.30],      // f300 (2f before "cả bảng đỏ lòm" @ f302)
  [CRATE_DROP_T, 0.95], // f413 (2f before "chết yểu" @ f415)
  [SNAP_T, 0.85],       // f599 (2f before "Xui" @ f601)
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
  const c = run(CAMS[id], f);
  const a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d);
  const h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return {
    ...c,
    look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m],
    roll: c.roll + a * 0.004,
  };
};

// ---------------- depth of field + foreground framing ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 8, focus: () => [BX - 0.35, D0 + 1.35, 1.95] },     // Shot 1: Sunrise bed & laptop sharp
  { f: 161, dur: 8, cInf: 0 },                                       // Shot 2: Desk & giant dashboard both crisp
  { f: 372, dur: 8, cInf: 0 },                                       // Shot 3: Wide plaza chaos sharp
  { f: 527, cInf: 9, focus: () => [9.45, D0 + 1.55, -34.6] },        // Shot 4a: Tight CU on Nam sharp
  { f: 599, dur: 18, cInf: 0 },                                      // Shot 4b: Pull-back reveals sharp giant projector!
  { f: 693, cInf: 8, focus: () => [BX + 2.15, D0 + 1.35, 1.85] },   // Shot 5: Callback 2 AM desk sharp
];
export const dofAt = (f: number) => {
  let i = 0;
  while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i];
  const p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [
  // Shot 3 (Campus Plaza): stone bollard on bottom-left corner > 3.2 m from lens
  { a: 372, b: 527, kit: "bollard_stone", pos: [2.75, D0, -26.6], s: 1.0, yaw: 0.2 },
];
