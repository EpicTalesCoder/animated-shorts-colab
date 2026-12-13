// 3D world for "Nỗi Khổ Dân UA Check Camp Mỗi Ngày" (UACampShort):
// - Zone 1 (BX = -80, D0, 0): Cozy bedroom (bed + bedside laptop + 6:00 sunrise clock for Shot 1;
//   2:00 AM night desk + glowing mixed dashboard + 3 stacked coffee mugs for Shot 5).
// - Zone 2 (-10, D0, -36): UA War-Room Desk + scale button + 3 vibrating alarm clocks + Giant Live Dashboard Wall (green -> red crash!).
// - Zone 3 (0, D0, -24): Campus plaza walkway + suspension bridge + dropping/tipping campaign crates (coin/cart/warning).
// - Zone 4 (10, D0, -35): Meeting Room Podium + laptop + Giant Red Crash Projector Screen + front bench.
import * as THREE from "three";
import { Batch, Strand, boxGeo, V, lam, buildTown, flagTex, Kit, Ray, kitClone } from "./build";
import {
  setFastTextures, planksHD, beamHD, stoneHD, cobbleHD, grassHD, chainHD, waterNear, waterFar, cloudHD,
  woodDeskHD, monitorTex, uaDashTex, crateIconTex, warningBlockTex, alarmFaceTex, rugHD, blanketQuiltHD,
  bedroomWallHD, paintingTex,
} from "./paint";
import { LIGHTS, LOOK, LightPreset, WorldLook } from "./lights";
import { TONE, CHAR, LFB, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import {
  FPS, D0, BX, SHOTS, SCALE_T, CRASH_T, ALARM2_T, CRATE_DROP_T,
  clockHourAt, camAt, V3, smooth, clamp01, FOREGROUND, ShotDef,
} from "./story";

export const loadKit = (): Promise<Kit> => Promise.resolve({});

const NZ = 121;
const ZS = Array.from({ length: NZ }, (_, j) => -30 + j * 0.5);
const POSTS = Array.from({ length: 41 }, (_, k) => -30 + k * 1.5);
const HANG = Array.from({ length: 35 }, (_, k) => -25.5 + k * 1.5);
const CZ = Array.from({ length: 73 }, (_, k) => -27 + k * 0.75);
const TOP = 16.6;
const catY = (z: number) => 8.6 + 8.0 * (z / 27) ** 2;

const texLocalCache = new Map<string, THREE.CanvasTexture>();
function ctexLocal(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  let t = texLocalCache.get(key);
  if (!t) {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    draw(cv.getContext("2d")!);
    t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    texLocalCache.set(key, t);
  }
  return t;
}
const discTex = () => ctexLocal("uaSunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctexLocal("uaSunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
    im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});

const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a; f < s.b; f += 3) {
    const c = camAt(s.id, f), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    if (len < 1e-4) continue;
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]]) {
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
    }
  }
  return out;
};

type ClockRig = {
  grp: THREE.Group;
  bodyGrp: THREE.Group;
  snoozeBtn: THREE.Mesh;
  hourPivot: THREE.Group;
  minPivot: THREE.Group;
};

