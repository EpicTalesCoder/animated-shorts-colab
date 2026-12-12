// Timeline of "Ngủ Quá Nhiều" (OversleepShort), timed precisely to /home/antigravity/oversleep-short/voice/words.json.
// 5 shots, 392 frames (13.067 s @ 30 fps). Every hold creeps (no static hold >= 4 f), symmetric smootherstep glides,
// hard cut on wake-up snap, 7-frame flip kicks on snooze slap & panic jump, DOF on ~45% of screen time.
export const FPS = 30;
export const TOTAL = 392;
export const D0 = 6.0; // floor / ground baseline height (m)
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

// ---------------- cue timestamps (seconds, 0-3 frames before words.json onset) ----------------
export const SNOOZE_T = 102 / FPS;       // f102 (2f before "Đập" @ f104)
export const TIMELAPSE_T0 = 132 / FPS;   // f132 (3f before "mặt trời" @ f135)
export const TIMELAPSE_T1 = 171 / FPS;   // f171 ("qua trưa" ends f170)
export const ALARMS_T = 172 / FPS;       // f172 (2f before "chuông" @ f174)
export const WAKE_T = 209 / FPS;         // f209 (2f before "Giật" @ f211)
export const PANIC_T = 243 / FPS;        // f243 (2f before "Chết" @ f245)
export const DOOR_T = 285 / FPS;         // f285 (2f before "May" @ f287)
export const TWIST_T = 334 / FPS;        // f334 (2f before "Xui" @ f336)
export const BLINK_TAIL_F = 382;         // f382..385 deadpan blink on trailing beat

// Sun timelapse mix: 0 = golden 6:30 AM, 1 = scorching noon day
export const sunMixAt = (id: number, t: number): number => {
  if (id === 1) return 0;
  if (id === 2) return smooth((t - TIMELAPSE_T0) / (TIMELAPSE_T1 - TIMELAPSE_T0));
  return 1;
};

// Analog clock hour (6.5 = 6:30, spins rapidly to 14.0 = 2:00 PM during Shot 2 timelapse)
export const clockHourAt = (id: number, t: number): number => {
  if (id === 1) return 6.5 + (t / 3.33) * 0.02;
  if (id === 2) {
    const u = smooth((t - TIMELAPSE_T0) / (TIMELAPSE_T1 - TIMELAPSE_T0));
    return 6.5 + u * 7.5; // 6:30 -> 14:00 (7.5 hours -> minute hand spins 7.5 revolutions!)
  }
  return 14.0;
};

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type BeatMode = "sleep" | "snooze" | "panic" | "doorway" | "twist";
export type ShotDef = { id: number; a: number; b: number; light: Light; mode: BeatMode; tau: (t: number) => number; sunAz?: number; sunEl?: number };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 100, light: "golden", mode: "sleep", tau: (t) => t, sunAz: -2, sunEl: 10 },
  { id: 2, a: 100, b: 209, light: "day", mode: "snooze", tau: (t) => t },
  { id: 3, a: 209, b: 284, light: "day", mode: "panic", tau: (t) => t, sunAz: 18, sunEl: 56 },
  { id: 4, a: 284, b: 332, light: "day", mode: "doorway", tau: (t) => t, sunAz: 52, sunEl: 58 },
  { id: 5, a: 332, b: TOTAL, light: "day", mode: "twist", tau: (t) => t, sunAz: 52, sunEl: 58 },
];

export const XFADE: Record<number, number> = {};
export const FLASH_AT = -99;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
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
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });

// ---- shot framings ----
// S1 (Hook/Setting 6:30 AM): MS framing BOTH Nam in bed [-0.68] + nightstand clock [+0.78] + golden morning window behind
const S1a = (f: number) => dolly([0.05, D0 + 1.88, -3.75], [0.02, D0 + 1.52, 1.85], pushK(f, 0, 0.0024), { fov: 54, roll: 0.045 });

// S2 (Action — Snooze Slap + Sun Timelapse + Stacked Alarms):
// Glides closer framing Nam's snooze arm + nightstand clock [+0.78] + wide sky window behind, then widens for 4 stacked clocks
const S2a = (f: number) => dolly([0.12, D0 + 1.82, -2.95], [0.10, D0 + 1.58, 1.95], pushK(f, 100, 0.0026), { fov: 53, roll: 0.03 });
const S2b = (f: number) => dolly([0.05, D0 + 1.84, -3.30], [0.18, D0 + 1.78, 2.05], pushK(f, 132, 0.0024, 0.004, 24), { fov: 55, roll: -0.04 });

// S3 (Snap — Panic Jump): Hard cut to low-angle MS as Nam snaps awake and leaps off bed toward doorway (+x)
const S3a = (f: number) => dolly([1.85, D0 + 1.50, -3.35], [-0.15, D0 + 1.54, 1.5], pushK(f, 209, 0.003), { fov: 52, roll: -0.065 });
const S3b = (f: number) => dolly([1.75, D0 + 1.55, -3.45], [1.20, D0 + 1.55, 0.85], pushK(f, 242, 0.0045, 0.006, 25), { fov: 54, roll: -0.07 });

// S4 (Punchline A — Doorway Relief): Outside on sunny porch looking at Nam skidding to a stop in open doorway [4.75, D0, -0.15]
const S4a = (f: number) => dolly([8.35, D0 + 1.68, -2.95], [4.75, D0 + 1.56, -0.15], pushK(f, 284, 0.0026), { fov: 44, roll: 0 });

// S5 (Punchline B — Sunday Twist): Smooth 18f pull-back from S4 end revealing wall calendar icon [4.34, D0+1.88, +1.75] + empty sunny street (+x/+z)
const S5start = (f: number) => dolly([8.35, D0 + 1.68, -2.95], [4.75, D0 + 1.56, -0.15], pushK(332, 284, 0.0026) * pushK(f, 332, 0.001), { fov: 44, roll: 0 });
const S5a = (f: number) => dolly([12.4, D0 + 1.92, -6.8], [5.8, D0 + 1.65, 0.35], pushK(f, 332, 0.002), { fov: 54, roll: 0 });

const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }],
  2: [
    { f: 100, s: S1a },
    { f: 100, dur: 18, s: S2a },
    { f: 132, dur: 22, s: S2b },
  ],
  3: [
    { f: 209, s: S3a },
    { f: 242, dur: 16, s: S3b },
  ],
  4: [{ f: 284, s: S4a }],
  5: [
    { f: 332, s: S5start },
    { f: 332, dur: 18, s: S5a },
  ],
};

// Impact flip-kicks (7 frames decaying, flipping sign every frame)
const KICKS: [number, number][] = [
  [SNOOZE_T, 1.15], // f102 snooze slap
  [PANIC_T, 1.35],  // f243 "Chết, muộn làm rồi!" panic jump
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

// ---------------- depth of field + foreground framing ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 10, focus: () => [-0.85, D0 + 1.15, 2.25] },   // Shot 1: focus on Nam's sleeping face
  { f: 100, cInf: 8, focus: () => [1.05, D0 + 1.18, 1.85] },    // Shot 2: focus on alarm clock
  { f: 209, cInf: 10, focus: () => [-0.3, D0 + 1.55, 1.5] },    // Shot 3: focus on Nam jumping
  { f: 284, cInf: 10, focus: () => [4.75, D0 + 1.55, -0.15] },  // Shot 4: focus on Nam at doorway
  { f: 332, dur: 14, cInf: 0 },                                  // Shot 5: all sharp for calendar + empty street payoff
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
export const FOREGROUND: Fg[] = [];
