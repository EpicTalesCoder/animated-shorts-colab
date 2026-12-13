// Thin-lens depth of field for the reference's soft backgrounds (reports/depth.md 6.1), as deterministic gather
// passes. CoC radius (px at 1080x1920) = cInf * |1 - focus / depth|, x nearScale in front of the focus plane,
// clamped to maxCoC. Every pixel size is multiplied in the shader by (output height / 1920), so the picture is the
// same at 540, 1080 and 1440 widths.
//   pre  : 16-tap gather over 0.29 x the CoC (skipped in fastMode to avoid WebGL2 depth feedback loop with MSAA 0).
//   main : 64-tap Vogel disc (24-tap adaptive 8/12/24 in fastMode) over 0.96 x the CoC, plus a near-field gather
//          (32-tap / 12-tap in fastMode) that lets a blurred foreground spread over sharper pixels behind it.
// Optimizations:
//  - Compile-time precomputed Vogel disc offset tables (zero sqrt/cos/sin in fragment shader)
//  - Linear 1/z CoC math from raw depth buffer (zero divisions per tap)
//  - Skip inputBuffer color fetch whenever sample weight w <= 0
//  - Adaptive tap stride in fastMode for small CoC radii (8 taps for R < 2.2, 12 for R < 5.0, 24 for R >= 5.0)
//  - EffectPass disabled completely in Bridge.tsx when cInf < 0.25 (zero fullscreen pass on sharp shots)
import { Effect, EffectAttribute, BlendFunction } from "postprocessing";
import { Uniform } from "three";

const GOLDEN = 2.39996323;

type Stage = { taps: number; spread: number; nearTaps: number; rot: number; adaptive?: boolean };
const PRE: Stage = { taps: 16, spread: 0.287, nearTaps: 0, rot: 0.61 };
const MAIN: Stage = { taps: 64, spread: 0.958, nearTaps: 32, rot: 0 };
const PRE_FAST: Stage = { taps: 8, spread: 0.287, nearTaps: 0, rot: 0.61 };
const MAIN_FAST: Stage = { taps: 24, spread: 0.958, nearTaps: 12, rot: 0, adaptive: true };

const buildVogelTable = (name: string, n: number, rot: number) => {
  const vecs: string[] = [];
  const rads: string[] = [];
  for (let i = 0; i < n; i++) {
    const rn = Math.sqrt((i + 0.5) / n);
    const a = i * GOLDEN + rot;
    vecs.push(`vec2(${(Math.cos(a) * rn).toFixed(5)},${(Math.sin(a) * rn).toFixed(5)})`);
    rads.push(rn.toFixed(5));
  }
  return `const vec2 ${name}_V[${n}] = vec2[${n}](${vecs.join(",")});\nconst float ${name}_R[${n}] = float[${n}](${rads.join(",")});`;
};

const buildFrag = (s: Stage) => {
  const mainTable = buildVogelTable("VOG", s.taps, s.rot);
  const nearTable = s.nearTaps > 0 ? buildVogelTable("NVOG", s.nearTaps, 1.0) : "";
  const tapBody = /* glsl */ `
      float rr = VOG_R[i] * R;
      vec2 suv = uv + VOG_V[i] * Rtx;
      float invDs = max(invNear - invSpan * readDepth(suv), 0.0);
      float rs = abs(cocInv(invDs, cInfS, maxC)) * SPREAD;
      if (invDs < invD0) rs = min(rs, R);      // background (ds > d0 <=> invDs < invD0) never bleeds over nearer pixel
      float w = clamp(rs - rr + 0.5, 0.0, 1.0);
      if (w > 0.0) { acc += texture2D(inputBuffer, suv).rgb * w; wsum += w; }`;

  const mainLoop = s.adaptive
    ? /* glsl */ `
    if (R < 2.2) {
      for (int i = 0; i < TAPS; i += 3) {${tapBody}
      }
    } else if (R < 5.0) {
      for (int i = 0; i < TAPS; i += 2) {${tapBody}
      }
    } else {
      for (int i = 0; i < TAPS; i++) {${tapBody}
      }
    }`
    : /* glsl */ `
    for (int i = 0; i < TAPS; i++) {${tapBody}
    }`;

  return /* glsl */ `
uniform float focus;      // focus distance along the view axis (m)
uniform float cInf;       // blur-disc radius (px at 1080x1920) of things at infinity; 0 = off
uniform float nearScale;  // extra blur for things in front of the focus plane
uniform float maxCoC;     // px at 1080x1920
${mainTable}
${nearTable}

float cocInv(float invD, float cInfS, float maxC) {
  float c = cInfS * (1.0 - focus * min(invD, 1000.0));
  if (c < 0.0) c *= nearScale;
  return clamp(c, -maxC, maxC);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (cInf < 0.25) { outputColor = inputColor; return; }
  float s = resolution.y / 1920.0;             // output px per 1080x1920 px
  float cInfS = cInf * s;
  float maxC = maxCoC * s;
  float cN = cameraNear;
  float cF = cameraFar;
  float invNear = 1.0 / cN;
  float invSpan = (cF - cN) / (cN * cF);
  float invD0 = max(invNear - invSpan * depth, 0.0);
  float r0 = abs(cocInv(invD0, cInfS, maxC));
  float R = r0 * SPREAD;
  vec3 acc = inputColor.rgb; float wsum = 1.0;
  if (R > 0.5) {
    vec2 Rtx = R * texelSize;
${mainLoop}
  }
  vec3 col = acc / wsum;
#if NEAR_TAPS > 0
  if (R < maxC) {
    vec2 Mtx = maxC * texelSize;
    float invLim = invD0 * 1.03092784;         // ds >= d0 * 0.97 <=> invDs <= invD0 / 0.97
    float M2 = maxC * maxC;
    vec3 fg = vec3(0.0); float fw = 0.0, cov = 0.0;
    for (int i = 0; i < NEAR_TAPS; i++) {
      float rr = NVOG_R[i] * maxC;
      if (rr <= R) continue;                    // already covered by the disc gather
      vec2 suv = uv + NVOG_V[i] * Mtx;
      float invDs = max(invNear - invSpan * readDepth(suv), 0.0);
      if (invDs <= invLim) continue;            // only things in front of us
      float rs = abs(cocInv(invDs, cInfS, maxC));
      float w = clamp(rs - rr + 0.5, 0.0, 1.0);
      if (w <= 0.0) continue;
      fg += texture2D(inputBuffer, suv).rgb * w; fw += w;
      cov += w * M2 / max(rs * rs, 1.0);
    }
    if (fw > 0.0) col = mix(col, fg / fw, clamp(cov / float(NEAR_TAPS), 0.0, 1.0));
  }
#endif
  outputColor = vec4(col, inputColor.a);
}`;
};

