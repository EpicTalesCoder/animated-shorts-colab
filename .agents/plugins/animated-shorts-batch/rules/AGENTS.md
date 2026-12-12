# Animated Shorts Batch — Style & Production Rules

Every short produced with this plugin MUST preserve the exact visual, audio, timing, and QA standards of `SEIntroShort` and `OversleepShort`.

## 1. Visual Style & Rendering Stack
- **2D Bean-Head Characters (`toon.ts`, `cast.ts`)**:
  - Superellipse bean heads & torsos, single-stroke limbs with ink-dot hands, thick-thin plum ink outline (`INK = "#241726"`), weighted away from light.
  - No blush, no eye catchlights; use deadpan lidded eyes and `FACE` presets (`Expr`) from `toon.ts`.
  - Render characters as yaw-only billboards on layer `NOINK` shaded by `cardShade()` (`Actor`), with soft multiply ground contact blobs (`fxContact` + `fxShadow` tail during `day` lighting).
- **Painted 3D Toon World (`build.ts`, `paint.ts`, `world.ts`, `shade.ts`, `ink.ts`, `lensblur.ts`, `grade.ts`)**:
  - Use `twoTone()` world materials, `InkPass` world outline pass, `LensBlur` thin-lens DOF (`dofAt`), emissive-only `BloomEffect` (`luminanceThreshold: 1.0`), `ToneMappingMode.NEUTRAL`, and `GradeEffect` (`day` or `golden` presets).
  - Keep `fx.ink.dispose()` cleanup inside `useEffect` in `Bridge.tsx` to avoid WebGL context exhaustion during batch renders.
- **ZERO Text Captions or Labels**:
  - Never render subtitles, captions, floating text labels, or readable words/numbers on 3D props, screens, plaques, or 2D effect cards.
  - Communicate meaning with pure graphical icons (`crateIconTex`, `monitorTex`, `projectorErrorTex`, `pillarIconTex`, `alarmFaceTex`, `calendarIconTex`, `fxZzz`, `fxAlertSign`, `fxCheck`, `fxBug`).

## 2. Vietnamese Voice & Audio Pipeline
- **Voice**: `edge-tts` `vi-VN-NamMinhNeural`, steady deadpan-warm conversational pacing (`rate` typically `-1%` to `+12%`).
- **Phonetics**: Apply `phonetic_map` replacements to TTS input (e.g. `code` → `cốt`, `bug` → `bắc`) while keeping the original clean Vietnamese/tech display tokens in `words.json` with zero timestamp overlaps (`prev.end <= curr.start`).
- **Voice Output**: `videos/<CompId>/voice/voice.wav` (48 kHz, mono, 24-bit PCM, 40 Hz HPF, -2.0 dBFS peak) + `videos/<CompId>/voice/words.json`.
- **Master Audio Mix**: `videos/<CompId>/audio/mix.wav` (48 kHz, stereo, 24-bit PCM) with exact sample count `N = round(TOTAL / 30 * 48000)` matching `videos/<CompId>/shots.json`.
  - Integrated loudness **`-15.0 LUFS`** (±0.1 LU), true peak **`<= -1.2 dBTP`** (4x-oversampled look-ahead limiter).
  - Speech ducking `-3.0 dB` keyed from `words.json`; SFX events at `-6.0 dB` relative to voice; continuous low ambience bed so `ffmpeg silencedetect=n=-45dB:d=0.3` returns `none`.

## 3. Camera Motion, Timing & Readability Traps
- **Creeping Holds**: Never hold a camera completely static for `>= 4` frames; every shot uses `pushK()` slow push-in/pull-out or smooth `glide()` transitions.
- **Cue Lead Time**: Visual reactions, expression swaps, 7-frame decaying flip `KICK`s, and SFX impacts land **0–3 frames before** their trigger word onset in `words.json`.
- **Readability Trap Checks**:
  - Never block the camera-to-subject sight line (`inTheWay()` in `build.ts`).
  - Keep railings, balconies, and furniture <= 0.75 m when behind/in front of standing characters so edges cross legs, never chests or faces.
  - Put `NOINK` on unlit decals, screens, icons, sky, clouds, and `Actor`/`Fx` cards so world ink does not outline flat textures.
  - Separate isolated sets (e.g., Launchpad at `(-220, D0, -220)`) far outside main plaza sight lines.

## 4. Batch Workflow & Colab Rendering
- Scaffold new shorts via `new_short.py --id <CompId> --slug <slug> --repo <path>` (clones `remotion/src/videos/_template/`, registers `<Composition id="<CompId>" ...>` in `remotion/src/Root.tsx`, creates `videos/<CompId>/`).
- Always verify `cd remotion && npx tsc --noEmit` (0 errors) and render keyframe stills via `node scripts/bridge-stills.mjs --comp <CompId> ...` before pushing.
- Never commit `node_modules/`, `out/`, `stem_*.wav`, or temporary render files.
- Batch-render all compositions on Google Colab GPU via `render_colab.ipynb` (`COMPOSITION = "ALL"` or comma-separated list) and validate `qa/report.md` + `qa/sheet_*.jpg` from `short_qa.py`.
