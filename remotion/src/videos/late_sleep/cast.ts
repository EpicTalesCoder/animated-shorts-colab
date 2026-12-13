// Cast staging as lit flat sprites in the 3D world for "Chê Mấy Đứa Ngủ Muộn" (LateSleepShort).
// Characters are yaw-only billboards shaded by cardShade() on layer NOINK; standing/walking poses get soft multiply
// contact blobs (+ sun-direction tail by day). 2D critters & effects are unlit cards on NOINK.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, NAM, NAM_PAJAMA, TEAMMATE, LECTURER,
  fxBurst, fxStars, fxShadow, fxContact, fxBug, fxAlertSign, fxZzz, fxRingBell, fxSweat, fxSnoozeArm,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, BX, SHOTS, SMUG_T, ALARMS_T, SNOOZE_T, STARS_T, BUGS_T, SNAP_T, TWIST_SMUG_T, BLINK_TAIL_F,
  smooth, clamp01,
} from "./story";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool (bounded LRU texture cache) ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number; noMip: boolean; bytes: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number, fastMode = false, noMip = false): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (noMip) {
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 1;
  } else {
    tex.anisotropy = fastMode ? 4 : 8;
  }
  return { cv, tex, w, h, noMip, bytes: w * h * 4 };
};

export class Pool {
  private cache = new Map<string, Entry>();
  private reqs: Req[] = [];
  private bytes = 0;
  private maxBytes: number;
  private maxEntries = 140;
  private fastMode: boolean;
  constructor(fastMode = false) {
    this.fastMode = fastMode;
    this.maxBytes = fastMode ? 96 * 1024 * 1024 : 160 * 1024 * 1024;
  }
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) {
      const l = want.get(r.key);
      if (l) l.push(r);
      else want.set(r.key, [r]);
    }
    const misses: [string, Req[]][] = [];
    for (const [key, rs] of want) {
      const e = this.cache.get(key);
      if (e) {
        this.cache.delete(key);
        this.cache.set(key, e);
        for (const r of rs) r.tex = e.tex;
      } else {
        misses.push([key, rs]);
      }
    }
    for (const [key, rs] of misses) {
      const r = rs[0];
      const noMip = key.includes("|blob|");
      const needBytes = r.w * r.h * 4;
      let e: Entry | undefined;
      if (this.bytes + needBytes > this.maxBytes || this.cache.size >= this.maxEntries) {
        for (const [ok, oe] of this.cache) {
          if (want.has(ok)) continue;
          if (oe.w === r.w && oe.h === r.h && oe.noMip === noMip) {
            this.cache.delete(ok);
            this.bytes -= oe.bytes;
            e = oe;
            break;
          }
        }
        if (!e) {
          for (const [ok, oe] of this.cache) {
            if (want.has(ok)) continue;
            if (this.bytes + needBytes <= this.maxBytes && this.cache.size < this.maxEntries) break;
            this.cache.delete(ok);
            this.bytes -= oe.bytes;
            oe.tex.dispose();
          }
        }
      }
      if (!e) e = makeEntry(r.w, r.h, this.fastMode, noMip);
      const g = e.cv.getContext("2d")!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, e.w, e.h);
      g.setTransform(r.k, 0, 0, r.k, 0, 0);
      r.draw(new Pen(g));
      e.tex.needsUpdate = true;
      this.cache.set(key, e);
      this.bytes += e.bytes;
      for (const req of rs) req.tex = e.tex;
    }
    this.reqs = [];
  }
  dispose() {
    for (const e of this.cache.values()) e.tex.dispose();
    this.cache.clear();
    this.bytes = 0;
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  return new THREE.CanvasTexture(c);
})();
export const SU = 0.00216;
const BODY = (() => {
  const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU);
  g.translate(0, (975 - 500) * SU, 0);
  return g;
})();
const CARD = new THREE.PlaneGeometry(1, 1);
const ROOTS = new Set<THREE.Object3D>();

export class Actor {
  mesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  dmat: THREE.MeshDepthMaterial;
  r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: blank,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => {
      const rt = r.getRenderTarget();
      CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920;
    };
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ";
    this.mesh.renderOrder = 1;
    this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() {
    const t = this.r?.tex;
    if (t) {
      this.mat.map = t;
      this.dmat.map = t;
    }
  }
}

export class Fx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  soft: THREE.MeshBasicMaterial;
  blob: THREE.MeshBasicMaterial;
  r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false;
    this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) {
    this.mesh.material = soft ? this.soft : this.mat;
  }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) {
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        t.needsUpdate = true;
      }
      this.blob.map = t;
      this.mesh.material = this.blob;
      this.mesh.renderOrder = 0.5;
    } else {
      this.mat.map = t;
      this.soft.map = t;
      this.mesh.renderOrder = 0;
    }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string;
  draw: (p: Pen) => void;
  x: number;
  y: number;
  z: number;
  scale?: number;
  mirror?: boolean;
  yaw?: number;
  roll?: number;
  size?: [number, number, number];
};
export type FxPlace = {
  key: string;
  cw: number;
  ch: number;
  draw: (p: Pen) => void;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  flat?: boolean;
  rot?: number;
  soft?: boolean;
};
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3; fastMode?: boolean };

