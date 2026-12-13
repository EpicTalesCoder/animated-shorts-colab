// Ink outlines for the 3D world, matched to the reference measurements (references/reports/outlines.md recipe,
// post-agent changes: widths scale with the output height (pxScale = height / 1920, so 5.1 px at 1080x1920 is
// 6.8 px at 1440x2560), RMAX 9 for headroom at 1440, fog-tinted ink (scene.fog, x0.3), `noInkFallback` below.
// Round 2: widths x1.5 (5.1 -> 3.3 px from 6 to 90 m), pure near-black #030303, far opacity 0.95, depth jumps from 1 %.
//
// How it works
//  1. Re-render the WORLD ONLY (camera layer 0) into a non-MSAA target: view-space normal (rgb encoded in RGBA8),
//     coverage (a) and a depth texture. Character billboards, effect cards, sky, clouds and smoke live on layer NOINK,
//     so they never get rectangle outlines and never cut holes into the world's lines.
//  2. Edge mask, pixel steps 1..RMAX along x, y and both diagonals (exact linear 1/z depth-jump math + early exit):
//       depth  - signed 2nd difference of 1/z (exactly 0 on any plane, so no grazing-angle false lines) -> only the
//                NEAR side of a depth jump is inked, as a band `width` px wide;
//       crease - normal angle > ~35..50 deg to a neighbour at the same depth, two-sided band ~0.8*width px wide,
//                concave folds (object meets ground, inner corners) at 0.7 strength;
//       no ink where the main depth buffer has something nearer than the world (characters / cards in front).
//  3. Composite: exact 3x3 1-2-1 tent-filtered mask via 4 bilinear taps on linear-filtered maskRT, near-black ink
//     premultiplied-blended directly into inputBuffer (discarding empty ~88% pixels; eliminates tmpRT + copy pass;
//     colour only; the composer's depth texture stays intact).
import * as THREE from "three";
import { Pass } from "postprocessing";

/** Layer for things that must never be outlined (camera-facing sprites, sky, clouds, smoke). */
export const NOINK = 3;

export type InkOptions = {
  color?: THREE.ColorRepresentation; // sRGB hex of the ink
  strength?: number; // max opacity
  widthNear?: number; // silhouette / depth-jump line width in px at distNear (1080x1920 output)
  widthFar?: number; // ... at distFar
  distNear?: number; // m
  distFar?: number; // m
  creaseScale?: number; // crease line width / silhouette line width
  depthLo?: number; // relative depth jump (1 - z_near / z_far) where lines start
  depthHi?: number; // ... where they are full strength
  angleLo?: number; // crease angle (deg) where lines start
  angleHi?: number; // ... where they are full strength
  concaveGain?: number; // strength of concave folds (object meets ground, inner corners)
  farOpacity?: number; // opacity multiplier reached at distFar
  fadeNear?: number; // m: start of the far fade-out
  fadeFar?: number; // m: lines gone
  fastMode?: boolean; // caps internal ink buffer height at 1440px (0.75x at 1080p) for ~2.7x faster ink pass
};

