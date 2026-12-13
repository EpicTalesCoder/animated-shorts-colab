// Clean starter 3D world template preserving reusable sets/props from the campus bridge world:
// - Zone A: Launchpad Corner (-220, D0, -220) with animated rocket & gantry (toggleable via showLaunchpad)
// - Zone B: Campus Plaza, Dev Desk, Elevated Overlook Balcony, and Central Bridge
// - Zone C: Demo Podium, Cable, Giant Projector Screen, Spectator Benches, Mini Rocket Trophy (toggleable via showStage)
import * as THREE from "three";
import { Batch, Strand, boxGeo, V, lam, buildTown, flagTex, Kit, Ray, kitClone } from "./build";
import {
  beam, bed, rep, ctex, setFastTextures, planksHD, beamHD, stoneHD, cobbleHD, grassHD, chainHD, waterNear, waterFar, cloudHD,
  rocketBodyHD, woodDeskHD, monitorTex, projectorErrorTex,
} from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, LFB, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, D0, SHOTS, camAt, bridgeState, BridgeState, V3, smooth, FOREGROUND, ShotDef } from "./story";

export const loadKit = (): Promise<Kit> => Promise.resolve({});

export const WORLD_LANDMARKS = {
  D0,
  launchpad: [-220, D0, -220] as V3,
  rocketPad: [-220, D0 + 0.52, -220] as V3,
  gantry: [-223.6, D0, -220] as V3,
  devDesk: [-8.0, D0, -36.0] as V3,
  devSeat: [-8.0, D0, -34.8] as V3,
  bridgeCenter: [0, D0, 0] as V3,
  bridgeNearEnd: [0, D0, -27] as V3,
  bridgeFarEnd: [0, D0, 27] as V3,
  podium: [10.0, D0, -35.0] as V3,
  projector: [16.2, D0, -33.0] as V3,
  spectatorRowsZ: [-41.2, -43.5] as readonly number[],
  balconyFloor: [-16.0, D0 + 1.4, -32.0] as V3,
};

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

const discTex = () =>
  ctex("sunDisc", 128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });

const haloTex = () =>
  ctex("sunHalo", 256, 256, (g) => {
    const im = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = Math.hypot(x - 127.5, y - 127.5) / 128;
        const a =
          (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) *
          (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
        const i = (y * 256 + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
        im.data[i + 3] = Math.round(255 * Math.min(1, a));
      }
    }
    g.putImageData(im, 0, 0);
  });

const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) {
    for (let f = s.a; f < s.b; f += 2) {
      const c = camAt(s.id, Math.max(0, f));
      const o = V(...c.pos);
      const look = V(...c.look);
      const fw = look.clone().sub(o);
      const len = fw.length();
      if (len < 1e-4) continue;
      fw.normalize();
      const rt = fw.clone().cross(V(0, 1, 0)).normalize();
      const up = rt.clone().cross(fw);
      const ty = Math.tan((c.fov * Math.PI) / 360);
      const tx = ty * (9 / 16);
      for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]]) {
        out.push({
          o,
          d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty),
          len,
          core: sx === 0 && sy === 0,
        });
      }
    }
  }
  return out;
};

type Mats = Record<string, THREE.Material>;

