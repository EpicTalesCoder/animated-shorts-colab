---
name: animated-shorts-batch
description: >-
  Use this skill when the user wants to batch-produce vertical 3D+2D animated Vietnamese shorts
  reusing the se_intro/oversleep/late_sleep assets, vi-VN-NamMinhNeural edge-tts voiceover,
  Vietnamese karaoke subtitles + SRT export, procedural music/SFX mixing, Remotion scene
  scaffolding, and Google Colab L4/T4 GPU + NVENC Turbo batch rendering.
---

# Animated Shorts Batch Production Runbook

Produce $N$ vertical 1080x1920 (2K export 1440x2560, 30 fps) animated Vietnamese shorts in batch by reusing the 3D toon sets, 2D bean-head cast, Vietnamese karaoke subtitles, voice synthesis, and procedural audio mixer.

Before editing scenes or writing manifests, consult:
- [REUSABLE_MODELS.md](./references/REUSABLE_MODELS.md) — catalog of 2D outfits, 30 facial expressions, 2D effect cards, 3D sets/props (`se_intro`, `oversleep`, `late_sleep`), `day`/`golden`/`night` lighting, `Subtitles.tsx`, and Turbo `fastMode` invariants.
- [VOICE_AUDIO_GUIDE.md](./references/VOICE_AUDIO_GUIDE.md) — `vi-VN-NamMinhNeural` setup, phonetic dictionary, `words.json` extraction, and `-15.0 LUFS` / `-1.2 dBTP` mix pipeline.
- [batch_example.json](./examples/batch_example.json) — 3-video Vietnamese batch manifest schema.

---

## Step 1: Prepare Batch Scripts & `batch.json` Manifest

1. From the topic list, draft a tight Vietnamese narration per video (`~3.4–3.8 words/s`, deadpan-warm comedic or explainer tone). Keep **3D textures and props strictly text-free** (pure graphical icons/symbols); **Vietnamese karaoke subtitles** are rendered cleanly on top via `remotion/src/shared/Subtitles.tsx` driven by `words.json` (`subtitles: true` by default, toggleable via `--props='{"subtitles":false}'` or Colab `SUBTITLES`).
2. Create `batch.json` (see [batch_example.json](./examples/batch_example.json)):
   - `defaults`: `voice` (`"vi-VN-NamMinhNeural"`), `rate` (`"+2%"` to `"+12%"`), `fps` (`30`), `target_lufs` (`-15.0`), `ceil_dbtp` (`-1.2`), and `phonetic_map` (`{"code": "cốt", "bug": "bắc", ...}`).
   - `videos[]`: each entry defines `id` (PascalCase Remotion `Composition` ID, e.g., `CoffeeBugShort`), `slug` (snake_case folder under `remotion/src/videos/`, e.g., `coffee_bug`), `rate`, `mood` (`comedy` | `upbeat` | `tech` | `dramatic`), `tempo_bpm`, `key_midi`, and `segments[]` (`tag`, `text`, `pause_after`, `light`, `sfx`, optional `dropout`).

## Step 2: Generate Batch Vietnamese Voiceovers & Subtitles (`batch_voice.py`)

Run [batch_voice.py](./scripts/batch_voice.py) to synthesize `voice.wav` (48 kHz mono 24-bit), `words.json` (zero overlaps), `subtitles.srt` (2–4 word chunks, `HH:MM:SS,mmm`), `segments.json`, and initial `shots.json` for every video in `batch.json`, and automatically sync `words.json` → `remotion/src/videos/<slug>/words.json` whenever the scene folder already exists:

```bash
python3 skills/animated-shorts-batch/scripts/batch_voice.py \
  --manifest batch.json \
  --repo /path/to/animated-shorts-colab
```

**Verify**:
- `videos/<CompId>/voice/voice.wav` is 48 kHz mono 24-bit PCM.
- `videos/<CompId>/voice/words.json` has clean display words with monotonic, non-overlapping `start`/`end` timestamps.
- `videos/<CompId>/voice/subtitles.srt` has clean 2–4 word Vietnamese cues (and `remotion/src/videos/<slug>/words.json` is synced if the scene folder exists).
- Note the printed per-segment timestamps and frame ranges (`@ 30 fps`) for Step 3.

## Step 3: Scaffold Compositions & Adapt 3D/2D Scenes (`new_short.py`)

For each video in the batch, scaffold a new Remotion composition from `remotion/src/videos/_template/` using [new_short.py](./scripts/new_short.py):

```bash
python3 skills/animated-shorts-batch/scripts/new_short.py \
  --id CoffeeBugShort \
  --slug coffee_bug \
  --repo /path/to/animated-shorts-colab
```

This idempotently:
- Copies `remotion/src/videos/_template/` → `remotion/src/videos/<slug>/` and renames exports (`ShortComp` → `<CompId>`, `SHORT_FRAMES` → `<SLUG_UPPER>_FRAMES`).
- If `videos/<CompId>/voice/words.json` already exists, automatically copies it to `remotion/src/videos/<slug>/words.json` (overwriting `_template/words.json`) so `<Subtitles words={WORDS} enabled={subtitles} />` is immediately synced to narration.
- Registers `<Composition id="<CompId>" defaultProps={{ fastMode: false, subtitles: true }} ...>` in `remotion/src/Root.tsx`.
- Creates `videos/<CompId>/{audio,voice}/` and starter `shots.json` / `SCRIPT.md` if missing.