export const hh = (i: number, s = 0) => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
export const q = (v: number, n = 120) => Math.round(v * n) / n;
const tier = (d: number, fast = false): [number, number, number] =>
  fast
    ? (d < 3.2 ? [1200, 2000, 2.0] : d < 6.5 ? [720, 1200, 1.2] : d < 16 ? [420, 700, 0.7] : [240, 400, 0.4])
    : (d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4]);

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" | "night" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => {
    if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o;
  });
  return s as THREE.DirectionalLight | null;
};
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null;
  let err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos);
    const e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) {
      err = e;
      best = s;
    }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1);
  const sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

// ---------------- blinks & reaction timing ----------------
const LEAD = 2 / FPS;
const LID = [0.5, 1, 1, 0.5];
export const lidAt = (t: number, i: number, swaps: number[] = []) => {
  const f = Math.round(t * FPS);
  if (f >= BLINK_TAIL_F && f < BLINK_TAIL_F + 4) return LID[f - BLINK_TAIL_F];
  for (const ts of swaps) {
    const k = f - Math.round((ts - LEAD) * FPS) + 1;
    if (k >= 0 && k < 4) return LID[k];
  }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 250; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(22 + 45 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
const person = (
  cam: CamInfo,
  who: Who,
  x: number,
  y: number,
  z: number,
  view: { side: boolean; mirror: boolean },
  fo: FrontOpts,
  so: SideOpts,
  scale = 1,
  roll = 0,
): Place => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d, !!cam.fastMode);
  const mirror = view.side && view.mirror;
  const light = light2D(cam, mirror);
  const seed = ((who.i * 5 + 3) % 7) + 1;
  const f2: FrontOpts = { ...fo, light, seed };
  const s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return {
    key,
    x,
    y,
    z,
    scale,
    mirror,
    roll,
    draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)),
    size: [w, h, k],
  };
};

// Ground contact shadow (+ directional tail by day)
const CONTACT: Record<"day" | "golden" | "night", [number, number, number]> = {
  day: [0.2, 0.21, 0.33],
  golden: [0.24, 0.2, 0.33],
  night: [0.18, 0.2, 0.36],
};
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => {
  const c = clamp01(v);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
};
const hexOf = (c: [number, number, number], k: number) =>
  "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");

const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1;
  const ox = -SUN.x / hl;
  const oz = -SUN.z / hl;
  const rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc;
    const h = len + 0.55 * sc;
    const c = 0.3 * h;
    const tc = hexOf(TAIL, k);
    out.fx.push({
      key: `blob|shadow|${tc}`,
      cw: 128,
      ch: 256,
      draw: (p) => fxShadow(p, tc),
      x: x + ox * c,
      y: y + 0.018,
      z: z + oz * c,
      w: 0.72 * sc,
      h,
      flat: true,
      rot,
    });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({
    key: `blob|contact|${cc}`,
    cw: 128,
    ch: 128,
    draw: (p) => fxContact(p, cc),
    x: x + ox * 0.03 * sc,
    y: y + 0.022,
    z: z + oz * 0.03 * sc,
    w: 0.52 * sc,
    h: 0.4 * sc,
    flat: true,
    rot,
  });
};

export type Stage = { places: Place[]; fx: FxPlace[] };

// ---------------- cast definitions ----------------
const NAM_PJ: Who = { i: 1, o: NAM_PAJAMA, okey: "nam_pj" };
const NAM_WHO: Who = { i: 1, o: NAM, okey: "nam" };
const LEC_WHO: Who = { i: 2, o: LECTURER, okey: "lec" };
const TM_WHO = (k: number): Who => ({ i: 10 + k, o: TEAMMATE[k % TEAMMATE.length], okey: `tm${k}` });

