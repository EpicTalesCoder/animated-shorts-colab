// 3D world for "Cây Cầu Phần Mềm" (Công nghệ Phần mềm intro short):
// - Zone A: Isolated Launchpad Corner at (-220, D0, -220) with animated cartoon rocket & gantry
// - Zone B: Campus Plaza, Dev Desk, Elevated Overlook Balcony, and dynamic central Software Bridge / Code Tower
//           (starter -> 3 feature crates -> team chaos -> bug sway/jam -> snap collapse -> golden 5-pillar blueprint -> operational)
// - Zone C: Demo Podium (red/green button, laptop), snaking cable, Giant Projector Screen, spectator benches, mini rocket trophy
// update(id, f, cam, scene) poses camera, sun (camera-relative, frozen per shot), sky, fog, river, props and cast.
import * as THREE from "three";
import { Batch, Strand, boxGeo, V, lam, buildTown, flagTex, Kit, Ray, kitClone, gearGeo } from "./build";
import {
  beam, bed, rep, ctex, setFastTextures, planksHD, beamHD, stoneHD, cobbleHD, grassHD, chainHD, waterNear, waterFar, cloudHD,
  rocketBodyHD, woodDeskHD, serverRackHD, blueprintArchTex, crateIconTex, warningBlockTex, monitorTex,
  projectorErrorTex, whiteboardChaosTex, pillarIconTex,
} from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, LFB, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, D0, SHOTS, camAt, bridgeState, BridgeState, V3, smooth, clamp01, FOREGROUND, ShotDef } from "./story";

// ---------------- assets (all props are procedural; no external GLBs needed) ----------------
export const loadKit = (): Promise<Kit> => Promise.resolve({});

// ---------------- shared world landmarks & cue timing contracts ----------------
export const WORLD_LANDMARKS = {
  D0,
  launchpad: [-220, D0, -220] as V3,
  rocketPad: [-220, D0 + 0.52, -220] as V3,
  gantry: [-223.6, D0, -220] as V3,
  devDesk: [-8.0, D0, -36.0] as V3,
  devSeat: [-8.0, D0, -34.8] as V3,
  whiteboard: [-5.5, D0, -31.8] as V3,
  bridgeCenter: [0, D0, 0] as V3,
  bridgeNearEnd: [0, D0, -27] as V3,
  bridgeFarEnd: [0, D0, 27] as V3,
  pillarZ: [-18, -9, 0, 9, 18] as readonly number[],
  podium: [10.0, D0, -35.0] as V3,
  podiumButton: [10.45, D0 + 1.05, -35.0] as V3,
  podiumLaptop: [9.58, D0 + 1.05, -35.0] as V3,
  miniRocketBase: [10.45, D0 + 1.08, -34.6] as V3,
  projector: [16.2, D0, -33.0] as V3,
  spectatorRowsZ: [-41.2, -43.5] as readonly number[],
  balconyFloor: [-16.0, D0 + 1.4, -32.0] as V3,
};

export const WORLD_CUES = {
  rocketBlastT: 55 / FPS,
  crateDropsT: [463 / FPS, 488 / FPS, 512 / FPS] as [number, number, number],
  wrenchHitT: 713 / FPS,
  bugsSpawnT: 772 / FPS,
  podiumPressT: 860 / FPS,
  collapseT: 909 / FPS,
  pillarLitT: [1278 / FPS, 1310 / FPS, 1361 / FPS, 1375 / FPS, 1416 / FPS] as [number, number, number, number, number],
  miniRocketLaunchT: 1633 / FPS,
};

export type BridgePhase = "starter" | "creep" | "chaos" | "collapse" | "golden" | "operational";

// ---------------- bridge geometry constants ----------------
const NZ = 121;
const ZS = Array.from({ length: NZ }, (_, j) => -30 + j * 0.5);
const POSTS = Array.from({ length: 41 }, (_, k) => -30 + k * 1.5);
const HANG = Array.from({ length: 35 }, (_, k) => -25.5 + k * 1.5);
const CZ = Array.from({ length: 73 }, (_, k) => -27 + k * 0.75);
const TOP = 16.6;
const HALF = 27;

const shapeZ = (z: number) => (Math.abs(z) < HALF ? Math.cos((Math.PI * z) / (2 * HALF)) : 0);
const dropW = (z: number) => smooth((20 - z) / 26);
const catY = (z: number) => 8.6 + 8.0 * (z / 27) ** 2;

const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});

const SUN_SHOT: Record<number, { az?: number; el?: number }> = {};

