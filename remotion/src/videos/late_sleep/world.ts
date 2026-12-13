// 3D world for "Chê Mấy Đứa Ngủ Muộn" (LateSleepShort):
// - Zone 1 (BX = -80, D0, 0): Cozy bedroom + night dev desk (wooden bed with breathing blanket, nightstand with
//   4:00->7:00 spinning alarm clock + 3 stacking ringing clocks, dev desk with glowing unlit monitor, warm lamp,
//   2:00 desk clock, and 2->3 stacked coffee mugs).
// - Zone 2 (0, D0, -24): Campus cobble plaza walkway & benches with university town & trees behind.
// - Zone 3 (10, D0, -35): Classroom demo podium (laptop + red button), slate chalkboard (zero text), and open front bench.
import * as THREE from "three";
import { Batch, Strand, boxGeo, V, lam, buildTown, flagTex, Kit, Ray, kitClone } from "./build";
import {
  setFastTextures, planksHD, beamHD, stoneHD, cobbleHD, grassHD, chainHD, waterNear, waterFar, cloudHD,
  woodDeskHD, monitorTex, monitorScrollTex, alarmFaceTex, rugHD, blanketQuiltHD, bedroomWallHD, paintingTex,
} from "./paint";
import { LIGHTS, LOOK, LightPreset, WorldLook } from "./lights";
import { TONE, CHAR, LFB, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import {
  FPS, D0, BX, SHOTS, ALARMS_T, SNOOZE_T,
  sunMixAt, clockHourAt, camAt, V3, smooth, clamp01, FOREGROUND, ShotDef,
} from "./story";

export const loadKit = (): Promise<Kit> => Promise.resolve({});

const NZ = 121;
const ZS = Array.from({ length: NZ }, (_, j) => -30 + j * 0.5);
const POSTS = Array.from({ length: 41 }, (_, k) => -30 + k * 1.5);
const HANG = Array.from({ length: 35 }, (_, k) => -25.5 + k * 1.5);
const CZ = Array.from({ length: 73 }, (_, k) => -27 + k * 0.75);
const TOP = 16.6;
const HALF = 27;
const catY = (z: number) => 8.6 + 8.0 * (z / 27) ** 2;

const discTex = () => ctexLocal("lsSunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctexLocal("lsSunHalo", 256, 256, (g) => {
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

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] =>
  [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const tmpC1 = new THREE.Color(), tmpC2 = new THREE.Color();
const mixHex = (a: string, b: string, k: number) => {
  tmpC1.set(a);
  tmpC2.set(b);
  return "#" + tmpC1.lerp(tmpC2, k).getHexString();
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

  // Bedroom & Desk props
  private blanketGrp = new THREE.Group();
  private bedClock: ClockRig;
  private deskClock: ClockRig;
  private extraClocks: { rig: ClockRig; x0: number; y0: number; z0: number; delay: number; tilt: number }[] = [];
  private mug3Grp = new THREE.Group();
  private nightStars: THREE.Mesh[] = [];

  // Campus bridge meshes (background depth behind Shot 3 plaza; hidden in bedroom Shots 1, 2, 5!)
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

    // Subtle night stars visible through bedroom window in Shots 1 & 5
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

    // ---- Campus Ground, River Banks, Cobble Plaza (Zone 2 & 3) ----
    for (const s of [-1, 1]) {
      const zn = s * 30, zf = s * 900;
      b.add(s < 0 ? quadUp(-900, 900, zf, zn, 450, 217.5) : quadUp(-900, 900, zn, zf, 450, 217.5), grassM);
      b.add(s < 0 ? quadUp(-160, 160, -36.5, -30, 80, 1.625, 0.012) : quadUp(-160, 160, 30, 36.5, 80, 1.625, 0.012), cobbleM);
      b.add(boxGeo(V(-160, D0 - 6.5, s * 30.25 - 0.35), V(160, D0 + 0.02, s * 30.25 + 0.35), 20), stoneWallM);
    }
    // Solid grass terrace under Zone 1 Bedroom (BX = -80, covering z = -30..30)
    b.add(quadUp(-140, -52, -30, 30, 22, 15, -0.10), grassM);
    // Open campus plaza pavement (x: -24..+24, z: -50..-20)
    b.add(quadUp(-24, 24, -50, -30, 12, 5, 0.022), cobbleM);
    // Campus bridge walkway promenade (z: -30..-16, x: -3.2..3.2) for Shot 3
    b.add(quadUp(-4.5, 4.5, -30, -18, 2.2, 3, 0.025), cobbleM);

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

    // ---- Zone 1: Bedroom + Bed + Nightstand + Dev Desk (BX = -80, D0, 0) ----
    b.add(boxGeo(V(BX - 4.4, D0 - 0.18, -3.9), V(BX + 4.4, D0, 3.85), 2, true), floorM);
    const rugM = lam("rugHD", () => ({ map: rugHD() }));
    b.add(quadUp(BX - 2.6, BX + 2.6, -0.5, 2.7, 1, 1, 0.015), rugM);

    // Left, Right & Back Walls with wide open window (x: BX-1.5 .. BX+2.6, y: D0+1.05 .. D0+3.95)
    b.add(boxGeo(V(BX - 4.45, D0, -3.8), V(BX - 4.15, D0 + 4.4, 3.7), 2, true), wallM);
    b.add(boxGeo(V(BX + 4.15, D0, -3.8), V(BX + 4.45, D0 + 4.4, 3.7), 2, true), wallM);
    b.add(boxGeo(V(BX - 4.2, D0, 3.55), V(BX - 1.5, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX + 2.6, D0, 3.55), V(BX + 4.35, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX - 1.5, D0, 3.55), V(BX + 2.6, D0 + 1.05, 3.85), 2, true), wallM);
    b.add(boxGeo(V(BX - 1.5, D0 + 3.95, 3.55), V(BX + 2.6, D0 + 4.4, 3.85), 2, true), wallM);
    // Window sill, trim & curtains
    b.add(boxGeo(V(BX - 1.65, D0 + 0.98, 3.42), V(BX + 2.75, D0 + 1.12, 3.95), 0, true), woodM);
    b.add(boxGeo(V(BX - 1.6, D0 + 3.88, 3.48), V(BX + 2.7, D0 + 4.02, 3.92), 0, true), woodM);
    b.add(boxGeo(V(BX - 1.6, D0 + 1.05, 3.48), V(BX - 1.45, D0 + 3.95, 3.92), 0, true), woodM);
    b.add(boxGeo(V(BX + 2.55, D0 + 1.05, 3.48), V(BX + 2.7, D0 + 3.95, 3.92), 0, true), woodM);
    b.add(boxGeo(V(BX + 0.50, D0 + 1.05, 3.65), V(BX + 0.60, D0 + 3.95, 3.75), 0), woodM);
    b.add(boxGeo(V(BX - 1.62, D0 + 1.12, 3.32), V(BX - 1.12, D0 + 3.92, 3.54), 0, true), curtainM);
    b.add(boxGeo(V(BX + 2.22, D0 + 1.12, 3.32), V(BX + 2.72, D0 + 3.92, 3.54), 0, true), curtainM);
    b.add(boxGeo(V(BX - 1.8, D0 + 3.96, 3.34), V(BX + 2.9, D0 + 4.06, 3.44), 0), ironM);

    // Framed wall painting on left bedroom wall
    b.add(boxGeo(V(BX - 4.16, D0 + 1.65, 0.35), V(BX - 4.08, D0 + 2.65, 1.75), 0, true), woodM);

    // Wooden Bed at [BX - 1.15, D0, 1.55] (x: BX-2.10 .. BX-0.20, z: 0.25 .. 2.85)
    for (const [bx, bz, topY] of [
      [BX - 2.06, 2.8, 1.48], [BX - 0.24, 2.8, 1.48],
      [BX - 2.06, 0.26, 0.86], [BX - 0.24, 0.26, 0.86],
    ] as const) {
      b.add(boxGeo(V(bx - 0.08, D0, bz - 0.08), V(bx + 0.08, D0 + topY, bz + 0.08), 0, true), trimM);
    }
    b.add(boxGeo(V(BX - 2.06, D0 + 0.42, 2.74), V(BX - 0.24, D0 + 1.38, 2.88), 1, true), woodM);
    b.add(boxGeo(V(BX - 2.06, D0 + 0.36, 0.20), V(BX - 0.24, D0 + 0.78, 0.32), 1, true), woodM);
    b.add(boxGeo(V(BX - 2.08, D0 + 0.32, 0.26), V(BX - 0.22, D0 + 0.48, 2.82), 1, true), trimM);
    const mattressM = lam("mattress", () => ({ color: "#f2ead9" }));
    b.add(boxGeo(V(BX - 2.00, D0 + 0.48, 0.32), V(BX - 0.30, D0 + 0.74, 2.74), 0, true), mattressM);
    const pillowM = lam("pillow", () => ({ color: "#faf5ea" }));
    const pil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), pillowM);
    b.add(pil.geometry, pillowM, new THREE.Matrix4().compose(V(BX - 1.12, D0 + 0.80, 2.42), new THREE.Quaternion(), V(1.42, 0.32, 0.85)));

    // Nightstand at [BX + 0.40, D0, 1.85]
    b.add(boxGeo(V(BX + 0.02, D0, 1.44), V(BX + 0.78, D0 + 0.84, 2.26), 1, true), woodM);
    b.add(boxGeo(V(BX - 0.02, D0 + 0.80, 1.40), V(BX + 0.82, D0 + 0.87, 2.30), 1, true), trimM);
    b.add(boxGeo(V(BX + 0.08, D0 + 0.48, 1.41), V(BX + 0.72, D0 + 0.75, 1.45), 0), trimM);

    // Night Dev Desk at [BX + 2.15, D0, 1.40] (x: BX+1.22 .. BX+3.08, z: 0.96 .. 1.76, top D0 + 0.74)
    b.add(boxGeo(V(BX + 1.22, D0 + 0.67, 0.96), V(BX + 3.08, D0 + 0.74, 1.76), 1, true), woodM);
    for (const lx of [BX + 1.32, BX + 2.98]) for (const lz of [1.04, 1.68]) {
      b.add(boxGeo(V(lx - 0.045, D0, lz - 0.045), V(lx + 0.045, D0 + 0.67, lz + 0.045), 0), ironM);
    }
    // Keyboard on desk
    b.add(boxGeo(V(BX + 1.92, D0 + 0.74, 1.22), V(BX + 2.38, D0 + 0.77, 1.42), 0), ironM);
    // Coffee Mug 1 & Mug 2 on right-front of desk (visible Shots 1 & 5)
    const mug1Geo = new THREE.CylinderGeometry(0.068, 0.060, 0.15, 14);
    b.add(mug1Geo, creamM, new THREE.Matrix4().makeTranslation(BX + 1.74, D0 + 0.74 + 0.075, 1.18));
    b.add(mug1Geo, lam("mugTerra", () => ({ color: "#c8654b" })), new THREE.Matrix4().makeTranslation(BX + 1.90, D0 + 0.74 + 0.075, 1.14));
    // Warm desk lamp base + stem on screen-left corner (BX + 2.94, z = 1.60)
    b.add(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 14), ironM, new THREE.Matrix4().makeTranslation(BX + 2.92, D0 + 0.76, 1.60));
    b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10), ironM, new THREE.Matrix4().makeTranslation(BX + 2.92, D0 + 0.97, 1.60));

    // ---- Zone 2: Campus Plaza Benches (Shot 3, z = -22.2) ----
    const benchWood = lam("benchWood", () => ({ color: "#b67a45" }));
    for (const bx of [-2.4, 2.2]) {
      b.add(boxGeo(V(bx - 1.1, D0 + 0.42, -22.5), V(bx + 1.1, D0 + 0.50, -21.9), 0, true), benchWood);
      b.add(boxGeo(V(bx - 1.1, D0 + 0.50, -21.95), V(bx + 1.1, D0 + 0.92, -21.85), 0, true), benchWood);
      b.add(boxGeo(V(bx - 0.95, D0, -22.45), V(bx - 0.82, D0 + 0.42, -21.95), 0), ironM);
      b.add(boxGeo(V(bx + 0.82, D0, -22.45), V(bx + 0.95, D0 + 0.42, -21.95), 0), ironM);
    }

    // ---- Zone 3: Classroom Demo Podium, Chalkboard & Front Bench (Shot 4, around x=10, z=-35) ----
    // Podium at [8.45, D0, -33.6]
    b.add(boxGeo(V(8.45 - 0.62, D0, -33.6 - 0.40), V(8.45 + 0.62, D0 + 1.02, -33.6 + 0.40), 1, true), woodM);
    b.add(boxGeo(V(8.45 - 0.68, D0 + 0.96, -33.6 - 0.45), V(8.45 + 0.68, D0 + 1.04, -33.6 + 0.45), 1, true), ironM);
    // Open Laptop & red button on podium
    b.add(boxGeo(V(8.45 - 0.42, D0 + 1.04, -33.6 - 0.16), V(8.45 + 0.08, D0 + 1.08, -33.6 + 0.18), 0), ironM);
    b.add(boxGeo(V(8.45 - 0.42, D0 + 1.08, -33.6 + 0.14), V(8.45 + 0.08, D0 + 1.44, -33.6 + 0.19), 0, true), ironM);
    b.add(new THREE.CylinderGeometry(0.11, 0.13, 0.10, 14), lam("podRedBtn", () => ({ color: "#d4443b" })), new THREE.Matrix4().makeTranslation(8.82, D0 + 1.09, -33.6));

    // Classroom Back Wall + Chalkboard behind Lecturer/Nam ([10.2, D0, -31.2], slate green with wood trim, zero text)
    b.add(boxGeo(V(6.2, D0, -31.1), V(14.2, D0 + 4.1, -30.85), 2, true), wallM);
    b.add(boxGeo(V(7.4, D0 + 1.15, -31.3), V(13.0, D0 + 3.65, -31.1), 0, true), trimM);
    b.add(boxGeo(V(7.6, D0 + 1.32, -31.34), V(12.8, D0 + 3.48, -31.25), 0), lam("chalkSlate", () => ({ color: "#2d4c43" })));
    b.add(boxGeo(V(7.4, D0 + 1.10, -31.48), V(13.0, D0 + 1.22, -31.28), 0), woodM); // chalk ledge
    for (const px of [7.55, 12.85]) {
      b.add(boxGeo(V(px - 0.12, D0, -31.3), V(px + 0.12, D0 + 1.2, -31.1), 0), ironM);
    }

    // Front Bench for Nam ([10.5, D0, -35.6], open front so Nam's body & face are 100% clear)
    b.add(boxGeo(V(9.4, D0 + 0.40, -35.90), V(12.2, D0 + 0.47, -35.30), 0, true), benchWood);
    for (const lx of [9.6, 12.0]) {
      b.add(boxGeo(V(lx - 0.08, D0, -35.85), V(lx + 0.08, D0 + 0.40, -35.35), 0), ironM);
    }

    b.build(R);
    buildTown(R, kit, sightLines());

    // ---- Unlit Classroom Laptop Screen + Wall Painting + Night Monitor + Warm Lamp Shade (NOINK) ----
    const podLapScr = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.30), new THREE.MeshBasicMaterial({ map: monitorTex("code"), color: 0xebebeb }));
    podLapScr.position.set(8.28, D0 + 1.26, -33.47);
    podLapScr.rotation.y = Math.PI;
    podLapScr.layers.set(NOINK);
    R.add(podLapScr);

    const paintFace = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.86), new THREE.MeshBasicMaterial({ map: paintingTex(), color: 0xe8e8e8 }));
    paintFace.position.set(BX - 4.07, D0 + 2.15, 1.05);
    paintFace.rotation.y = Math.PI / 2;
    paintFace.layers.set(NOINK);
    R.add(paintFace);

    // Night Dev Desk Glowing Monitor (at BX + 2.64, D0 + 0.74, 1.28, rotated toward Nam & camera)
    const monGrp = new THREE.Group();
    monGrp.position.set(BX + 2.64, D0 + 0.74, 1.28);
    monGrp.rotation.y = 0.36;
    const monBase = new THREE.Mesh(boxGeo(V(-0.18, 0, -0.12), V(0.18, 0.04, 0.12), 0), ironM);
    const monNeck = new THREE.Mesh(boxGeo(V(-0.04, 0.04, -0.04), V(0.04, 0.24, 0.04), 0), ironM);
    const monBody = new THREE.Mesh(boxGeo(V(-0.42, 0.18, -0.04), V(0.42, 0.70, 0.03), 0, true), ironM);
    // Unlit glowing screen (HDR-ish color so it pops in 2 AM night room!)
    const monScr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.74, 0.44),
      new THREE.MeshBasicMaterial({ map: monitorScrollTex(), color: new THREE.Color(1.25, 1.32, 1.45) }),
    );
    monScr.position.set(0, 0.44, -0.045);
    monScr.rotation.y = Math.PI;
    monScr.layers.set(NOINK);
    monGrp.add(monBase, monNeck, monBody, monScr);
    monGrp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
    R.add(monGrp);

    // Glowing Warm Desk Lamp Shade (NOINK emissive warmth)
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.22, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.65), side: THREE.DoubleSide }),
    );
    lampShade.position.set(BX + 2.92, D0 + 1.22, 1.60);
    lampShade.layers.set(NOINK);
    R.add(lampShade);

    // 3rd Coffee Mug (visible in Shot 5 Callback, stacked on top of Mug 1 & 2!)
    const mug3Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.060, 0.15, 14),
      lam("mugTeal", () => ({ color: "#4a9396" })),
    );
    mug3Mesh.castShadow = true;
    mug3Mesh.receiveShadow = true;
    this.mug3Grp.add(mug3Mesh);
    this.mug3Grp.position.set(BX + 1.82, D0 + 0.74 + 0.225, 1.16);
    this.mug3Grp.rotation.z = -0.06;
    R.add(this.mug3Grp);

    // ---- River water (between x = -52..900 so Zone 1 Bedroom at BX=-80 sits on grass) ----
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
    waterM.customProgramCacheKey = () => "lsRiver1";
    const wm = new THREE.Mesh(quadUp(-52, 900, -30, 30, 1, 1, -D0), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- Suspension Bridge (background depth for Shot 3; grouped in bridgeGrp so bedroom Shots 1/2/5 cull all 100k verts) ----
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
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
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
      f.castShadow = true;
      f.frustumCulled = false;
      this.flags.push(f);
      BG.add(f);
    }
    this.buildStaticBridge();

    // ---- Dynamic Puffy Curved Blanket on Bed ----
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

    // ---- Desk Clock (2:00 AM, Shots 1 & 5) + Bed Nightstand Clocks (4:00->7:00, Shot 2) ----
    this.deskClock = this.makeClock("#3f6fa3", 0.58);
    this.deskClock.grp.position.set(BX + 1.50, D0 + 0.74, 1.18);
    R.add(this.deskClock.grp);

    this.bedClock = this.makeClock("#c84b3e", 1.0);
    this.bedClock.grp.position.set(BX + 0.40, D0 + 0.87, 1.85);
    R.add(this.bedClock.grp);

    const extraSpecs: [string, number, number, number, number, number][] = [
      ["#4a9396", BX + 0.14, D0 + 0.87, 1.72, ALARMS_T, 0.18],
      ["#d9a448", BX + 0.68, D0 + 0.87, 1.70, ALARMS_T + 0.18, -0.16],
      ["#d47255", BX + 0.40, D0 + 1.50, 1.82, ALARMS_T + 0.36, 0.12],
    ];
    for (const [col, x0, y0, z0, delay, tilt] of extraSpecs) {
      const rig = this.makeClock(col, 0.78);
      rig.grp.position.set(x0, y0, z0);
      R.add(rig.grp);
      this.extraClocks.push({ rig, x0, y0, z0, delay, tilt });
    }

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
    const M4 = new THREE.Matrix4(), E = new THREE.Matrix4();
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
    void E;
  }

  private makeClock(col: string, sc: number): ClockRig {
    const grp = new THREE.Group();
    grp.scale.setScalar(sc);
    const bodyGrp = new THREE.Group();
    grp.add(bodyGrp);
    const shellM = lam("lsClockShell_" + col, () => ({ color: col }));
    const brassM = lam("lsClockBrass", () => ({ color: "#e6bc58" }));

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

  private shotSun(id: number, s: ShotDef, L: LightPreset, sunMix: number) {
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
    let azDeg = s.sunAz ?? L.az;
    let elDeg = s.sunEl ?? L.el;
    if (id === 2) {
      azDeg = lerp(18, 62, sunMix);
      elDeg = lerp(12, 38, sunMix);
    }
    const az = THREE.MathUtils.degToRad(azDeg), el = THREE.MathUtils.degToRad(elDeg);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    return new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
  }

  dispose() { this.pool.dispose(); }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1];
    const smix = sunMixAt(id, t);
    this.bridgeGrp.visible = id === 3 || id === 4;

    // 2-stage light interpolation for Shot 2 (night -> golden -> day), or direct night / day
    let LA: LightPreset, LB: LightPreset, KA: WorldLook, KB: WorldLook, lk: number;
    if (id === 1 || id === 5) {
      LA = LB = LIGHTS.night;
      KA = KB = LOOK.night;
      lk = 0;
    } else if (id === 2) {
      if (smix < 0.45) {
        LA = LIGHTS.night; LB = LIGHTS.golden; KA = LOOK.night; KB = LOOK.golden;
        lk = smix / 0.45;
      } else {
        LA = LIGHTS.golden; LB = LIGHTS.day; KA = LOOK.golden; KB = LOOK.day;
        lk = (smix - 0.45) / 0.55;
      }
    } else {
      LA = LB = LIGHTS.day;
      KA = KB = LOOK.day;
      lk = 0;
    }

    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);

    // ---- light rig ----
    const sunDir = this.shotSun(id, s, LB, smix);
    this.hemi.color.set(mixHex(LA.sky, LB.sky, lk));
    this.hemi.groundColor.set(mixHex(LA.ground, LB.ground, lk));
    this.hemi.intensity = lerp(LA.hemiI, LB.hemiI, lk);
    this.sun.color.set(mixHex(LA.sunCol, LB.sunCol, lk));
    this.sun.intensity = lerp(LA.sunI, LB.sunI, lk);
    const Rr = THREE.MathUtils.clamp(dist * 1.3 + 10, 14, 85);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220);
    this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = lerp(LA.bias, LB.bias, lk);
    this.sun.shadow.normalBias = lerp(LA.normalBias, LB.normalBias, lk) * (Rr / 12);

    TONE.uLitCol.value.set(...lerp3(LA.lit, LB.lit, lk));
    TONE.uShadeCol.value.set(...lerp3(LA.shade, LB.shade, lk));
    TONE.uShadeLift.value.set(...lerp3(LA.lift, LB.lift, lk));
    TONE.uLambert.value = lerp(LA.lambert, LB.lambert, lk);
    TONE.uSideK.value = lerp(LA.sideK, LB.sideK, lk);
    TONE.uTerm.value = lerp(LA.term, LB.term, lk);
    TONE.uBounce.value.set(...lerp3(KA.bounce, KB.bounce, lk));
    TONE.uSat.value = lerp(KA.sat, KB.sat, lk);
    CHAR.uCharTint.value.set(...lerp3(LA.charTint, LB.charTint, lk));
    CHAR.uCharShade.value = lerp(LA.charShade, LB.charShade, lk);
    CHAR.uGrad.value = lerp(LA.charGrad, LB.charGrad, lk);
    CHAR.uBodyGrad.value = lerp(LA.bodyGrad, LB.bodyGrad, lk);
    CHAR.uSideTint.value.set(...lerp3(LA.sideTint, LB.sideTint, lk));

    // ---- sky, fog, sun/moon disc, stars, clouds ----
    const su = this.skyMat.uniforms;
    for (let i = 0; i < 5; i++) untone(mixHex(KA.sky.c[i], KB.sky.c[i], lk), su["c" + i].value);
    const eDeg = KA.sky.e.map((deg, i) => THREE.MathUtils.degToRad(lerp(deg, KB.sky.e[i], lk)));
    su.e.value.set(eDeg[1], eDeg[2], eDeg[3], eDeg[4]);
    this.sky.position.copy(cam.position);
    untone(mixHex(LA.fog, LB.fog, lk), this.fog.color);
    this.fog.near = lerp(LA.fogNear, LB.fogNear, lk);
    this.fog.far = lerp(LA.fogFar, LB.fogFar, lk);
    scene.fog = this.fog;
    scene.background = null;

    const isNight = id === 1 || id === 5 || (id === 2 && smix < 0.25);
    for (const st of this.nightStars) st.visible = isNight;

    const showDisc = id === 1 || id === 5 || (id === 2 && smix < 0.88);
    this.sunDisc.visible = this.sunHalo.visible = showDisc;
    if (showDisc) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(isNight ? 1.8 : 2.1)));
      this.sunHalo.position.copy(this.sunDisc.position);
      this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(isNight ? 10 : 18)));
      (this.sunDisc.material as THREE.SpriteMaterial).color.set(isNight ? "#eef4ff" : "#ffdfad").multiplyScalar(isNight ? 1.4 : 2.2);
      const fade = id === 2 ? 1 - smooth((smix - 0.65) / 0.23) : 1;
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(isNight ? "#7b98d6" : LIGHTS.golden.sunDisc).multiplyScalar((isNight ? 0.45 : 1.15) * fade);
    }

    const cloudTheme: "night" | "golden" | "day" = isNight ? "night" : id === 2 && smix < 0.7 ? "golden" : "day";
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[cloudTheme][i % 4];
    }

    // ---- river ----
    const W = this.WU, wc = KB.water;
    untone(mixHex(KA.water.near, wc.near, lk), W.wNearC.value);
    untone(mixHex(KA.water.mid, wc.mid, lk), W.wMidC.value);
    untone(mixHex(KA.water.far, wc.far, lk), W.wFarC.value);
    untone(mixHex(KA.water.crest, wc.crest, lk), W.wCrest.value);
    untone(mixHex(KA.water.trough, wc.trough, lk), W.wTrough.value);
    untone(mixHex(KA.water.glint, wc.glint, lk), W.wGlint.value);
    W.wShade.value.set(...lerp3(KA.water.shade, wc.shade, lk));
    W.wTime.value = t;

    // ---- foreground framing ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;

    // ---- 3rd Coffee Mug only in Shot 5 Callback ----
    this.mug3Grp.visible = id === 5;

    // ---- pose bedroom blanket ----
    if (id === 2) {
      const tw = t >= ALARMS_T ? 0.03 * Math.sin(t * 24) : 0;
      this.blanketGrp.position.set(BX - 1.15 + tw, D0 + 0.72, 1.30);
      this.blanketGrp.rotation.set(0, 0, tw * 0.4);
      this.blanketGrp.scale.set(1, 1 + 0.035 * Math.sin(t * 4), 1);
    } else {
      this.blanketGrp.position.set(BX - 1.15, D0 + 0.72, 1.30);
      this.blanketGrp.rotation.set(0, 0, 0);
      this.blanketGrp.scale.set(1, 1, 1);
    }

    // ---- pose desk clock (2:00) & bed alarm clocks (4:00 -> 7:00) ----
    this.setClockTime(this.deskClock, 2.0);
    const hr = clockHourAt(id, t);
    this.setClockTime(this.bedClock, hr);
    const slapDt = t - SNOOZE_T;
    const squash = id === 2 && slapDt >= 0 && slapDt < 0.24 ? Math.sin((slapDt / 0.24) * Math.PI) * 0.32 : 0;
    const ringJit = id === 2 && t >= ALARMS_T ? 0.07 * Math.sin(t * 48) : 0;
    const ringHop = id === 2 && t >= ALARMS_T ? Math.abs(Math.sin(t * 16)) * 0.12 : 0;
    this.bedClock.bodyGrp.scale.set(1 + squash * 0.35, 1 - squash, 1 + squash * 0.35);
    this.bedClock.bodyGrp.position.set(0, ringHop, 0);
    this.bedClock.bodyGrp.rotation.set(0, 0, ringJit);
    this.bedClock.snoozeBtn.position.y = 0.60 - squash * 0.06;

    for (let i = 0; i < this.extraClocks.length; i++) {
      const ec = this.extraClocks[i];
      const show = id === 2 && t >= ec.delay - 0.02;
      ec.rig.grp.visible = show;
      if (!show) continue;
      const du = clamp01((t - ec.delay) / 0.22);
      const dropY = (1 - du * du) * 2.0;
      const hop = du >= 1 ? Math.abs(Math.sin((t - ec.delay) * (18 + i * 3))) * 0.13 : 0;
      ec.rig.grp.position.set(ec.x0, ec.y0 + dropY + hop, ec.z0);
      ec.rig.bodyGrp.rotation.set(0, 0, ec.tilt + 0.08 * Math.sin(t * 44 + i));
      this.setClockTime(ec.rig, 7.0);
    }

    // ---- cast + 2D effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right, sun: sunDir, fastMode: this.fastMode });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      a.mesh.castShadow = lerp(LA.actorShadow ? 1 : 0, LB.actorShadow ? 1 : 0, lk) > 0.5;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;

    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e = this.fx(fi++);
      e.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e.use(!!p.soft);
      e.mesh.visible = true;
      e.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e.mesh.quaternion.copy(cam.quaternion); e.mesh.rotateZ(p.rot ?? 0); }
      e.mesh.scale.set(p.w, p.h, 1);
      fused.push(e);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e of fused) e.bind();
    return focus;
  }
}

