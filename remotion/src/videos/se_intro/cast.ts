// Cast staging as lit flat sprites in the 3D world for "Cây Cầu Phần Mềm" (Công nghệ Phần mềm short).
// Characters are yaw-only billboards shaded by cardShade() on layer NOINK; standing/walking ones get soft multiply
// contact blobs (+ sun-direction tail by day). 2D critters & effects are unlit cards on NOINK.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, NAM, TEAMMATE, LECTURER, QA_TESTER, ENGINEER, spectator, userAvatar,
  fxBurst, fxPuff, fxStars, fxCreak, fxShadow, fxContact, fxBug, fxZap, fxSparkle, fxSmokePuff, fxAlertSign, fxCheck,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, SHOTS, BLAST_T, CRATE_T, WRENCH_T, BUGS_T, PRESS_T, SNAP, PILLAR_T, LAUNCH_T,
  V3, smooth, clamp01, BridgeState,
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
export const SU_SWING = 2.3 / 1830;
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
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing"; roll?: number; size?: [number, number, number];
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
const LEAD = 2 / FPS;
const LID = [0.5, 1, 1, 0.5];
const SWAPS: Record<number, number[]> = {
  1: [BLAST_T],
  4: [13.9, CRATE_T[0], CRATE_T[1], CRATE_T[2]],
  6: [WRENCH_T, BUGS_T],
  7: [PRESS_T, SNAP],
  11: [PILLAR_T[0], PILLAR_T[3]],
  13: [LAUNCH_T],
};
const lidAt = (t: number, i: number, swaps: number[] = [], fast = false) => {
  const f = Math.round(t * FPS);
  for (const ts of swaps) { const k = f - Math.round((ts - LEAD) * FPS) + 1; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += fast ? Math.round(14 + 14 * hh(i * 31 + n, 13)) : Math.round(15 + 54 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1): Place => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d, !!cam.fastMode);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = ((who.i * 5 + 3) % 7) + 1;
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return {
    key, x, y, z, scale, mirror,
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
const NAM_WHO: Who = { i: 1, o: NAM, okey: "nam" };
const LEC_WHO: Who = { i: 2, o: LECTURER, okey: "lec" };
const QA_WHO: Who = { i: 3, o: QA_TESTER, okey: "qa" };
const ENG_WHO: Who = { i: 4, o: ENGINEER, okey: "eng" };
const TM_WHO = (k: number): Who => ({ i: 10 + k, o: TEAMMATE[k], okey: `tm${k}` });

export const stage = (id: number, t: number, _b: BridgeState, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  const sw = SWAPS[id] ?? [];

  // Shot 1: Hook — Launchpad engineer + blast effects
  if (id === 1) {
    const blasted = t >= BLAST_T - LEAD;
    const ex = -216.8 + (blasted ? 0.45 * smooth((t - BLAST_T) / 0.25) : 0);
    const ez = -222.2;
    const ey = D0 + 0.22;
    out.places.push(person(cam, ENG_WHO, ex, ey, ez, { side: false, mirror: false }, {
      mode: "stand",
      expr: blasted ? "shock" : "panicked",
      wave: q(Math.sin(t * 14), 30),
      tilt: blasted ? 12 : -4,
      blink: lidAt(t, 4, sw),
      facing: -1,
    }, {}));
    blob(out, ex, ey, ez);

    if (!blasted) {
      const cu = q((t * 1.6) % 1, 30);
      out.fx.push({ key: `creak${cu}`, cw: 300, ch: 300, draw: (p) => fxCreak(p, cu), x: -221.4, y: D0 + 3.0, z: -219.3, w: 0.75, h: 0.75 });
      const au = q((t * 2.2) % 1, 20);
      out.fx.push({ key: `alert${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au), x: -221.3, y: D0 + 3.85, z: -219.3, w: 0.85, h: 0.98 });
    } else {
      const bu = clamp01((t - BLAST_T) / 0.65);
      if (bu < 1) {
        out.fx.push({ key: `rburst1_${q(bu, 30)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(bu, 30), "#ffdd78", 12, 55, 235), x: -220.0, y: D0 + 6.6, z: -220.0, w: 4.8, h: 4.8 });
        out.fx.push({ key: `rburst2_${q(bu, 30)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(bu, 30), "#ff9452", 10, 40, 210), x: -219.0, y: D0 + 7.4, z: -220.6, w: 3.8, h: 3.8 });
      }
      for (let k = 0; k < 4; k++) {
        const pu = clamp01((t - BLAST_T - k * 0.14) / 1.3);
        if (pu > 0 && pu < 1) {
          out.fx.push({
            key: `rpuff${k}_${q(pu, 25)}`, cw: 300, ch: 300, draw: (p) => fxSmokePuff(p, q(pu, 25)),
            x: -220.0 + (k - 1.5) * 1.1, y: D0 + 6.2 + pu * 3.8, z: -220.0 + (k % 2 ? 0.6 : -0.6), w: 3.4, h: 3.4, soft: true,
          });
        }
      }
    }
    return out;
  }

  // Shot 2 & Shot 3: Nam at Dev Desk (-8.05, D0, -35.25)
  if (id === 2 || id === 3) {
    const typing = id === 2;
    const expr: Expr = typing ? "smug" : "proud";
    const prop = typing ? (["type", q((t * 2.2) % 1, 24)] as ["type", number]) : null;
    out.places.push(person(cam, NAM_WHO, -8.05, D0, -35.25, { side: false, mirror: false }, {
      mode: "stand",
      expr,
      prop,
      headTilt: typing ? 2 : -4,
      tilt: typing ? 3 : -3,
      blink: lidAt(t, 1, sw),
      facing: 0,
    }, {}));
    blob(out, -8.05, D0, -35.25);
    return out;
  }

  // Shot 4: Feature Creep — Nam on starter deck (-1.5, D0, -21.2) dodging 3 falling crates
  if (id === 4) {
    const sweatAt = 13.9 - LEAD, c0 = CRATE_T[0] - LEAD, c1 = CRATE_T[1] - LEAD, c2 = CRATE_T[2] - LEAD;
    const expr: Expr = t < sweatAt ? "proud" : t < c0 ? "sweat" : t < c2 ? "panicked" : "shock";
    const recoil = t >= c0 ? -7 * Math.min(1, (t - c0) / 0.25) : 0;
    out.places.push(person(cam, NAM_WHO, -1.5, D0, -21.2, { side: false, mirror: false }, {
      mode: "stand",
      expr,
      tilt: recoil,
      wave: t >= c0 ? q(Math.sin(t * 14), 24) : undefined,
      blink: lidAt(t, 1, sw),
      facing: 1,
    }, {}));
    blob(out, -1.5, D0, -21.2);

    CRATE_T.forEach((ct, idx) => {
      const landT = ct + 0.26;
      const du = clamp01((t - landT) / 0.55);
      if (du > 0 && du < 1) {
        out.fx.push({
          key: `cpuff_${q(du, 25)}`, cw: 300, ch: 300, draw: (p) => fxPuff(p, q(du, 25)),
          x: idx === 0 ? -0.55 : idx === 1 ? 0.5 : -0.05, y: D0 + idx * 1.35 + 0.4, z: -15.7, w: 2.0, h: 2.0, soft: true,
        });
      }
      if (t >= ct - LEAD && t < ct + 0.65) {
        const au = q(((t - ct) * 3) % 1, 20);
        out.fx.push({
          key: `calert_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au),
          x: idx === 0 ? -0.6 : idx === 1 ? 0.55 : 0, y: D0 + 2.4 + idx * 1.2, z: -16.4, w: 0.75, h: 0.85,
        });
      }
    });
    return out;
  }

  // Shot 5: Team without Git — Nam + 3 teammates rushing out of sync ahead of chaos blocks
  if (id === 5) {
    const enter = smooth((t - 18.0) / 1.1);
    const nx = -1.4;
    out.places.push(person(cam, NAM_WHO, nx, D0, -25.6, { side: false, mirror: false }, {
      mode: "stand",
      expr: "panicked",
      wave: q(Math.sin(t * 13), 24),
      tilt: -4,
      blink: lidAt(t, 1, sw),
      facing: 1,
    }, {}));
    blob(out, nx, D0, -25.6);

    const tmSpots: [number, number, number, Expr, number][] = [
      [1.4 - (1 - enter) * 1.2, D0, -24.5, "confused", 1.8],
      [-1.3 + (1 - enter) * 1.0, D0, -23.4, "panicked", -1.6],
      [1.2 - (1 - enter) * 1.0, D0, -21.2, "focused", 1.5],
    ];
    tmSpots.forEach(([x, y, z, ex, dir], k) => {
      const ph = q(((t * 1.4 + k * 0.33) % 1), 60);
      const view = viewOf(cam, x, z, dir, 0);
      out.places.push(person(cam, TM_WHO(k), x, y, z, view, {
        mode: "march", phase: ph, expr: ex, blink: lidAt(t, 10 + k, sw), lift: 48,
      }, {
        mode: "march", phase: ph, expr: ex, blink: lidAt(t, 10 + k, sw), stride: view.fs, stomp: 1.1,
      }));
      blob(out, x, y, z);
    });
    return out;
  }

  // Shot 6: Bugs multiply — Nam swings wrench at f713, bugs swarm teammates at f772
  if (id === 6) {
    const nF = (t - WRENCH_T) * FPS;
    const wk = nF >= -10 && nF < -6 ? smooth((nF + 10) / 4) * 0.0 : nF >= -6 && nF < 0 ? 0.0 : nF >= 0 && nF < 5 ? smooth(nF / 3) : 1.0;
    const wind = nF >= -10 && nF < 0 ? clamp01((nF + 10) / 4) : 1;
    const wrenchK = nF < -10 ? 0.8 : nF < 0 ? 0.8 * (1 - wind) : Math.min(1, wk);
    const hit = t >= WRENCH_T - LEAD;
    const bugsOut = t >= BUGS_T - LEAD;

    out.places.push(person(cam, NAM_WHO, -0.5, D0, -25.4, { side: false, mirror: false }, {
      mode: "stand",
      expr: bugsOut ? "shock" : hit ? "panicked" : "focused",
      prop: ["wrench", q(wrenchK, 24)],
      tilt: hit ? -5 : 4,
      blink: lidAt(t, 1, sw),
      facing: 1,
    }, {}));
    blob(out, -0.5, D0, -25.4);

    if (t >= WRENCH_T && t < WRENCH_T + 0.35) {
      const bu = (t - WRENCH_T) / 0.35;
      out.fx.push({ key: `wburst_${q(bu, 25)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(bu, 25), "#ffd86b"), x: -0.05, y: D0 + 1.45, z: -24.6, w: 1.15, h: 1.15 });
    }

    const tms: [number, number, Expr][] = [
      [1.15, -23.6, bugsOut ? "dazed" : "nervous"],
      [-1.15, -21.2, bugsOut ? "shock" : "confused"],
      [1.1, -18.8, bugsOut ? "panicked" : "nervous"],
    ];
    tms.forEach(([tx, tz, ex], k) => {
      out.places.push(person(cam, TM_WHO(k), tx, D0, tz, { side: false, mirror: false }, {
        mode: "stand", expr: ex, wave: bugsOut ? q(Math.sin(t * 15 + k), 24) : undefined, blink: lidAt(t, 10 + k, sw),
      }, {}));
      blob(out, tx, D0, tz);
      if (bugsOut && k === 0) {
        const su = q((t * 1.1) % 1, 24);
        out.fx.push({ key: `stars_${su}`, cw: 420, ch: 210, draw: (p) => fxStars(p, su), x: tx, y: D0 + 1.98, z: tz, w: 0.72, h: 0.36 });
      }
    });

    if (bugsOut) {
      const bu = clamp01((t - BUGS_T) / 0.5);
      for (let i = 0; i < 6; i++) {
        const ang = t * (4.2 + (i % 3)) + i * 1.05;
        const rad = 0.45 + 1.0 * bu + (i % 3) * 0.2;
        const bx = 0.1 + Math.cos(ang) * rad * 0.85;
        const bz = -24.4 + Math.sin(ang) * rad * 1.0 + (i % 3) * 0.65;
        const by = D0 + 1.3 + Math.sin(t * 8 + i * 1.3) * 0.35 + (i % 2) * 0.3;
        const ph = q((t * 4 + i * 0.2) % 1, 20);
        out.fx.push({
          key: `bug_${i % 2}_${ph}`, cw: 300, ch: 300, draw: (p) => fxBug(p, ph, i % 2),
          x: bx, y: by, z: bz, w: 0.52, h: 0.52, rot: Math.sin(t * 10 + i) * 0.22,
        });
      }
    }
    return out;
  }

  // Shot 7: Snap — Podium Demo Day collapse
  if (id === 7) {
    const pressed = t >= PRESS_T - LEAD;
    const snapped = t >= SNAP - LEAD;
    const slamT = clamp01((t - (PRESS_T - 0.15)) / 0.18);
    const slamProp: ["hammer", number] | null = !snapped && t >= PRESS_T - 0.2 ? ["hammer", q(slamT, 20)] : null;
    // Wait: use clean arm reach without hammer head: wave/stand for Nam pressing button
    void slamProp;
    out.places.push(person(cam, NAM_WHO, 10.25, D0, -34.2, { side: false, mirror: false }, {
      mode: "stand",
      expr: snapped ? "jawdrop" : pressed ? "shock" : "sweat",
      tilt: snapped ? -7 : pressed ? 5 : 0,
      wave: snapped ? q(0.6, 10) : undefined,
      blink: lidAt(t, 1, sw),
      facing: -1,
    }, {}));
    blob(out, 10.25, D0, -34.2);

    out.places.push(person(cam, LEC_WHO, 8.7, D0, -34.2, { side: false, mirror: false }, {
      mode: "stand",
      expr: snapped ? "jawdrop" : "stern",
      tilt: snapped ? -5 : 0,
      blink: lidAt(t, 2, sw),
      facing: 1,
    }, {}));
    blob(out, 8.7, D0, -34.2);

    if (t >= SNAP) {
      for (let k = 0; k < 4; k++) {
        const pu = clamp01((t - SNAP - k * 0.08) / 0.85);
        if (pu > 0 && pu < 1) {
          out.fx.push({
            key: `spuff_${q(pu, 25)}`, cw: 300, ch: 300, draw: (p) => fxPuff(p, q(pu, 25)),
            x: (k - 1.5) * 1.4, y: D0 + 1.5 - pu * 1.2, z: -18 + k * 4.5, w: 3.4, h: 3.4, soft: true,
          });
        }
      }
    }
    return out;
  }

  // Shot 8: Deadpan 1 — Tight CU on Nam beside/above smoking laptop
  if (id === 8) {
    out.places.push(person(cam, NAM_WHO, 9.95, D0, -34.25, { side: false, mirror: false }, {
      mode: "stand",
      expr: "nervous_smile",
      tilt: 3,
      headTilt: -3,
      blink: lidAt(t, 1, sw, true),
      facing: -1,
    }, {}));
    blob(out, 9.95, D0, -34.25);
    for (let k = 0; k < 3; k++) {
      const su = q(((t * 0.8 + k * 0.33) % 1), 24);
      out.fx.push({
        key: `lsmoke_${su}`, cw: 300, ch: 300, draw: (p) => fxSmokePuff(p, su),
        x: 9.55 + (k - 1) * 0.08, y: D0 + 1.48, z: -34.95, w: 0.65, h: 0.65, soft: true,
      });
    }
    return out;
  }

  // Shot 9: Deadpan 2 — Giant error projector reveal + Lecturer deadpan + single clean seated spectator row
  if (id === 9) {
    out.places.push(person(cam, NAM_WHO, 9.95, D0, -34.25, { side: false, mirror: false }, {
      mode: "stand", expr: "nervous_smile", tilt: 4, blink: lidAt(t, 1, sw), facing: 1,
    }, {}));
    blob(out, 9.95, D0, -34.25);

    out.places.push(person(cam, LEC_WHO, 12.3, D0, -34.5, { side: false, mirror: false }, {
      mode: "stand", expr: "deadpan", look: 1, blink: lidAt(t, 2, sw), facing: 1,
    }, {}));
    blob(out, 12.3, D0, -34.5);

    const seats: [number, number][] = [
      [10.0, -41.2], [11.8, -41.2], [13.4, -41.2],
    ];
    seats.forEach(([sx, sz], i) => {
      out.places.push(person(cam, { i: 40 + i, o: spectator(i), okey: `sp${i}` }, sx, D0 + 0.5, sz, { side: false, mirror: false }, {
        mode: "sit", expr: i % 2 ? "shock" : "neutral", blink: lidAt(t, 40 + i, sw), facing: 1,
      }, {}));
    });

    const au = q((t * 2.0) % 1, 20);
    out.fx.push({ key: `palert_${au}`, cw: 260, ch: 300, draw: (p) => fxAlertSign(p, au), x: 14.0, y: D0 + 5.7, z: -33.6, w: 1.0, h: 1.15 });
    return out;
  }

  // Shot 10: Golden Bridge Analogy — Lecturer with blueprint + Nam listening on bank
  if (id === 10) {
    out.places.push(person(cam, LEC_WHO, 8.7, D0, -31.5, { side: false, mirror: false }, {
      mode: "stand", expr: "calm", prop: "blueprint", blink: lidAt(t, 2, sw), facing: -1,
    }, {}));
    blob(out, 8.7, D0, -31.5);

    out.places.push(person(cam, NAM_WHO, 9.9, D0, -31.8, { side: false, mirror: false }, {
      mode: "stand", expr: "curious", blink: lidAt(t, 1, sw), facing: -1,
    }, {}));
    blob(out, 9.9, D0, -31.8);
    return out;
  }

  // Shot 11: 5 SE Pillars along the Golden Bridge
  if (id === 11) {
    // Pillar 1 (z = -18): Lecturer + Nam discussing requirements
    out.places.push(person(cam, LEC_WHO, -1.05, D0, -18.5, { side: false, mirror: false }, {
      mode: "stand", expr: "calm", prop: "blueprint", blink: lidAt(t, 2, sw), facing: 1,
    }, {}));
    blob(out, -1.05, D0, -18.5);
    out.places.push(person(cam, NAM_WHO, 0.95, D0, -18.3, { side: false, mirror: false }, {
      mode: "stand", expr: t >= PILLAR_T[0] - LEAD ? "smile" : "curious", blink: lidAt(t, 1, sw), facing: -1,
    }, {}));
    blob(out, 0.95, D0, -18.3);

    // Pillar 3 (z = 0): 3 Teammates collaborating calmly over Git
    [[-1.2, 0.2, "focused"], [0.0, 1.1, "smile"], [1.2, 0.2, "calm"]].forEach(([tx, tz, ex], k) => {
      out.places.push(person(cam, TM_WHO(k as number), tx as number, D0, tz as number, { side: false, mirror: false }, {
        mode: "stand", expr: ex as Expr, blink: lidAt(t, 10 + k, sw),
      }, {}));
      blob(out, tx as number, D0, tz as number);
    });

    // Pillar 4 (z = 9): QA tester with magnifying glass zapping a bug
    const zapped = t >= PILLAR_T[3] - LEAD;
    out.places.push(person(cam, QA_WHO, 0.65, D0, 8.8, { side: false, mirror: false }, {
      mode: "stand", expr: zapped ? "alert" : "focused", prop: "magnifier", blink: lidAt(t, 3, sw), facing: -1,
    }, {}));
    blob(out, 0.65, D0, 8.8);
    if (t < PILLAR_T[3] + 0.35) {
      const ph = q((t * 4.5) % 1, 20);
      out.fx.push({ key: `qabug_${ph}`, cw: 300, ch: 300, draw: (p) => fxBug(p, ph, 0), x: -0.75, y: D0 + 1.25, z: 8.6, w: 0.72, h: 0.72 });
    }
    if (t >= PILLAR_T[3] - LEAD && t < PILLAR_T[3] + 0.4) {
      const zu = clamp01((t - (PILLAR_T[3] - LEAD)) / 0.4);
      out.fx.push({ key: `qazap_${q(zu, 24)}`, cw: 400, ch: 400, draw: (p) => fxZap(p, q(zu, 24)), x: -0.25, y: D0 + 1.35, z: 8.7, w: 1.6, h: 1.6 });
    }

    // Pillar 5 (z = 18): Green checkmark badge on deployment ("vận hành")
    if (t >= PILLAR_T[4] - LEAD) {
      const cu = clamp01((t - (PILLAR_T[4] - LEAD)) / 0.4);
      out.fx.push({ key: `pcheck_${q(cu, 20)}`, cw: 260, ch: 260, draw: (p) => fxCheck(p, q(cu, 20)), x: 0, y: D0 + 2.25, z: 18.0, w: 1.15, h: 1.15 });
    }
    return out;
  }

  // Shot 12: Consequence — Nam & team relaxed on balcony + stream of users crossing bridge
  if (id === 12) {
    const by = D0 + 1.4;
    const team: [Who, number, number, Expr][] = [
      [NAM_WHO, -17.0, -31.0, "happy"],
      [TM_WHO(0), -16.0, -30.9, "proud"],
      [TM_WHO(1), -15.0, -31.1, "relief"],
      [TM_WHO(2), -14.0, -30.9, "smile"],
    ];
    team.forEach(([who, x, z, expr]) => {
      out.places.push(person(cam, who, x, by, z, { side: false, mirror: false }, {
        mode: "stand", expr, blink: lidAt(t, who.i, sw), facing: 1,
      }, {}));
      blob(out, x, by, z);
    });

    // Clean stream of happy users strolling smoothly across the operational bridge
    for (let i = 0; i < 10; i++) {
      const dir = i % 2 ? -1 : 1;
      const laneX = i % 2 ? -1.45 : 1.45;
      const sp = 1.4 + (i % 3) * 0.25;
      const z = ((((t * sp * dir + i * 5.1) % 48) + 48) % 48) - 24;
      const ph = q((t * sp / 1.4 + i * 0.21) % 1, 60);
      const view = viewOf(cam, laneX, z, 0, dir);
      const expr: Expr = i % 2 ? "grin" : "smile";
      out.places.push(person(cam, { i: 60 + i, o: userAvatar(i), okey: `ua${i % 6}` }, laneX, D0, z, view, {
        mode: "stroll", phase: ph, expr, blink: lidAt(t, 60 + i, sw),
      }, {
        mode: "stroll", phase: ph, expr, blink: lidAt(t, 60 + i, sw), stride: view.fs,
      }));
      blob(out, laneX, D0, z);
    }
    return out;
  }

  // Shot 13: Callback Twist — Smooth mini rocket launch, Lecturer thumbs-up, teammates clapping
  if (id === 13) {
    const launched = t >= LAUNCH_T - LEAD;
    out.places.push(person(cam, NAM_WHO, 10.2, D0, -34.2, { side: false, mirror: false }, {
      mode: "stand",
      expr: launched ? "grin" : "proud",
      wave: launched ? q(0.5 + 0.5 * Math.sin(t * 9), 20) : undefined,
      blink: lidAt(t, 1, sw),
      facing: -1,
    }, {}));
    blob(out, 10.2, D0, -34.2);

    out.places.push(person(cam, LEC_WHO, 8.6, D0, -34.1, { side: false, mirror: false }, {
      mode: "stand",
      expr: launched ? "smile" : "calm",
      prop: launched ? "thumbsup" : "blueprint",
      blink: lidAt(t, 2, sw),
      facing: 1,
    }, {}));
    blob(out, 8.6, D0, -34.1);

    [[9.35, -32.6], [10.95, -32.7]].forEach(([tx, tz], k) => {
      out.places.push(person(cam, TM_WHO(k), tx, D0, tz, { side: false, mirror: false }, {
        mode: "stand",
        expr: launched ? "happy" : "smile",
        prop: launched ? ["clap", q((t * 2.5 + k * 0.2) % 1, 20)] : null,
        blink: lidAt(t, 10 + k, sw),
      }, {}));
      blob(out, tx, D0, tz);
    });

    if (t >= LAUNCH_T) {
      const dt = t - LAUNCH_T;
      const lift = smooth(dt / 2.6) * 9.5 + dt * 0.8;
      const spu = q((t * 2.4) % 1, 24);
      out.fx.push({
        key: `rspark_${spu}`, cw: 320, ch: 420, draw: (p) => fxSparkle(p, spu),
        x: 10.45, y: D0 + 0.9 + lift, z: -34.6, w: 1.15, h: 1.5,
      });
      if (dt < 2.2) {
        const cu = clamp01(dt / 0.35);
        out.fx.push({
          key: `fcheck_${q(cu, 20)}`, cw: 260, ch: 260, draw: (p) => fxCheck(p, q(cu, 20)),
          x: 10.6, y: D0 + 2.55, z: -34.4, w: 0.78, h: 0.78,
        });
      }
    }
    return out;
  }

  return out;
};

export { FPS };
