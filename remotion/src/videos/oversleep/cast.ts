// Cast staging as lit flat sprites in the 3D world for "Ngủ Quá Nhiều" (OversleepShort).
// Nam wears striped pajamas (NAM_PAJAMA) on layer NOINK; standing/running poses get soft multiply contact blobs.
// 2D effect cards (Zzz, snooze burst, ringing arcs, ! alert, sweat drops, skid dust) are unlit cards on NOINK.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, NAM_PAJAMA,
  fxBurst, fxPuff, fxShadow, fxContact, fxAlertSign, fxZzz, fxRingBell, fxSweat, fxSnoozeArm,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, SHOTS, SNOOZE_T, ALARMS_T, WAKE_T, PANIC_T, DOOR_T, TWIST_T, BLINK_TAIL_F,
  V3, smooth, clamp01,
} from "./story";
import { LIGHTS } from "./lights";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool (bounded LRU texture cache) ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number; noMip: boolean; bytes: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number, fastMode = false, noMip = false): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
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
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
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
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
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
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216;
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
const ROOTS = new Set<THREE.Object3D>();

export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}

export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    } else {
      this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0;
    }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; roll?: number; size?: [number, number, number];
};
export type FxPlace = {
  key: string; cw: number; ch: number; draw: (p: Pen) => void;
  x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean;
};
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3; fastMode?: boolean };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
const tier = (d: number, fast = false): [number, number, number] =>
  fast
    ? (d < 3.2 ? [1200, 2000, 2.0] : d < 6.5 ? [720, 1200, 1.2] : d < 16 ? [420, 700, 0.7] : [240, 400, 0.4])
    : (d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4]);

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null, err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos), e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) { err = e; best = s; }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: c < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};

// ---------------- blinks & reaction timing ----------------
const LID = [0.5, 1, 1, 0.5];
const lidAt = (t: number, i: number, swaps: number[] = []) => {
  const f = Math.round(t * FPS);
  // Explicit comedic blink on trailing beat of Shot 5
  if (f >= BLINK_TAIL_F && f < BLINK_TAIL_F + 4) return LID[f - BLINK_TAIL_F];
  for (const ts of swaps) { const k = f - Math.round((ts - 2 / FPS) * FPS) + 1; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 200; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(20 + 45 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1, roll = 0): Place => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d, !!cam.fastMode);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = ((who.i * 5 + 3) % 7) + 1;
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return {
    key, x, y, z, scale, mirror, roll,
    draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)),
    size: [w, h, k],
  };
};

// Ground contact shadow (+ directional tail by day)
const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h;
    const tc = hexOf(TAIL, k);
    out.fx.push({
      key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc),
      x: x + ox * c, y: y + 0.018, z: z + oz * c, w: 0.72 * sc, h, flat: true, rot,
    });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({
    key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc),
    x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc, w: 0.52 * sc, h: 0.4 * sc, flat: true, rot,
  });
};

export type Stage = { places: Place[]; fx: FxPlace[] };