function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}

const WATER_DECL = `#include <common>
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade; uniform sampler2D wNearTex, wFarTex; uniform float wTime; varying vec3 vWP;`;
const WATER_COL = `#include <map_fragment>
{
  vec2 p = vWP.xz;
  float k1 = smoothstep(50.0, 220.0, abs(p.x));
  float k2 = smoothstep(12.0, 48.0, abs(p.x));
  vec3 base = mix(mix(wNearC, wMidC, k2), wFarC, k1);
  vec2 n = texture2D(wNearTex, vec2(p.x * 0.08 - wTime * 0.06, p.y * 0.08 + wTime * 0.015)).rg;
  vec2 f = texture2D(wFarTex,  vec2(p.x * 0.025 - wTime * 0.025, p.y * 0.025)).rg;
  float crest = mix(n.r, f.r, k2 * 0.7);
  float glint = mix(n.g, f.g, k2 * 0.85);
  float trough = smoothstep(0.35, 0.75, sin(p.x * 0.25 + p.y * 0.6 - wTime * 1.4) * 0.5 + 0.5) * 0.14;
  vec3 col = mix(base, wTrough, trough);
  col = mix(col, wCrest, crest * 0.85);
  col = mix(col, wGlint, glint);
  diffuseColor.rgb = col;
}`;