export class World {
  root = new THREE.Group();
  private fastMode: boolean;
  private pool: Pool;
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite;
  private sunHalo: THREE.Sprite;
  private sunFwdCache = new Map<number, [number, number]>();
  private clouds: THREE.Mesh[] = [];
  private cloudMaps: Record<"day" | "golden" | "night", THREE.Texture[]>;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];

  // Zone 1: Bedroom & Night Desk
  private blanketGrp = new THREE.Group();
  private bedClock: ClockRig;
  private deskClock: ClockRig;
  private mug3Grp = new THREE.Group();
  private nightStars: THREE.Mesh[] = [];

  // Zone 2: UA War-Room Desk + Giant Dashboard (green -> red crash) + Scale Button + 3 Alarm Clocks
  private dashScreenMat: THREE.MeshBasicMaterial;
  private dashGreenTex: THREE.CanvasTexture;
  private dashRedTex: THREE.CanvasTexture;
  private scaleBtn: THREE.Mesh;
  private scaleBtnMat: THREE.MeshLambertMaterial;
  private warAlarms: { rig: ClockRig; x0: number; y0: number; z0: number; delay: number; tilt: number }[] = [];

  // Zone 3: Plaza Chaos Campaign Crates + Bridge
  private bridgeGrp = new THREE.Group();
  private deckTop: THREE.BufferGeometry;
  private deckSide: THREE.BufferGeometry;
  private posts: THREE.InstancedMesh;
  private ribs: THREE.InstancedMesh;
  private hangers: THREE.InstancedMesh;
  private rails: Strand[] = [];
  private chains: Strand[] = [];
  private stays: Strand[] = [];
  private flags: THREE.Mesh[] = [];
  private chaosCrates: { mesh: THREE.Mesh; x: number; z: number; yRest: number; dropDelay: number; rz: number }[] = [];

  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private sph = new THREE.Sphere();

  constructor(kit: Kit, fastMode = false) {
    this.fastMode = fastMode;
    setFastTextures(fastMode);
    this.pool = new Pool(fastMode);
    const R = this.root;

    // ---- sky + lights ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() },
      },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.sky.layers.set(NOINK);
    R.add(this.sky);

    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending,
    }));
    this.sunDisc.renderOrder = -0.5;
    this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) {
      m.frustumCulled = false;
      m.layers.set(NOINK);
      R.add(m);
    }

    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    const sMap = fastMode ? 1024 : 4096;
    this.sun.shadow.mapSize.set(sMap, sMap);
    R.add(this.hemi, this.sun, this.sun.target);

    this.cloudMaps = {
      day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)),
      golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)),
      night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud)),
    };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }),
      );
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d);
      m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m);
      R.add(m);
    }

    // Night stars visible outside bedroom window in Shot 5
    const starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.9, 2.2), fog: false });
    const starGeo = new THREE.SphereGeometry(0.45, 6, 6);
    for (let i = 0; i < 18; i++) {
      const st = new THREE.Mesh(starGeo, starMat);
      st.position.set(BX - 28 + (i % 6) * 11, D0 + 26 + ((i * 7) % 18), 160 + (i % 4) * 18);
      st.layers.set(NOINK);
      this.nightStars.push(st);
      R.add(st);
    }

    // ---- Shared Materials ----
    const b = new Batch();
    const grassM = lam("grassHD", () => ({ map: grassHD() }));
    const cobbleM = lam("cobbleHD", () => ({ map: cobbleHD() }));
    const floorM = lam("bedroomFloor", () => ({ map: planksHD() }));
    const woodM = lam("woodDeskHD", () => ({ map: woodDeskHD() }));
    const trimM = lam("beamHD", () => ({ map: beamHD() }));
    const wallM = lam("bedroomWallHD", () => ({ map: bedroomWallHD() }));
    const curtainM = lam("curtain", () => ({ color: "#c9684b" }));
    const ironM = lam("ironDark", () => ({ color: "#363b47" }));
    const creamM = lam("creamProp", () => ({ color: "#efe6d4" }));
    const stoneWallM = lam("wallHD", () => ({ map: stoneHD("wallHD", ["#c9bcaa", "#bfb19f", "#d1c5b4", "#b8aa97"], "#958776") }));
    const copeM = lam("copeHD", () => ({ map: stoneHD("copeHD", ["#e6dccd", "#ddd3c3", "#ece4d6", "#d6cbba"], "#aea293") }));
    const towerM = lam("towerHD", () => ({ map: stoneHD("towerHD") }));

    // ---- Campus Ground, River Banks, Cobble Plaza ----
    for (const s of [-1, 1]) {
      const zn = s * 30, zf = s * 900;
      b.add(s < 0 ? quadUp(-900, 900, zf, zn, 450, 217.5) : quadUp(-900, 900, zn, zf, 450, 217.5), grassM);
      b.add(s < 0 ? quadUp(-160, 160, -36.5, -30, 80, 1.625, 0.012) : quadUp(-160, 160, 30, 36.5, 80, 1.625, 0.012), cobbleM);
      b.add(boxGeo(V(-160, D0 - 6.5, s * 30.25 - 0.35), V(160, D0 + 0.02, s * 30.25 + 0.35), 20), stoneWallM);
    }
    // Solid grass terrace under Zone 1 Bedroom (BX = -80)
    b.add(quadUp(-140, -52, -30, 30, 22, 15, -0.10), grassM);
    // Wide open campus plaza pavement covering Zones 2, 3, 4 (x: -26..+26, z: -52..-20)
    b.add(quadUp(-26, 26, -52, -30, 13, 5.5, 0.022), cobbleM);
    b.add(quadUp(-4.8, 4.8, -30, -18, 2.4, 3, 0.025), cobbleM);

    // Bridge stone piers at z = +-27 (background landmark for Shot 3)
    for (const zc of [-27, 27]) {
      for (const x of [-2.7, 2.7]) {
        b.add(boxGeo(V(x - 0.9, D0 - 6, zc - 1.2), V(x + 0.9, 18, zc + 1.2), 2), towerM);
        b.add(boxGeo(V(x - 1.0, 17.9, zc - 1.3), V(x + 1.0, 18.6, zc + 1.3), 2), copeM);
        b.add(boxGeo(V(x - 0.5, 18.6, zc - 0.6), V(x + 0.5, 19.6, zc + 0.6), 2), towerM);
      }
      b.add(boxGeo(V(-2.0, 16.0, zc - 0.5), V(2.0, 17.9, zc + 0.5), 2), towerM);
      b.add(boxGeo(V(-0.07, 17.9, zc - 0.07), V(0.07, 21.4, zc + 0.07)), trimM);
    }

    // ---- Zone 1: Bedroom + Bed + Bedside Laptop + Nightstand + Night Desk (BX = -80, D0, 0) ----
    b.add(boxGeo(V(BX - 4.4, D0 - 0.18, -3.9), V(BX + 4.4, D0, 3.85), 2, true), floorM);
    const rugM = lam("rugHD", () => ({ map: rugHD() }));
    b.add(quadUp(BX - 2.6, BX + 2.6, -0.5, 2.7, 1, 1, 0.015), rugM);

    b.add(boxGeo(V(BX - 4.45, D0, -3.8), V(BX - 4.15, D0 + 4.4, 3.7), 2, true), wallM);
    b.add(boxGeo(V(BX + 4.15, D0, -3.8), V(BX + 4.45, D0 + 4.4, 3.7), 2, true), wallM);
    b.add(boxGeo(V(BX - 4.2, D0, 3.55), V(BX - 1.5, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX + 2.6, D0, 3.55), V(BX + 4.35, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX - 1.5, D0, 3.55), V(BX + 2.6, D0 + 1.05, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX - 1.5, D0 + 3.95, 3.55), V(BX + 2.6, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX - 1.65, D0 + 0.98, 3.42), V(BX + 2.75, D0 + 1.12, 3.95), 0, true), woodM);
    b.add(boxGeo(V(BX - 1.6, D0 + 3.88, 3.48), V(BX + 2.7, D0 + 4.02, 3.92), 0, true), woodM);
    b.add(boxGeo(V(BX - 1.6, D0 + 1.05, 3.48), V(BX - 1.45, D0 + 3.95, 3.92), 0, true), woodM);
    b.add(boxGeo(V(BX + 2.55, D0 + 1.05, 3.48), V(BX + 2.7, D0 + 3.95, 3.92), 0, true), woodM);
    b.add(boxGeo(V(BX + 0.50, D0 + 1.05, 3.65), V(BX + 0.60, D0 + 3.95, 3.75), 0), woodM);
    b.add(boxGeo(V(BX - 1.62, D0 + 1.12, 3.32), V(BX - 1.12, D0 + 3.92, 3.54), 0, true), curtainM);
    b.add(boxGeo(V(BX + 2.22, D0 + 1.12, 3.32), V(BX + 2.72, D0 + 3.92, 3.54), 0, true), curtainM);
    b.add(boxGeo(V(BX - 1.8, D0 + 3.96, 3.34), V(BX + 2.9, D0 + 4.06, 3.44), 0), ironM);
    b.add(boxGeo(V(BX - 4.16, D0 + 1.65, 0.35), V(BX - 4.08, D0 + 2.65, 1.75), 0, true), woodM);

    // Bed at [BX - 1.15, D0, 1.55]
    for (const [bx, bz, topY] of [
      [BX - 2.06, 2.8, 1.48], [BX - 0.24, 2.8, 1.48],
      [BX - 2.06, 0.26, 0.86], [BX - 0.24, 0.26, 0.86],
    ] as const) {
      b.add(boxGeo(V(bx - 0.08, D0, bz - 0.08), V(bx + 0.08, D0 + topY, bz + 0.08), 0, true), trimM);
    }
    b.add(boxGeo(V(BX - 2.06, D0 + 0.42, 2.74), V(BX - 0.24, D0 + 1.38, 2.88), 1, true), woodM);
    b.add(boxGeo(V(BX - 2.06, D0 + 0.36, 0.20), V(BX - 0.24, D0 + 0.78, 0.32), 1, true), woodM);
    b.add(boxGeo(V(BX - 2.08, D0 + 0.32, 0.26), V(BX - 0.22, D0 + 0.48, 2.82), 1, true), trimM);
    b.add(boxGeo(V(BX - 2.00, D0 + 0.48, 0.32), V(BX - 0.30, D0 + 0.74, 2.74), 0, true), lam("mattress", () => ({ color: "#f2ead9" })));
    const pil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), lam("pillow", () => ({ color: "#faf5ea" })));
    b.add(pil.geometry, pil.material as THREE.Material, new THREE.Matrix4().compose(V(BX - 1.12, D0 + 0.80, 2.42), new THREE.Quaternion(), V(1.42, 0.32, 0.85)));

    // Nightstand at [BX + 0.40, D0, 1.85] (holds 6:00 clock + bedside laptop for Shot 1!)
    b.add(boxGeo(V(BX - 0.04, D0, 1.36), V(BX + 0.88, D0 + 0.84, 2.26), 1, true), woodM);
    b.add(boxGeo(V(BX - 0.08, D0 + 0.80, 1.32), V(BX + 0.92, D0 + 0.87, 2.30), 1, true), trimM);
    // Open Bedside Laptop on left half of nightstand (x = BX + 0.14)
    b.add(boxGeo(V(BX - 0.06, D0 + 0.87, 1.56), V(BX + 0.40, D0 + 0.91, 1.90), 0), ironM);
    b.add(boxGeo(V(BX - 0.06, D0 + 0.91, 1.86), V(BX + 0.40, D0 + 1.24, 1.91), 0, true), ironM);

    // Night Dev Desk at [BX + 2.15, D0, 1.40] (Shot 5 Callback — 2:00 AM)
    b.add(boxGeo(V(BX + 1.22, D0 + 0.67, 0.96), V(BX + 3.08, D0 + 0.74, 1.76), 1, true), woodM);
    for (const lx of [BX + 1.32, BX + 2.98]) for (const lz of [1.04, 1.68]) {
      b.add(boxGeo(V(lx - 0.045, D0, lz - 0.045), V(lx + 0.045, D0 + 0.67, lz + 0.045), 0), ironM);
    }
    b.add(boxGeo(V(BX + 1.92, D0 + 0.74, 1.22), V(BX + 2.38, D0 + 0.77, 1.42), 0), ironM);
    const mugGeo = new THREE.CylinderGeometry(0.068, 0.060, 0.15, 14);
    b.add(mugGeo, creamM, new THREE.Matrix4().makeTranslation(BX + 1.74, D0 + 0.74 + 0.075, 1.18));
    b.add(mugGeo, lam("mugTerra", () => ({ color: "#c8654b" })), new THREE.Matrix4().makeTranslation(BX + 1.90, D0 + 0.74 + 0.075, 1.14));
    b.add(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 14), ironM, new THREE.Matrix4().makeTranslation(BX + 2.92, D0 + 0.76, 1.60));
    b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10), ironM, new THREE.Matrix4().makeTranslation(BX + 2.92, D0 + 0.97, 1.60));

    // ---- Zone 2: UA War-Room Desk + Giant Live Campaign Dashboard Wall (Shot 2, x = -10, z = -36..-33) ----
    // Back accent wall holding Giant Campaign Dashboard at z = -33.0
    b.add(boxGeo(V(-13.8, D0, -32.9), V(-6.2, D0 + 4.6, -32.6), 2, true), wallM);
    // Giant Dashboard Frame at [-10.0, D0 + 2.75, -33.05] (4.4m x 2.75m)
    b.add(boxGeo(V(-12.35, D0 + 1.32, -33.15), V(-7.65, D0 + 4.18, -32.92), 0, true), ironM);
    // UA Desk at [-10.0, D0, -36.2] (low 0.74m top so Nam's torso & face stay 100% clear)
    b.add(boxGeo(V(-11.4, D0 + 0.67, -36.65), V(-8.6, D0 + 0.75, -35.75), 1, true), woodM);
    for (const lx of [-11.25, -8.75]) for (const lz of [-36.55, -35.85]) {
      b.add(boxGeo(V(lx - 0.06, D0, lz - 0.06), V(lx + 0.06, D0 + 0.67, lz + 0.06), 0), ironM);
    }
    b.add(boxGeo(V(-10.35, D0 + 0.75, -36.28), V(-9.75, D0 + 0.79, -36.02), 0), ironM); // keyboard
    b.add(mugGeo, creamM, new THREE.Matrix4().makeTranslation(-10.85, D0 + 0.825, -36.12));

    // ---- Zone 3: Campus Plaza Benches (Shot 3, z = -22.2) ----
    const benchWood = lam("benchWood", () => ({ color: "#b67a45" }));
    for (const bx of [-2.4, 2.3]) {
      b.add(boxGeo(V(bx - 1.0, D0 + 0.42, -22.4), V(bx + 1.0, D0 + 0.50, -21.8), 0, true), benchWood);
      b.add(boxGeo(V(bx - 0.88, D0, -22.35), V(bx - 0.76, D0 + 0.42, -21.85), 0), ironM);
      b.add(boxGeo(V(bx + 0.76, D0, -22.35), V(bx + 0.88, D0 + 0.42, -21.85), 0), ironM);
    }

    // ---- Zone 4: Meeting Room Podium, Giant Projector Screen & Team Bench (Shot 4, x = 8..13, z = -39..-31) ----
    // Meeting Room Back Wall + Giant Projector Frame at [10.8, D0 + 3.05, -31.1]
    b.add(boxGeo(V(6.2, D0, -31.0), V(15.4, D0 + 5.1, -30.7), 2, true), wallM);
    b.add(boxGeo(V(8.05, D0 + 1.48, -31.18), V(13.55, D0 + 4.82, -31.00), 0, true), ironM);
    // Meeting Podium at [9.35, D0, -34.5] (Nam hugs laptop here)
    b.add(boxGeo(V(8.72, D0, -34.92), V(9.98, D0 + 0.94, -34.08), 1, true), woodM);
    b.add(boxGeo(V(8.66, D0 + 0.88, -34.98), V(10.04, D0 + 0.96, -34.02), 1, true), ironM);
    // Open Laptop on Podium
    b.add(boxGeo(V(9.10, D0 + 0.96, -34.62), V(9.64, D0 + 1.00, -34.28), 0), ironM);
    b.add(boxGeo(V(9.10, D0 + 1.00, -34.32), V(9.64, D0 + 1.34, -34.26), 0, true), ironM);
    // Team Bench (z = -38.8, x = 8.4..12.6, low 0.44m seat so zero faces get blocked!)
    b.add(boxGeo(V(8.4, D0 + 0.38, -39.10), V(12.6, D0 + 0.45, -38.50), 0, true), benchWood);
    for (const lx of [8.7, 12.3]) {
      b.add(boxGeo(V(lx - 0.08, D0, -39.05), V(lx + 0.08, D0 + 0.38, -38.55), 0), ironM);
    }

    b.build(R);
    buildTown(R, kit, sightLines());

    // ---- Unlit Screens (NOINK) ----
    this.dashGreenTex = uaDashTex("green");
    this.dashRedTex = uaDashTex("red");
    const dashMixedTex = uaDashTex("mixed");

    // Shot 1: Bedside Laptop Screen (mixed campaign chart at 6:00 AM)
    const bedLapScr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.40, 0.27),
      new THREE.MeshBasicMaterial({ map: dashMixedTex, color: new THREE.Color(1.18, 1.22, 1.28) }),
    );
    bedLapScr.position.set(BX + 0.17, D0 + 1.08, 1.852);
    bedLapScr.rotation.y = Math.PI;
    bedLapScr.layers.set(NOINK);
    R.add(bedLapScr);

    // Shot 1/5: Bedroom Painting
    const paintFace = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.86), new THREE.MeshBasicMaterial({ map: paintingTex(), color: 0xe8e8e8 }));
    paintFace.position.set(BX - 4.07, D0 + 2.15, 1.05);
    paintFace.rotation.y = Math.PI / 2;
    paintFace.layers.set(NOINK);
    R.add(paintFace);

    // Shot 5: Night Desk Glowing Monitor (uaDashTex("mixed") at 2:00 AM!)
    const monGrp = new THREE.Group();
    monGrp.position.set(BX + 2.64, D0 + 0.74, 1.28);
    monGrp.rotation.y = 0.36;
    const monBase = new THREE.Mesh(boxGeo(V(-0.18, 0, -0.12), V(0.18, 0.04, 0.12), 0), ironM);
    const monNeck = new THREE.Mesh(boxGeo(V(-0.04, 0.04, -0.04), V(0.04, 0.24, 0.04), 0), ironM);
    const monBody = new THREE.Mesh(boxGeo(V(-0.42, 0.18, -0.04), V(0.42, 0.70, 0.03), 0, true), ironM);
    const monScr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.74, 0.44),
      new THREE.MeshBasicMaterial({ map: dashMixedTex, color: new THREE.Color(1.25, 1.30, 1.40) }),
    );
    monScr.position.set(0, 0.44, -0.045);
    monScr.rotation.y = Math.PI;
    monScr.layers.set(NOINK);
    monGrp.add(monBase, monNeck, monBody, monScr);
    monGrp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
    R.add(monGrp);

    // Glowing Warm Desk Lamp Shade (Shot 5)
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.22, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.65), side: THREE.DoubleSide }),
    );
    lampShade.position.set(BX + 2.92, D0 + 1.22, 1.60);
    lampShade.layers.set(NOINK);
    R.add(lampShade);

    // 3rd Coffee Mug (Shot 5 Callback)
    const mug3Mesh = new THREE.Mesh(mugGeo, lam("mugTeal", () => ({ color: "#4a9396" })));
    mug3Mesh.castShadow = true;
    mug3Mesh.receiveShadow = true;
    this.mug3Grp.add(mug3Mesh);
    this.mug3Grp.position.set(BX + 1.82, D0 + 0.74 + 0.225, 1.16);
    this.mug3Grp.rotation.z = -0.06;
    R.add(this.mug3Grp);

    // Shot 2: Giant Live Campaign Dashboard Screen (flips green -> red at CRASH_T!)
    this.dashScreenMat = new THREE.MeshBasicMaterial({ map: this.dashGreenTex, color: 0xf4f4f4 });
    const dashScr = new THREE.Mesh(new THREE.PlaneGeometry(4.46, 2.66), this.dashScreenMat);
    dashScr.position.set(-10.0, D0 + 2.75, -33.17);
    dashScr.rotation.y = Math.PI;
    dashScr.layers.set(NOINK);
    R.add(dashScr);

    // Shot 2: Big Budget Scale Button on UA Desk (green -> red on crash, depresses at SCALE_T)
    this.scaleBtnMat = lam("uaScaleBtn", () => ({ color: "#2ec971" })) as THREE.MeshLambertMaterial;
    this.scaleBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.10, 16), this.scaleBtnMat);
    this.scaleBtn.position.set(-9.42, D0 + 0.80, -36.12);
    this.scaleBtn.castShadow = true;
    this.scaleBtn.receiveShadow = true;
    R.add(this.scaleBtn);

    // Shot 2: 3 Alarm Clocks popping onto desk when "chuông réo inh ỏi!" (ALARM2_T)
    const warSpecs: [string, number, number, number, number, number][] = [
      ["#d4443b", -10.95, D0 + 0.75, -36.18, ALARM2_T, 0.16],
      ["#e6a23c", -9.02, D0 + 0.75, -36.18, ALARM2_T + 0.10, -0.15],
      ["#d4443b", -10.58, D0 + 0.75, -36.42, ALARM2_T + 0.20, 0.12],
    ];
    for (const [col, x0, y0, z0, delay, tilt] of warSpecs) {
      const rig = this.makeClock(col, 0.85);
      rig.grp.position.set(x0, y0, z0);
      R.add(rig.grp);
      this.warAlarms.push({ rig, x0, y0, z0, delay, tilt });
    }

    // Shot 3: 3 Giant Campaign Crates on Plaza (coin, warning, cart — clear of all character faces!)
    const crateDefs: [THREE.CanvasTexture, number, number, number, number][] = [
      [crateIconTex("coin"), -1.55, -24.2, 0.0, 0.12],
      [warningBlockTex(), -1.35, -25.4, 0.10, -0.22],
      [crateIconTex("cart"), 1.95, -22.2, 0.18, 0.14],
    ];
    for (const [tex, cx, cz, dropDelay, rz] of crateDefs) {
      const cm = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.92, 0.92),
        new THREE.MeshBasicMaterial({ map: tex, color: 0xf4f4f4 }),
      );
      cm.position.set(cx, D0 + 0.46, cz);
      cm.castShadow = true;
      cm.receiveShadow = true;
      cm.layers.set(NOINK);
      R.add(cm);
      this.chaosCrates.push({ mesh: cm, x: cx, z: cz, yRest: D0 + 0.46, dropDelay, rz });
    }

    // Shot 4: Meeting Room Podium Laptop Screen + Giant Red Crash Projector Screen (NOINK)
    const podLapScr = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.30), new THREE.MeshBasicMaterial({ map: monitorTex("error"), color: 0xefefef }));
    podLapScr.position.set(9.37, D0 + 1.17, -34.33);
    podLapScr.rotation.y = Math.PI;
    podLapScr.layers.set(NOINK);
    R.add(podLapScr);

    const projScr = new THREE.Mesh(
      new THREE.PlaneGeometry(5.26, 3.12),
      new THREE.MeshBasicMaterial({ map: this.dashRedTex, color: 0xf6f6f6 }),
    );
    projScr.position.set(10.8, D0 + 3.15, -31.20);
    projScr.rotation.y = Math.PI;
    projScr.layers.set(NOINK);
    R.add(projScr);

    // ---- River water ----
    const aniso = fastMode ? 4 : 16;
    const wNear = waterNear(), wFar = waterFar();
    for (const t of [wNear, wFar]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.needsUpdate = true; }
    this.WU = {
      wNearC: { value: new THREE.Color() }, wMidC: { value: new THREE.Color() }, wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() }, wTrough: { value: new THREE.Color() }, wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.5, 0.56, 0.72) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
    };
    const waterM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    waterM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.WU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", WATER_DECL)
        .replace("#include <map_fragment>", WATER_COL)
        .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB)
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis);\n  reflectedLight.indirectDiffuse = vec3(0.0);");
    };
    waterM.customProgramCacheKey = () => "uaRiver1";
    const wm = new THREE.Mesh(quadUp(-52, 900, -30, 30, 1, 1, -D0), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- Suspension Bridge (visible ONLY in Shot 3 Plaza) ----
    const BG = this.bridgeGrp;
    R.add(BG);
    this.deckTop = new THREE.BufferGeometry();
    this.deckTop.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NZ * 2 * 3), 3));
    this.deckTop.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(NZ * 2 * 3), 3));
    this.deckTop.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ZS.flatMap((z) => [0, z / 2, 2.5, z / 2])), 2));
    const ti: number[] = [];
    for (let j = 0; j < NZ - 1; j++) { const a = j * 2, c = j * 2 + 1, d = (j + 1) * 2, e = (j + 1) * 2 + 1; ti.push(a, d, e, a, e, c); }
    this.deckTop.setIndex(ti);
    this.deckSide = new THREE.BufferGeometry();
    this.deckSide.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NZ * 6 * 3), 3));
    const sn: number[] = [], su: number[] = [], si: number[] = [];
    ZS.forEach((z) => { sn.push(-1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, -1, 0); su.push(z / 3, 0, z / 3, 0.3, z / 3, 0, z / 3, 0.3, z / 3, 0, z / 3, 1.2); });
    for (let j = 0; j < NZ - 1; j++) {
      const A = (k: number) => j * 6 + k, B = (k: number) => (j + 1) * 6 + k;
      si.push(A(0), A(1), B(1), A(0), B(1), B(0), A(2), B(2), B(3), A(2), B(3), A(3), A(4), A(5), B(5), A(4), B(5), B(4));
    }
    this.deckSide.setAttribute("normal", new THREE.Float32BufferAttribute(sn, 3));
    this.deckSide.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2));
    this.deckSide.setIndex(si);
    const deckTopM = new THREE.Mesh(this.deckTop, floorM);
    const deckSideM = new THREE.Mesh(this.deckSide, trimM);
    for (const m of [deckTopM, deckSideM]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; BG.add(m); }

    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const im = new THREE.InstancedMesh(g, m, n);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      BG.add(im);
      return im;
    };
    this.posts = inst(new THREE.BoxGeometry(0.11, 0.74, 0.11).translate(0, 0.37, 0), trimM, POSTS.length * 2);
    this.ribs = inst(new THREE.BoxGeometry(5.7, 0.26, 0.24), trimM, POSTS.length);
    const chainM = twoTone(lam("chainHD", () => ({ map: chainHD(), side: THREE.DoubleSide })) as THREE.MeshLambertMaterial, 0.15);
    chainM.color.set("#8c847c");
    this.hangers = inst(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), ironM, HANG.length * 2);
    for (const [w, h] of [[0.09, 0.09], [0.06, 0.06], [0.09, 0.09], [0.06, 0.06]]) { const s = new Strand(NZ, w, h, trimM, 3); this.rails.push(s); BG.add(s.mesh); }
    for (let i = 0; i < 2; i++) { const s = new Strand(CZ.length, 0.14, 0.3, chainM, 2); this.chains.push(s); BG.add(s.mesh); }
    for (let i = 0; i < 4; i++) { const s = new Strand(18, 0.14, 0.3, chainM, 2); this.stays.push(s); BG.add(s.mesh); }
    const flagM = lam("flagM", () => ({ map: flagTex(), side: THREE.DoubleSide }));
    for (const zc of [-27, 27]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0, 12, 1), flagM);
      f.position.set(0, 20.75, zc);
      f.castShadow = true; f.frustumCulled = false;
      this.flags.push(f);
      BG.add(f);
    }
    this.buildStaticBridge();

    // ---- Dynamic Bedroom Blanket + Clocks ----
    const blanketM = lam("blanketQuiltHD", () => ({ map: blanketQuiltHD() }));
    const blDome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), blanketM);
    blDome.scale.set(0.86, 0.28, 0.86);
    const blCuff = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), lam("blanketCuff", () => ({ color: "#efe5d2" })));
    blCuff.scale.set(0.82, 0.13, 0.18);
    blCuff.position.set(0, 0.18, 0.72);
    this.blanketGrp.add(blDome, blCuff);
    this.blanketGrp.position.set(BX - 1.15, D0 + 0.72, 1.30);
    this.blanketGrp.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.blanketGrp);

    this.bedClock = this.makeClock("#c84b3e", 0.78);
    this.bedClock.grp.position.set(BX + 0.64, D0 + 0.87, 1.72);
    R.add(this.bedClock.grp);

    this.deskClock = this.makeClock("#3f6fa3", 0.58);
    this.deskClock.grp.position.set(BX + 1.50, D0 + 0.74, 1.18);
    R.add(this.deskClock.grp);

    // ---- Foreground framing props ----
    for (const fg of FOREGROUND) {
      const o = kitClone(kit, fg.kit, fg.s ?? 1);
      if (!o) continue;
      o.position.set(...fg.pos);
      o.rotation.y = fg.yaw ?? 0;
      o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b });
      R.add(o);
    }
  }

  private buildStaticBridge() {
    const pos = this.deckTop.attributes.position as THREE.BufferAttribute;
    const norm = this.deckTop.attributes.normal as THREE.BufferAttribute;
    const sp = this.deckSide.attributes.position as THREE.BufferAttribute;
    const M4 = new THREE.Matrix4();
    const rL: THREE.Vector3[] = [], rLm: THREE.Vector3[] = [], rR: THREE.Vector3[] = [], rRm: THREE.Vector3[] = [];
    for (let j = 0; j < NZ; j++) {
      const z = ZS[j], y = D0;
      pos.setXYZ(j * 2, -2.5, y, z); pos.setXYZ(j * 2 + 1, 2.5, y, z);
      norm.setXYZ(j * 2, 0, 1, 0); norm.setXYZ(j * 2 + 1, 0, 1, 0);
      sp.setXYZ(j * 6, -2.5, y - 0.3, z); sp.setXYZ(j * 6 + 1, -2.5, y, z);
      sp.setXYZ(j * 6 + 2, 2.5, y - 0.3, z); sp.setXYZ(j * 6 + 3, 2.5, y, z);
      sp.setXYZ(j * 6 + 4, -2.5, y - 0.3, z); sp.setXYZ(j * 6 + 5, 2.5, y - 0.3, z);
      rL.push(V(-2.45, y + 0.72, z)); rLm.push(V(-2.45, y + 0.38, z));
      rR.push(V(2.45, y + 0.72, z)); rRm.push(V(2.45, y + 0.38, z));
    }
    pos.needsUpdate = norm.needsUpdate = sp.needsUpdate = true;
    [rL, rLm, rR, rRm].forEach((pts, i) => this.rails[i].set(pts));
    POSTS.forEach((z, k) => {
      const y = D0;
      this.posts.setMatrixAt(k * 2, M4.makeTranslation(-2.45, y, z));
      this.posts.setMatrixAt(k * 2 + 1, M4.makeTranslation(2.45, y, z));
      this.ribs.setMatrixAt(k, M4.makeTranslation(0, y - 0.38, z));
    });
    this.posts.instanceMatrix.needsUpdate = this.ribs.instanceMatrix.needsUpdate = true;
    HANG.forEach((z, k) => {
      const top = catY(z);
      const len = Math.max(0.05, top - D0);
      for (const [s, x] of [[0, -2.7], [1, 2.7]]) {
        M4.compose(V(x, D0, z), new THREE.Quaternion(), V(1, len, 1));
        this.hangers.setMatrixAt(k * 2 + s, M4);
      }
    });
    this.hangers.instanceMatrix.needsUpdate = true;
    for (const [i, x] of [[-2.7, 0], [2.7, 1]].map(([xv, idx]) => [idx, xv] as const)) {
      this.chains[i].set(CZ.map((z) => V(x, catY(z), z)));
    }
    const stay = (i: number, x: number, z0: number, z1: number) => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k < 18; k++) { const s = k / 17, z = z0 + (z1 - z0) * s; pts.push(V(x, TOP + (D0 - TOP) * s + 0.4 * Math.sin(s * Math.PI), z)); }
      this.stays[i].set(pts);
    };
    stay(0, -2.7, -27, -38.5); stay(1, 2.7, -27, -38.5); stay(2, -2.7, 27, 38.5); stay(3, 2.7, 27, 38.5);
  }

  private makeClock(col: string, sc: number): ClockRig {
    const grp = new THREE.Group();
    grp.scale.setScalar(sc);
    const bodyGrp = new THREE.Group();
    grp.add(bodyGrp);
    const shellM = lam("uaClockShell_" + col, () => ({ color: col }));
    const brassM = lam("uaClockBrass", () => ({ color: "#e6bc58" }));

    for (const sx of [-0.15, 0.15]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.09, 10), brassM);
      foot.position.set(sx, 0.045, 0);
      foot.rotation.z = -sx * 2.2;
      bodyGrp.add(foot);
    }
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.16, 20).rotateX(Math.PI / 2), shellM);
    body.position.set(0, 0.31, 0);
    bodyGrp.add(body);
    for (const sx of [-0.18, 0.18]) {
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), brassM);
      bell.position.set(sx, 0.56, 0);
      bell.rotation.z = -sx * 2.4;
      bodyGrp.add(bell);
    }
    const snoozeBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12), brassM);
    snoozeBtn.position.set(0, 0.60, 0);
    bodyGrp.add(snoozeBtn);

    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.225, 24), new THREE.MeshBasicMaterial({ map: alarmFaceTex(), color: 0xf7f7f7 }));
    dial.position.set(0, 0.31, -0.085);
    dial.rotation.y = Math.PI;
    dial.layers.set(NOINK);
    bodyGrp.add(dial);

    const handM = new THREE.MeshBasicMaterial({ color: "#241726" });
    const hourPivot = new THREE.Group();
    hourPivot.position.set(0, 0.31, -0.092);
    const hourBar = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.115, 0.008), handM);
    hourBar.position.set(0, 0.052, 0);
    hourBar.layers.set(NOINK);
    hourPivot.add(hourBar);

    const minPivot = new THREE.Group();
    minPivot.position.set(0, 0.31, -0.096);
    const minBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.165, 0.008), handM);
    minBar.position.set(0, 0.075, 0);
    minBar.layers.set(NOINK);
    minPivot.add(minBar);

    bodyGrp.add(hourPivot, minPivot);
    bodyGrp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
    return { grp, bodyGrp, snoozeBtn, hourPivot, minPivot };
  }

  private setClockTime(rig: ClockRig, hour: number) {
    rig.hourPivot.rotation.z = ((hour % 12) / 12) * Math.PI * 2;
    rig.minPivot.rotation.z = (hour % 1) * Math.PI * 2;
  }

  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let fwd = this.sunFwdCache.get(id);
    if (!fwd) {
      let fx = 0, fz = 0;
      for (let f = s.a; f < s.b; f += 4) {
        const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
        fx += x / n; fz += z / n;
      }
      const n = Math.hypot(fx, fz) || 1;
      fwd = [fx / n, fz / n];
      this.sunFwdCache.set(id, fwd);
    }
    const [fx, fz] = fwd;
    const az = THREE.MathUtils.degToRad(s.sunAz ?? L.az);
    const el = THREE.MathUtils.degToRad(s.sunEl ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    return new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
  }

  dispose() { this.pool.dispose(); }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1];
    this.bridgeGrp.visible = id === 3;

    const L: LightPreset = LIGHTS[s.light];
    const K: WorldLook = LOOK[s.light];

    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);

    // ---- light rig ----
    const sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol);
    this.sun.intensity = L.sunI;
    const Rr = THREE.MathUtils.clamp(dist * 1.3 + 10, 14, 85);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220);
    this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias;
    this.sun.shadow.normalBias = L.normalBias * (Rr / 12);

    TONE.uLitCol.value.set(...L.lit);
    TONE.uShadeCol.value.set(...L.shade);
    TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert;
    TONE.uSideK.value = L.sideK;
    TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(...K.bounce);
    TONE.uSat.value = K.sat;
    CHAR.uCharTint.value.set(...L.charTint);
    CHAR.uCharShade.value = L.charShade;
    CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad;
    CHAR.uSideTint.value.set(...L.sideTint);

    // ---- sky, fog, sun/moon disc, stars, clouds ----
    const su = this.skyMat.uniforms;
    for (let i = 0; i < 5; i++) untone(K.sky.c[i], su["c" + i].value);
    const eDeg = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(eDeg[1], eDeg[2], eDeg[3], eDeg[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color);
    this.fog.near = L.fogNear;
    this.fog.far = L.fogFar;
    scene.fog = this.fog;
    scene.background = null;

    const isNight = s.light === "night";
    for (const st of this.nightStars) st.visible = isNight;

    const showDisc = s.light !== "day";
    this.sunDisc.visible = this.sunHalo.visible = showDisc;
    if (showDisc) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(isNight ? 1.8 : 2.2)));
      this.sunHalo.position.copy(this.sunDisc.position);
      this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(isNight ? 10 : 18)));
      (this.sunDisc.material as THREE.SpriteMaterial).color.set(isNight ? "#eef4ff" : "#ffdfad").multiplyScalar(isNight ? 1.4 : 2.2);
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(isNight ? "#7b98d6" : LIGHTS.golden.sunDisc).multiplyScalar(isNight ? 0.45 : 1.15);
    }

    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }

    // ---- river ----
    const W = this.WU;
    untone(K.water.near, W.wNearC.value);
    untone(K.water.mid, W.wMidC.value);
    untone(K.water.far, W.wFarC.value);
    untone(K.water.crest, W.wCrest.value);
    untone(K.water.trough, W.wTrough.value);
    untone(K.water.glint, W.wGlint.value);
    W.wShade.value.set(...K.water.shade);
    W.wTime.value = t;

    // ---- foreground framing ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;

    // ---- Zone 1: Bedroom & Night Desk props ----
    this.mug3Grp.visible = id === 5;
    this.blanketGrp.scale.set(1, 1 + 0.03 * Math.sin(t * 3.5), 1);
    const hr = clockHourAt(id, t);
    this.setClockTime(this.bedClock, id === 1 ? hr : 6.0);
    this.setClockTime(this.deskClock, 2.0);
    const bedBuzz = id === 1 && t < 1.8 ? 0.05 * Math.sin(t * 44) : 0;
    this.bedClock.bodyGrp.rotation.set(0, 0, bedBuzz);

    // ---- Zone 2: UA War-Room Dashboard (green -> red crash at CRASH_T) + Button + Alarms ----
    const crashed = t >= CRASH_T;
    const wantDashTex = crashed ? this.dashRedTex : this.dashGreenTex;
    if (this.dashScreenMat.map !== wantDashTex) {
      this.dashScreenMat.map = wantDashTex;
      this.dashScreenMat.needsUpdate = true;
    }
    this.scaleBtnMat.color.set(crashed ? "#e0463c" : "#2ec971");
    const btnPress = id === 2 && t >= SCALE_T && t < SCALE_T + 0.25 ? Math.sin(((t - SCALE_T) / 0.25) * Math.PI) * 0.045 : 0;
    this.scaleBtn.position.set(-9.42, D0 + 0.80 - btnPress, -36.12);

    for (let i = 0; i < this.warAlarms.length; i++) {
      const a = this.warAlarms[i];
      const show = id === 2 && t >= a.delay;
      a.rig.grp.visible = show;
      if (show) {
        const pop = clamp01((t - a.delay) / 0.14);
        const hop = Math.abs(Math.sin(t * (18 + i * 3) + i)) * 0.12;
        const jit = 0.09 * Math.sin(t * (52 + i * 7));
        a.rig.grp.position.set(a.x0, a.y0 + (1 - pop) * 0.4 + hop, a.z0);
        a.rig.grp.scale.setScalar(0.85 * (0.2 + 0.8 * pop));
        a.rig.bodyGrp.rotation.set(0, 0, a.tilt + jit);
        this.setClockTime(a.rig, 11.5 + t * 0.6);
      }
    }

    // ---- Zone 3: Plaza Chaos Crates ----
    for (let i = 0; i < this.chaosCrates.length; i++) {
      const cr = this.chaosCrates[i];
      cr.mesh.visible = id === 3;
      if (id === 3) {
        const dt = t - (CRATE_DROP_T + cr.dropDelay);
        if (i === 0) {
          // Coin crate sits slightly tipped, then bounces on drop
          const bnc = dt > 0 && dt < 0.4 ? Math.sin((dt / 0.4) * Math.PI) * 0.28 : 0;
          cr.mesh.position.set(cr.x, cr.yRest + bnc, cr.z);
          cr.mesh.rotation.set(0, 0.25, dt > 0 ? cr.rz : 0);
        } else {
          // Warning & Cart crates drop from sky onto plaza!
          const u = clamp01(dt / 0.26);
          const yOff = dt < 0 ? 12.0 : (1 - smooth(u)) * 5.2;
          cr.mesh.position.set(cr.x, cr.yRest + yOff, cr.z);
          cr.mesh.rotation.set(0, i * 0.4, cr.rz * smooth(u));
        }
      }
    }

    // ---- bridge flags (Shot 3 only) ----
    if (this.bridgeGrp.visible) {
      for (const fl of this.flags) {
        const g = fl.geometry, p = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), s0 = (x + 0.85) / 1.7;
          p.setZ(i, Math.sin(t * 7 - s0 * 4.5) * 0.14 * s0);
        }
        p.needsUpdate = true;
      }
    }

    // ---- 2D cast ----
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const st = stage(id, t, { pos: cam.position, right, sun: sunDir, fastMode: this.fastMode });
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m4);
    const visP = st.places.filter((p) => this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * (p.scale ?? 1), p.z), 1.6 * (p.scale ?? 1))));
    const visF = st.fx.filter((fx) => this.frustum.intersectsSphere(this.sph.set(this.v.set(fx.x, fx.y, fx.z), Math.max(fx.w, fx.h) * 0.75 + 0.2)));

    const aReqs = visP.map((p) => {
      const [w, h, k] = p.size ?? [480, 800, 0.8];
      return this.pool.req(p.key, w, h, k, p.draw);
    });
    const fReqs = visF.map((fx) => this.pool.req(fx.key, fx.cw, fx.ch, 1, fx.draw));
    this.pool.flush();

    for (let i = 0; i < visP.length; i++) {
      const p = visP[i], a = this.actor(i);
      a.r = aReqs[i]; a.bind();
      a.mesh.visible = true;
      a.mesh.castShadow = L.actorShadow;
      a.mesh.position.set(p.x, p.y, p.z);
      const yaw = p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z);
      a.mesh.rotation.set(0, yaw, p.roll ?? 0);
      const scA = p.scale ?? 1;
      a.mesh.scale.set(p.mirror ? -scA : scA, scA, 1);
    }
    for (let i = visP.length; i < this.actors.length; i++) this.actors[i].mesh.visible = false;

    for (let i = 0; i < visF.length; i++) {
      const fx = visF[i], o = this.fx(i);
      o.r = fReqs[i]; o.use(!!fx.soft); o.bind();
      o.mesh.visible = true;
      o.mesh.position.set(fx.x, fx.y, fx.z);
      if (fx.flat) o.mesh.rotation.set(-Math.PI / 2, 0, fx.rot ?? 0);
      else { o.mesh.lookAt(cam.position); if (fx.rot) o.mesh.rotateZ(fx.rot); }
      o.mesh.scale.set(fx.w, fx.h, 1);
    }
    for (let i = visF.length; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;

    return focus;
  }
}

function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, D0 + dy, (z0 + z1) / 2);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return g;
}

const WATER_DECL = `#include <common>
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime;
varying vec3 vWP;`;

const WATER_COL = `
  float wd = length(vWP - cameraPosition);
  float wt = smoothstep(14.0, 220.0, wd);
  vec3 wc = mix(wNearC, wMidC, smoothstep(10.0, 70.0, wd));
  wc = mix(wc, wFarC, smoothstep(55.0, 220.0, wd));
  vec2 wuvN = (vWP.xz + vec2(wTime * 0.45, 0.0)) / 10.0;
  vec2 wuvF = (vWP.xz + vec2(wTime * 0.65, 0.0)) / 40.0;
  vec3 wm = mix(texture2D(wNearTex, wuvN).rgb, texture2D(wFarTex, wuvF).rgb, wt);
  wc = mix(wc, wTrough, wm.g * 0.55);
  wc = mix(wc, wCrest,  wm.r * 0.72);
  wc = mix(wc, wGlint,  wm.b * 0.85);
  diffuseColor = vec4(wc, 1.0);
`;
