// Timeline of "Chê Mấy Đứa Ngủ Muộn" (LateSleepShort), timed precisely to videos/LateSleepShort/voice/words.json.
// 5 shots, 630 frames (21.000 s @ 30 fps). Every hold creeps (pushK), symmetric smootherstep glides,
// hard cuts between bedroom & campus, 7-frame flip kicks landing 0-3 frames before trigger words.
export const FPS = 30;
export const TOTAL = 630;
export const D0 = 6.0; // floor / ground baseline height (m)
export const BX = -80.0; // isolated bedroom X center (away from campus plaza at x = 0)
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
export const SMUG_T = 80 / FPS;         // f80 (2f before "Kết quả" @ f82)
export const TIMELAPSE_T0 = 168 / FPS;  // f168 (morning sun starts rising after "chợp mắt")
export const TIMELAPSE_T1 = 193 / FPS;  // f193 (7:00 AM reached right before "chuông")
export const ALARMS_T = 193 / FPS;      // f193 (2f before "chuông réo" @ f195)
export const SNOOZE_T = 237 / FPS;      // f237 (2f before "đập tắt" @ f239)
export const STARS_T = 308 / FPS;       // f308 (2f before "đầu óc" @ f310)
export const DIZZY_KICK_T = 320 / FPS;  // f320 (2f before "quay cuồng" @ f322)
export const BUGS_T = 343 / FPS;        // f343 (3f before "đàn bọ" @ f346)
export const SNAP_T = 437 / FPS;        // f437 (2f before "Xui" @ f439)
export const TWIST_SMUG_T = 569 / FPS;  // f569 (2f before "Tối nay lại" @ f571)
export const BLINK_TAIL_F = 614;        // f614..617 deadpan blink on trailing beat

// Morning timelapse mix in Shot 2: 0 = night/pre-dawn (4:00 AM), 1 = bright morning day (7:00 AM)
export const sunMixAt = (id: number, t: number): number => {
  if (id === 1 || id === 5) return 0;
  if (id === 2) return smooth((t - TIMELAPSE_T0) / (TIMELAPSE_T1 - TIMELAPSE_T0));
  return 1;
};

// Analog clock hour: 2.0 (2:00 AM) in Shots 1 & 5; spins 4:00 -> 7:00 during Shot 2
export const clockHourAt = (id: number, t: number): number => {
  if (id === 1 || id === 5) return 2.0 + (t % 1) * 0.002;
  if (id === 2) {
    const u = smooth((t - TIMELAPSE_T0) / (TIMELAPSE_T1 - TIMELAPSE_T0));
    return 4.0 + u * 3.0; // 4:00 -> 7:00 (minute hand spins 3 full revolutions)
  }
  return 7.0;
};

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type BeatMode = "night_owl" | "alarm" | "zombie" | "classroom" | "twist";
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
  { id: 1, a: 0, b: 147, light: "night", mode: "night_owl", tau: (t) => t, sunAz: 22, sunEl: 20 },
  { id: 2, a: 147, b: 257, light: "day", mode: "alarm", tau: (t) => t },
  { id: 3, a: 257, b: 368, light: "day", mode: "zombie", tau: (t) => t, sunAz: 66, sunEl: 48 },
  { id: 4, a: 368, b: 507, light: "day", mode: "classroom", tau: (t) => t, sunAz: 62, sunEl: 48 },
  { id: 5, a: 507, b: TOTAL, light: "night", mode: "twist", tau: (t) => t, sunAz: 22, sunEl: 20 },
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

// ---- shot framings ----
// S1 (2 AM Night Owl): MS on Nam in pajamas at dev desk (BX+2.15), full glowing monitor, 2:00 clock & 2 stacked mugs
const S1a = (f: number) => dolly([BX + 1.85, D0 + 1.62, -2.75], [BX + 2.08, D0 + 1.32, 1.45], pushK(f, 0, 0.0018), { fov: 48, roll: 0.025 });
const S1b = (f: number) => dolly([BX + 1.92, D0 + 1.58, -2.42], [BX + 2.08, D0 + 1.34, 1.45], pushK(f, 80, 0.0020), { fov: 47, roll: 0.04 });