// ---------------- shot staging ----------------
const NAM_WHO: Who = { i: 1, o: NAM_PAJAMA, okey: "nam_pj" };

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);

  // Shot 1: 6:30 AM — Nam snoring cozily in bed, Zzz cards floating up
  if (id === 1) {
    const breath = 0.016 * Math.sin(t * 2.8);
    const cozy = t >= 56 / FPS; // "ngủ thêm năm phút nữa thôi"
    out.places.push(person(cam, NAM_WHO, -0.68, D0 + 0.22 + breath, 2.15, { side: false, mirror: false }, {
      mode: "sit",
      expr: cozy ? "cozy" : "sleepy",
      blink: false,
      facing: -1,
    }, {}, 1, 0.20));
    const zu = q((t * 0.42) % 1, 30);
    out.fx.push({
      key: `zzz_${zu}`, cw: 300, ch: 320, draw: (p) => fxZzz(p, zu),
      x: -0.68, y: D0 + 2.02, z: 2.08, w: 0.88, h: 0.94,
    });
    return out;
  }

  // Shot 2: Snooze slap -> sun timelapse -> stacked ringing alarm clocks
  if (id === 2) {
    const dtSnooze = t - (100 / FPS);
    let snoozeK: number | null = null;
    if (dtSnooze >= 0 && dtSnooze < 0.55) {
      // Raise arm 0..0.08s (f100..102), slam down 0.08..0.28s, retract 0.28..0.55s
      snoozeK = dtSnooze < 0.08 ? dtSnooze / 0.08 : dtSnooze < 0.3 ? 1 : 1 - (dtSnooze - 0.3) / 0.25;
    }
    const slumping = snoozeK !== null;
    const twitch = t >= ALARMS_T ? 0.025 * Math.sin(t * 28) : 0;
    const nx = slumping ? -0.66 + 0.14 * clamp01(snoozeK!) : -0.66 + twitch;
    const ny = D0 + 0.22;
    const nroll = slumping ? 0.20 - 0.28 * clamp01(snoozeK!) : 0.20;
    out.places.push(person(cam, NAM_WHO, nx, ny, 2.12, { side: false, mirror: false }, {
      mode: "sit",
      expr: t >= ALARMS_T ? "pained" : "sleepy",
      prop: null,
      blink: false,
      facing: -1,
    }, {}, 1, nroll));

    // Stretchy pajama arm slapping the alarm clock in front of pillow & nightstand
    if (slumping) {
      const sk = q(clamp01(snoozeK!), 24);
      out.fx.push({
        key: `snoozearm_${sk}`, cw: 400, ch: 260, draw: (p) => fxSnoozeArm(p, sk),
        x: 0.14, y: D0 + 1.48, z: 1.56, w: 1.75, h: 1.14,
      });
    }

    // Snooze slap starburst on nightstand clock
    if (t >= SNOOZE_T - 0.02 && t < SNOOZE_T + 0.28) {
      const bu = clamp01((t - (SNOOZE_T - 0.02)) / 0.30);
      out.fx.push({
        key: `snoozeburst_${q(bu, 20)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(bu, 20), "#ffe885", 8, 35, 190),
        x: 0.76, y: D0 + 1.42, z: 1.50, w: 1.15, h: 1.15,
      });
    }

    // Zzz drifts quickly during sun timelapse
    if (t >= SNOOZE_T + 0.35 && t < ALARMS_T) {
      const zu = q((t * 1.1) % 1, 24);
      out.fx.push({
        key: `zzzfast_${zu}`, cw: 300, ch: 320, draw: (p) => fxZzz(p, zu),
        x: -0.68, y: D0 + 2.00, z: 2.06, w: 0.82, h: 0.88,
      });
    }

    // Ringing shockwave arcs in front of stacked alarm clocks
    if (t >= ALARMS_T - 0.03) {
      const ru = q((t * 3.0) % 1, 20);
      out.fx.push({
        key: `ring_${ru}`, cw: 320, ch: 260, draw: (p) => fxRingBell(p, ru),
        x: 0.76, y: D0 + 1.62, z: 1.36, w: 1.55, h: 1.25,
      });
    }
    return out;
  }

  // Shot 3: Snap wake-up -> "Chết, muộn làm rồi!" panic jump toward doorway
  if (id === 3) {
    const dtWake = t - WAKE_T;
    const isPanic = t >= PANIC_T;
    if (!isPanic) {
      // Bolt upright in bed with shock eyes & ! alert card
      const pop = Math.sin(clamp01(dtWake / 0.22) * Math.PI) * 0.22;
      out.places.push(person(cam, NAM_WHO, -0.68, D0 + 0.18 + pop, 1.98, { side: false, mirror: false }, {
        mode: "sit",
        expr: "shock",
        blink: false,
        tilt: -4,
        facing: -1,
      }, {}));
      const au = q((dtWake * 2.5) % 1, 20);
      out.fx.push({
        key: `alert_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
        x: -0.68, y: D0 + 2.25 + pop, z: 1.95, w: 0.72, h: 0.82,
      });
    } else {
      // Airborne jump off bed (first 0.45s) then frantic side-profile sprint toward open doorway (+x)
      const dtP = t - PANIC_T;
      const u = clamp01(dtP / 1.32);
      const jumpArc = dtP < 0.45 ? Math.sin((dtP / 0.45) * Math.PI) * 0.85 : 0;
      const x = -0.68 + 4.25 * smooth(u);
      const z = 1.98 - 2.13 * smooth(u);
      const y = D0 + (dtP < 0.45 ? 0.18 * (1 - dtP / 0.45) + jumpArc : 0);
      const midAir = dtP < 0.44;
      const ph = q((dtP * 3.8) % 1, 60);
      const view = midAir ? { side: false, mirror: false } : { side: true, mirror: true };
      out.places.push(person(cam, NAM_WHO, x, y, z, view, {
        mode: "fall",
        phase: ph,
        expr: "jawdrop",
        prop: null,
        blink: false,
        facing: -1,
      }, {
        mode: "march",
        phase: ph,
        expr: "jawdrop",
        prop: "briefcase",
        blink: false,
        stride: 1.0,
      }));
      if (!midAir) blob(out, x, D0, z);
      const swu = q((dtP * 3.2) % 1, 20);
      out.fx.push({
        key: `sweat3_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
        x, y: y + 1.85, z: z - 0.1, w: 0.78, h: 0.78,
      });
    }
    return out;
  }

  // Shot 4: Bursts out open doorway onto bright porch, skids to a stop ("May mà vẫn kịp giờ")
  if (id === 4) {
    const dt = t - DOOR_T;
    const skidU = clamp01(dt / 0.45);
    const x = 3.85 + 1.05 * smooth(skidU);
    const z = -0.15;
    const py = D0 + 0.06;
    const running = dt < 0.42;
    const relieved = dt >= 0.72;
    const ph = q((dt * 3.6) % 1, 60);
    const tilt = running ? 12 : dt < 0.62 ? -10 * (1 - (dt - 0.42) / 0.2) : 0;
    out.places.push(person(cam, NAM_WHO, x, py, z, { side: false, mirror: false }, {
      mode: running ? "march" : "stand",
      phase: ph,
      expr: relieved ? "relief" : "nervous_smile",
      prop: "briefcase",
      tilt,
      blink: lidAt(t, 1, [DOOR_T]),
      facing: 1,
    }, {}));
    blob(out, x, py, z);
    if (dt >= 0.35 && dt < 0.75) {
      const pu = clamp01((dt - 0.35) / 0.4);
      out.fx.push({
        key: `skid_${q(pu, 20)}`, cw: 300, ch: 220, draw: (p) => fxPuff(p, q(pu, 20)),
        x: x - 0.35, y: py + 0.28, z: z - 0.1, w: 0.95, h: 0.7,
      });
    }
    if (!relieved) {
      const swu = q((t * 2.8) % 1, 20);
      out.fx.push({
        key: `sweat4_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
        x, y: py + 1.88, z, w: 0.68, h: 0.68,
      });
    }
    return out;
  }

  // Shot 5: Pull-back reveals Sunday calendar icon + empty sunny street; Nam drops bag & deadpan blink
  if (id === 5) {
    const twisted = t >= TWIST_T;
    const py = D0 + 0.06;
    out.places.push(person(cam, NAM_WHO, 4.9, py, -0.15, { side: false, mirror: false }, {
      mode: "stand",
      expr: twisted ? "deadpan" : "relief",
      prop: twisted ? null : "briefcase",
      blink: lidAt(t, 1, [TWIST_T]),
      facing: 1,
    }, {}));
    blob(out, 4.9, py, -0.15);
    return out;
  }

  return out;
};

export { FPS };