const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 2) {
    const c = camAt(s.id, Math.max(0, f)), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    if (len < 1e-4) continue;
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

type Mats = Record<string, THREE.Material>;
type BlockSpec = {
  mesh: THREE.Mesh; x0: number; y0: number; z0: number; rx0: number; ry0: number; rz0: number;
  fallDx: number; fallDz: number; fallRx: number; fallRz: number; minShot: number; maxShot: number;
};

export class World {
  root = new THREE.Group();
  private fastMode: boolean;
  private pool: Pool;
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];

  // Bridge meshes
  private deckTop: THREE.BufferGeometry; private deckSide: THREE.BufferGeometry;
  private deckTopMesh: THREE.Mesh; private deckSideMesh: THREE.Mesh;
  private starterDeck = new THREE.Group();
  private posts: THREE.InstancedMesh; private ribs: THREE.InstancedMesh; private hangers: THREE.InstancedMesh;
  private rails: Strand[] = []; private chains: Strand[] = []; private stays: Strand[] = [];
  private tangledCables: Strand[] = [];
  private flags: THREE.Mesh[] = [];
  private clouds: THREE.Mesh[] = [];
  private lastDeckKey = "";
  private lastChainKey = "";
  private lastTangleKey = "";

  // Zone A Rocket
  private rocketGrp = new THREE.Group();
  private rocketLower = new THREE.Group();
  private rocketUpper = new THREE.Group();
  private rocketBeacon: THREE.Mesh;
  private rocketWire: THREE.Mesh;

  // Zone B Dev Desk & Whiteboard & Balcony
  private deskGrp = new THREE.Group();
  private whiteboardGrp = new THREE.Group();

  // Dynamic Software Bridge Props (Feature Crates, Code Tower Blocks, Gears, Warnings, 5 Pillars, Server Racks, Data Packets)
  private crates: { grp: THREE.Group; x: number; z: number; h: number; tilt: number; dropT: number }[] = [];
  private codeBlocks: BlockSpec[] = [];
  private gears: { mesh: THREE.Mesh; z: number; speed: number; minShot: number; maxShot: number }[] = [];
  private warnPanels: THREE.Mesh[] = [];
  private pillarGrp = new THREE.Group();
  private pillars: { grp: THREE.Group; ringMat: THREE.MeshBasicMaterial; z: number; litT: number }[] = [];
  private serverGrp = new THREE.Group();
  private packets: { mesh: THREE.Mesh; laneX: number; speed: number; offset: number }[] = [];

  // Zone C Demo Podium, Cable, Projector Screen, Spectator Benches, Mini Rocket Trophy
  private podiumGrp = new THREE.Group();
  private podiumBtn: THREE.Mesh;
  private podiumBtnMat: THREE.MeshLambertMaterial;
  private laptopScreenMat: THREE.MeshBasicMaterial;
  private laptopCodeTex: THREE.Texture;
  private laptopErrTex: THREE.Texture;
  private cableGrp = new THREE.Group();
  private projectorGrp = new THREE.Group();
  private benchGrp = new THREE.Group();
  private miniRocketGrp = new THREE.Group();

  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit, fastMode = false) {
    this.fastMode = fastMode;
    setFastTextures(fastMode);
    this.pool = new Pool(fastMode);
    const R = this.root, M: Mats = {};
    // ---- sky + light ----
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
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending,
    }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    const sMap = fastMode ? 1024 : 4096;
    this.sun.shadow.mapSize.set(sMap, sMap);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground, river, campus plaza, piers, balcony (static batch) ----
    const b = new Batch();
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD() }));
    M.wall = lam("wallHD", () => ({ map: stoneHD("wallHD", ["#c9bcaa", "#bfb19f", "#d1c5b4", "#b8aa97"], "#958776") }));
    M.cope = lam("copeHD", () => ({ map: stoneHD("copeHD", ["#e6dccd", "#ddd3c3", "#ece4d6", "#d6cbba"], "#aea293") }));
    M.tower = lam("towerHD", () => ({ map: stoneHD("towerHD") }));
    M.iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    M.steel = twoTone(new THREE.MeshPhongMaterial({ color: "#7d8088", specular: "#b0b0b0", shininess: 45 }), 0.15);
    M.wood = lam("wood", () => ({ map: beam() }));
    M.bed = lam("bed", () => ({ map: bed() }));

    for (const s of [-1, 1]) {
      const zn = s * 30, zf = s * 900;
      b.add(s < 0 ? quadUp(-900, 900, zf, zn, 450, 217.5) : quadUp(-900, 900, zn, zf, 450, 217.5), M.grass);
      b.add(s < 0 ? quadUp(-160, 160, -36.5, -30, 80, 1.625, 0.012) : quadUp(-160, 160, 30, 36.5, 80, 1.625, 0.012), M.cobble);
      b.add(s < 0 ? quadUp(-6, 6, -170, -36.5, 3, 33.375, 0.012) : quadUp(-6, 6, 36.5, 170, 3, 33.375, 0.012), M.cobble);
      b.add(s < 0 ? wallQuad(-900, 900, -30, 1) : wallQuad(900, -900, 30, -1), M.wall);
      for (const [x0, x1] of [[-600, -4.6], [4.6, 600]]) b.add(boxGeo(V(x0, D0, s < 0 ? -30.5 : 30), V(x1, D0 + 0.75, s < 0 ? -30 : 30.5), 2), M.cope);
      b.add(boxGeo(V(-600, D0 - 0.05, s < 0 ? -30.6 : 29.4), V(600, D0 + 0.02, s < 0 ? -29.4 : 30.6), 2), M.cope);
    }
    // Open cobble campus plaza quad on near bank (x: -28..+28, z: -56..-36.5)
    b.add(quadUp(-28, 28, -56, -36.5, 14, 4.875, 0.014), M.cobble);
    b.add(quadUp(-900, 900, -30, 30, 225, 7.5, -0.6 - D0), M.bed);

    // Bridge stone piers at z = +-27
    for (const zc of [-27, 27]) {
      for (const xc of [-3.35, 3.35]) {
        b.add(boxGeo(V(xc - 0.7, -0.6, zc - 0.8), V(xc + 0.7, 15.6, zc + 0.8), 2), M.tower);
        b.add(boxGeo(V(xc - 0.95, -0.6, zc - 1.05), V(xc + 0.95, 1.1, zc + 1.05), 2), M.tower);
        b.add(boxGeo(V(xc - 0.71, D0 + 3.0, zc - 0.81), V(xc + 0.71, D0 + 3.45, zc + 0.81), 2), M.cope);
        const cap = new THREE.ConeGeometry(0.98, 1.5, 4); cap.rotateY(Math.PI / 4);
        b.add(cap, M.tower, new THREE.Matrix4().makeTranslation(xc, 17.9 + 0.75, zc));
      }
      b.add(boxGeo(V(-4.05, 15.6, zc - 0.8), V(4.05, 17.4, zc + 0.8), 2, true), M.tower);
      b.add(boxGeo(V(-4.3, 17.4, zc - 1.0), V(4.3, 17.9, zc + 1.0), 2, true), M.cope);
      for (const x of [-2.7, 2.7]) b.add(boxGeo(V(x - 0.22, 16.25, zc - 0.92), V(x + 0.22, 16.95, zc + 0.92), 0, true), M.iron);
      b.add(boxGeo(V(-0.07, 17.9, zc - 0.07), V(0.07, 21.4, zc + 0.07)), M.wood);
      for (const x of [-2.7, 2.7]) {
        const za = Math.sign(zc) * 37;
        b.add(boxGeo(V(x - 1.0, D0 - 0.4, za - 1.3), V(x + 1.0, D0 + 0.5, za + 1.3), 2), M.cope);
        b.add(boxGeo(V(x - 0.45, D0 + 0.5, za - 0.6), V(x + 0.45, D0 + 0.58, za + 0.6)), M.iron);
      }
    }

    // Elevated Campus Overlook Balcony at (-16, D0 + 1.4, -32) for Shot 12 (low 0.72 m balustrade -> crosses legs, never chests)
    b.add(boxGeo(V(-19.4, D0, -34.2), V(-12.6, D0 + 1.4, -29.8), 2), M.wall);
    b.add(boxGeo(V(-19.6, D0 + 1.25, -34.4), V(-12.4, D0 + 1.4, -29.6), 2), M.cope);
    // Low stone balustrade along river edge (z = -29.85) & side edges
    b.add(boxGeo(V(-19.4, D0 + 1.4, -30.05), V(-12.6, D0 + 2.12, -29.7), 2), M.cope);
    b.add(boxGeo(V(-19.4, D0 + 1.4, -34.2), V(-19.05, D0 + 2.12, -30.05), 2), M.cope);
    b.add(boxGeo(V(-13.0, D0 + 1.4, -34.2), V(-12.65, D0 + 2.12, -30.05), 2), M.cope);
    // Back steps up to balcony
    for (let st = 0; st < 4; st++) {
      b.add(boxGeo(V(-17.6, D0, -34.2 - (4 - st) * 0.55), V(-14.4, D0 + (st + 1) * 0.35, -34.2 - (3 - st) * 0.55), 2), M.cope);
    }

    b.build(R);
    buildTown(R, kit, sightLines());

    // ---- river water ----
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
    waterM.customProgramCacheKey = () => "river1";
    const wm = new THREE.Mesh(quadUp(-900, 900, -30, 30, 1, 1, -D0), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- bridge structure (dynamic) ----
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
    const deckM = lam("planksHD", () => ({ map: planksHD() })), sideM = lam("deckSide", () => ({ map: beamHD() }));
    for (const mm of [deckM, sideM]) if (mm.map) { mm.map.anisotropy = aniso; mm.map.needsUpdate = true; }
    this.deckTopMesh = new THREE.Mesh(this.deckTop, deckM);
    this.deckSideMesh = new THREE.Mesh(this.deckSide, sideM);
    for (const mesh of [this.deckTopMesh, this.deckSideMesh]) { mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; R.add(mesh); }

    // Clean starter bridge stub (Shots 2-4, z = -30 .. -10, capped cleanly at z = -10)
    const sDeck = new THREE.Mesh(boxGeo(V(-2.5, -0.45, 0), V(2.5, 0, 20), 2, true), deckM);
    const sEdgeL = new THREE.Mesh(boxGeo(V(-2.6, -0.5, 0), V(-2.45, 0.05, 20), 2, true), sideM);
    const sEdgeR = new THREE.Mesh(boxGeo(V(2.45, -0.5, 0), V(2.6, 0.05, 20), 2, true), sideM);
    this.starterDeck.add(sDeck, sEdgeL, sEdgeR);
    for (let pz = 0; pz <= 20; pz += 2.0) {
      this.starterDeck.add(new THREE.Mesh(boxGeo(V(-2.48, 0, pz - 0.06), V(-2.36, 0.72, pz + 0.06), 0), M.wood));
      this.starterDeck.add(new THREE.Mesh(boxGeo(V(2.36, 0, pz - 0.06), V(2.48, 0.72, pz + 0.06), 0), M.wood));
      this.starterDeck.add(new THREE.Mesh(boxGeo(V(-2.85, -0.7, pz - 0.12), V(2.85, -0.45, pz + 0.12), 0), M.wood));
    }
    this.starterDeck.add(new THREE.Mesh(boxGeo(V(-2.48, 0.66, 0), V(-2.36, 0.75, 20), 0), M.wood));
    this.starterDeck.add(new THREE.Mesh(boxGeo(V(2.36, 0.66, 0), V(2.48, 0.75, 20), 0), M.wood));
    this.starterDeck.position.set(0, D0, -30);
    this.starterDeck.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.starterDeck);

    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const im = new THREE.InstancedMesh(g, m, n); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; R.add(im); return im;
    };
    this.posts = inst(new THREE.BoxGeometry(0.11, 0.74, 0.11).translate(0, 0.37, 0), M.wood, POSTS.length * 2);
    this.ribs = inst(new THREE.BoxGeometry(5.7, 0.26, 0.24), M.wood, POSTS.length);
    const chainM = twoTone(lam("chainHD", () => ({ map: rep(chainHD(), 1, 1), side: THREE.DoubleSide })) as THREE.MeshLambertMaterial, 0.15);
    chainM.color.set("#8c847c");
    this.hangers = inst(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), M.iron, HANG.length * 2);
    for (const [w, h] of [[0.09, 0.09], [0.06, 0.06], [0.09, 0.09], [0.06, 0.06]]) { const s = new Strand(NZ, w, h, M.wood, 3); this.rails.push(s); R.add(s.mesh); }
    for (let i = 0; i < 2; i++) { const s = new Strand(CZ.length, 0.14, 0.3, chainM, 2); this.chains.push(s); R.add(s.mesh); }
    for (let i = 0; i < 4; i++) { const s = new Strand(18, 0.14, 0.3, chainM, 2); this.stays.push(s); R.add(s.mesh); }

    // Tangled chaos cables for Shots 5–7
    const cableCols = ["#c85642", "#d8a040", "#458d94"];
    for (let i = 0; i < 3; i++) {
      const cm = lam("tangle" + i, () => ({ color: cableCols[i] }));
      const s = new Strand(24, 0.08, 0.08, cm, 1);
      this.tangledCables.push(s); R.add(s.mesh);
    }

    const flagM = lam("flagM", () => ({ map: flagTex(), side: THREE.DoubleSide }));
    for (const zc of [-27, 27]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0, 12, 1), flagM);
      f.position.set(0, 20.75, zc); f.castShadow = true; f.frustumCulled = false;
      this.flags.push(f); R.add(f);
    }

    // ---- Zone A: Rocket + Gantry Beacon + Dangling Red Wire ----
    const [LX, , LZ] = WORLD_LANDMARKS.launchpad;
    this.rocketGrp.position.set(LX, D0 + 0.52, LZ);
    const rMat = lam("rocketBodyHD", () => ({ map: rocketBodyHD() }));
    const rRed = lam("rocketRed", () => ({ color: "#c44b3b" }));
    const rDark = lam("rocketDark", () => ({ color: "#363b47" }));
    const rGlass = lam("rocketGlass", () => ({ color: "#80b8de" }));
    const bodyCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.12, 5.4, 20).translate(0, 2.7, 0), rMat);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 0.85, 16).translate(0, 0.42, 0), rDark);
    this.rocketLower.add(bodyCyl, nozzle);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 1.2), rRed);
      const a = (i * Math.PI) / 2;
      fin.position.set(Math.cos(a) * 1.2, 1.1, Math.sin(a) * 1.2);
      fin.rotation.y = -a;
      this.rocketLower.add(fin);
    }
    const upperCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.05, 2.1, 20).translate(0, 1.05, 0), rMat);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.98, 2.5, 20).translate(0, 3.35, 0), rRed);
    const portRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16), rDark);
    portRing.rotation.x = Math.PI / 2; portRing.position.set(0, 1.1, 1.0);
    const portGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16), rGlass);
    portGlass.rotation.x = Math.PI / 2; portGlass.position.set(0, 1.1, 1.0);
    this.rocketUpper.position.set(0, 5.4, 0);
    this.rocketUpper.add(upperCyl, nose, portRing, portGlass);
    this.rocketGrp.add(this.rocketLower, this.rocketUpper);
    this.rocketGrp.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.rocketGrp);

    // Gantry warning beacon + dangling red wire near pad base
    this.rocketBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.65, 0.25) }),
    );
    this.rocketBeacon.position.set(LX - 3.6, D0 + 14.6, LZ);
    this.rocketBeacon.layers.set(NOINK);
    R.add(this.rocketBeacon);

    this.rocketWire = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.28), rRed);
    this.rocketWire.position.set(LX - 1.5, D0 + 2.3, LZ + 0.55);
    this.rocketWire.rotation.z = -0.55;
    this.rocketWire.castShadow = true;
    R.add(this.rocketWire);

    // ---- Zone B: Dev Desk + Monitor + Mug + Tipped Whiteboard ----
    const deskM = lam("woodDeskHD", () => ({ map: woodDeskHD() }));
    const ironDark = lam("ironDark", () => ({ color: "#363b47" }));
    const creamM = lam("creamProp", () => ({ color: "#efe6d4" }));
    this.deskGrp.position.set(...WORLD_LANDMARKS.devDesk);
    this.deskGrp.add(new THREE.Mesh(boxGeo(V(-1.15, 0.72, -0.48), V(1.15, 0.80, 0.48), 1, true), deskM));
    for (const lx of [-1.02, 1.02]) for (const lz of [-0.38, 0.38]) {
      this.deskGrp.add(new THREE.Mesh(boxGeo(V(lx - 0.05, 0, lz - 0.05), V(lx + 0.05, 0.72, lz + 0.05), 0), ironDark));
    }
    // Monitor on right side of desk (clear of Nam's torso/face)
    const mon = new THREE.Group();
    mon.position.set(0.75, 0.8, -0.05); mon.rotation.y = -0.35;
    mon.add(new THREE.Mesh(boxGeo(V(-0.18, 0, -0.12), V(0.18, 0.04, 0.12), 0), ironDark));
    mon.add(new THREE.Mesh(boxGeo(V(-0.04, 0.04, -0.04), V(0.04, 0.24, 0.04), 0), ironDark));
    mon.add(new THREE.Mesh(boxGeo(V(-0.42, 0.18, -0.04), V(0.42, 0.68, 0.03), 0, true), ironDark));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.44), new THREE.MeshBasicMaterial({ map: monitorTex("code"), color: 0xebebeb }));
    scr.position.set(0, 0.43, -0.045); scr.rotation.y = Math.PI; scr.layers.set(NOINK);
    mon.add(scr);
    this.deskGrp.add(mon);
    // Keyboard & coffee mug
    this.deskGrp.add(new THREE.Mesh(boxGeo(V(-0.28, 0.80, -0.15), V(0.28, 0.83, 0.08), 0), ironDark));
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.14, 12).translate(0, 0.87, 0), creamM);
    mug.position.set(-0.75, 0, -0.1);
    this.deskGrp.add(mug);
    // Stool behind desk
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.48, 14).translate(0, 0.24, 1.15), ironDark);
    this.deskGrp.add(stool);
    this.deskGrp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
    R.add(this.deskGrp);

    // Tipped-over whiteboard (Shots 5–7)
    this.whiteboardGrp.position.set(...WORLD_LANDMARKS.whiteboard);
    this.whiteboardGrp.rotation.set(0.78, 0.25, -0.18);
    const wbFrame = new THREE.Mesh(boxGeo(V(-1.1, 0, -0.05), V(1.1, 1.45, 0.05), 0, true), ironDark);
    const wbFace = new THREE.Mesh(new THREE.PlaneGeometry(2.04, 1.32), new THREE.MeshBasicMaterial({ map: whiteboardChaosTex(), color: 0xeaeaea }));
    wbFace.position.set(0, 0.725, -0.055); wbFace.rotation.y = Math.PI; wbFace.layers.set(NOINK);
    this.whiteboardGrp.add(wbFrame, wbFace);
    R.add(this.whiteboardGrp);

    // ---- Software Bridge Dynamic Props: 3 Feature Crates (Shot 4 -> 9) ----
    const crateDefs: { kind: "cart" | "coin" | "chat"; col: string; x: number; z: number; h: number; tilt: number; dropT: number }[] = [
      { kind: "cart", col: "#d47255", x: -0.55, z: -15.8, h: 1.45, tilt: 0.08, dropT: WORLD_CUES.crateDropsT[0] },
      { kind: "coin", col: "#d9a448", x: 0.50, z: -15.5, h: 1.42, tilt: -0.11, dropT: WORLD_CUES.crateDropsT[1] },
      { kind: "chat", col: "#4e9296", x: -0.05, z: -15.7, h: 1.48, tilt: 0.15, dropT: WORLD_CUES.crateDropsT[2] },
    ];
    for (const cd of crateDefs) {
      const grp = new THREE.Group();
      const s = cd.h, half = s / 2;
      const bodyM = lam("crateSide_" + cd.kind, () => ({ color: cd.col }));
      grp.add(new THREE.Mesh(boxGeo(V(-half, 0, -half), V(half, s, half), 0, true), bodyM));
      const iconM = new THREE.MeshBasicMaterial({ map: crateIconTex(cd.kind), color: 0xebebeb });
      for (const [pz, ry] of [[-half - 0.02, Math.PI], [half + 0.02, 0]] as const) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.9, s * 0.9), iconM);
        face.position.set(0, half, pz); face.rotation.y = ry; face.layers.set(NOINK);
        grp.add(face);
      }
      grp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
      R.add(grp);
      this.crates.push({ grp, x: cd.x, z: cd.z, h: cd.h, tilt: cd.tilt, dropT: cd.dropT });
    }

    // ---- Modular Code Tower Blocks (Starter Shots 2-4, Chaos/Collapse Shots 5-9) ----
    const blockCols = ["#4a9396", "#d49a45", "#c8654b", "#e2d4b8", "#566b85"];
    const blockMats = blockCols.map((c, i) => lam("codeBlk" + i, () => ({ color: c })));
    // Starter 3 blocks (visible Shots 2-4)
    const starterSpecs: [number, number, number, number, number, number, number][] = [
      [-1.1, D0, -19.5, 1.4, 0.9, 1.4, 0],
      [1.1, D0, -19.5, 1.4, 0.9, 1.4, 1],
      [0.0, D0 + 0.9, -19.5, 1.6, 0.95, 1.5, 3],
    ];
    for (const [x, y, z, w, h, d, ci] of starterSpecs) {
      const m = new THREE.Mesh(boxGeo(V(-w / 2, 0, -d / 2), V(w / 2, h, d / 2), 0, true), blockMats[ci]);
      m.castShadow = true; m.receiveShadow = true; R.add(m);
      this.codeBlocks.push({ mesh: m, x0: x, y0: y, z0: z, rx0: 0, ry0: 0, rz0: 0, fallDx: 0, fallDz: 0, fallRx: 0, fallRz: 0, minShot: 2, maxShot: 4 });
    }
    // Chaos 16 crooked code tower blocks (visible Shots 5-9)
    for (let i = 0; i < 16; i++) {
      const z = -22 + i * 2.5 + ((i % 3) - 1) * 0.4;
      const tier = i % 3;
      const x = ((i % 2 ? 1 : -1) * (0.4 + (i % 3) * 0.55));
      const y = D0 + tier * 1.45;
      const w = 1.5 + (i % 3) * 0.25, h = 1.35 + (i % 2) * 0.35, d = 1.4 + ((i + 1) % 3) * 0.2;
      const m = new THREE.Mesh(boxGeo(V(-w / 2, 0, -d / 2), V(w / 2, h, d / 2), 0, true), blockMats[i % blockMats.length]);
      m.castShadow = true; m.receiveShadow = true; R.add(m);
      const sgn = i % 2 ? 1 : -1;
      this.codeBlocks.push({
        mesh: m, x0: x, y0: y, z0: z,
        rx0: sgn * 0.08 * (tier + 1), ry0: (i % 5 - 2) * 0.14, rz0: -sgn * 0.11 * (tier + 1),
        fallDx: sgn * (0.6 + (i % 3) * 0.5), fallDz: ((i % 3) - 1) * 0.7,
        fallRx: sgn * 0.65, fallRz: -sgn * 0.75,
        minShot: 5, maxShot: 9,
      });
    }

    // ---- Gears along the Software Bridge ----
    const gGeo = gearGeo(10, 1.35, 1.05, 0.32);
    const gearSpecs: [number, number, number, number, number, number][] = [
      [2.65, D0 + 2.1, -19.5, 1.2, 2, 4],     // starter clean gear
      [-2.75, D0 + 2.2, -16.0, -1.6, 5, 9],   // chaos gear 1
      [2.75, D0 + 2.8, -6.0, 1.8, 5, 9],      // chaos gear 2
      [-2.75, D0 + 2.4, 5.0, -1.4, 5, 9],     // chaos gear 3
      [2.85, D0 + 2.1, -18.0, 1.1, 10, 13],   // golden/operational gear 1
      [-2.85, D0 + 2.1, 0.0, -1.1, 10, 13],   // golden/operational gear 2
      [2.85, D0 + 2.1, 18.0, 1.1, 10, 13],    // golden/operational gear 3
    ];
    gearSpecs.forEach(([x, y, z, spd, minS, maxS], idx) => {
      const gm = lam("gearM" + (idx % 2), () => ({ color: idx % 2 ? "#4a9396" : "#d49a45" }));
      const m = new THREE.Mesh(gGeo, gm);
      m.position.set(x, y, z); m.rotation.y = Math.PI / 2;
      m.castShadow = true; m.receiveShadow = true; R.add(m);
      this.gears.push({ mesh: m, z, speed: spd, minShot: minS, maxShot: maxS });
    });

    // ---- Unlit Warning `!` Panels (Shot 6) ----
    const wMat = new THREE.MeshBasicMaterial({ map: warningBlockTex(), color: 0xf0f0f0 });
    for (const [wx, wy, wz] of [[-1.6, D0 + 2.6, -18.0], [1.4, D0 + 3.4, -13.0], [-0.4, D0 + 4.1, -7.5]] as const) {
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), wMat);
      wp.position.set(wx, wy, wz); wp.rotation.y = Math.PI; wp.layers.set(NOINK);
      this.warnPanels.push(wp); R.add(wp);
    }

    // ---- Golden Blueprint 5 SE Pillar Stations (Shots 10–13) ----
    const bpMat = lam("blueprintArch", () => ({ map: blueprintArchTex() }));
    const goldTrim = lam("goldTrim", () => ({ color: "#e0b354" }));
    WORLD_LANDMARKS.pillarZ.forEach((pz, idx) => {
      const grp = new THREE.Group();
      grp.position.set(0, D0, pz);
      for (const sx of [-2.85, 2.85]) {
        grp.add(new THREE.Mesh(boxGeo(V(sx - 0.28, 0, -0.28), V(sx + 0.28, 3.6, 0.28), 1, true), bpMat));
        grp.add(new THREE.Mesh(boxGeo(V(sx - 0.36, 3.55, -0.36), V(sx + 0.36, 3.78, 0.36), 0, true), goldTrim));
      }
      // Overhead arch beam (y = 3.78..4.12 m above deck, completely clear of all characters!)
      grp.add(new THREE.Mesh(boxGeo(V(-3.1, 3.75, -0.24), V(3.1, 4.12, 0.24), 1, true), bpMat));
      // Centered unlit SE Pillar Icon Plaque (faces -z and +z)
      const plaqueM = new THREE.MeshBasicMaterial({ map: pillarIconTex((idx + 1) as 1 | 2 | 3 | 4 | 5), color: 0xf0f0f0 });
      for (const [oz, ry] of [[-0.27, Math.PI], [0.27, 0]] as const) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 1.32), plaqueM);
        pl.position.set(0, 3.95, oz); pl.rotation.y = ry; pl.layers.set(NOINK);
        grp.add(pl);
      }
      // Status glow ring around plaque (NOINK, HDR green-gold when lit)
      const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.55, 0.75) });
      const ring = new THREE.Mesh(new THREE.BoxGeometry(1.46, 1.46, 0.42), ringMat);
      ring.position.set(0, 3.95, 0); ring.layers.set(NOINK);
      grp.add(ring);
      grp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
      this.pillarGrp.add(grp);
      this.pillars.push({ grp, ringMat, z: pz, litT: WORLD_CUES.pillarLitT[idx] });
    });
    R.add(this.pillarGrp);

    // ---- Server Rack Pylons & Clean Data-Packet Stream (Shots 12–13) ----
    const srvM = lam("serverRackHD", () => ({ map: serverRackHD() }));
    for (const sx of [-3.3, 3.3]) for (const sz of [-24.5, 24.5]) {
      const rack = new THREE.Mesh(boxGeo(V(sx - 0.55, D0, sz - 0.55), V(sx + 0.55, D0 + 2.4, sz + 0.55), 0, true), srvM);
      rack.castShadow = true; rack.receiveShadow = true;
      this.serverGrp.add(rack);
    }
    const pktCols = ["#58b878", "#4a9396", "#e0ab4a", "#669cd6"];
    for (let i = 0; i < 8; i++) {
      const pm = new THREE.MeshBasicMaterial({ color: new THREE.Color(pktCols[i % 4]) });
      const pkt = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), pm);
      pkt.castShadow = true;
      this.serverGrp.add(pkt);
      this.packets.push({ mesh: pkt, laneX: i % 2 ? 1.1 : -1.1, speed: i % 2 ? -6.5 : 6.5, offset: (i / 8) * 52 });
    }
    R.add(this.serverGrp);

    // ---- Zone C: Demo Podium, Button, Laptop, Cable, Projector Screen, Spectator Benches, Mini Rocket ----
    this.podiumGrp.position.set(...WORLD_LANDMARKS.podium);
    const podWood = lam("podWood", () => ({ map: woodDeskHD() }));
    this.podiumGrp.add(new THREE.Mesh(boxGeo(V(-0.72, 0, -0.45), V(0.72, 1.05, 0.45), 1, true), podWood));
    this.podiumGrp.add(new THREE.Mesh(boxGeo(V(-0.8, 0.98, -0.52), V(0.8, 1.06, 0.52), 1, true), ironDark));
    this.podiumBtnMat = twoTone(new THREE.MeshLambertMaterial({ color: "#d4443b" }));
    this.podiumBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 16).translate(0, 0.07, 0), this.podiumBtnMat);
    this.podiumBtn.position.set(0.45, 1.06, 0);
    this.podiumGrp.add(this.podiumBtn);
    // Open Laptop on podium left
    const lapBase = new THREE.Mesh(boxGeo(V(-0.68, 1.06, -0.18), V(-0.14, 1.10, 0.20), 0), ironDark);
    const lapLid = new THREE.Mesh(boxGeo(V(-0.68, 1.10, 0.16), V(-0.14, 1.48, 0.21), 0, true), ironDark);
    this.laptopCodeTex = monitorTex("code"); this.laptopErrTex = monitorTex("error");
    this.laptopScreenMat = new THREE.MeshBasicMaterial({ map: this.laptopCodeTex, color: 0xebebeb });
    const lapScr = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.32), this.laptopScreenMat);
    lapScr.position.set(-0.41, 1.29, 0.155); lapScr.rotation.y = Math.PI; lapScr.layers.set(NOINK);
    this.podiumGrp.add(lapBase, lapLid, lapScr);
    this.podiumGrp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
    R.add(this.podiumGrp);

    // Snaking black cable from podium laptop to giant projector screen (Shots 7–9)
    const cabStrand = new Strand(20, 0.11, 0.11, ironDark, 1);
    const cabPts: THREE.Vector3[] = [];
    for (let i = 0; i < 20; i++) {
      const u = i / 19;
      cabPts.push(V(
        9.6 + u * 6.4,
        D0 + 0.06,
        -34.6 + Math.sin(u * Math.PI * 1.5) * 1.1 + u * 1.6,
      ));
    }
    cabStrand.set(cabPts);
    this.cableGrp.add(cabStrand.mesh);
    R.add(this.cableGrp);

    // Giant Projector Screen (Shots 7–9)
    const [PX, , PZ] = WORLD_LANDMARKS.projector;
    this.projectorGrp.position.set(PX, D0, PZ);
    this.projectorGrp.rotation.y = -0.34; // angled cleanly toward plaza audience
    for (const sx of [-2.85, 2.85]) {
      this.projectorGrp.add(new THREE.Mesh(boxGeo(V(sx - 0.18, 0, -0.18), V(sx + 0.18, 6.4, 0.18), 0), ironDark));
    }
    this.projectorGrp.add(new THREE.Mesh(boxGeo(V(-3.25, 2.25, -0.16), V(3.25, 6.45, 0.16), 0, true), creamM));
    const projFace = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 3.8), new THREE.MeshBasicMaterial({ map: projectorErrorTex(), color: 0xf2f2f2 }));
    projFace.position.set(0, 4.35, -0.18); projFace.rotation.y = Math.PI; projFace.layers.set(NOINK);
    this.projectorGrp.add(projFace);
    this.projectorGrp.traverse((o) => { if (o.layers.mask !== (1 << NOINK)) { o.castShadow = true; o.receiveShadow = true; } });
    R.add(this.projectorGrp);

    // Spectator Benches (Shots 7–9)
    const benchWood = lam("benchWood", () => ({ color: "#b67a45" }));
    for (const rz of WORLD_LANDMARKS.spectatorRowsZ) {
      for (const bx of [9.0, 12.6]) {
        const seat = new THREE.Mesh(boxGeo(V(bx - 1.5, D0 + 0.42, rz - 0.25), V(bx + 1.5, D0 + 0.50, rz + 0.25), 0, true), benchWood);
        const legL = new THREE.Mesh(boxGeo(V(bx - 1.3, D0, rz - 0.2), V(bx - 1.15, D0 + 0.42, rz + 0.2), 0), ironDark);
        const legR = new THREE.Mesh(boxGeo(V(bx + 1.15, D0, rz - 0.2), V(bx + 1.3, D0 + 0.42, rz + 0.2), 0), ironDark);
        for (const m of [seat, legL, legR]) { m.castShadow = true; m.receiveShadow = true; this.benchGrp.add(m); }
      }
    }
    R.add(this.benchGrp);

    // Mini Rocket Trophy (Shot 13)
    const [MRX, MRY, MRZ] = WORLD_LANDMARKS.miniRocketBase;
    this.miniRocketGrp.position.set(MRX, MRY, MRZ);
    const miniBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.72, 14).translate(0, 0.36, 0), rMat);
    const miniNose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 14).translate(0, 0.93, 0), lam("miniTeal", () => ({ color: "#4a9396" })));
    this.miniRocketGrp.add(miniBody, miniNose);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.22), rRed);
      const a = (i * Math.PI) / 2;
      fin.position.set(Math.cos(a) * 0.22, 0.16, Math.sin(a) * 0.22); fin.rotation.y = -a;
      this.miniRocketGrp.add(fin);
    }
    this.miniRocketGrp.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.miniRocketGrp);

    // ---- foreground framing props from story.ts FOREGROUND ----
    for (const fg of FOREGROUND) {
      const o = kitClone(kit, fg.kit, fg.s ?? 1);
      if (!o) continue;
      o.position.set(...fg.pos); o.rotation.y = fg.yaw ?? 0; o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b }); R.add(o);
    }
  }

  /** camera-relative sun, frozen per shot */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const ss = s as ShotDef & { sunAz?: number; sunEl?: number };
    const az = THREE.MathUtils.degToRad(ss.sunAz ?? SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(ss.sunEl ?? SUN_SHOT[id]?.el ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  dispose() { this.pool.dispose(); }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  private phaseOf(id: number, s: ShotDef): BridgePhase {
    if (s.light === "golden") return "golden";
    if (id <= 3) return "starter";
    if (id === 4) return "creep";
    if (id <= 6) return "chaos";
    if (id <= 9) return "collapse";
    return "operational";
  }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], tau = s.tau(t), b = bridgeState(id, t), L = LIGHTS[s.light];
    const phase = this.phaseOf(id, s);

    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);

    // ---- light rig ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0;
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);

    // ---- sky, fog, sun disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }

    // ---- river ----
    const W = this.WU, wc = K.water;
    untone(wc.near, W.wNearC.value); untone(wc.mid, W.wMidC.value); untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value); untone(wc.trough, W.wTrough.value); untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade); W.wTime.value = t;

    // ---- foreground framing objects ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;

    // ---- Zone A: Rocket ----
    this.poseRocket(id, t);

    // ---- Zone B + C: Bridge, Dev Desk, Crates, Blocks, Gears, Pillars, Podium, Projector, Mini Rocket ----
    this.poseSoftwareWorld(id, t, tau, b, phase);

    // ---- cast + 2D effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, b, { pos: cam.position, right, fastMode: this.fastMode });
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
      a.mesh.castShadow = L.actorShadow;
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

  private poseRocket(id: number, t: number) {
    const show = id === 1;
    this.rocketGrp.visible = this.rocketBeacon.visible = this.rocketWire.visible = show;
    if (!show) return;
    const tb = WORLD_CUES.rocketBlastT;
    const preLift = smooth((t - 0.8) / Math.max(0.2, tb - 0.8)) * 1.9;
    const jitter = t < tb ? 0.06 * Math.sin(t * 58) : 0;
    if (t < tb) {
      this.rocketLower.position.set(jitter, preLift, 0);
      this.rocketLower.rotation.set(0, 0, jitter * 0.4);
      this.rocketUpper.position.set(jitter, 5.4 + preLift, 0);
      this.rocketUpper.rotation.set(0, 0, -jitter * 0.3);
      this.rocketWire.rotation.z = -0.55 + 0.12 * Math.sin(t * 20);
    } else {
      const dt = t - tb;
      const k = smooth(dt / 0.35);
      this.rocketLower.position.set(-0.4 * k, preLift + Math.max(-1.6, 1.2 * dt - 4.9 * dt * dt), 0.3 * k);
      this.rocketLower.rotation.set(0.22 * k, 0, 0.38 * k);
      this.rocketUpper.position.set(1.6 * dt, 5.4 + preLift + 3.4 * dt, -0.5 * dt);
      this.rocketUpper.rotation.set(-0.3 * k, 0, -0.58 * k);
      this.rocketWire.rotation.z = -1.25 * k;
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 14);
    (this.rocketBeacon.material as THREE.MeshBasicMaterial).color.setRGB(1.4 + 1.4 * pulse, 0.4 + 0.5 * pulse, 0.2);
  }

  private poseSoftwareWorld(id: number, t: number, _tau: number, b: BridgeState, phase: BridgePhase) {
    // Collapse progress: honors both bridgeState(id, t) and WORLD_CUES.collapseT
    const autoDrop = id === 7 ? smooth((t - WORLD_CUES.collapseT) / 0.65) : id === 8 || id === 9 ? 1 : 0;
    const dropK = phase === "collapse" ? Math.max(b.drop, autoDrop) : 0;
    const sway = id === 6 ? 0.42 * Math.sin(t * 7.5) : id === 7 && dropK === 0 ? 0.52 * Math.sin(t * 9.0) : 0;
    const starterOnly = phase === "starter" || phase === "creep";
    const inLaunchpad = id === 1;

    // Starter stub vs full span deck (prevents vertical curtain wall in river; hidden on Launchpad Shot 1)
    this.starterDeck.visible = !inLaunchpad && starterOnly;
    this.deckTopMesh.visible = !inLaunchpad && !starterOnly;
    this.deckSideMesh.visible = !inLaunchpad && !starterOnly;
    this.posts.visible = !inLaunchpad && !starterOnly;
    this.ribs.visible = !inLaunchpad && !starterOnly;
    this.rails.forEach((r) => (r.mesh.visible = !inLaunchpad && !starterOnly));

    if (starterOnly && !inLaunchpad) {
      const sagAngle = id === 4 ? 0.025 * smooth((t - WORLD_CUES.crateDropsT[0]) / 1.5) : 0;
      this.starterDeck.rotation.set(sagAngle, 0, 0);
    }

    // Full deck geometry (Shots 5-13) — only rebuild VBOs when (bounce, dropK, sway) actually changes!
    const geomKey = `${b.bounce.toFixed(4)}|${dropK.toFixed(4)}|${sway.toFixed(4)}`;
    const showChains = !inLaunchpad && (phase === "golden" || phase === "operational" || phase === "collapse");
    const needDeck = !inLaunchpad && !starterOnly && geomKey !== this.lastDeckKey;
    const needChains = showChains && geomKey !== this.lastChainKey;
    const dy = needDeck || needChains ? ZS.map((z) => D0 + b.bounce * shapeZ(z) - dropK * 5.4 * dropW(z)) : null;

    if (needDeck && dy) {
      this.lastDeckKey = geomKey;
      const top = this.deckTop.attributes.position.array as Float32Array, tn = this.deckTop.attributes.normal.array as Float32Array;
      const side = this.deckSide.attributes.position.array as Float32Array;
      for (let j = 0; j < NZ; j++) {
        const z = ZS[j], y = dy[j], sx = sway * shapeZ(z);
        const slope = (dy[Math.min(NZ - 1, j + 1)] - dy[Math.max(0, j - 1)]) / ((Math.min(NZ - 1, j + 1) - Math.max(0, j - 1)) * 0.5);
        const nl = Math.hypot(1, slope);
        top.set([-2.5 + sx, y, z, 2.5 + sx, y, z], j * 6);
        tn.set([0, 1 / nl, -slope / nl, 0, 1 / nl, -slope / nl], j * 6);
        side.set([-2.5 + sx, y, z, -2.5 + sx, y - 0.45, z, 2.5 + sx, y, z, 2.5 + sx, y - 0.45, z, -2.5 + sx, y - 0.45, z, 2.5 + sx, y - 0.45, z], j * 18);
      }
      this.deckTop.attributes.position.needsUpdate = true; this.deckTop.attributes.normal.needsUpdate = true;
      this.deckSide.attributes.position.needsUpdate = true;

      const q = new THREE.Quaternion(), one = V(1, 1, 1), pos = V(0, 0, 0);
      POSTS.forEach((z, k) => {
        const y = dy[Math.min(NZ - 1, Math.max(0, Math.round((z + 30) / 0.5)))], sx = sway * shapeZ(z);
        for (const [i, x] of [[0, -2.42], [1, 2.42]] as const)
          this.posts.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x + sx, y, z), q, one));
        this.ribs.setMatrixAt(k, this.m4.compose(pos.set(sx, y - 0.58, z), q, one));
      });
      this.posts.instanceMatrix.needsUpdate = true; this.ribs.instanceMatrix.needsUpdate = true;
      [[-2.42, 0.72], [-2.42, 0.38], [2.42, 0.72], [2.42, 0.38]].forEach(([x, h], i) =>
        this.rails[i].set(ZS.map((z, j) => V(x + sway * shapeZ(z), dy[j] + h, z))));
    }

    // Suspension chains & stays (clean on Golden & Operational, sagging/snapped on Collapse) — skip 100k-vert rebuild when static!
    this.hangers.visible = showChains;
    this.chains.forEach((c) => (c.mesh.visible = showChains));
    this.stays.forEach((s) => (s.mesh.visible = showChains));
    if (needChains && dy) {
      this.lastChainKey = geomKey;
      const q = new THREE.Quaternion(), pos = V(0, 0, 0), scl = V(1, 1, 1);
      [-2.7, 2.7].forEach((x, i) =>
        this.chains[i].set(CZ.map((z) => V(x + sway * shapeZ(z), catY(z) * (1 - dropK * dropW(z)) + (D0 - 5.2) * (dropK * dropW(z)), z))));
      HANG.forEach((z, k) => {
        const base = dy[Math.min(NZ - 1, Math.max(0, Math.round((z + 30) / 0.5)))];
        const cy = catY(z) * (1 - dropK * dropW(z)) + (D0 - 5.2) * (dropK * dropW(z));
        const up = Math.max(0.01, cy - base);
        for (const [i, x] of [[0, -2.62], [1, 2.62]] as const)
          this.hangers.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x + sway * shapeZ(z), base, z), q, scl.set(1, up, 1)));
      });
      this.hangers.instanceMatrix.needsUpdate = true;
      const sag = (a: THREE.Vector3, e: THREE.Vector3, n: number, dip: number) =>
        Array.from({ length: n }, (_, i) => { const u = i / (n - 1); return a.clone().lerp(e, u).add(V(0, -dip * 4 * u * (1 - u), 0)); });
      this.stays[0].set(sag(V(-2.7, TOP, -27), V(-2.7, D0 + 0.55, -37), 18, 0.4 + 2.8 * dropK));
      this.stays[1].set(sag(V(2.7, TOP, -27), V(2.7, D0 + 0.55, -37), 18, 0.4 + 2.5 * dropK));
      this.stays[2].set(sag(V(-2.7, TOP, 27), V(-2.7, D0 + 0.55, 37), 18, 0.4));
      this.stays[3].set(sag(V(2.7, TOP, 27), V(2.7, D0 + 0.55, 37), 18, 0.4));
    }

    // Tangled chaos cables (Shots 5–9) — skip rebuild when static
    const showTangle = !inLaunchpad && (phase === "chaos" || phase === "collapse");
    const tangleKey = `${dropK.toFixed(4)}|${sway.toFixed(4)}`;
    const needTangle = showTangle && tangleKey !== this.lastTangleKey;
    if (needTangle) this.lastTangleKey = tangleKey;
    this.tangledCables.forEach((tc, idx) => {
      tc.mesh.visible = showTangle;
      if (!needTangle) return;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 24; i++) {
        const u = i / 23, z = -25 + u * 46;
        const sx = (idx - 1) * 1.4 + Math.sin(u * Math.PI * (3 + idx)) * 1.1 + sway * shapeZ(z);
        const y = D0 + 1.8 + Math.cos(u * Math.PI * 5 + idx) * 1.2 - dropK * 5.2 * dropW(z);
        pts.push(V(sx, y, z));
      }
      tc.set(pts);
    });

    // Tower flags (hidden in Launchpad Shot 1)
    for (const fl of this.flags) {
      fl.visible = !inLaunchpad;
      if (inLaunchpad) continue;
      const p = fl.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const u = (i % 13) / 12, y = i < 13 ? 0.5 : -0.5;
        p.setXYZ(i, -u * 1.7, y + 0.05 * u * Math.sin(t * 4 - u * 3), 0.24 * u * Math.sin(t * 5.5 - u * 5 + fl.position.z));
      }
      p.needsUpdate = true;
    }

    // Feature crates (Shots 4–9)
    const showCrates = id >= 4 && id <= 9;
    this.crates.forEach((cr, idx) => {
      cr.grp.visible = showCrates;
      if (!showCrates) return;
      const u = clamp01((t - cr.dropT) / 0.28);
      if (id === 4 && t < cr.dropT - 0.05) { cr.grp.visible = false; return; }
      const dropH = (1 - u * u) * 11.0;
      const sagDrop = id === 4 ? -0.35 : 0;
      const stackY = D0 + sagDrop + idx * 1.42 - dropK * 5.4 * dropW(cr.z);
      cr.grp.position.set(cr.x + sway * shapeZ(cr.z) + dropK * (idx - 1) * 0.8, stackY + dropH, cr.z);
      cr.grp.rotation.set(dropK * 0.6 * (idx % 2 ? 1 : -1), 0.12 * (idx - 1), cr.tilt + dropK * 0.5);
    });

    // Code tower blocks (starter 2-4, chaos/collapse 5-9)
    for (const bl of this.codeBlocks) {
      bl.mesh.visible = id >= bl.minShot && id <= bl.maxShot;
      if (!bl.mesh.visible) continue;
      const sx = sway * shapeZ(bl.z0);
      bl.mesh.position.set(bl.x0 + sx + dropK * bl.fallDx, bl.y0 - dropK * 5.6 * dropW(bl.z0), bl.z0 + dropK * bl.fallDz);
      bl.mesh.rotation.set(bl.rx0 + dropK * bl.fallRx, bl.ry0, bl.rz0 + dropK * bl.fallRz);
    }

    // Gears
    for (const g of this.gears) {
      g.mesh.visible = id >= g.minShot && id <= g.maxShot;
      if (!g.mesh.visible) continue;
      const jammed = id === 6;
      g.mesh.rotation.x = jammed ? 0.12 * Math.sin(t * 28) : t * g.speed;
      g.mesh.position.y = D0 + 2.1 - dropK * 5.4 * dropW(g.z);
      g.mesh.position.x = (g.mesh.position.x >= 0 ? 1 : -1) * 2.75 + sway * shapeZ(g.z);
    }

    // Warning `!` panels (Shot 6)
    this.warnPanels.forEach((wp, i) => {
      wp.visible = id === 6 && Math.sin(t * 14 + i * 2.1) > -0.25;
      wp.position.x = (i === 0 ? -1.6 : i === 1 ? 1.4 : -0.4) + sway * 0.8;
    });

    // Golden 5 SE Pillar Stations (Shots 10–13)
    const showPillars = id >= 10;
    this.pillarGrp.visible = showPillars;
    if (showPillars) {
      this.pillars.forEach((pl) => {
        const lit = id >= 12 || (id === 11 && t >= pl.litT);
        const pop = id === 11 && t >= pl.litT ? Math.sin(clamp01((t - pl.litT) / 0.35) * Math.PI) * 0.25 : 0;
        pl.grp.position.set(0, D0 + pop, pl.z);
        pl.ringMat.color.setRGB(lit ? 0.45 : 0.3, lit ? 1.35 : 0.55, lit ? 0.65 : 0.8);
      });
    }

    // Server racks & data packets (Shots 12–13)
    this.serverGrp.visible = id >= 12;
    if (id >= 12) {
      this.packets.forEach((pk) => {
        pk.mesh.visible = id === 12;
        if (id !== 12) return;
        const z = (((t * pk.speed + pk.offset) % 52) + 52) % 52 - 26;
        pk.mesh.position.set(pk.laneX, D0 + 0.42 + 0.08 * Math.sin(t * 5 + pk.offset), z);
        pk.mesh.rotation.y = t * 1.4;
      });
    }

    // Zone B Dev Desk & Whiteboard
    this.deskGrp.visible = (id >= 2 && id <= 7) || id >= 12;
    this.whiteboardGrp.visible = id >= 5 && id <= 7;

    // Zone C Demo Podium, Cable, Giant Projector Screen, Spectator Benches, Mini Rocket Trophy
    const showStage = (id >= 7 && id <= 9) || id === 13;
    this.podiumGrp.visible = showStage;
    this.cableGrp.visible = id >= 7 && id <= 9;
    this.projectorGrp.visible = id >= 7 && id <= 9;
    this.benchGrp.visible = id >= 7 && id <= 9;
    this.miniRocketGrp.visible = id === 13;

    if (showStage) {
      const greenMode = id === 13;
      this.podiumBtnMat.color.set(greenMode ? "#4aa865" : "#d4443b");
      const pressT = greenMode ? WORLD_CUES.miniRocketLaunchT : WORLD_CUES.podiumPressT;
      const pressed = t >= pressT && t < pressT + 0.45 ? smooth((t - pressT) / 0.1) : t >= pressT + 0.45 ? 0.6 : 0;
      this.podiumBtn.position.y = 1.06 - pressed * 0.05;
      const errMode = !greenMode && (id >= 8 || t >= WORLD_CUES.podiumPressT + 0.35);
      const nextMap = errMode ? this.laptopErrTex : this.laptopCodeTex;
      if (this.laptopScreenMat.map !== nextMap) {
        this.laptopScreenMat.map = nextMap;
        this.laptopScreenMat.needsUpdate = true;
      }
    }

    if (id === 13) {
      const dt = Math.max(0, t - WORLD_CUES.miniRocketLaunchT);
      const lift = dt > 0 ? smooth(dt / 2.6) * 9.5 + dt * 0.8 : 0;
      const [MRX, MRY, MRZ] = WORLD_LANDMARKS.miniRocketBase;
      this.miniRocketGrp.position.set(MRX, MRY + lift, MRZ);
      this.miniRocketGrp.rotation.set(0, dt * 0.8, 0);
    }
  }
}

const WATER_DECL = `#include <common>
varying vec3 vWP;
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime;`;
const WATER_COL = `
  vec3 wV = vWP - cameraPosition;
  float wd = length(wV);
  float wDep = asin(clamp(-wV.y / wd, 0.0, 1.0));
  float wf = 1.0 - smoothstep(0.0, 0.42, wDep);
  vec3 wc = mix(mix(wNearC, wMidC, smoothstep(0.0, 0.55, wf)), wFarC, smoothstep(0.55, 1.0, wf));
  vec2 wp = vWP.xz + vec2(0.35 * wTime, 0.0);
  vec4 mk = mix(texture2D(wNearTex, wp / 8.0), texture2D(wFarTex, wp / 40.0 + 0.37), smoothstep(25.0, 90.0, wd));
  wc = mix(wc, wTrough, mk.g * 0.6);
  wc = mix(wc, wCrest, mk.r * 0.7);
  wc = mix(wc, wGlint, mk.b * (0.3 + 0.5 * wf));
  diffuseColor.rgb = wc;`;

function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
function wallQuad(x0: number, x1: number, z: number, dir: number) {
  const g = new THREE.BufferGeometry(), y0 = -0.6, y1 = D0;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4, v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