const DEF: Required<InkOptions> = {
  // round 2 (reviewer: "world outlines ~1.5x thicker, pure black on every silhouette"): widths x1.5 (creases follow
  // via creaseScale), pure near-black, far opacity 0.75 -> 0.95; fog tint of the ink 0.6 -> 0.3 (compMat fogInk)
  color: "#030303", strength: 1.0,
  widthNear: 5.1, widthFar: 3.3, distNear: 6, distFar: 90, creaseScale: 0.8, // round 3: creases 0.64 -> 0.8 (building corners)
  depthLo: 0.01, depthHi: 0.03, angleLo: 35, angleHi: 50, concaveGain: 0.7, // depth jumps from 1 %; creases from 35 deg (roof eaves)
  farOpacity: 0.95, fadeNear: 150, fadeFar: 450,
  fastMode: false,
};

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// world-only normal pass (scene.overrideMaterial); works for Mesh and InstancedMesh. Cut-out materials
// (map + alphaTest, e.g. the sign board, the church clock) keep their shape: see onBeforeRender in the constructor.
// Normals are packed into RGBA8 ([0,1]) to halve VRAM and texture bandwidth with <0.4 deg quantization error.
const NORMAL_VERT = /* glsl */ `
#include <common>
uniform mat3 cutUv;
varying vec3 vN;
varying vec3 vV;
varying vec2 vCut;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vN = transformedNormal;
  vCut = (cutUv * vec3(uv, 1.0)).xy;
  #include <begin_vertex>
  #include <project_vertex>
  vV = mvPosition.xyz;
}`;
const NORMAL_FRAG = /* glsl */ `
uniform sampler2D tCut;
uniform float cut;
varying vec3 vN;
varying vec3 vV;
varying vec2 vCut;
void main() {
  if (cut > 0.0 && texture2D(tCut, vCut).a < cut) discard;
  vec3 n;
  if (dot(vN, vN) < 1e-8) n = normalize(cross(dFdx(vV), dFdy(vV)));   // geometry without normals
  else n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);            // back faces of double-sided planes
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}`;