// S2 (Morning Alarm Chaos): MS on Nam in bed (BX-1.05) + nightstand stacked clocks (BX+0.40) + morning sky window
const S2a = (f: number) => dolly([BX - 0.25, D0 + 1.84, -3.55], [BX - 0.25, D0 + 1.48, 1.85], pushK(f, 147, 0.0024), { fov: 53, roll: 0.03 });
const S2b = (f: number) => dolly([BX - 0.15, D0 + 1.78, -3.15], [BX - 0.15, D0 + 1.52, 1.85], pushK(f, 193, 0.0026, 0.004, 20), { fov: 53, roll: -0.045 });

// S3 (Class Zombie): Campus plaza walkway, Nam staggering with dazed spiral eyes + fxStars + fxBug while teammates watch
const S3a = (f: number) => dolly([0.45, D0 + 1.72, -31.8], [0.45, D0 + 1.42, -23.8], pushK(f, 257, 0.0020), { fov: 48, roll: -0.04 });
const S3b = (f: number) => dolly([0.48, D0 + 1.68, -31.0], [0.45, D0 + 1.44, -23.8], pushK(f, 308, 0.0022), { fov: 47, roll: 0.045 });

// S4 (Deadpan Snap — Asleep in front of Lecturer): Classroom podium (8.55) + Lecturer (8.75) + Nam asleep on front bench (10.45)
const S4a = (f: number) => dolly([11.55, D0 + 1.78, -40.2], [9.75, D0 + 1.42, -34.6], pushK(f, 368, 0.0020), { fov: 44, roll: 0 });
const S4b = (f: number) => dolly([11.20, D0 + 1.70, -39.4], [9.65, D0 + 1.42, -34.6], pushK(f, 437, 0.0022), { fov: 42, roll: 0 });

// S5 (Callback Twist — 2 AM Again!): Hard cut back to dim night desk at 2:00 with 3 stacked coffee mugs
const S5a = (f: number) => dolly([BX + 1.88, D0 + 1.60, -2.60], [BX + 2.08, D0 + 1.32, 1.45], pushK(f, 507, 0.0020), { fov: 48, roll: 0.035 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 80, dur: 22, s: S1b },
  ],
  2: [
    { f: 147, s: S2a },
    { f: 193, dur: 20, s: S2b },
  ],
  3: [
    { f: 257, s: S3a },
    { f: 308, dur: 22, s: S3b },
  ],
  4: [
    { f: 368, s: S4a },
    { f: 437, dur: 22, s: S4b },
  ],
  5: [{ f: 507, s: S5a }],
};

// Impact flip-kicks (7 frames decaying, flipping sign every frame)
const KICKS: [number, number][] = [
  [SNOOZE_T, 1.25],     // f237 (2f before "đập" @ f239)
  [DIZZY_KICK_T, 0.85], // f320 (2f before "quay cuồng" @ f322)
  [SNAP_T, 0.70],       // f437 (2f before "Xui" @ f439)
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
  { f: 0, cInf: 8, focus: () => [BX + 2.15, D0 + 1.35, 1.85] },     // Shot 1: Nam & desk in sharp focus
  { f: 147, cInf: 8, focus: () => [BX + 0.40, D0 + 1.25, 1.85] },   // Shot 2: Bed & alarm clock sharp
  { f: 257, dur: 12, cInf: 0 },                                      // Shot 3: Wide campus plaza sharp
  { f: 368, cInf: 6, focus: () => [10.0, D0 + 1.35, -35.0] },        // Shot 4: Classroom podium & front bench sharp
  { f: 507, cInf: 8, focus: () => [BX + 2.15, D0 + 1.35, 1.85] },   // Shot 5: Callback 2 AM desk sharp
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
  { a: 257, b: 368, kit: "bollard_stone", pos: [2.6, D0, -26.4], s: 1.0, yaw: 0.2 },
];
