# Vietnamese Voice & Audio Pipeline Guide

This guide documents the standardized Vietnamese narration (`edge-tts`) and procedural music + SFX + loudness-mastering pipeline used across `SEIntroShort`, `OversleepShort`, and batch-produced shorts.

---

## 1. Voiceover Setup (`vi-VN-NamMinhNeural`)

### Dependencies
- Python 3.10+ with `edge-tts`, `numpy`, `scipy`, `pillow`.
- `ffmpeg` and `ffprobe` on `PATH` (used to decode MP3 streams from `edge-tts` directly into 48 kHz mono float32 PCM and to verify `ebur128` + `silencedetect`).

### Voice & Pacing Standards
- **Voice ID**: `vi-VN-NamMinhNeural`
- **Rate**:
  - Explainer / steady narration (`SEIntroShort`): `"-1%"` to `"+2%"` (~3.5–3.7 words/s).
  - Brisk comedy (`OversleepShort`): `"+5%"` to `"+12%"` (~3.5–3.8 words/s).
- **Format**: `voice.wav` is **48,000 Hz, mono, 24-bit signed PCM**, 40 Hz 2nd-order Butterworth high-pass filtered, and peak-normalized to **-2.0 dBFS**.

---

## 2. Phonetic Dictionary (`phonetic_map`)

English technical loanwords often sound unnatural or mispronounced in `vi-VN-NamMinhNeural`. `batch_voice.py` applies a configurable `phonetic_map` to the **TTS input string** while keeping the **clean original word** in `words.json`!

Recommended default replacements:
| Written Word | TTS Phonetic Input | Notes |
| :--- | :--- | :--- |
| `code` | `cốt` | Avoids English `/kəʊd/` clipping |
| `bug` / `bugs` | `bắc` | Natural Vietnamese pronunciation |
| `deadline` | `đét lai` | Multi-word expansion handled automatically |
| `deploy` | `đì ploi` | Multi-word expansion handled automatically |
| `commit` | `com mít` | Natural tech pronunciation |
| `merge` | `mơ ch` | Multi-word expansion handled automatically |
| `review` | `rì viu` | Natural Vietnamese pronunciation |
| `server` | `sơ vơ` | Natural Vietnamese pronunciation |
| `cache` | `két` | Avoids French/English ambiguity |
| `debug` | `đì bắc` | Multi-word expansion handled automatically |
| `fix` | `phích` | Natural tech pronunciation |
| `Git` | `Git` | `vi-VN-NamMinhNeural` already reads `Git` cleanly |

### Multi-Word Phonetic Expansion & Zero Overlaps
When a single display word expands into $k > 1$ TTS words (e.g., `"deadline"` → `"đét lai"`, $k=2$), `batch_voice.py` tracks the exact sub-word span per display token and merges `WordBoundary` intervals `[start_0, end_{k-1}]` back onto the single display word `"deadline"`.

To prevent sub-millisecond rounding overlaps in `words.json`:
- Every segment clip is trimmed to `[first_word_start - 0.025s, last_word_end + 0.045s]` with a 5 ms cosine edge fade.
- After rounding timestamps to 3 decimal places, `batch_voice.py` enforces `prev["end"] <= curr["start"]` and `curr["start"] <= curr["end"]` across all entries in `words.json`.

---

## 3. Vietnamese Karaoke Subtitles & `.srt` Export

While **3D textures, props, screens, and 2D effect cards MUST still have zero readable text** (pure icons/symbols only), **Vietnamese karaoke subtitles** are rendered cleanly on top of the composition via `remotion/src/shared/Subtitles.tsx`, driven directly by `words.json`:

