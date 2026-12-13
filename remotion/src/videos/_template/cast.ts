// Cast staging as lit flat sprites in the 3D world.
// Characters are yaw-only billboards shaded by cardShade() on layer NOINK; standing/walking ones get soft multiply
// contact blobs (+ sun-direction tail by day). 2D critters & effects are unlit cards on NOINK.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, NAM, TEAMMATE, LECTURER, QA_TESTER, ENGINEER, spectator, userAvatar,
  fxBurst, fxPuff, fxStars, fxCreak, fxShadow, fxContact, fxBug, fxZap, fxSparkle, fxSmokePuff, fxAlertSign, fxCheck,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import { FPS, D0, SHOTS, clamp01, BridgeState } from "./story";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// Keep reusable fx helpers imported & ready for scene customization
void fxBurst; void fxPuff; void fxStars; void fxCreak; void fxBug; void fxZap;
void fxSparkle; void fxSmokePuff; void fxAlertSign; void fxCheck;
void spectator; void userAvatar;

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
export const SU_SWING = 2.3 / 1830;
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
  geo?: "body" | "swing";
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
let LNAME: "day" | "golden" = "day";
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

export const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x;
  const tz = cam.pos.z - z;
  const tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return {
    side: c < 0.57,
    mirror: dx * cam.right.x + dz * cam.right.z < 0,
    fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20,
  };
};

// ---------------- blinks & reaction timing ----------------
const LEAD = 2 / FPS;
const LID = [0.5, 1, 1, 0.5];
const SWAPS: Record<number, number[]> = {};
export const lidAt = (t: number, i: number, swaps: number[] = [], fast = false) => {
  const f = Math.round(t * FPS);
  for (const ts of swaps) {
    const k = f - Math.round((ts - LEAD) * FPS) + 1;
    if (k >= 0 && k < 4) return LID[k];
  }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += fast ? Math.round(14 + 14 * hh(i * 31 + n, 13)) : Math.round(15 + 54 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

export type Who = { i: number; o: Outfit; okey: string };
export const person = (
  cam: CamInfo,
  who: Who,
  x: number,
  y: number,
  z: number,
  view: { side: boolean; mirror: boolean },
  fo: FrontOpts,
  so: SideOpts,
  scale = 1,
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
    draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)),
    size: [w, h, k],
  };
};

// Ground contact shadow (+ directional tail by day)
const CONTACT: Record<"day" | "golden", [number, number, number]> = {
  day: [0.2, 0.21, 0.33],
  golden: [0.24, 0.2, 0.33],
};
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => {
  const c = clamp01(v);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
};
const hexOf = (c: [number, number, number], k: number) =>
  "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");

export const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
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

// ---------------- reusable cast definitions ----------------
export const NAM_WHO: Who = { i: 1, o: NAM, okey: "nam" };
export const LEC_WHO: Who = { i: 2, o: LECTURER, okey: "lec" };
export const QA_WHO: Who = { i: 3, o: QA_TESTER, okey: "qa" };
export const ENG_WHO: Who = { i: 4, o: ENGINEER, okey: "eng" };
export const TM_WHO = (k: number): Who => ({ i: 10 + k, o: TEAMMATE[k % TEAMMATE.length], okey: `tm${k}` });

// ---------------- 3-shot starter staging ----------------
export const stage = (id: number, t: number, _b: BridgeState, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS.find((sh) => sh.id === id) ?? SHOTS[0];
  LNAME = s.light;
  findSun(cam, SUN);
  const sw = SWAPS[id] ?? [];

  if (id === 1) {
    const expr: Expr = t >= 1.0 ? "smile" : "curious";
    out.places.push(
      person(cam, NAM_WHO, -8.05, D0, -35.25, { side: false, mirror: false }, {
        mode: "stand",
        expr,
        headTilt: 2,
        blink: lidAt(t, 1, sw),
        facing: 0,
      }, {}),
    );
    blob(out, -8.05, D0, -35.25);
    return out;
  }

  if (id === 2) {
    out.places.push(
      person(cam, NAM_WHO, -8.05, D0, -35.25, { side: false, mirror: false }, {
        mode: "stand",
        expr: "focused",
        prop: ["type", q((t * 2.2) % 1, 24)],
        tilt: 3,
        blink: lidAt(t, 1, sw),
        facing: 0,
      }, {}),
    );
    blob(out, -8.05, D0, -35.25);

    out.places.push(
      person(cam, TM_WHO(0), -6.5, D0, -34.7, { side: false, mirror: false }, {
        mode: "stand",
        expr: "smile",
        blink: lidAt(t, 10, sw),
        facing: -1,
      }, {}),
    );
    blob(out, -6.5, D0, -34.7);
    return out;
  }

  // Shot 3: Golden hour establishing payoff at bridge entrance
  out.places.push(
    person(cam, NAM_WHO, -1.1, D0, -25.2, { side: false, mirror: false }, {
      mode: "stand",
      expr: "proud",
      blink: lidAt(t, 1, sw),
      facing: 1,
    }, {}),
  );
  blob(out, -1.1, D0, -25.2);

  out.places.push(
    person(cam, LEC_WHO, 1.1, D0, -25.2, { side: false, mirror: false }, {
      mode: "stand",
      expr: "calm",
      prop: "blueprint",
      blink: lidAt(t, 2, sw),
      facing: -1,
    }, {}),
  );
  blob(out, 1.1, D0, -25.2);
  return out;
};

export { FPS };
