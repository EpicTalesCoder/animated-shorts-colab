// Starter 3-shot timeline template (6.00 s = 180 frames @ 30 fps).
// Replace SHOTS, CAMS, DOF, and FOREGROUND to match your script's shots.json and audio/words.json cues.
export const FPS = 30;
export const TOTAL = 180;
export const D0 = 6.0; // plaza / bank baseline height (m)
export const HALF = 27; // bridge piers at z = +-27, span 54 m
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

// ---------------- bridge geometry helpers ----------------
export const shapeZ = (z: number) => (Math.abs(z) < HALF ? Math.cos((Math.PI * z) / (2 * HALF)) : 0);
export const dropW = (z: number) => smooth((20 - z) / 26);
export const DROP_H = 5.4;

export type BridgeState = { bounce: number; drop: number; snap: number; collapsed: boolean };
export const deckY = (z: number, b: BridgeState) => D0 + b.bounce * shapeZ(z) - b.drop * DROP_H * dropW(z);

export const bridgeState = (_id: number, _t: number): BridgeState => ({
  bounce: 0,
  drop: 0,
  snap: 0,
  collapsed: false,
});

// ---------------- shots (3 placeholder shots: 0..60, 60..120, 120..180) ----------------
export type Light = "day" | "golden";
export type ShotDef = {
  id: number;
  a: number;
  b: number;
  light: Light;
  tau: (t: number) => number;
  sunAz?: number;
  sunEl?: number;
};

export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 60, light: "day", tau: (t) => t, sunAz: 65, sunEl: 48 },
  { id: 2, a: 60, b: 120, light: "day", tau: (t) => t, sunAz: 60, sunEl: 48 },
  { id: 3, a: 120, b: TOTAL, light: "golden", tau: (t) => t, sunAz: -24, sunEl: 10 },
];

export const XFADE: Record<number, number> = {};
export const FLASH_AT = -99; // set to frame index (e.g. 60) for a 4-frame white impact flash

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

// ---- shot framings (continuous creeping push-ins, no static holds) ----
// Shot 1 (Hook): Nam at Dev Desk on Campus Plaza
const S1a = (f: number) => dolly([-10.2, D0 + 1.55, -39.6], [-7.7, D0 + 1.32, -35.2], pushK(f, 0, 0.0025), { fov: 42 });
// Shot 2 (Action): Medium shot framing Nam + Teammate by Dev Desk
const S2a = (f: number) => dolly([-9.4, D0 + 1.65, -39.2], [-7.2, D0 + 1.42, -34.9], pushK(f, 60, 0.0025), { fov: 44 });
// Shot 3 (Payoff): Golden hour wide establishing shot at bridge entrance
const S3a = (f: number) => dolly([7.8, D0 + 2.15, -35.8], [0.0, D0 + 2.1, -14.0], pushK(f, 120, 0.0022), { fov: 46 });

const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }],
  2: [{ f: 60, s: S2a }],
  3: [{ f: 120, s: S3a }],
};

// Impact flip-kicks: [timestampSec, gain]
const KICKS: [number, number][] = [];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};

export const camAt = (id: number, f: number): Cam => {
  const keys = CAMS[id] ?? CAMS[1];
  const c = run(keys, f);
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

export const keyEnd = (id: number, f: number) => {
  const keys = CAMS[id] ?? CAMS[1];
  let e = 0;
  for (const k of keys) if (f >= k.f) e = k.f + (k.cut ? 0 : k.dur ?? 24);
  return Math.max(f, e);
};

// ---------------- depth of field + foreground framing ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 10, focus: () => [-8.05, D0 + 1.55, -35.25] },
  { f: 60, cInf: 8, focus: () => [-7.5, D0 + 1.5, -35.0] },
  { f: 120, dur: 14, cInf: 0 },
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
  { a: 120, b: TOTAL, kit: "bollard_stone", pos: [5.4, D0, -32.2], s: 1.0, yaw: 0.1 },
];