const MASK_FRAG = /* glsl */ `
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform sampler2D tMainDepth;
uniform vec2 texel;
uniform float cNear;
uniform float dA;         // 1 / cNear
uniform float dB;         // (cFar - cNear) / (cNear * cFar)
uniform float p00;
uniform float p11;
uniform float wNear;
uniform float wFar;
uniform float dNear;
uniform float invLogD;    // 1 / log(dFar / dNear)
uniform float creaseScale;
uniform float depthLo;
uniform float depthHi;
uniform float cosLo;
uniform float cosHi;
uniform float concaveGain;
uniform float farOpacity;
uniform float fadeNear;
uniform float fadeFar;
uniform float strength;
uniform float useMain;
uniform float pxScale;   // ink-buffer px per 1080x1920 px
uniform vec2 fogRange;   // scene fog near / far (m); far <= near = no fog tint
uniform float fogStart;  // ink stays pure black up to here (m), then tints toward the fog colour
varying vec2 vUv;

// pixel steps along x, y and both diagonals, and their length in px
const vec2 STEP[4] = vec2[4](vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(1.0, 1.0), vec2(1.0, -1.0));
const float SLEN[4] = float[4](1.0, 1.0, 1.41421, 1.41421);
#define RMAX 9   // covers 5.1 px x pxScale 1.333 = 6.8 px at 1440x2560 (+0.5 AA ramp)

vec3 viewPos(vec2 uv, float d) { vec2 n = uv * 2.0 - 1.0; return vec3(n.x * d / p00, n.y * d / p11, -d); }

// crease strength between this pixel (n0, P0) and a neighbour
float crease(vec3 n0, vec3 P0, float zc, vec2 uq, float zq) {
  vec4 nq = textureLod(tNormal, uq, 0.0);
  if (nq.a < 0.5 || abs(zq - zc) > zc * depthLo) return 0.0;       // sky / depth jump: not a crease
  vec3 nqv = nq.xyz * 2.0 - 1.0;
  float k = 1.0 - smoothstep(cosHi, cosLo, dot(n0, nqv));
  if (k <= 0.0) return 0.0;
  if (dot(viewPos(uq, zq) - P0, n0) > 0.0) k *= concaveGain;        // neighbour in front of our tangent plane: concave
  return k;
}

void main() {
  vec4 nc = textureLod(tNormal, vUv, 0.0);
  if (nc.a < 0.5) { gl_FragColor = vec4(0.0); return; }          // sky / empty: ink lives on the near object only
  float dc = textureLod(tDepth, vUv, 0.0).x;
  float Wc = dA - dB * dc;                                        // exact 1 / zc
  float zc = 1.0 / max(Wc, 1e-6);
  if (zc >= fadeFar) { gl_FragColor = vec4(0.0); return; }        // beyond fadeFar: zero ink

  // characters, cards etc. (not in the world buffer) in front of this pixel: no world ink over them
  // raw depth comparison avoids 5 perspectiveDepthToViewZ divisions; center checked first for fast exit on cards
  if (useMain > 0.5) {
    float zLim = zc * 0.985 - 0.03;
    if (zLim > cNear) {
      float dLim = (dA - 1.0 / zLim) / dB;
      if (textureLod(tMainDepth, vUv, 0.0).x < dLim) { gl_FragColor = vec4(0.0); return; }
      float dm = min(
        min(textureLod(tMainDepth, vUv + vec2(texel.x, 0.0), 0.0).x, textureLod(tMainDepth, vUv - vec2(texel.x, 0.0), 0.0).x),
        min(textureLod(tMainDepth, vUv + vec2(0.0, texel.y), 0.0).x, textureLod(tMainDepth, vUv - vec2(0.0, texel.y), 0.0).x)
      );
      if (dm < dLim) { gl_FragColor = vec4(0.0); return; }
    }
  }

  float t = clamp(log(zc / dNear) * invLogD, 0.0, 1.0);
  float w = mix(wNear, wFar, t) * pxScale;           // silhouette line width (ink-buffer px) at this distance
  float hc = 0.5 * w * creaseScale;                  // crease line half width (px), drawn on both faces
  vec3 n0 = nc.xyz * 2.0 - 1.0;
  vec3 P0 = viewPos(vUv, zc);
  float invWc = dB / Wc;                             // exact factor for -s = dB * (d1 + d2 - 2*dc) / Wc
  float e = 0.0;
  for (int a = 0; a < 4; a++) {
    if (e >= 0.999) break;
    vec2 stepUv = STEP[a] * texel;
    float slen = SLEN[a];
    for (int r = 1; r <= RMAX; r++) {
      float d = (float(r) - 0.5) * slen;             // distance of this pixel's centre to an edge first seen at r
      float cw = clamp(w + 0.5 - d, 0.0, 1.0);       // continuous coverage -> no width popping, built-in AA
      float ch = clamp(hc + 0.5 - d, 0.0, 1.0);
      if (cw <= e && ch <= e) break;                 // monotonic decrease in cw/ch: larger r cannot raise e
      vec2 o = stepUv * float(r);
      float d1 = textureLod(tDepth, vUv - o, 0.0).x;
      float d2 = textureLod(tDepth, vUv + o, 0.0).x;
      if (cw > e) {
        // depth jump: exact 2nd difference of 1/z using linear raw depth (zero divisions)
        float negS = (d1 + d2 - 2.0 * dc) * invWc;
        e = max(e, smoothstep(depthLo, depthHi, negS) * cw);
      }
      if (ch > e) {
        float z1 = 1.0 / max(dA - dB * d1, 1e-6);
        float z2 = 1.0 / max(dA - dB * d2, 1e-6);
        e = max(e, max(crease(n0, P0, zc, vUv - o, z1), crease(n0, P0, zc, vUv + o, z2)) * ch);
      }
    }
  }

  float ink = e * strength * mix(1.0, farOpacity, t) * (1.0 - smoothstep(fadeNear, fadeFar, zc));
  float f0 = max(fogRange.x, fogStart);
  float fogK = fogRange.y > f0 ? clamp((zc - f0) / (fogRange.y - f0), 0.0, 1.0) : 0.0;
  gl_FragColor = vec4(ink, fogK, 0.0, 1.0);
}`;

