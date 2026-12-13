// Cast staging for "Nỗi Khổ Dân UA Check Camp Mỗi Ngày" (UACampShort).
// Yaw-only 2D bean-head billboards on layer NOINK shaded by cardShade() + bounded LRU texture cache.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, NAM, NAM_PAJAMA, TEAMMATE, LECTURER,
  fxBurst, fxStars, fxShadow, fxContact, fxBug, fxAlertSign, fxSparkle,
  fxRingBell, fxSweat, Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, BX, SHOTS, CHECK_T, MONEY_FLY_T, SCALE_T, CRASH_T, ALARM2_T,
  CRATE_DROP_T, STARS_T, BUGS_T, SNAP_T, TWIST_T, BLINK_TAIL_F, smooth, clamp01,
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
    key, x, y, z, scale, mirror, roll,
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

// ---------------- cast definitions ----------------
const NAM_PJ: Who = { i: 1, o: NAM_PAJAMA, okey: "nam_pj" };
const NAM_WHO: Who = { i: 1, o: NAM, okey: "nam" };
const BOSS_WHO: Who = { i: 2, o: LECTURER, okey: "boss" };
const TM_WHO = (k: number): Who => ({ i: 10 + k, o: TEAMMATE[k % TEAMMATE.length], okey: `tm${k}` });

