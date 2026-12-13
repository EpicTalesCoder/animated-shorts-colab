// "The Bridge That Fell for a Song": our original 67 s short in the flat-characters-in-a-3D-toon-world style.
// One three.js world (world.ts) posed per frame from the story timeline (story.ts). Post chain (look-match pass):
//   InkPass (world ink lines, own pass) -> lens blur pre + main (thin-lens DOF per shot from dofAt) ->
//   [bloom (emissive only) + NEUTRAL tone mapping + colour grade] (one merged EffectPass), MSAA 4.
// Ink runs before the DOF so lines blur with what they belong to; bloom after the DOF so glows defocus with their
// source; the grade is display-referred, so it comes after tone mapping. Every pixel-sized parameter is specified at
// 1080x1920 and scaled with the output size, so stills at --scale 0.5 and the 1440x2560 final match.
// Place changes crossfade by stacking a second canvas for the fade frames; the hook ends on a 4-frame white flash.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, getInputProps, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, EffectComposer as EffectComposerImpl, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { World, loadKit } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur, GrainEffect } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { Kit } from "./build";
import { TOTAL, FLASH_AT, SHOTS, layersAt, dofAt } from "./story";
import { Subtitles, WordTiming } from "../../shared/Subtitles";
import wordsData from "./words.json";

const WORDS: WordTiming[] = wordsData;

export const OVERSLEEP_FRAMES = TOTAL;

/** A/B switches for test stills only (Remotion inputProps `{ post: { ink: false, ... } }`); everything is on by default. */
type PostToggles = { ink: boolean; lens: boolean; pre: boolean; bloom: boolean; grade: boolean; grain: boolean };
const toggles = (): PostToggles => ({ ink: true, lens: true, pre: true, bloom: true, grade: true, grain: false, ...((getInputProps() as { post?: Partial<PostToggles> }).post ?? {}) });

/** Bloom for emissive sources only (depth.md 6.4). Its MIP chain always starts at 540x960 (half of 1080x1920),
 *  whatever the output size, so the glow keeps the same size relative to the frame (e-fold ~30 px at 1080p,
 *  ~1.5 % of the frame height) at 540, 1080 and 1440 widths. ADD blend: HDR-safe (SCREEN darkens values > 1). */
const makeBloom = (fastMode = false) => {
  const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: fastMode ? 4 : 6, radius: 0.6 });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return b;
};

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();

const useKit = () => {
  const [kit, setKit] = useState<Kit | null>(null);
  const [handle] = useState(() => delayRender("bridge kit"));
  useEffect(() => { loadKit().then((k) => { setKit(k); continueRender(handle); }); }, [handle]);
  return kit;
};

const Inner: React.FC<{ id: number; kit: Kit; fastMode?: boolean }> = ({ id, kit, fastMode = false }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new World(kit, fastMode), [kit, fastMode]);
  const target = useMemo(() => new THREE.Vector3(), []);
  const on = useMemo(toggles, []);
  const composerRef = useRef<EffectComposerImpl | null>(null);
  const lastChildCount = useRef(-1);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera, { fastMode }),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2, fastMode }),
    bloom: makeBloom(fastMode),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.day, GRADE_STRENGTH.day),
    grain: new GrainEffect({ amount: 0.025, cellPx: 1.5 }), // film grain, OFF by default (inputProps post.grain): the reference measures no grain and it quadruples the file size
  }), [camera, scene, fastMode]);
  useEffect(() => () => { world.dispose(); }, [world]);
  useEffect(() => () => { fx.ink.dispose(); fx.lens.dispose(); }, [fx]);
  const post = useMemo(() => {
    const passes: React.ReactElement[] = [];
    if (on.ink) passes.push(<primitive key="ink" object={fx.ink} />);
    if (on.lens && on.pre && !fastMode) passes.push(<primitive key="pre" object={fx.lens.pre} />);
    if (on.lens) passes.push(<primitive key="lens" object={fx.lens.main} />);
    if (on.bloom) passes.push(<primitive key="bloom" object={fx.bloom} />);
    passes.push(<primitive key="tone" object={fx.tone} />);
    if (on.grade) passes.push(<primitive key="grade" object={fx.grade} />);
    if (on.grain) passes.push(<primitive key="grain" object={fx.grain} />);
    return <EffectComposer ref={composerRef} multisampling={fastMode ? 0 : 4}>{passes}</EffectComposer>;
  }, [fx, on, fastMode]);
  const cam = camera as THREE.PerspectiveCamera;
  target.copy(world.update(id, f, cam, scene));
  if (world.root.children.length !== lastChildCount.current) {
    lastChildCount.current = world.root.children.length;
    noInkFallback(world.root);
  }
  // thin-lens focus: distance along the view axis to the shot's focus point (default: the camera's look target)
  const d = dofAt(f);
  cam.getWorldDirection(fwd);
  if (d.focus) fpt.set(...d.focus(f)); else fpt.copy(target);
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = d.cInf;
  const lensActive = d.cInf >= 0.25;
  const syncLensPasses = () => {
    const comp = composerRef.current;
    if (!comp) return;
    for (const p of comp.passes) {
      const effs = (p as unknown as { effects?: unknown[] }).effects;
      if (effs && (effs.includes(fx.lens.pre) || effs.includes(fx.lens.main))) p.enabled = lensActive;
    }
  };
  syncLensPasses();
  useLayoutEffect(syncLensPasses, [fx, lensActive, post]);
  gradeFor(fx.grade, SHOTS[id - 1].light);
  fx.grain.seed = f; // deterministic per frame
  return (
    <>
      <primitive object={world.root} />
      {post}
    </>
  );
};

/** test stills only: inputProps `{ post: { dpr: 0.5 } }` forces the WebGL buffer size; default [0.25, 2] honors --scale < 1 without supersampling */
const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;
const ShotView: React.FC<{ id: number; kit: Kit; alpha: number; fastMode?: boolean }> = ({ id, kit, alpha, fastMode = false }) => (
  <AbsoluteFill style={{ opacity: alpha }}>
    <ThreeCanvas width={1080} height={1920} dpr={dprOverride() ?? ([0.25, 2] as [number, number])} shadows={fastMode ? "percentage" : true} gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
      camera={{ fov: 40, near: 0.2, far: 1500 }}>
      <Inner id={id} kit={kit} fastMode={fastMode} />
    </ThreeCanvas>
  </AbsoluteFill>
);

export const OversleepShort: React.FC<{ fastMode?: boolean; subtitles?: boolean }> = ({ fastMode = false, subtitles = true }) => {
  const f = useCurrentFrame();
  const kit = useKit();
  if (!kit) return null;
  const flash = f >= FLASH_AT && f < FLASH_AT + 4 ? [1, 0.75, 0.45, 0.2][f - FLASH_AT] : 0;
  return (
    <AbsoluteFill style={{ background: "#cfe3f2" }}>
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} kit={kit} alpha={l.alpha} fastMode={fastMode} />)}
      <Subtitles words={WORDS} enabled={subtitles} />
      {flash > 0 && <AbsoluteFill style={{ background: "#ffffff", opacity: flash, zIndex: 60 }} />}
    </AbsoluteFill>
  );
};