- **Enabled by Default & Toggleable**: All compositions set `defaultProps={{ fastMode: false, subtitles: true }}` in `remotion/src/Root.tsx`. Disable burned-in subtitles at render time with `--props='{"subtitles":false}'` on CLI or by unchecking `SUBTITLES = True` in Google Colab **Cell 2**.
- **Phrase Chunking & Karaoke Highlight**: Words are grouped into crisp **2–4 word chunks** (max ~22 characters), breaking on clause punctuation (`.`, `,`, `!`, `?`, `:`, `;`) or speech pauses (`> 0.28s`), avoiding 1-word orphans. The currently spoken word highlights in golden yellow `#FFE14D` over crisp plum-ink outline (`#241726`) using bold Vietnamese-capable fonts (`Noto Sans` / `DejaVu Sans`).
- **Automatic `.srt` Generation & Sync**:
  - `batch_voice.py` automatically writes `videos/<CompId>/voice/subtitles.srt` (matching 2–4 word chunks with `HH:MM:SS,mmm` timestamps) right after `words.json`, and syncs `words.json` → `remotion/src/videos/<slug>/words.json` whenever `remotion/src/videos/<slug>/` already exists.
  - `new_short.py` automatically copies `videos/<CompId>/voice/words.json` → `remotion/src/videos/<slug>/words.json` (overwriting `_template/words.json`) when scaffolding a new composition.
  - `render_colab.ipynb` **Cell 4** exports `out/<CompId>/subtitles.srt` and **Cell 5** bundles `<CompId>_subtitles.srt` alongside `<CompId>_final.mp4` inside `out/batch_finals.zip`.

---

## 4. Procedural Audio Mix Pipeline (`-15.0 LUFS` / `-1.2 dBTP`)

`batch_audio.py` generates `videos/<CompId>/audio/mix.wav` with **exact frame-locked duration**:
$$N = \text{round}\left(\frac{\text{TOTAL\_FRAMES}}{\text{FPS}} \times 48000\right)$$
where `TOTAL_FRAMES` comes from `videos/<CompId>/shots.json`.

### Signal Chain (`mix.wav`, 48 kHz Stereo 24-bit)
1. **Voice Stem (`v`)**: `voice/voice.wav` converted to dual-mono stereo, padded/cropped to exact length $N$. Gain-only processing (no EQ, no compression, no pitch shift).
2. **Music Stem (`m`)**: Procedurally synthesized in NumPy/SciPy (`pad`, `pluck`, `glock`, `vibes`, `musicbox`, `brass`, `fife`, `snare`, `brush`, `triangle`, `cymbal`) + synthetic hall IR (`make_ir` + `convolve_st`), shaped per mood (`comedy`, `upbeat`, `tech`, `dramatic`):
   - **Speech Ducking**: Keyed from `words.json` spans (`merge=0.25s`, `pre=0.07s`, `post=0.10s`, `att=0.06s`, `rel=0.35s`) applying **`-3.0 dB`** dip under speech.
   - **Section Automation**: Music level automatically sits ~`10–11 LU` under the voice in each section, with optional clean `dropout` cuts for deadpan/twist reveals.
3. **SFX + Ambience Stem (`s_st`)**:
   - Continuous low-level ambience bed (`breeze` + optional distant `bird_chirps` at `-29 LU` relative to voice) across `[0, DUR]` so `silencedetect=n=-45dB:d=0.3` returns **`none`**.
   - Event SFX (`typing`, `pop`, `boom`, `alarm`, `whoosh`, `thud`, `zap`, `sparkle`, `scratch`, `blink`, `error_bong`, `chime`, `clock_tick`) placed at shot/segment transitions and scaled by momentary max to **`SFX_DB = -6.0 dB`** relative to voice.
4. **Master Bus & Limiter**:
   - `mix0 = v + m + s_st`
   - Iterative ITU-R BS.1770-4 integrated loudness gain loop (5 iterations, target **`-15.0 LUFS`** within 0.02 LU).
   - 4x-oversampled look-ahead limiter (`look=3ms`, `rel=80ms`) capped at **`-1.2 dBTP`** ceiling.
   - Cross-checked with `ffmpeg -af ebur128=peak=true` and `ffmpeg -af silencedetect=n=-45dB:d=0.3`.