// ---------------- 5-shot UA comedy staging ----------------
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);

  // Shot 1 (6:00 AM Sunrise Bed Check): NAM_PAJAMA sits up in bed groggily leaning toward bedside laptop
  if (id === 1) {
    const checking = t >= CHECK_T;
    const panicking = t >= MONEY_FLY_T;
    const leanU = checking ? smooth((t - CHECK_T) / 0.30) : 0;
    const expr: Expr = panicking ? "sweat" : checking ? "focused" : "sleepy";
    const ph = q((t * 2.4) % 1, 24);
    out.places.push(
      person(cam, NAM_PJ, BX - 0.92 + 0.22 * leanU, D0 + 0.26, 2.04, { side: false, mirror: false }, {
        mode: "sit",
        expr,
        prop: checking ? ["type", ph] : null,
        tilt: -6 * leanU,
        headTilt: -4 * leanU,
        blink: checking ? lidAt(t, 1, [CHECK_T, MONEY_FLY_T]) : false,
        facing: 1,
      }, {}),
    );
    if (t < 1.8) {
      const ru = q((t * 3.0) % 1, 20);
      out.fx.push({
        key: `ring1_${ru}`, cw: 320, ch: 260, draw: (p) => fxRingBell(p, ru),
        x: BX + 0.64, y: D0 + 1.48, z: 1.56, w: 1.12, h: 0.92,
      });
    }
    if (panicking) {
      const swu = q((t * 2.8) % 1, 20);
      out.fx.push({
        key: `sweat1_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
        x: BX - 0.72, y: D0 + 1.82, z: 1.98, w: 0.66, h: 0.66,
      });
      const au = q((t * 2.2) % 1, 20);
      out.fx.push({
        key: `alert1_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
        x: BX + 0.16, y: D0 + 1.62, z: 1.75, w: 0.56, h: 0.64,
      });
    }
    return out;
  }

  // Shot 2 (UA Desk + Giant Dashboard Scale -> Red Crash + Alarms!)
  if (id === 2) {
    const scaled = t >= SCALE_T;
    const crashed = t >= CRASH_T;
    const alarmsOn = t >= ALARM2_T;
    const expr: Expr = alarmsOn ? "panicked" : crashed ? "jawdrop" : scaled ? "smug" : "proud";
    const ph = q((t * (crashed ? 4.0 : 2.2)) % 1, 24);
    const jitter = crashed ? Math.sin(t * 34) * 0.04 : 0;
    out.places.push(
      person(cam, NAM_WHO, -10.0 + jitter, D0, -35.4, { side: false, mirror: false }, {
        mode: "stand",
        expr,
        prop: crashed ? null : ["type", ph],
        wave: alarmsOn ? q(Math.sin(t * 14), 20) : undefined,
        tilt: crashed ? -5 : scaled ? 4 : 2,
        headTilt: crashed ? 6 : -2,
        blink: lidAt(t, 1, [SCALE_T, CRASH_T, ALARM2_T]),
        facing: 0,
      }, {}),
    );
    blob(out, -10.0, D0, -35.4);

    // Sparkle on "tăng ngân sách" (before crash; giant green dashboard already displays crisp checkmark!)
    if (!crashed) {
      if (scaled && t < SCALE_T + 0.85) {
        const spu = q(clamp01((t - SCALE_T) / 0.85), 24);
        out.fx.push({
          key: `spark2_${spu}`, cw: 320, ch: 420, draw: (p) => fxSparkle(p, spu),
          x: -9.42, y: D0 + 1.55, z: -36.0, w: 0.95, h: 1.25,
        });
      }
    } else {
      // Red crash burst + flashing alert signs kept comfortably inside frame margins
      if (t < CRASH_T + 0.36) {
        const bu = q(clamp01((t - CRASH_T) / 0.36), 20);
        out.fx.push({
          key: `burst2_${bu}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, bu, "#ff5c5c", 10, 40, 210),
          x: -10.0, y: D0 + 2.35, z: -34.2, w: 1.9, h: 1.9,
        });
      }
      const au = q((t * 2.6) % 1, 20);
      out.fx.push({
        key: `alert2L_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
        x: -11.0, y: D0 + 2.22, z: -34.8, w: 0.66, h: 0.76,
      });
      out.fx.push({
        key: `alert2R_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
        x: -9.0, y: D0 + 2.22, z: -34.8, w: 0.66, h: 0.76,
      });
      if (alarmsOn) {
        const ru = q((t * 3.4) % 1, 20);
        out.fx.push({
          key: `ring2L_${ru}`, cw: 320, ch: 260, draw: (p) => fxRingBell(p, ru),
          x: -10.95, y: D0 + 1.52, z: -36.18, w: 1.15, h: 0.92,
        });
        out.fx.push({
          key: `ring2R_${ru}`, cw: 320, ch: 260, draw: (p) => fxRingBell(p, ru),
          x: -9.02, y: D0 + 1.52, z: -36.18, w: 1.15, h: 0.92,
        });
      }
    }
    return out;
  }

  // Shot 3 (Plaza Chaos — Whack-a-mole Campaigns + Crates + Bugs!)
  if (id === 3) {
    const dt = t - SHOTS[2].a / FPS;
    const walkU = clamp01(dt / 4.2);
    const nx = -0.35 + 0.55 * smooth(walkU);
    const nz = -24.1 + Math.sin(dt * 2.4) * 0.10;
    const ph = q((dt * 0.9) % 1, 60);
    const dizzy = t >= STARS_T;
    const bugsOut = t >= BUGS_T;
    const dropped = t >= CRATE_DROP_T;
    const wobble = Math.sin(dt * 6.8) * (dizzy ? 7.5 : 4.0);
    out.places.push(
      person(cam, NAM_WHO, nx, D0, nz, { side: false, mirror: false }, {
        mode: "stroll",
        phase: ph,
        expr: dizzy ? "dazed" : dropped ? "panicked" : "sweat",
        tilt: wobble,
        headTilt: -wobble * 0.6,
        blink: dizzy ? false : lidAt(t, 1, [CRATE_DROP_T]),
        facing: 1,
      }, {}),
    );
    blob(out, nx, D0, nz);

    // Designer & Analyst teammates reacting to dying campaigns
    out.places.push(
      person(cam, TM_WHO(0), 1.08, D0, -23.9, { side: false, mirror: false }, {
        mode: "stand",
        expr: bugsOut ? "shock" : "confused",
        tilt: -4,
        blink: lidAt(t, 10, [CRATE_DROP_T, BUGS_T]),
        facing: -1,
      }, {}),
    );
    blob(out, 1.08, D0, -23.9);

    out.places.push(
      person(cam, TM_WHO(1), 1.65, D0, -24.5, { side: false, mirror: false }, {
        mode: "stand",
        expr: dropped ? "shock" : "nervous",
        wave: bugsOut ? q(Math.sin(t * 10), 20) : undefined,
        blink: lidAt(t, 11, [CRATE_DROP_T, BUGS_T]),
        facing: -1,
      }, {}),
    );
    blob(out, 1.65, D0, -24.5);

    if (dropped && t < CRATE_DROP_T + 0.4) {
      const bu = q(clamp01((t - CRATE_DROP_T) / 0.4), 20);
      out.fx.push({
        key: `burst3_${bu}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, bu, "#ffe885", 8, 35, 195),
        x: -1.35, y: D0 + 1.05, z: -25.2, w: 1.35, h: 1.35,
      });
    }
    if (dizzy) {
      const su = q((t * 1.25) % 1, 24);
      out.fx.push({
        key: `stars3_${su}`, cw: 420, ch: 210, draw: (p) => fxStars(p, su),
        x: nx, y: D0 + 2.02, z: nz - 0.05, w: 0.80, h: 0.40,
      });
    }
    if (bugsOut) {
      const bu = clamp01((t - BUGS_T) / 0.32);
      for (let i = 0; i < 5; i++) {
        const ang = t * (4.6 + (i % 3) * 0.7) + i * 1.25;
        const rad = 0.38 + 0.26 * bu + (i % 2) * 0.12;
        const bx = nx + Math.cos(ang) * rad;
        const bz = nz + Math.sin(ang) * rad * 0.65;
        const by = D0 + 1.58 + Math.sin(t * 7 + i * 1.4) * 0.22;
        const bph = q((t * 4.2 + i * 0.2) % 1, 20);
        out.fx.push({
          key: `bug3_${i % 2}_${bph}`, cw: 300, ch: 300, draw: (p) => fxBug(p, bph, i % 2),
          x: bx, y: by, z: bz, w: 0.44, h: 0.44, rot: Math.sin(t * 10 + i) * 0.2,
        });
      }
    }
    return out;
  }

  // Shot 4 (Meeting Room Deadpan Double Line: Podium Laptop -> Giant Red Projector Reveal!)
  if (id === 4) {
    const snapped = t >= SNAP_T;
    // Nam beside/behind meeting podium laptop (x = 9.65, z = -33.85)
    out.places.push(
      person(cam, NAM_WHO, 9.65, D0, -33.85, { side: false, mirror: false }, {
        mode: "stand",
        expr: snapped ? "jawdrop" : "nervous_smile",
        tilt: snapped ? 4 : -2,
        headTilt: snapped ? 5 : -2,
        blink: lidAt(t, 1, [SNAP_T]),
        facing: 1,
      }, {}),
    );
    blob(out, 9.65, D0, -33.85);

    // Boss (LECTURER) standing beside podium with generous right frame margin
    out.places.push(
      person(cam, BOSS_WHO, 8.28, D0, -34.15, { side: false, mirror: false }, {
        mode: "stand",
        expr: snapped ? "deadpan" : "stern",
        look: 1,
        tilt: snapped ? 2 : 0,
        blink: lidAt(t, 2, [SNAP_T]),
        facing: 1,
      }, {}),
    );
    blob(out, 8.28, D0, -34.15);

    // 2 seated team members on clean bench at z = -38.8 (visible after pull-back, full bodies inside frame!)
    if (snapped) {
      for (const [k, tx] of [[0, 9.55], [2, 11.45]] as const) {
        out.places.push(
          person(cam, TM_WHO(k), tx, D0 + 0.42, -38.8, { side: false, mirror: false }, {
            mode: "sit",
            expr: k === 0 ? "shock" : "deadpan",
            blink: lidAt(t, 10 + k, [SNAP_T]),
            facing: 0,
          }, {}, 0.92),
        );
      }
    }

    if (!snapped) {
      const swu = q((t * 2.8) % 1, 20);
      out.fx.push({
        key: `sweat4_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
        x: 9.65, y: D0 + 2.02, z: -33.85, w: 0.62, h: 0.62,
      });
    } else {
      const au = q((t * 2.4) % 1, 20);
      out.fx.push({
        key: `alert4_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
        x: 8.28, y: D0 + 2.38, z: -34.15, w: 0.68, h: 0.78,
      });
    }
    return out;
  }

  // Shot 5 (Callback Twist — 2:00 AM Night Desk Checking Camp Again!)
  if (id === 5) {
    const twisted = t >= TWIST_T;
    const ph = q((t * (twisted ? 3.2 : 1.6)) % 1, 24);
    out.places.push(
      person(cam, NAM_PJ, BX + 2.15, D0 - 0.04, 1.88, { side: false, mirror: false }, {
        mode: "stand",
        expr: twisted ? "shock" : "nervous_smile",
        prop: ["type", ph],
        tilt: twisted ? 4 : 1,
        headTilt: twisted ? -4 : 2,
        blink: lidAt(t, 1, [TWIST_T]),
        facing: -1,
      }, {}),
    );
    const swu = q((t * 2.6) % 1, 20);
    out.fx.push({
      key: `sweat5_${swu}`, cw: 260, ch: 260, draw: (p) => fxSweat(p, swu),
      x: BX + 2.15, y: D0 + 1.92, z: 1.85, w: 0.64, h: 0.64,
    });
    if (twisted) {
      const au = q((t * 2.4) % 1, 20);
      out.fx.push({
        key: `alert5_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
        x: BX + 2.68, y: D0 + 1.72, z: 1.28, w: 0.54, h: 0.62,
      });
    }
    return out;
  }

  return out;
};

export { FPS };
