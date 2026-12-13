// 3D world for "Ngủ Quá Nhiều" (OversleepShort):
// - Cozy open-stage cartoon bedroom (wooden bed with puffy animated blanket, nightstand with spinning 6:30->14:00
//   alarm clock + 3 stacking ringing alarm clocks, large open window showing painted town + sun rocketing across sky,
//   hinged front door, exterior porch, unlit Sunday Calendar Icon, and completely empty sunny Sunday street outside).
// update(id, f, cam, scene) poses camera, sun (camera-relative, frozen or timelapsed per shot), sky, fog, props, cast.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, buildTown, Kit, Ray } from "./build";
import {
  setFastTextures, planksHD, beamHD, cobbleHD, grassHD, cloudHD, woodDeskHD, streetHD,
  alarmFaceTex, calendarIconTex, rugHD, blanketQuiltHD, bedroomWallHD, paintingTex, facadeHD, roofHD,
} from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import {
  FPS, D0, SHOTS, SNOOZE_T, ALARMS_T, WAKE_T, DOOR_T, TWIST_T,
  sunMixAt, clockHourAt, camAt, V3, smooth, clamp01, ShotDef,
} from "./story";

export const loadKit = (): Promise<Kit> => Promise.resolve({});

const discTex = () => ctexLocal("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctexLocal("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
const texLocalCache = new Map<string, THREE.CanvasTexture>();
function ctexLocal(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  let t = texLocalCache.get(key);
  if (!t) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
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
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] =>
  [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const tmpC1 = new THREE.Color(), tmpC2 = new THREE.Color();
const mixHex = (a: string, b: string, k: number) => {
  tmpC1.set(a); tmpC2.set(b);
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
  private sunDisc: THREE.Sprite;
  private sunHalo: THREE.Sprite;
  private sunFwdCache = new Map<number, [number, number]>();
  private clouds: THREE.Mesh[] = [];
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;

  // Bedroom & Porch interactive props
  private blanketGrp = new THREE.Group();
  private doorPivot = new THREE.Group();
  private mainClock: ClockRig;
  private extraClocks: { rig: ClockRig; x0: number; y0: number; z0: number; delay: number; tilt: number }[] = [];
  private bagGrp = new THREE.Group();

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
    R.add(this.hemi, this.sun, this.sun.target);

    this.cloudMaps = {
      day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)),
      golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)),
    };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d);
      m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- Ground, Bedroom Hardwood, Rug, Porch, Empty Sunny Street ----
    const b = new Batch();
    const grassM = lam("grassHD", () => ({ map: grassHD() }));
    const cobbleM = lam("cobbleHD", () => ({ map: cobbleHD() }));
    const floorM = lam("bedroomFloor", () => ({ map: planksHD() }));
    const woodM = lam("woodDeskHD", () => ({ map: woodDeskHD() }));
    const trimM = lam("beamHD", () => ({ map: beamHD() }));
    const wallM = lam("bedroomWallHD", () => ({ map: bedroomWallHD() }));
    const extWallM = lam("extFacade", () => ({ map: facadeHD("extHouse", 12, 8, { wall: "#e8dac2", shutter: "#3f6fa3" }) }));
    const roofM = lam("extRoof", () => ({ map: roofHD("#b85842") }));
    const curtainM = lam("curtain", () => ({ color: "#c9684b" }));
    const ironM = lam("ironDark", () => ({ color: "#363b47" }));
    const roadM = lam("streetHD", () => ({ map: streetHD() }));

    // Wide valley grass (y = D0 - 0.12 so porch/sidewalk/street sit cleanly above it with zero z-fighting!)
    b.add(quadUp(-900, 900, -900, 900, 450, 450, -0.12), grassM);
    // Empty sunny Sunday street & sidewalk (x: 5.8..14.4, z: -45..85 -> dashed centerline at x=10.1 visible in Shot 5!)
    b.add(quadUp(5.8, 7.4, -45, 85, 0.5, 32, 0.01), cobbleM);    // front sidewalk
    b.add(quadUp(7.4, 12.8, -45, 85, 1, 22, -0.04), roadM);      // quiet empty street
    b.add(quadUp(12.8, 14.4, -45, 85, 0.5, 32, 0.01), cobbleM);  // opposite sidewalk
    // Street curbs
    const curbM = lam("curbStone", () => ({ color: "#c4bcb0" }));
    b.add(boxGeo(V(7.25, D0 - 0.06, -45), V(7.45, D0 + 0.09, 85), 2), curbM);
    b.add(boxGeo(V(12.75, D0 - 0.06, -45), V(12.95, D0 + 0.09, 85), 2), curbM);

    // Bedroom floor (x: -4.2..4.2, z: -3.8..3.6) + Wooden Porch (top at D0 + 0.06!)
    b.add(boxGeo(V(-4.35, D0 - 0.18, -3.9), V(4.35, D0, 3.85), 2, true), floorM);
    b.add(boxGeo(V(4.2, D0 - 0.14, -2.8), V(6.0, D0 + 0.06, 2.8), 2, true), trimM);
    b.add(boxGeo(V(5.95, D0 - 0.14, -1.6), V(6.35, D0 + 0.02, 1.6), 2, true), cobbleM); // porch step

    // Cozy woven bedroom rug under bed & nightstand
    const rugM = lam("rugHD", () => ({ map: rugHD() }));
    b.add(quadUp(-2.55, 1.45, -0.45, 2.65, 1, 1, 0.015), rugM);

    // ---- Open-Stage Bedroom Walls ----
    // Left wall (x = -4.2)
    b.add(boxGeo(V(-4.4, D0, -3.8), V(-4.15, D0 + 4.4, 3.7), 2, true), wallM);
    // Back wall (z = 3.6) with HUGE open window (x: -1.4..2.6, y: D0+1.05..D0+3.95)
    b.add(boxGeo(V(-4.2, D0, 3.55), V(-1.4, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(2.6, D0, 3.55), V(4.35, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(-1.4, D0, 3.55), V(2.6, D0 + 1.05, 3.85), 2, true), wallM);
    b.add(boxGeo(V(-1.4, D0 + 3.95, 3.55), V(2.6, D0 + 4.4, 3.85), 2, true), wallM);
    // Window wooden sill & trim
    b.add(boxGeo(V(-1.55, D0 + 0.98, 3.42), V(2.75, D0 + 1.12, 3.95), 0, true), woodM);
    b.add(boxGeo(V(-1.5, D0 + 3.88, 3.48), V(2.7, D0 + 4.02, 3.92), 0, true), woodM);
    b.add(boxGeo(V(-1.5, D0 + 1.05, 3.48), V(-1.35, D0 + 3.95, 3.92), 0, true), woodM);
    b.add(boxGeo(V(2.55, D0 + 1.05, 3.48), V(2.7, D0 + 3.95, 3.92), 0, true), woodM);
    b.add(boxGeo(V(0.55, D0 + 1.05, 3.65), V(0.65, D0 + 3.95, 3.75), 0), woodM); // thin center mullion
    // Parted cozy curtains on left & right of window
    b.add(boxGeo(V(-1.52, D0 + 1.12, 3.32), V(-1.02, D0 + 3.92, 3.54), 0, true), curtainM);
    b.add(boxGeo(V(2.22, D0 + 1.12, 3.32), V(2.72, D0 + 3.92, 3.54), 0, true), curtainM);
    b.add(boxGeo(V(-1.7, D0 + 3.96, 3.34), V(2.9, D0 + 4.06, 3.44), 0), ironM); // curtain rod

    // Right wall (x = 4.2) with exterior siding + front doorway opening (z: -0.95..0.75, y: D0..D0+2.55)
    // Interior wall face
    b.add(boxGeo(V(4.08, D0, -3.8), V(4.24, D0 + 4.4, -0.95), 2, true), wallM);
    b.add(boxGeo(V(4.08, D0, 0.75), V(4.24, D0 + 4.4, 3.85), 2, true), wallM);
    b.add(boxGeo(V(4.08, D0 + 2.55, -0.95), V(4.24, D0 + 4.4, 0.75), 2, true), wallM);
    // Exterior siding & overhanging eaves on +x face (visible in Shots 4 & 5!)
    b.add(boxGeo(V(4.22, D0, -3.8), V(4.32, D0 + 4.4, -0.95), 4, true), extWallM);
    b.add(boxGeo(V(4.22, D0, 0.75), V(4.32, D0 + 4.4, 3.85), 4, true), extWallM);
    b.add(boxGeo(V(4.22, D0 + 2.55, -0.95), V(4.32, D0 + 4.4, 0.75), 4, true), extWallM);
    // Door trim frame
    b.add(boxGeo(V(4.02, D0, -1.05), V(4.38, D0 + 2.62, -0.92), 0, true), woodM);
    b.add(boxGeo(V(4.02, D0, 0.72), V(4.38, D0 + 2.62, 0.85), 0, true), woodM);
    b.add(boxGeo(V(4.02, D0 + 2.52, -1.05), V(4.38, D0 + 2.68, 0.85), 0, true), woodM);
    // Solid 3D sloped porch roof & fascia beam resting cleanly on porch posts (visible in Shot 5!)
    const porchRoofSlab = boxGeo(V(-1.3, -0.1, -3.2), V(1.3, 0.14, 3.2), 2, true);
    const prMat = new THREE.Matrix4().compose(
      V(5.15, D0 + 3.95, 0),
      new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.26),
      V(1, 1, 1)
    );
    b.add(porchRoofSlab, roofM, prMat);
    b.add(boxGeo(V(4.15, D0 + 4.35, -3.9), V(4.35, D0 + 4.55, 3.9), 0, true), woodM); // top wall fascia
    b.add(boxGeo(V(5.82, D0 + 3.55, -2.85), V(6.10, D0 + 3.74, 2.85), 0, true), woodM); // porch front beam
    for (const pz of [-2.6, 2.6]) {
      b.add(boxGeo(V(5.85, D0 + 0.05, pz - 0.11), V(6.05, D0 + 3.60, pz + 0.11), 0), woodM);
    }

    // Framed wall painting on left wall (x = -4.12)
    b.add(boxGeo(V(-4.16, D0 + 1.65, 0.35), V(-4.08, D0 + 2.65, 1.75), 0, true), woodM);

    // ---- Wooden Bed at [-0.85, D0, 1.5] (x: -1.85..+0.15, z: 0.15..2.85) ----
    for (const [bx, bz, topY] of [[-1.82, 2.8, 1.48], [0.12, 2.8, 1.48], [-1.82, 0.18, 0.86], [0.12, 0.18, 0.86]] as const) {
      b.add(boxGeo(V(bx - 0.08, D0, bz - 0.08), V(bx + 0.08, D0 + topY, bz + 0.08), 0, true), trimM);
    }
    b.add(boxGeo(V(-1.82, D0 + 0.42, 2.74), V(0.12, D0 + 1.38, 2.88), 1, true), woodM);
    b.add(boxGeo(V(-1.82, D0 + 0.36, 0.12), V(0.12, D0 + 0.78, 0.24), 1, true), woodM);
    b.add(boxGeo(V(-1.84, D0 + 0.32, 0.18), V(0.14, D0 + 0.48, 2.82), 1, true), trimM);
    const mattressM = lam("mattress", () => ({ color: "#f2ead9" }));
    b.add(boxGeo(V(-1.76, D0 + 0.48, 0.24), V(0.06, D0 + 0.74, 2.74), 0, true), mattressM);
    // Fluffed pillow
    const pillowM = lam("pillow", () => ({ color: "#faf5ea" }));
    const pil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), pillowM);
    pil.scale.set(1.45, 0.32, 0.85);
    pil.position.set(-0.75, D0 + 0.80, 2.42);
    b.add(pil.geometry, pillowM, new THREE.Matrix4().compose(pil.position, new THREE.Quaternion(), pil.scale));

    // ---- Nightstand at [0.76, D0, 1.85] (close beside bed for Snooze slap!) ----
    b.add(boxGeo(V(0.36, D0, 1.44), V(1.16, D0 + 0.84, 2.26), 1, true), woodM);
    b.add(boxGeo(V(0.32, D0 + 0.80, 1.40), V(1.20, D0 + 0.87, 2.30), 1, true), trimM);
    b.add(boxGeo(V(0.42, D0 + 0.48, 1.41), V(1.10, D0 + 0.75, 1.45), 0), trimM);

    // ---- Coat hook inside near doorway (x = 4.05, z = 1.45) ----
    b.add(boxGeo(V(4.02, D0 + 1.52, 1.32), V(4.09, D0 + 1.62, 1.58), 0), ironM);

    b.build(R);
    buildTown(R, kit, sightLines());

    // ---- Unlit Wall Painting & Unlit Sunday Calendar Icon (NOINK) ----
    const paintFace = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.86), new THREE.MeshBasicMaterial({ map: paintingTex(), color: 0xf2f2f2 }));
    paintFace.position.set(-4.07, D0 + 2.15, 1.05);
    paintFace.rotation.y = Math.PI / 2;
    paintFace.layers.set(NOINK);
    R.add(paintFace);

    // Sunday Wall Calendar Icon on exterior wall beside front door ([4.34, D0 + 1.92, +1.75], facing +x)
    const calBoard = new THREE.Mesh(boxGeo(V(-0.04, -0.66, -0.60), V(0.04, 0.66, 0.60), 0, true), woodM);
    calBoard.position.set(4.33, D0 + 1.92, 1.75);
    calBoard.castShadow = true; calBoard.receiveShadow = true;
    R.add(calBoard);
    const calFace = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.24), new THREE.MeshBasicMaterial({ map: calendarIconTex(), color: 0xf4f4f4 }));
    calFace.position.set(4.38, D0 + 1.92, 1.75);
    calFace.rotation.y = Math.PI / 2;
    calFace.layers.set(NOINK);
    R.add(calFace);

    // ---- Dynamic Puffy Curved Blanket (smooth dome, zero flat-cap z-fighting) ----
    const blanketM = lam("blanketQuiltHD", () => ({ map: blanketQuiltHD() }));
    const blDome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), blanketM);
    blDome.scale.set(0.92, 0.28, 0.96);
    const blCuff = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), lam("blanketCuff", () => ({ color: "#efe5d2" })));
    blCuff.scale.set(0.86, 0.13, 0.18);
    blCuff.position.set(0, 0.18, 0.78);
    this.blanketGrp.add(blDome, blCuff);
    this.blanketGrp.position.set(-0.85, D0 + 0.72, 1.15);
    this.blanketGrp.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.blanketGrp);

    // ---- Hinged Wooden Front Door (pivoted at x=4.22, z=-0.95) ----
    this.doorPivot.position.set(4.22, D0 + 0.02, -0.95);
    const doorLeaf = new THREE.Mesh(boxGeo(V(-0.06, 0.02, 0), V(0.06, 2.50, 1.68), 1, true), trimM);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), lam("brass", () => ({ color: "#e6bc58" })));
    knob.position.set(0.09, 1.12, 1.48);
    const knobIn = knob.clone(); knobIn.position.x = -0.09;
    this.doorPivot.add(doorLeaf, knob, knobIn);
    this.doorPivot.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.doorPivot);

    // ---- Primary Alarm Clock on Nightstand + 3 Extra Stacking Clocks ----
    this.mainClock = this.makeClock("#c84b3e", 1.0);
    this.mainClock.grp.position.set(0.76, D0 + 0.87, 1.85);
    R.add(this.mainClock.grp);

    const extraSpecs: [string, number, number, number, number, number][] = [
      ["#4a9396", 0.46, D0 + 0.87, 1.72, ALARMS_T, 0.18],
      ["#d9a448", 1.04, D0 + 0.87, 1.70, ALARMS_T + 0.22, -0.16],
      ["#d47255", 0.76, D0 + 1.50, 1.82, ALARMS_T + 0.44, 0.12],
    ];
    for (const [col, x0, y0, z0, delay, tilt] of extraSpecs) {
      const rig = this.makeClock(col, 0.78);
      rig.grp.position.set(x0, y0, z0);
      R.add(rig.grp);
      this.extraClocks.push({ rig, x0, y0, z0, delay, tilt });
    }

    // ---- 3D Leather Briefcase Prop (on hook in Shots 1-2, dropped on porch in Shot 5) ----
    const bagBody = new THREE.Mesh(boxGeo(V(-0.24, 0, -0.09), V(0.24, 0.34, 0.09), 0, true), lam("bagLeather", () => ({ color: "#9e6238" })));
    const bagClasp = new THREE.Mesh(boxGeo(V(-0.05, 0.14, -0.105), V(0.05, 0.21, 0.105), 0), lam("bagBrass", () => ({ color: "#e6bc58" })));
    const bagHandle = new THREE.Mesh(boxGeo(V(-0.09, 0.34, -0.025), V(0.09, 0.41, 0.025), 0), ironM);
    this.bagGrp.add(bagBody, bagClasp, bagHandle);
    this.bagGrp.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    R.add(this.bagGrp);
  }

  private makeClock(col: string, sc: number): ClockRig {
    const grp = new THREE.Group();
    grp.scale.setScalar(sc);
    const bodyGrp = new THREE.Group();
    grp.add(bodyGrp);
    const shellM = lam("clockShell_" + col, () => ({ color: col }));
    const brassM = lam("clockBrass", () => ({ color: "#e6bc58" }));
    const darkM = lam("clockDark", () => ({ color: "#241726" }));

    // Feet
    for (const sx of [-0.15, 0.15]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.09, 10), brassM);
      foot.position.set(sx, 0.045, 0);
      foot.rotation.z = -sx * 2.2;
      bodyGrp.add(foot);
    }
    // Round clock casing
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.16, 20).rotateX(Math.PI / 2), shellM);
    body.position.set(0, 0.31, 0);
    bodyGrp.add(body);

    // Twin bells on top
    for (const sx of [-0.18, 0.18]) {
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), brassM);
      bell.position.set(sx, 0.56, 0);
      bell.rotation.z = -sx * 2.4;
      bodyGrp.add(bell);
    }
    // Snooze plunger button at top center
    const snoozeBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12), brassM);
    snoozeBtn.position.set(0, 0.60, 0);
    bodyGrp.add(snoozeBtn);

    // Unlit dial face facing -z (toward bedroom camera!)
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.225, 24), new THREE.MeshBasicMaterial({ map: alarmFaceTex(), color: 0xf7f7f7 }));
    dial.position.set(0, 0.31, -0.085);
    dial.rotation.y = Math.PI;
    dial.layers.set(NOINK);
    bodyGrp.add(dial);

    // Animated clock hands (on NOINK unlit so they stay razor sharp)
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
    // Facing -z (dial rotated PI around Y): +z rotation clockwise seen from -z is POSITIVE rotation.z!
    const hAngle = ((hour % 12) / 12) * Math.PI * 2;
    const mAngle = (hour % 1) * Math.PI * 2;
    rig.hourPivot.rotation.z = hAngle;
    rig.minPivot.rotation.z = mAngle;
  }

  /** camera-relative sun direction */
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
      azDeg = lerp(-4, 14, sunMix);
      elDeg = lerp(9, 25, sunMix);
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
    const LG = LIGHTS.golden, LD = LIGHTS.day;
    const KG = LOOK.golden, KD = LOOK.day;
    const L = s.light === "golden" ? LG : LD;

    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);

    // ---- interpolated light rig (smooth golden -> day timelapse during Shot 2!) ----
    const sunDir = this.shotSun(id, s, L, smix);
    this.hemi.color.set(mixHex(LG.sky, LD.sky, smix));
    this.hemi.groundColor.set(mixHex(LG.ground, LD.ground, smix));
    this.hemi.intensity = lerp(LG.hemiI, LD.hemiI, smix);
    this.sun.color.set(mixHex(LG.sunCol, LD.sunCol, smix));
    this.sun.intensity = lerp(LG.sunI, LD.sunI, smix);
    const Rr = THREE.MathUtils.clamp(dist * 1.3 + 10, 16, 85);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220);
    this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = lerp(LG.bias, LD.bias, smix);
    this.sun.shadow.normalBias = lerp(LG.normalBias, LD.normalBias, smix) * (Rr / 12);

    TONE.uLitCol.value.set(...lerp3(LG.lit, LD.lit, smix));
    TONE.uShadeCol.value.set(...lerp3(LG.shade, LD.shade, smix));
    TONE.uShadeLift.value.set(...lerp3(LG.lift, LD.lift, smix));
    TONE.uLambert.value = lerp(LG.lambert, LD.lambert, smix);
    TONE.uSideK.value = lerp(LG.sideK, LD.sideK, smix);
    TONE.uTerm.value = lerp(LG.term, LD.term, smix);
    TONE.uBounce.value.set(...lerp3(KG.bounce, KD.bounce, smix));
    TONE.uSat.value = lerp(KG.sat, KD.sat, smix);
    CHAR.uCharTint.value.set(...lerp3(LG.charTint, LD.charTint, smix));
    CHAR.uCharShade.value = lerp(LG.charShade, LD.charShade, smix);
    CHAR.uGrad.value = lerp(LG.charGrad, LD.charGrad, smix);
    CHAR.uBodyGrad.value = lerp(LG.bodyGrad, LD.bodyGrad, smix);
    CHAR.uSideTint.value.set(...lerp3(LG.sideTint, LD.sideTint, smix));

    // ---- sky, fog, sun disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    for (let i = 0; i < 5; i++) untone(mixHex(KG.sky.c[i], KD.sky.c[i], smix), su["c" + i].value);
    const eDeg = KG.sky.e.map((deg, i) => THREE.MathUtils.degToRad(lerp(deg, KD.sky.e[i], smix)));
    su.e.value.set(eDeg[1], eDeg[2], eDeg[3], eDeg[4]);
    this.sky.position.copy(cam.position);
    untone(mixHex(LG.fog, LD.fog, smix), this.fog.color);
    this.fog.near = lerp(LG.fogNear, LD.fogNear, smix);
    this.fog.far = lerp(LG.fogFar, LD.fogFar, smix);
    scene.fog = this.fog; scene.background = null;

    const showSun = id === 1 || (id === 2 && smix < 0.96);
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(2.2)));
      this.sunHalo.position.copy(this.sunDisc.position);
      this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(20)));
      const fade = id === 2 ? 1 - smooth((smix - 0.72) / 0.24) : 1;
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(LG.sunDisc).multiplyScalar(1.25 * fade);
    }
    const cloudTheme = smix < 0.5 ? "golden" : "day";
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[cloudTheme][i % 4];
    }

    // ---- pose bedroom blanket ----
    if (id === 1) {
      this.blanketGrp.position.set(-0.85, D0 + 0.72, 1.15);
      this.blanketGrp.rotation.set(0, 0, 0);
      this.blanketGrp.scale.set(1, 1 + 0.04 * Math.sin(t * 2.8), 1);
    } else if (id === 2) {
      const tw = t >= ALARMS_T ? 0.03 * Math.sin(t * 24) : 0;
      this.blanketGrp.position.set(-0.85 + tw, D0 + 0.72, 1.15);
      this.blanketGrp.rotation.set(0, 0, tw * 0.4);
      this.blanketGrp.scale.set(1, 1 + 0.03 * Math.sin(t * 5), 1);
    } else if (id === 3) {
      const du = clamp01((t - WAKE_T) / 0.38);
      // Blanket pops up and tumbles cleanly off the -x side of the bed
      this.blanketGrp.position.set(-0.85 - 1.25 * smooth(du), D0 + 0.72 + Math.sin(du * Math.PI) * 0.85 - 0.42 * du, 1.15 - 0.35 * du);
      this.blanketGrp.rotation.set(-0.25 * du, 0.2 * du, 0.95 * du);
      this.blanketGrp.scale.set(1, 1, 1);
    }

    // ---- pose front door (closed/ajar indoors, flung wide open in Shots 4-5) ----
    if (id <= 3) {
      this.doorPivot.rotation.y = 0.08;
    } else {
      const openU = id === 4 ? smooth((t - DOOR_T) / 0.25) : 1;
      this.doorPivot.rotation.y = lerp(0.15, -1.75, openU); // swings cleanly inward-left, clear of Nam & camera!
    }

    // ---- pose alarm clocks ----
    const hr = clockHourAt(id, t);
    this.setClockTime(this.mainClock, hr);
    const slapDt = t - SNOOZE_T;
    const squash = id === 2 && slapDt >= 0 && slapDt < 0.22 ? Math.sin((slapDt / 0.22) * Math.PI) * 0.32 : 0;
    const ringJit = id === 2 && t >= ALARMS_T ? 0.06 * Math.sin(t * 48) : 0;
    const ringHop = id === 2 && t >= ALARMS_T ? Math.abs(Math.sin(t * 16)) * 0.12 : 0;
    this.mainClock.bodyGrp.scale.set(1 + squash * 0.35, 1 - squash, 1 + squash * 0.35);
    this.mainClock.bodyGrp.position.set(0, ringHop, 0);
    this.mainClock.bodyGrp.rotation.set(0, 0, ringJit);
    this.mainClock.snoozeBtn.position.y = 0.60 - squash * 0.06;

    for (let i = 0; i < this.extraClocks.length; i++) {
      const ec = this.extraClocks[i];
      const show = id === 2 && t >= ec.delay - 0.02;
      ec.rig.grp.visible = show;
      if (!show) continue;
      const du = clamp01((t - ec.delay) / 0.24);
      const dropY = (1 - du * du) * 2.2;
      const hop = du >= 1 ? Math.abs(Math.sin((t - ec.delay) * (18 + i * 3))) * 0.14 : 0;
      ec.rig.grp.position.set(ec.x0, ec.y0 + dropY + hop, ec.z0);
      ec.rig.bodyGrp.rotation.set(0, 0, ec.tilt + 0.08 * Math.sin(t * 44 + i));
      this.setClockTime(ec.rig, 14.0);
    }

    // ---- pose 3D briefcase (hanging inside in Shots 1-2, hidden in 3-4, dropped on porch in Shot 5!) ----
    if (id <= 2) {
      this.bagGrp.visible = true;
      this.bagGrp.position.set(3.96, D0 + 1.12, 1.45);
      this.bagGrp.rotation.set(0, Math.PI / 2, 0);
    } else if (id === 5 && t >= TWIST_T) {
      const dt = clamp01((t - TWIST_T) / 0.22);
      const y = (1 - dt * dt) * 0.55;
      this.bagGrp.visible = true;
      this.bagGrp.position.set(5.32, D0 + 0.06 + y, -0.52);
      this.bagGrp.rotation.set(0.18 * dt, 0.45, 0.12 * dt);
    } else {
      this.bagGrp.visible = false;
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
}

function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