export class World {
  root = new THREE.Group();
  private fastMode: boolean;
  private pool: Pool;
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite;
  private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];

  // Bridge meshes
  private deckTop: THREE.BufferGeometry;
  private deckSide: THREE.BufferGeometry;
  private deckTopMesh: THREE.Mesh;
  private deckSideMesh: THREE.Mesh;
  private posts: THREE.InstancedMesh;
  private ribs: THREE.InstancedMesh;
  private hangers: THREE.InstancedMesh;
  private rails: Strand[] = [];
  private chains: Strand[] = [];
  private stays: Strand[] = [];
  private flags: THREE.Mesh[] = [];
  private clouds: THREE.Mesh[] = [];
  private lastBridgeKey = "";

  // Reusable set groups (toggleable per shot)
  private rocketGrp = new THREE.Group();
  private deskGrp = new THREE.Group();
  private podiumGrp = new THREE.Group();
  private projectorGrp = new THREE.Group();
  private benchGrp = new THREE.Group();

  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private sph = new THREE.Sphere();

  constructor(kit: Kit, fastMode = false) {
    this.fastMode = fastMode;
    setFastTextures(fastMode);
    this.pool = new Pool(fastMode);
    const R = this.root;
    const M: Mats = {};

    // ---- sky + light ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        c0: { value: new THREE.Color() },
        c1: { value: new THREE.Color() },
        c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() },
        c4: { value: new THREE.Color() },
        e: { value: new THREE.Vector4() },
      },
      vertexShader:
        "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.sky.layers.set(NOINK);
    R.add(this.sky);

    this.sunDisc = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }),
    );
    this.sunHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex(),
        color: new THREE.Color(1, 1, 1),
        fog: false,
        depthWrite: false,
        depthTest: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
      }),
    );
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
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);

    this.cloudMaps = {
      day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)),
      golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)),
    };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: this.cloudMaps.day[i % 4],
          color: new THREE.Color(1.1, 1.1, 1.1),
          transparent: true,
          depthWrite: false,
          fog: false,
        }),
      );
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d);
      m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m);
      R.add(m);
    }

    // ---- ground, river, campus plaza, piers, balcony ----
    const b = new Batch();
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD() }));
    M.wall = lam("wallHD", () => ({ map: stoneHD("wallHD", ["#c9bcaa", "#bfb19f", "#d1c5b4", "#b8aa97"], "#958776") }));
    M.cope = lam("copeHD", () => ({ map: stoneHD("copeHD", ["#e6dccd", "#ddd3c3", "#ece4d6", "#d6cbba"], "#aea293") }));
    M.tower = lam("towerHD", () => ({ map: stoneHD("towerHD") }));
    M.iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    M.wood = lam("wood", () => ({ map: beam() }));
    M.bed = lam("bed", () => ({ map: bed() }));

    for (const s of [-1, 1]) {
      const zn = s * 30;
      const zf = s * 900;
      b.add(s < 0 ? quadUp(-900, 900, zf, zn, 450, 217.5) : quadUp(-900, 900, zn, zf, 450, 217.5), M.grass);
      b.add(
        s < 0 ? quadUp(-160, 160, -36.5, -30, 80, 1.625, 0.012) : quadUp(-160, 160, 30, 36.5, 80, 1.625, 0.012),
        M.cobble,
      );
      b.add(
        s < 0 ? quadUp(-6, 6, -170, -36.5, 3, 33.375, 0.012) : quadUp(-6, 6, 36.5, 170, 3, 33.375, 0.012),
        M.cobble,
      );
      b.add(s < 0 ? wallQuad(-900, 900, -30, 1) : wallQuad(900, -900, 30, -1), M.wall);
      for (const [x0, x1] of [[-600, -4.6], [4.6, 600]]) {
        b.add(boxGeo(V(x0, D0, s < 0 ? -30.5 : 30), V(x1, D0 + 0.75, s < 0 ? -30 : 30.5), 2), M.cope);
      }
      b.add(boxGeo(V(-600, D0 - 0.05, s < 0 ? -30.6 : 29.4), V(600, D0 + 0.02, s < 0 ? -29.4 : 30.6), 2), M.cope);
    }
    b.add(quadUp(-28, 28, -56, -36.5, 14, 4.875, 0.014), M.cobble);
    b.add(quadUp(-900, 900, -30, 30, 225, 7.5, -0.6 - D0), M.bed);

    for (const zc of [-27, 27]) {
      for (const xc of [-3.35, 3.35]) {
        b.add(boxGeo(V(xc - 0.7, -0.6, zc - 0.8), V(xc + 0.7, 15.6, zc + 0.8), 2), M.tower);
        b.add(boxGeo(V(xc - 0.95, -0.6, zc - 1.05), V(xc + 0.95, 1.1, zc + 1.05), 2), M.tower);
        b.add(boxGeo(V(xc - 0.71, D0 + 3.0, zc - 0.81), V(xc + 0.71, D0 + 3.45, zc + 0.81), 2), M.cope);
        const cap = new THREE.ConeGeometry(0.98, 1.5, 4);
        cap.rotateY(Math.PI / 4);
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

    b.build(R);
    buildTown(R, kit, sightLines());

    // ---- river water ----
    const aniso = fastMode ? 4 : 16;
    const wNear = waterNear();
    const wFar = waterFar();
    for (const t of [wNear, wFar]) {
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = aniso;
      t.needsUpdate = true;
    }
    this.WU = {
      wNearC: { value: new THREE.Color() },
      wMidC: { value: new THREE.Color() },
      wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() },
      wTrough: { value: new THREE.Color() },
      wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.5, 0.56, 0.72) },
      wNearTex: { value: wNear },
      wFarTex: { value: wFar },
      wTime: { value: 0 },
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
        .replace(
          "#include <lights_fragment_end>",
          "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis);\n  reflectedLight.indirectDiffuse = vec3(0.0);",
        );
    };
    waterM.customProgramCacheKey = () => "river1";
    const wm = new THREE.Mesh(quadUp(-900, 900, -30, 30, 1, 1, -D0), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- bridge structure ----
    this.deckTop = new THREE.BufferGeometry();
    this.deckTop.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NZ * 2 * 3), 3));
    this.deckTop.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(NZ * 2 * 3), 3));
    this.deckTop.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ZS.flatMap((z) => [0, z / 2, 2.5, z / 2])), 2));
    const ti: number[] = [];
    for (let j = 0; j < NZ - 1; j++) {
      const a = j * 2;
      const c = j * 2 + 1;
      const d = (j + 1) * 2;
      const e = (j + 1) * 2 + 1;
      ti.push(a, d, e, a, e, c);
    }
    this.deckTop.setIndex(ti);

    this.deckSide = new THREE.BufferGeometry();
    this.deckSide.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NZ * 6 * 3), 3));
    const sn: number[] = [];
    const su: number[] = [];
    const si: number[] = [];
    ZS.forEach((z) => {
      sn.push(-1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, -1, 0);
      su.push(z / 3, 0, z / 3, 0.3, z / 3, 0, z / 3, 0.3, z / 3, 0, z / 3, 1.2);
    });
    for (let j = 0; j < NZ - 1; j++) {
      const A = (k: number) => j * 6 + k;
      const B = (k: number) => (j + 1) * 6 + k;
      si.push(A(0), A(1), B(1), A(0), B(1), B(0), A(2), B(2), B(3), A(2), B(3), A(3), A(4), A(5), B(5), A(4), B(5), B(4));
    }
    this.deckSide.setAttribute("normal", new THREE.Float32BufferAttribute(sn, 3));
    this.deckSide.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2));
    this.deckSide.setIndex(si);

    const deckM = lam("planksHD", () => ({ map: planksHD() }));
    const sideM = lam("deckSide", () => ({ map: beamHD() }));
    for (const mm of [deckM, sideM]) {
      if (mm.map) {
        mm.map.anisotropy = aniso;
        mm.map.needsUpdate = true;
      }
    }
    this.deckTopMesh = new THREE.Mesh(this.deckTop, deckM);
    this.deckSideMesh = new THREE.Mesh(this.deckSide, sideM);
    for (const mesh of [this.deckTopMesh, this.deckSideMesh]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      R.add(mesh);
    }

    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const im = new THREE.InstancedMesh(g, m, n);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      R.add(im);
      return im;
    };
    this.posts = inst(new THREE.BoxGeometry(0.11, 0.74, 0.11).translate(0, 0.37, 0), M.wood, POSTS.length * 2);
    this.ribs = inst(new THREE.BoxGeometry(5.7, 0.26, 0.24), M.wood, POSTS.length);
    const chainM = twoTone(
      lam("chainHD", () => ({ map: rep(chainHD(), 1, 1), side: THREE.DoubleSide })) as THREE.MeshLambertMaterial,
      0.15,
    );
    chainM.color.set("#8c847c");
    this.hangers = inst(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0), M.iron, HANG.length * 2);
    for (const [w, h] of [[0.09, 0.09], [0.06, 0.06], [0.09, 0.09], [0.06, 0.06]]) {
      const s = new Strand(NZ, w, h, M.wood, 3);
      this.rails.push(s);
      R.add(s.mesh);
    }
    for (let i = 0; i < 2; i++) {
      const s = new Strand(CZ.length, 0.14, 0.3, chainM, 2);
      this.chains.push(s);
      R.add(s.mesh);
    }
    for (let i = 0; i < 4; i++) {
      const s = new Strand(18, 0.14, 0.3, chainM, 2);
      this.stays.push(s);
      R.add(s.mesh);
    }

    const flagM = lam("flagM", () => ({ map: flagTex(), side: THREE.DoubleSide }));
    for (const zc of [-27, 27]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0, 12, 1), flagM);
      f.position.set(0, 20.75, zc);
      f.castShadow = true;
      f.frustumCulled = false;
      this.flags.push(f);
      R.add(f);
    }

    // ---- Zone A Rocket (hidden by default; enable in update if used) ----
    const [LX, , LZ] = WORLD_LANDMARKS.launchpad;
    this.rocketGrp.position.set(LX, D0 + 0.52, LZ);
    const rMat = lam("rocketBodyHD", () => ({ map: rocketBodyHD() }));
    const rRed = lam("rocketRed", () => ({ color: "#c44b3b" }));
    const rDark = lam("rocketDark", () => ({ color: "#363b47" }));
    this.rocketGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.12, 5.4, 20).translate(0, 2.7, 0), rMat));
    this.rocketGrp.add(new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.5, 20).translate(0, 6.65, 0), rRed));
    this.rocketGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 0.85, 16).translate(0, 0.42, 0), rDark));
    this.rocketGrp.visible = false;
    R.add(this.rocketGrp);

    // ---- Zone B Dev Desk ----
    const deskM = lam("woodDeskHD", () => ({ map: woodDeskHD() }));
    const ironDark = lam("ironDark", () => ({ color: "#363b47" }));
    const creamM = lam("creamProp", () => ({ color: "#efe6d4" }));
    this.deskGrp.position.set(...WORLD_LANDMARKS.devDesk);
    this.deskGrp.add(new THREE.Mesh(boxGeo(V(-1.15, 0.72, -0.48), V(1.15, 0.8, 0.48), 1, true), deskM));
    for (const lx of [-1.02, 1.02]) {
      for (const lz of [-0.38, 0.38]) {
        this.deskGrp.add(new THREE.Mesh(boxGeo(V(lx - 0.05, 0, lz - 0.05), V(lx + 0.05, 0.72, lz + 0.05), 0), ironDark));
      }
    }
    const mon = new THREE.Group();
    mon.position.set(0.75, 0.8, -0.05);
    mon.rotation.y = -0.35;
    mon.add(new THREE.Mesh(boxGeo(V(-0.18, 0, -0.12), V(0.18, 0.04, 0.12), 0), ironDark));
    mon.add(new THREE.Mesh(boxGeo(V(-0.04, 0.04, -0.04), V(0.04, 0.24, 0.04), 0), ironDark));
    mon.add(new THREE.Mesh(boxGeo(V(-0.42, 0.18, -0.04), V(0.42, 0.68, 0.03), 0, true), ironDark));
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.44),
      new THREE.MeshBasicMaterial({ map: monitorTex("code"), color: 0xebebeb }),
    );
    scr.position.set(0, 0.43, -0.045);
    scr.rotation.y = Math.PI;
    scr.layers.set(NOINK);
    mon.add(scr);
    this.deskGrp.add(mon);
    this.deskGrp.add(new THREE.Mesh(boxGeo(V(-0.28, 0.8, -0.15), V(0.28, 0.83, 0.08), 0), ironDark));
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.14, 12).translate(0, 0.87, 0), creamM);
    mug.position.set(-0.75, 0, -0.1);
    this.deskGrp.add(mug);
    this.deskGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.48, 14).translate(0, 0.24, 1.15), ironDark));
    this.deskGrp.traverse((o) => {
      if (o.layers.mask !== 1 << NOINK) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    R.add(this.deskGrp);

    // ---- Zone C Demo Podium & Projector (hidden by default; toggleable) ----
    this.podiumGrp.position.set(...WORLD_LANDMARKS.podium);
    this.podiumGrp.add(new THREE.Mesh(boxGeo(V(-0.72, 0, -0.45), V(0.72, 1.05, 0.45), 1, true), deskM));
    this.podiumGrp.visible = false;
    R.add(this.podiumGrp);

    const [PX, , PZ] = WORLD_LANDMARKS.projector;
    this.projectorGrp.position.set(PX, D0, PZ);
    this.projectorGrp.rotation.y = -0.34;
    this.projectorGrp.add(new THREE.Mesh(boxGeo(V(-3.25, 2.25, -0.16), V(3.25, 6.45, 0.16), 0, true), creamM));
    const projFace = new THREE.Mesh(
      new THREE.PlaneGeometry(6.0, 3.8),
      new THREE.MeshBasicMaterial({ map: projectorErrorTex(), color: 0xf2f2f2 }),
    );
    projFace.position.set(0, 4.35, -0.18);
    projFace.rotation.y = Math.PI;
    projFace.layers.set(NOINK);
    this.projectorGrp.add(projFace);
    this.projectorGrp.visible = false;
    R.add(this.projectorGrp);
    this.benchGrp.visible = false;
    R.add(this.benchGrp);

    // ---- foreground framing props from story.ts FOREGROUND ----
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

  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0;
    let fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f);
      const x = c.look[0] - c.pos[0];
      const z = c.look[2] - c.pos[2];
      const n = Math.hypot(x, z) || 1;
      fx += x / n;
      fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1;
    fx /= n;
    fz /= n;
    const az = THREE.MathUtils.degToRad(s.sunAz ?? L.az);
    const el = THREE.MathUtils.degToRad(s.sunEl ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az);
    const hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) {
    while (this.actors.length <= i) this.actors.push(new Actor(this.root));
    return this.actors[i];
  }
  private fx(i: number) {
    while (this.fxs.length <= i) this.fxs.push(new Fx(this.root));
    return this.fxs[i];
  }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS;
    const s = SHOTS.find((sh) => sh.id === id) ?? SHOTS[0];
    const b = bridgeState(id, t);
    const L = LIGHTS[s.light];

    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(...c.look);
    cam.rotateZ(c.roll);
    cam.fov = c.fov;
    cam.near = 0.2;
    cam.far = 1500;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const focus = V(...c.look);
    const dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);

    // ---- light rig ----
    const K = LOOK[s.light];
    const sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol);
    this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220);
    this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr;
    sc.right = Rr;
    sc.top = Rr;
    sc.bottom = -Rr;
    sc.near = 20;
    sc.far = 480;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias;
    this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0;

    TONE.uLitCol.value.set(...L.lit);
    TONE.uShadeCol.value.set(...L.shade);
    TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert;
    TONE.uSideK.value = L.sideK;
    TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(...LOOK[s.light].bounce);
    TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint);
    CHAR.uCharShade.value = L.charShade;
    CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad;
    CHAR.uSideTint.value.set(...L.sideTint);

    // ---- sky, fog, sun disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color);
    this.fog.near = L.fogNear;
    this.fog.far = L.fogFar;
    scene.fog = this.fog;
    scene.background = null;

    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position);
      this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i];
      const mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }

    // ---- river ----
    const W = this.WU;
    const wc = K.water;
    untone(wc.near, W.wNearC.value);
    untone(wc.mid, W.wMidC.value);
    untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value);
    untone(wc.trough, W.wTrough.value);
    untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade);
    W.wTime.value = t;

    // ---- foreground framing objects ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;

    // ---- bridge + props ----
    this.poseBridge(t, b);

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
      const e2 = this.fx(fi++);
      e2.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e2.use(!!p.soft);
      e2.mesh.visible = true;
      e2.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e2.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else {
        e2.mesh.quaternion.copy(cam.quaternion);
        e2.mesh.rotateZ(p.rot ?? 0);
      }
      e2.mesh.scale.set(p.w, p.h, 1);
      fused.push(e2);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;

    this.pool.flush();
    for (const a of used) a.bind();
    for (const e2 of fused) e2.bind();
    return focus;
  }

  dispose() { this.pool.dispose(); }

  private poseBridge(t: number, b: BridgeState) {
    const dropK = b.drop;
    const bridgeKey = `${b.bounce.toFixed(4)}|${dropK.toFixed(4)}`;
    if (bridgeKey !== this.lastBridgeKey) {
      this.lastBridgeKey = bridgeKey;
      const dy = ZS.map((z) => D0 + b.bounce * shapeZ(z) - dropK * 5.4 * dropW(z));
      const top = this.deckTop.attributes.position.array as Float32Array;
      const tn = this.deckTop.attributes.normal.array as Float32Array;
      const side = this.deckSide.attributes.position.array as Float32Array;

      for (let j = 0; j < NZ; j++) {
        const z = ZS[j];
        const y = dy[j];
        const slope =
          (dy[Math.min(NZ - 1, j + 1)] - dy[Math.max(0, j - 1)]) /
          ((Math.min(NZ - 1, j + 1) - Math.max(0, j - 1)) * 0.5);
        const nl = Math.hypot(1, slope);
        top.set([-2.5, y, z, 2.5, y, z], j * 6);
        tn.set([0, 1 / nl, -slope / nl, 0, 1 / nl, -slope / nl], j * 6);
        side.set([-2.5, y, z, -2.5, y - 0.45, z, 2.5, y, z, 2.5, y - 0.45, z, -2.5, y - 0.45, z, 2.5, y - 0.45, z], j * 18);
      }
      this.deckTop.attributes.position.needsUpdate = true;
      this.deckTop.attributes.normal.needsUpdate = true;
      this.deckSide.attributes.position.needsUpdate = true;

      const q = new THREE.Quaternion();
      const one = V(1, 1, 1);
      const pos = V(0, 0, 0);
      POSTS.forEach((z, k) => {
        const y = dy[Math.min(NZ - 1, Math.max(0, Math.round((z + 30) / 0.5)))];
        for (const [i, x] of [[0, -2.42], [1, 2.42]] as const) {
          this.posts.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x, y, z), q, one));
        }
        this.ribs.setMatrixAt(k, this.m4.compose(pos.set(0, y - 0.58, z), q, one));
      });
      this.posts.instanceMatrix.needsUpdate = true;
      this.ribs.instanceMatrix.needsUpdate = true;

      [[-2.42, 0.72], [-2.42, 0.38], [2.42, 0.72], [2.42, 0.38]].forEach(([x, h], i) =>
        this.rails[i].set(ZS.map((z, j) => V(x, dy[j] + h, z))),
      );

      [-2.7, 2.7].forEach((x, i) =>
        this.chains[i].set(
          CZ.map((z) => V(x, catY(z) * (1 - dropK * dropW(z)) + (D0 - 5.2) * (dropK * dropW(z)), z)),
        ),
      );

      const scl = V(1, 1, 1);
      HANG.forEach((z, k) => {
        const base = dy[Math.min(NZ - 1, Math.max(0, Math.round((z + 30) / 0.5)))];
        const cy = catY(z) * (1 - dropK * dropW(z)) + (D0 - 5.2) * (dropK * dropW(z));
        const up = Math.max(0.01, cy - base);
        for (const [i, x] of [[0, -2.62], [1, 2.62]] as const) {
          this.hangers.setMatrixAt(k * 2 + i, this.m4.compose(pos.set(x, base, z), q, scl.set(1, up, 1)));
        }
      });
      this.hangers.instanceMatrix.needsUpdate = true;

      const sag = (a: THREE.Vector3, e: THREE.Vector3, n: number, dip: number) =>
        Array.from({ length: n }, (_, i) => {
          const u = i / (n - 1);
          return a.clone().lerp(e, u).add(V(0, -dip * 4 * u * (1 - u), 0));
        });
      this.stays[0].set(sag(V(-2.7, TOP, -27), V(-2.7, D0 + 0.55, -37), 18, 0.4 + 2.8 * dropK));
      this.stays[1].set(sag(V(2.7, TOP, -27), V(2.7, D0 + 0.55, -37), 18, 0.4 + 2.5 * dropK));
      this.stays[2].set(sag(V(-2.7, TOP, 27), V(-2.7, D0 + 0.55, 37), 18, 0.4));
      this.stays[3].set(sag(V(2.7, TOP, 27), V(2.7, D0 + 0.55, 37), 18, 0.4));
    }

    for (const fl of this.flags) {
      const p = fl.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const u = (i % 13) / 12;
        const y = i < 13 ? 0.5 : -0.5;
        p.setXYZ(i, -u * 1.7, y + 0.05 * u * Math.sin(t * 4 - u * 3), 0.24 * u * Math.sin(t * 5.5 - u * 5 + fl.position.z));
      }
      p.needsUpdate = true;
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
  const y = D0 + dy;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
function wallQuad(x0: number, x1: number, z: number, dir: number) {
  const g = new THREE.BufferGeometry();
  const y0 = -0.6;
  const y1 = D0;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4;
  const v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
