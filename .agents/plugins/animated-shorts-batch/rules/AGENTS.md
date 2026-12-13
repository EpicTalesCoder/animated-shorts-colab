# Animated Shorts Batch — Style & Production Rules

Every short produced with this plugin MUST preserve the exact visual, audio, timing, performance, and QA standards of `SEIntroShort`, `OversleepShort`, and `LateSleepShort`.

## 1. Visual Style & Rendering Stack
- **2D Bean-Head Characters (`toon.ts`, `cast.ts`)**:
  - Superellipse bean heads & torsos, single-stroke limbs with ink-dot hands, thick-thin plum ink outline (`INK = "#241726"`), weighted away from light.
  - No blush, no eye catchlights; use deadpan lidded eyes and `FACE` presets (`Expr`) from `toon.ts`.
  - Render characters as yaw-only billboards on layer `NOINK` shaded by `cardShade()` (`Actor`), with soft multiply ground contact blobs (`fxContact` + `fxShadow` tail during `day` lighting).
- **Painted 3D Toon World (`build.ts`, `paint.ts`, `world.ts`, `shade.ts`, `ink.ts`, `lensblur.ts`, `grade.ts`)**:
  - Use `twoTone()` world materials, `InkPass` world outline pass, `LensBlur` thin-lens DOF (`dofAt`), emissive-only `BloomEffect` (`luminanceThreshold: 1.0`), `ToneMappingMode.NEUTRAL`, and `GradeEffect` (`day`, `golden`, or `night` presets).
  - Preserve Turbo `fastMode` invariants from `_template/`: keep `fastMode?: boolean` prop, `dpr={[0.25, 2]}`, `LensBlur` pass auto-disabled when `cInf < 0.25`, skip `fx.lens.pre` under `fastMode=true` (`multisampling={0}`), bounded LRU `Pool` cache, `setFastTextures(fastMode)`, and proper `fx.ink`/`fx.lens`/`world` `dispose()` cleanup inside `useEffect` in `Bridge.tsx`.
- **ZERO Readable Text in 3D Textures/Props + Vietnamese Karaoke Subtitles Overlay**:
  - **3D textures, props, screens, plaques, and 2D effect cards MUST still have zero readable text or numbers** — communicate world/prop meaning strictly with pure graphical icons (`crateIconTex`, `monitorTex`, `monitorScrollTex`, `projectorErrorTex`, `pillarIconTex`, `alarmFaceTex`, `calendarIconTex`, `fxZzz`, `fxAlertSign`, `fxCheck`, `fxBug`).
  - **Vietnamese karaoke subtitles** are rendered cleanly on top via `remotion/src/shared/Subtitles.tsx`, driven by each composition's `words.json` (`subtitles: true` by default in `Root.tsx`, toggleable off via `--props='{"subtitles":false}'` on CLI or `SUBTITLES = False` in Colab Cell 2).

## 2. Vietnamese Voice & Audio Pipeline
- **Voice**: `edge-tts` `vi-VN-NamMinhNeural`, steady deadpan-warm conversational pacing (`rate` typically `-1%` to `+12%`).
- **Phonetics**: Apply `phonetic_map` replacements to TTS input (e.g. `code` → `cốt`, `bug` → `bắc`) while keeping the original clean Vietnamese/tech display tokens in `words.json` with zero timestamp overlaps (`prev.end <= curr.start`).
- **Voice & Subtitle Output**: `videos/<CompId>/voice/voice.wav` (48 kHz, mono, 24-bit PCM, 40 Hz HPF, -2.0 dBFS peak), `videos/<CompId>/voice/words.json`, and `videos/<CompId>/voice/subtitles.srt` (2–4 word karaoke chunks, `HH:MM:SS,mmm` timestamps). `batch_voice.py` automatically syncs `words.json` → `remotion/src/videos/<slug>/words.json` whenever the scene folder exists.
- **Master Audio Mix**: `videos/<CompId>/audio/mix.wav` (48 kHz, stereo, 24-bit PCM) with exact sample count `N = round(TOTAL / 30 * 48000)` matching `videos/<CompId>/shots.json`.
  - Integrated loudness **`-15.0 LUFS`** (±0.1 LU), true peak **`<= -1.2 dBTP`** (4x-oversampled look-ahead limiter).
  - Speech ducking `-3.0 dB` keyed from `words.json`; SFX events at `-6.0 dB` relative to voice; continuous low ambience bed so `ffmpeg silencedetect=n=-45dB:d=0.3` returns `none`.

## 3. Camera Motion, Timing & Readability Traps
- **Creeping Holds**: Never hold a camera completely static for `>= 4` frames; every shot uses `pushK()` slow push-in/pull-out or smooth `glide()` transitions.
- **Cue Lead Time**: Visual reactions, expression swaps, 7-frame decaying flip `KICK`s, and SFX impacts land **0–3 frames before** their trigger word onset in `words.json`.
- **Readability Trap Checks**:
  - Never block the camera-to-subject sight line (`inTheWay()` in `build.ts`).
  - Keep railings, balconies, and furniture <= 0.75 m when behind/in front of standing characters so edges cross legs, never chests or faces.
  - Keep primary character faces above the lower-third subtitle safe zone (`bottom: 13%`).
  - Put `NOINK` on unlit decals, screens, icons, sky, clouds, and `Actor`/`Fx` cards so world ink does not outline flat textures.
  - Separate isolated sets (e.g., Launchpad at `(-220, D0, -220)`) far outside main plaza sight lines and hide inactive heavy groups (`visible = false`).

## 4. Batch Workflow & Colab GPU Turbo Rendering
- Scaffold new shorts via `new_short.py --id <CompId> --slug <slug> --repo <path>` (clones `remotion/src/videos/_template/`, registers `<Composition id="<CompId>" defaultProps={{ fastMode: false, subtitles: true }} ...>` in `remotion/src/Root.tsx`, copies `videos/<CompId>/voice/words.json` into `remotion/src/videos/<slug>/words.json` if present, and creates `videos/<CompId>/`).
- Always verify `cd remotion && npx tsc --noEmit` (0 errors) and render keyframe stills via `node scripts/bridge-stills.mjs --comp <CompId> ...` before pushing.
- Never commit `node_modules/`, `out/`, `stem_*.wav`, or temporary render files.
- Batch-render all compositions on Google Colab L4/T4 GPU via `render_colab.ipynb` (`COMPOSITION = "ALL"` or comma-separated list, `CONCURRENCY = "auto"`, `FAST_MODE = True`, `SUBTITLES = True`, `IMAGE_FORMAT = "jpeg"`, `ENCODER = "auto"` for `h264_nvenc`, `.srt` export to `out/<CompId>/subtitles.srt` bundled into `batch_finals.zip`) and validate `qa/report.md` + `qa/sheet_*.jpg` from `short_qa.py`.