export class LensBlurEffect extends Effect {
  constructor({ maxCoC = 24, nearScale = 1.2, fastMode = false, stage }: { maxCoC?: number; nearScale?: number; fastMode?: boolean; stage?: Stage } = {}) {
    const s = stage ?? (fastMode ? MAIN_FAST : MAIN);
    super("LensBlurEffect", buildFrag(s), {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
      defines: new Map<string, string>([
        ["TAPS", String(s.taps)], ["SPREAD", s.spread.toFixed(4)], ["NEAR_TAPS", String(s.nearTaps)], ["ROT", s.rot.toFixed(4)],
      ]),
      uniforms: new Map<string, Uniform>([
        ["focus", new Uniform(10)], ["cInf", new Uniform(0)], ["nearScale", new Uniform(nearScale)], ["maxCoC", new Uniform(maxCoC)],
      ]),
    });
  }
  set focus(v: number) { this.uniforms.get("focus")!.value = v; }
  get focus() { return this.uniforms.get("focus")!.value as number; }
  set cInf(v: number) { this.uniforms.get("cInf")!.value = v; }
  get cInf() { return this.uniforms.get("cInf")!.value as number; }
}

/** The pair of passes the composer needs (pre first, then main); set focus / cInf once per frame on this object. */
export class LensBlur {
  readonly pre: LensBlurEffect;
  readonly main: LensBlurEffect;
  constructor({ maxCoC = 24, nearScale = 1.2, fastMode = false }: { maxCoC?: number; nearScale?: number; fastMode?: boolean } = {}) {
    this.pre = new LensBlurEffect({ maxCoC, nearScale, stage: fastMode ? PRE_FAST : PRE });
    this.main = new LensBlurEffect({ maxCoC, nearScale, stage: fastMode ? MAIN_FAST : MAIN });
  }
  set focus(v: number) { this.pre.focus = v; this.main.focus = v; }
  set cInf(v: number) { this.pre.cInf = v; this.main.cInf = v; }
  dispose() { this.pre.dispose(); this.main.dispose(); }
}

// ---------------- film grain (end of the chain, after the grade) ----------------
// Monochrome value-noise grain in display (gamma) space, std ~2.5 % of the display value in the mid-tones, less in
// deep blacks (ink stays black) and near white. Deterministic: the lattice is hashed with the frame number (PCG),
// so the same frame always renders the same grain (no shimmer between identical frames) and the grain moves from
// frame to frame like film. Grain cell size is given in px at 1080x1920 and scaled by output height / 1920, so the
// grain looks the same at 1080 and 1440 (a --scale 0.5 still averages it down by the browser's downscale).
const grainFrag = /* glsl */ `
uniform float seed;      // frame number
uniform float amount;    // std of the grain in display units (0.025 = 2.5 %)
uniform float cellPx;    // grain cell size in px at 1080x1920
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float h3(ivec2 c, uint k) { return float(pcg(uint(c.x) + pcg(uint(c.y) + pcg(k)))) * (1.0 / 4294967295.0) - 0.5; }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 p = uv * resolution / (cellPx * resolution.y / 1920.0);
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  uint k = uint(seed + 0.5) * 2654435761u + 1013904223u;
  float n = mix(mix(h3(i, k), h3(i + ivec2(1, 0), k), f.x), mix(h3(i + ivec2(0, 1), k), h3(i + ivec2(1, 1), k), f.x), f.y);
  vec3 g = pow(max(inputColor.rgb, 0.0), vec3(1.0 / 2.2));             // display-like space
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  float w = 0.25 + 0.75 * clamp(4.0 * l * (1.0 - l), 0.0, 1.0);      // less grain in deep black and near white
  g = max(g + n * (amount / 0.2145) * w, 0.0);                        // 0.2145 = std of the smoothed lattice noise
  outputColor = vec4(pow(g, vec3(2.2)), inputColor.a);
}`;

export class GrainEffect extends Effect {
  constructor({ amount = 0.025, cellPx = 1.5 }: { amount?: number; cellPx?: number } = {}) {
    super("GrainEffect", grainFrag, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([["seed", new Uniform(0)], ["amount", new Uniform(amount)], ["cellPx", new Uniform(cellPx)]]),
    });
  }
  set seed(v: number) { this.uniforms.get("seed")!.value = v; }
  set amount(v: number) { this.uniforms.get("amount")!.value = v; }
}