Then adapt `remotion/src/videos/<slug>/`:
- **`story.ts`**: Set `TOTAL` to match `videos/<CompId>/shots.json` total frames, populate `SHOTS`, `CAMS` (continuous `pushK` creep, `glide` moves), `KICKS` (7-frame flip kicks landing 0–3 frames before trigger words in `words.json`), `DOF`, and `FOREGROUND`.
- **`cast.ts` / `toon.ts`**: Reuse outfits (`NAM`, `NAM_PAJAMA`, `TEAMMATE`, `LECTURER`, `QA_TESTER`, `ENGINEER`), expressions, and 2D effect cards (`fxBug`, `fxAlertSign`, `fxCheck`, `fxZzz`, `fxBurst`, `fxSmokePuff`, etc.).
- **`world.ts` / `build.ts` / `paint.ts`**: Reuse Campus Plaza, Dev Desk, Software Bridge, Launchpad, Demo Podium/Projector, or Cozy Bedroom/Street sets from [REUSABLE_MODELS.md](./references/REUSABLE_MODELS.md). Keep **zero readable text in 3D textures/props** (pure icons/symbols only); karaoke subtitles render on top via `remotion/src/shared/Subtitles.tsx`.

## Step 4: TypeScript & Keyframe Stills Validation

Validate compilation and render representative keyframe stills per composition before full rendering:

```bash
cd /path/to/animated-shorts-colab/remotion
npx tsc --noEmit
node scripts/bridge-stills.mjs --comp CoffeeBugShort /tmp/stills/coffee_ 0,45,120 0.5
```

Inspect each still visually to catch readability traps (railing occlusion across chests, missing `NOINK`, camera clipping, framing margins) and verify Vietnamese karaoke subtitle diacritics, highlight contrast, and lower-third safe-zone placement. To render without burned-in subtitles, pass `--props='{"subtitles":false}'`.

## Step 5: Generate Batch Audio Mixes (`batch_audio.py`)

Run [batch_audio.py](./scripts/batch_audio.py) to synthesize procedural music + SFX + ambience + `-3.0 dB` speech ducking and master to `-15.0 LUFS` / `<= -1.2 dBTP` matching exact `shots.json` duration:

```bash
python3 skills/animated-shorts-batch/scripts/batch_audio.py \
  --manifest batch.json \
  --repo /path/to/animated-shorts-colab
```

**Verify**:
- `videos/<CompId>/audio/mix.wav` exists (48 kHz stereo 24-bit, exact sample length `round(TOTAL / 30 * 48000)`).
- `videos/<CompId>/audio/cues.md` reports `I` near `-15.0 LUFS`, `TP <= -1.2 dBTP`, and `SILENCES: none`.

## Step 6: Push to GitHub & Batch-Render on Google Colab

1. Check `git status` (ensure zero `node_modules/`, `out/`, `stem_*.wav`, or temp files are tracked), then commit and push to GitHub.
2. Open `render_colab.ipynb` in Google Colab with **L4 GPU** (recommended: 22.5 GB VRAM / 53 GB RAM / 12 vCPU) or **T4 GPU**.
3. Run **Cell 1** (hardware profile banner, 3-tier NVIDIA GL/EGL/Vulkan unlock, Vietnamese fonts `fonts-noto-core` / `fonts-dejavu-core`, Node 22, Chrome, FFmpeg, `npm ci`).
4. In **Cell 2**, configure:
   - `COMPOSITION = "ALL"` (auto-discovers all compositions in `remotion/src/Root.tsx` that have a matching `videos/<CompId>/` folder) or a comma-separated list like `"CoffeeBugShort,GitForcePushShort"`.
   - `SCALE = "1.0"` (1080×1920) or `"1.333333"` (1440×2560 2K), `GL_BACKEND = "auto"`, `CONCURRENCY = "auto"`, `FAST_MODE = True`, `SUBTITLES = True`, `IMAGE_FORMAT = "jpeg"`, `ENCODER = "auto"` (`h264_nvenc` -> `x264-veryfast`).
5. Run **Cell 3** (1-time bundle, `<3s` `UNMASKED_RENDERER_WEBGL` real-GPU probe, 16-frame hardware-scaled concurrency benchmark, and Turbo batch render `out/<CompId>/video.mp4`), **Cell 4** (instant `-c:v copy` audio mux → `out/<CompId>/final.mp4`, `.srt` export → `out/<CompId>/subtitles.srt`, and `short_qa.py` → `out/<CompId>/qa/`), and **Cell 5** (download `out/batch_finals.zip` containing `<CompId>_final.mp4` + `<CompId>_subtitles.srt`, plus `out/batch_qa.zip`).

## Step 7: QA Sheets Validation

Inspect `out/<CompId>/qa/report.md` and `out/<CompId>/qa/sheet_*.jpg` for every rendered video:
- **Specs**: `1440x2560` (or `1080x1920`), `30 fps`, exact frame count, `aac 48000 Hz stereo`.
- **Loudness & Silence**: `-15.0 LUFS` (±0.5 LU), `SILENCES none`.
- **Frame checks**: `black []`, `unplanned white []`, `frozen spans >=12f []`, zero unintended `POPS`.
- Visually scan `sheet_*.jpg` for character poses, lighting continuity, crisp Vietnamese karaoke subtitles, and clean transitions.