// Direct hardware-blended composite (ONE, ONE_MINUS_SRC_ALPHA) into inputBuffer:
// - 4 bilinear samples at (+-0.5, +-0.5)*texel on LinearFilter maskRT compute the exact 3x3 1-2-1 tent filter
// - empty pixels (~88% of the screen) discard immediately -> zero framebuffer write, zero tmpRT, zero copy pass
// - linA = 1 - (1 - a)^2.2 matches display-gamma blending of near-black ink to <= 1/255 on AA fringes and exact 0/1
const COMP_FRAG = /* glsl */ `
uniform sampler2D tMask;
uniform sampler2D tNormal;
uniform vec2 texel;
uniform vec3 inkColor;
uniform vec3 fogColor;
uniform float fogInk;   // how far fully fogged ink moves toward the fog colour (0.3)
uniform int debug;
varying vec2 vUv;
void main() {
  vec2 s0 = texture2D(tMask, vUv + vec2( 0.5,  0.5) * texel).rg;
  vec2 s1 = texture2D(tMask, vUv + vec2(-0.5,  0.5) * texel).rg;
  vec2 s2 = texture2D(tMask, vUv + vec2( 0.5, -0.5) * texel).rg;
  vec2 s3 = texture2D(tMask, vUv + vec2(-0.5, -0.5) * texel).rg;
  float a = (s0.r + s1.r + s2.r + s3.r) * 0.25;
  if (debug == 1) { gl_FragColor = vec4(vec3(1.0 - a), 1.0); return; }
  if (debug == 2) { gl_FragColor = vec4(texture2D(tNormal, vUv).xyz, 1.0); return; }
  if (a < 0.002) discard;
  float fk = max(max(s0.g, s1.g), max(s2.g, s3.g));
  vec3 inkC = mix(inkColor, fogColor, fk * fogInk);
  float linA = 1.0 - pow(max(1.0 - a, 0.0), 2.2);
  gl_FragColor = vec4(inkC * linA, linA);
}`;