// ---------------- 5-shot comedy staging ----------------
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);

  // Shot 1 (2 AM Night Owl): NAM_PAJAMA wide awake at dev desk scrolling glowing monitor
  if (id === 1) {
    const smug = t >= SMUG_T;
    const ph = q((t * (smug ? 2.6 : 1.8)) % 1, 24);
    out.places.push(
      person(cam, NAM_PJ, BX + 2.15, D0 - 0.04, 1.88, { side: false, mirror: false }, {
        mode: "stand",
        expr: smug ? "smug" : "focused",
        prop: ["type", ph],
        tilt: smug ? 3 : 2,
        headTilt: smug ? -3 : 2,
        blink: lidAt(t, 1, [SMUG_T]),
        facing: -1, // slightly angled toward screen-left monitor
      }, {}),
    );
    return out;
  }

  // Shot 2 (Morning Alarm Chaos): NAM_PAJAMA in bed + vibrating stacked clocks (7:00) + snooze slap
  if (id === 2) {
    const dtSnooze = t - (232 / FPS);
    let snoozeK: number | null = null;
    if (dtSnooze >= 0 && dtSnooze < 0.55) {
      // Raise arm 0..0.15s, slam onto clock at f237 (SNOOZE_T), retract
      snoozeK = dtSnooze < 0.14 ? dtSnooze / 0.14 : dtSnooze < 0.34 ? 1 : 1 - (dtSnooze - 0.34) / 0.21;
    }
    const slumping = snoozeK !== null;
    const alarmsOn = t >= ALARMS_T;
    const twitch = alarmsOn && !slumping ? 0.025 * Math.sin(t * 28) : 0;
    const nx = slumping ? BX - 1.05 + 0.14 * clamp01(snoozeK!) : BX - 1.05 + twitch;
    const nroll = slumping ? 0.20 - 0.28 * clamp01(snoozeK!) : 0.20;
    out.places.push(
      person(cam, NAM_PJ, nx, D0 + 0.22, 2.12, { side: false, mirror: false }, {
        mode: "sit",
        expr: alarmsOn ? "pained" : "sleepy",
        blink: false,
        facing: -1,
      }, {}, 1, nroll),
    );

    if (!alarmsOn) {
      const zu = q((t * 0.65) % 1, 24);
      out.fx.push({
        key: `zzz2_${zu}`, cw: 300, ch: 320, draw: (p) => fxZzz(p, zu),
        x: BX - 1.05, y: D0 + 2.02, z: 2.05, w: 0.82, h: 0.88,
      });
    } else {
      const ru = q((t * 3.0) % 1, 20);
      out.fx.push({
        key: `ring2_${ru}`, cw: 320, ch: 260, draw: (p) => fxRingBell(p, ru),
        x: BX + 0.40, y: D0 + 1.62, z: 1.36, w: 1.55, h: 1.25,
      });
    }

    if (slumping) {
      const sk = q(clamp01(snoozeK!), 24);
      out.fx.push({
        key: `snoozearm_${sk}`, cw: 400, ch: 260, draw: (p) => fxSnoozeArm(p, sk),
        x: BX - 0.24, y: D0 + 1.48, z: 1.56, w: 1.75, h: 1.14,
      });
    }

    if (t >= SNOOZE_T - 0.02 && t < SNOOZE_T + 0.30) {
      const bu = clamp01((t - (SNOOZE_T - 0.02)) / 0.32);
      out.fx.push({
        key: `snoozeburst_${q(bu, 20)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(bu, 20), "#ffe885", 8, 35, 190),
        x: BX + 0.40, y: D0 + 1.42, z: 1.50, w: 1.15, h: 1.15,
      });
    }
    return out;
  }

  // Shot 3 (Class Zombie): Campus plaza, NAM staggering with dazed spiral eyes + fxStars + fxBug; teammates react
  if (id === 3) {
    const dt = t - SHOTS[2].a / FPS;
    const walkU = clamp01(dt / 3.4);
    const nx = -0.82 + 0.65 * smooth(walkU);
    const nz = -24.1 + Math.sin(dt * 2.4) * 0.12;
    const ph = q((dt * 0.85) % 1, 60);
    const wobble = Math.sin(dt * 6.5) * 6.5;
    out.places.push(
      person(cam, NAM_WHO, nx, D0, nz, { side: false, mirror: false }, {
        mode: "stroll",
        phase: ph,
        expr: "dazed",
        tilt: wobble,
        headTilt: -wobble * 0.7,
        blink: false,
        facing: 1,
      }, {}),
    );
    blob(out, nx, D0, nz);

    // Teammates on campus plaza reacting cleanly inside left side of frame
    const bugsOut = t >= BUGS_T;
    out.places.push(
      person(cam, TM_WHO(0), 0.95, D0, -23.6, { side: false, mirror: false }, {
        mode: "stand",
        expr: bugsOut ? "shock" : "confused",
        tilt: -4,
        blink: lidAt(t, 10, [BUGS_T]),
        facing: -1,
      }, {}),
    );
    blob(out, 0.95, D0, -23.6);

    out.places.push(
      person(cam, TM_WHO(1), 1.48, D0, -24.3, { side: false, mirror: false }, {
        mode: "stand",
        expr: "shock",
        wave: bugsOut ? q(Math.sin(t * 10), 20) : undefined,
        blink: lidAt(t, 11, [BUGS_T]),
        facing: -1,
      }, {}),
    );
    blob(out, 1.48, D0, -24.3);

    // Dizzy stars orbiting above Nam's head
    if (t >= STARS_T) {
      const su = q((t * 1.2) % 1, 24);
      out.fx.push({
        key: `stars_${su}`, cw: 420, ch: 210, draw: (p) => fxStars(p, su),
        x: nx, y: D0 + 2.00, z: nz - 0.05, w: 0.78, h: 0.39,
      });
    }

    // Bug critters circling Nam's head on "như dính đàn bọ"
    if (bugsOut) {
      const bu = clamp01((t - BUGS_T) / 0.35);
      for (let i = 0; i < 5; i++) {
        const ang = t * (4.6 + (i % 3) * 0.7) + i * 1.25;
        const rad = 0.36 + 0.24 * bu + (i % 2) * 0.12;
        const bx = nx + Math.cos(ang) * rad;
        const bz = nz + Math.sin(ang) * rad * 0.65;
        const by = D0 + 1.56 + Math.sin(t * 7 + i * 1.4) * 0.22;
        const bph = q((t * 4.2 + i * 0.2) % 1, 20);
        out.fx.push({
          key: `bug_${i % 2}_${bph}`, cw: 300, ch: 300, draw: (p) => fxBug(p, bph, i % 2),
          x: bx, y: by, z: bz, w: 0.44, h: 0.44, rot: Math.sin(t * 10 + i) * 0.2,
        });
      }
    }
    return out;
  }

  // Shot 4 (Deadpan Snap — Asleep in front of Lecturer): Classroom podium + front bench
  if (id === 4) {
    const snapped = t >= SNAP_T;
    const slumpU = snapped ? smooth((t - SNAP_T) / 0.22) : 0;

    // Lecturer standing behind podium (x = 8.65, z = -33.2), stern -> deadpan stare at sleeping Nam
    out.places.push(
      person(cam, LEC_WHO, 8.65, D0, -33.2, { side: false, mirror: false }, {
        mode: "stand",
        expr: snapped ? "deadpan" : "stern",
        look: 1,
        tilt: snapped ? 2 : 0,
        blink: lidAt(t, 2, [SNAP_T]),
        facing: 1,
      }, {}),
    );
    blob(out, 8.65, D0, -33.2);

    // Nam seated on front bench (x = 10.45, y = D0 + 0.45, z = -35.6), NO desk blocking chest/face
    out.places.push(
      person(cam, NAM_WHO, 10.45, D0 + 0.45, -35.6, { side: false, mirror: false }, {
        mode: "sit",
        expr: snapped ? "sleepy" : "nervous_smile",
        tilt: 11 * slumpU,
        headTilt: 13 * slumpU,
        blink: snapped ? false : lidAt(t, 1, []),
        facing: -1,
      }, {}),
    );

    if (!snapped) {
      const swu = q((t * 2.8) % 1, 20);
      out.fx.push({
        key: `sweat4_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
        x: 10.45, y: D0 + 1.56, z: -35.6, w: 0.58, h: 0.58,
      });
    } else {
      const zu = q((t * 0.55) % 1, 24);
      out.fx.push({
        key: `zzz4_${zu}`, cw: 300, ch: 320, draw: (p) => fxZzz(p, zu),
        x: 10.22, y: D0 + 1.72, z: -35.6, w: 0.78, h: 0.84,
      });
      if (t < SNAP_T + 0.85) {
        const au = q((t * 2.2) % 1, 20);
        out.fx.push({
          key: `alert4_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
          x: 8.65, y: D0 + 2.22, z: -33.2, w: 0.65, h: 0.75,
        });
      }
    }
    return out;
  }

  // Shot 5 (Callback Twist — 2 AM Again!): Hard cut back to dim night desk at 2:00 with 3 stacked mugs
  if (id === 5) {
    const smug = t >= TWIST_SMUG_T;
    const ph = q((t * 2.5) % 1, 24);
    out.places.push(
      person(cam, NAM_PJ, BX + 2.15, D0 - 0.04, 1.88, { side: false, mirror: false }, {
        mode: "stand",
        expr: smug ? "smug" : "nervous_smile",
        prop: ["type", ph],
        tilt: smug ? 3 : 1,
        headTilt: smug ? -2 : 2,
        blink: lidAt(t, 1, [TWIST_SMUG_T]),
        facing: -1,
      }, {}),
    );
    if (!smug) {
      const swu = q((t * 2.6) % 1, 20);
      out.fx.push({
        key: `sweat5_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
        x: BX + 2.15, y: D0 + 1.88, z: 1.85, w: 0.64, h: 0.64,
      });
    }
    return out;
  }

  return out;
};

export { FPS };