export class InkPass extends Pass {
  /** 0 = normal, 1 = show the ink mask, 2 = show the world normal buffer */
  debug = 0;
  private world: THREE.Scene;
  private cam: THREE.PerspectiveCamera;
  private fastMode: boolean;
  private rt: THREE.WebGLRenderTarget;
  private maskRT: THREE.WebGLRenderTarget;
  private normalMat: THREE.ShaderMaterial;
  private maskMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private fsScene = new THREE.Scene();
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private clearCol = new THREE.Color();
  private lastCut = -1;
  private lastCutMap: THREE.Texture | null = null;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, options: InkOptions = {}) {
    super("InkPass");
    const o = { ...DEF, ...options };
    this.world = scene;
    this.cam = camera;
    this.fastMode = !!o.fastMode;
    this.cam.layers.enable(NOINK); // the main render still shows the NOINK layer (and its shadows)
    this.needsSwap = false; // blends directly into inputBuffer (keeps the composer's depth texture intact)
    this.needsDepthTexture = true;

    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      generateMipmaps: false, depthBuffer: true, samples: 0,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    this.maskRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      generateMipmaps: false, depthBuffer: false,
    });

    this.normalMat = new THREE.ShaderMaterial({
      vertexShader: NORMAL_VERT, fragmentShader: NORMAL_FRAG, side: THREE.DoubleSide,
      uniforms: { tCut: { value: null }, cut: { value: 0 }, cutUv: { value: new THREE.Matrix3() } },
    });
    // per object: copy the original material's cut-out (map + alphaTest) so alpha-tested world planes keep their shape
    this.normalMat.onBeforeRender = (_r, _s, _c, _g, object, group) => {
      const mat = (object as THREE.Mesh).material as THREE.Material | THREE.Material[];
      const gi = (group as unknown as { materialIndex?: number } | null)?.materialIndex ?? 0;
      const src = (Array.isArray(mat) ? mat[gi] : mat) as THREE.MeshLambertMaterial;
      const map = src && src.alphaTest > 0 ? src.map : null;
      const cut = map ? src.alphaTest : 0;
      if (cut === this.lastCut && map === this.lastCutMap && !map) return;
      this.lastCut = cut;
      this.lastCutMap = map;
      const u = this.normalMat.uniforms;
      u.tCut.value = map; u.cut.value = cut;
      if (map) { map.updateMatrix(); (u.cutUv.value as THREE.Matrix3).copy(map.matrix); }
      this.normalMat.uniformsNeedUpdate = true;
    };
    const fs = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    const texel = new THREE.Vector2(1, 1);
    this.maskMat = fs(MASK_FRAG, {
      tNormal: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, tMainDepth: { value: null },
      texel: { value: texel }, cNear: { value: 0.2 }, dA: { value: 5 }, dB: { value: 4.99933 }, p00: { value: 1 }, p11: { value: 1 },
      wNear: { value: o.widthNear }, wFar: { value: o.widthFar }, dNear: { value: o.distNear },
      invLogD: { value: 1 / Math.log(o.distFar / o.distNear) },
      creaseScale: { value: o.creaseScale }, depthLo: { value: o.depthLo }, depthHi: { value: o.depthHi },
      cosLo: { value: Math.cos((o.angleLo * Math.PI) / 180) }, cosHi: { value: Math.cos((o.angleHi * Math.PI) / 180) },
      concaveGain: { value: o.concaveGain }, farOpacity: { value: o.farOpacity },
      fadeNear: { value: o.fadeNear }, fadeFar: { value: o.fadeFar }, strength: { value: o.strength },
      useMain: { value: 0 }, pxScale: { value: 1 }, fogRange: { value: new THREE.Vector2(0, 0) }, fogStart: { value: 60 },
    });
    this.compMat = fs(COMP_FRAG, {
      tMask: { value: this.maskRT.texture }, tNormal: { value: this.rt.texture },
      texel: { value: texel }, inkColor: { value: new THREE.Color(o.color) }, debug: { value: 0 },
      fogColor: { value: new THREE.Color() }, fogInk: { value: 0.3 },
    });
    this.compMat.transparent = true;
    this.compMat.blending = THREE.CustomBlending;
    this.compMat.blendEquation = THREE.AddEquation;
    this.compMat.blendSrc = THREE.OneFactor;
    this.compMat.blendDst = THREE.OneMinusSrcAlphaFactor;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.maskMat);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
  }

  /** live tuning, e.g. ink.set({ widthNear: 4.2, concaveGain: 0.5 }) */
  set(options: InkOptions) {
    const u = this.maskMat.uniforms;
    const map: [keyof InkOptions, string][] = [["widthNear", "wNear"], ["widthFar", "wFar"], ["distNear", "dNear"],
      ["creaseScale", "creaseScale"], ["depthLo", "depthLo"], ["depthHi", "depthHi"], ["concaveGain", "concaveGain"],
      ["farOpacity", "farOpacity"], ["fadeNear", "fadeNear"], ["fadeFar", "fadeFar"], ["strength", "strength"]];
    for (const [k, n] of map) if (options[k] !== undefined) u[n].value = options[k];
    if (options.distNear !== undefined || options.distFar !== undefined) {
      const dn = (u.dNear.value as number) || DEF.distNear;
      const df = options.distFar ?? DEF.distFar;
      u.invLogD.value = 1 / Math.log(df / dn);
    }
    if (options.angleLo !== undefined) u.cosLo.value = Math.cos((options.angleLo * Math.PI) / 180);
    if (options.angleHi !== undefined) u.cosHi.value = Math.cos((options.angleHi * Math.PI) / 180);
    if (options.color !== undefined) (this.compMat.uniforms.inkColor.value as THREE.Color).set(options.color);
  }

  override setDepthTexture(depthTexture: THREE.Texture) {
    this.maskMat.uniforms.tMainDepth.value = depthTexture ?? null;
    this.maskMat.uniforms.useMain.value = depthTexture ? 1 : 0;
  }

  override setSize(width: number, height: number) {
    // In fastMode, cap internal ink buffer at 1440px tall (810x1440 at 1080p -> 2.7x faster, lines stay 3.4px crisp;
    // at --scale 0.5 (540x960) stays 1:1 native). Full mode always runs native resolution.
    const scale = this.fastMode && height > 1440 ? 1440 / height : 1;
    const iw = Math.max(1, Math.round(width * scale));
    const ih = Math.max(1, Math.round(height * scale));
    this.rt.setSize(iw, ih);
    this.maskRT.setSize(iw, ih);
    (this.maskMat.uniforms.texel.value as THREE.Vector2).set(1 / iw, 1 / ih);
    this.maskMat.uniforms.pxScale.value = ih / 1920; // widths scale directly with ink-buffer height
  }

  override render(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget) {
    const scene = this.world, cam = this.cam;
    const autoClear = renderer.autoClear, shadowAuto = renderer.shadowMap.autoUpdate;
    const mask = cam.layers.mask, override = scene.overrideMaterial, background = scene.background;
    renderer.getClearColor(this.clearCol);
    const clearAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;

    // 1) world-only normals + depth (no characters / sprites / sky; shadow maps are not re-rendered)
    cam.layers.disable(NOINK);
    scene.overrideMaterial = this.normalMat;
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    cam.layers.mask = mask;
    scene.overrideMaterial = override;
    scene.background = background;
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.setClearColor(this.clearCol, clearAlpha);

    // 2) edge mask
    const u = this.maskMat.uniforms, e = cam.projectionMatrix.elements;
    const cNear = cam.near, cFar = cam.far;
    u.cNear.value = cNear;
    u.dA.value = 1 / cNear;
    u.dB.value = (cFar - cNear) / (cNear * cFar);
    u.p00.value = e[0]; u.p11.value = e[5];
    const fog = scene.fog as THREE.Fog | null;
    if (fog && (fog as THREE.Fog).isFog) { (u.fogRange.value as THREE.Vector2).set(fog.near, fog.far); (this.compMat.uniforms.fogColor.value as THREE.Color).copy(fog.color); }
    else (u.fogRange.value as THREE.Vector2).set(0, 0);
    this.quad.material = this.maskMat;
    renderer.setRenderTarget(this.maskRT);
    renderer.render(this.fsScene, this.fsCam);

    // 3) composite directly into inputBuffer via hardware premultiplied alpha blending (no tmpRT, no copy pass!)
    const isDebug = this.debug !== 0;
    this.compMat.uniforms.debug.value = this.debug;
    this.compMat.transparent = !isDebug;
    this.compMat.blending = isDebug ? THREE.NoBlending : THREE.CustomBlending;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : inputBuffer);
    renderer.render(this.fsScene, this.fsCam);

    renderer.autoClear = autoClear;
  }

  override dispose() {
    this.rt.depthTexture?.dispose();
    this.rt.dispose(); this.maskRT.dispose();
    this.normalMat.dispose(); this.maskMat.dispose(); this.compMat.dispose();
    this.quad.geometry.dispose();
  }
}

/** Safety net for the NOINK contract (CHAR / WORLD put cards, sky, clouds and smoke on NOINK themselves): anything
 *  that does not write depth in the main render (sky sphere, cloud and smoke cards, soft effect sprites) and every
 *  camera-facing billboard (meshes with a customDepthMaterial cut-out = cast actors; alpha-tested MeshBasicMaterial
 *  effect cards) goes on NOINK. Idempotent, cheap (one traversal), safe to call when scene children change. */
export function noInkFallback(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(m.isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine)) return;
    if (o.layers.mask === 1 << NOINK) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
    const card = !!m.customDepthMaterial || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;
    const noDepth = mats.some((x) => x && x.depthWrite === false);
    const basicCut = mats.some((x) => x && (x as THREE.MeshBasicMaterial).isMeshBasicMaterial && x.alphaTest > 0);
    if (card || noDepth || basicCut) o.layers.set(NOINK);
  });
}
