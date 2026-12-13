#!/usr/bin/env python3
"""Batch-generate 48 kHz mono 24-bit Vietnamese voiceovers (voice.wav), zero-overlap
word timings (words.json), matching karaoke SRT subtitles (subtitles.srt), and automatic
sync to remotion/src/videos/<slug>/words.json using edge-tts (vi-VN-NamMinhNeural) + ffmpeg.

Usage:
  python3 batch_voice.py --manifest batch.json --repo /path/to/animated-shorts-colab
"""
import argparse
import asyncio
import json
import math
import re
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Any

import edge_tts
import numpy as np
from scipy import signal

SR = 48000
DEFAULT_VOICE = "vi-VN-NamMinhNeural"
DEFAULT_RATE = "+4%"
DEFAULT_PHONETIC_MAP = {
    "code": "cốt",
    "bug": "bắc",
    "bugs": "bắc",
    "deadline": "đét lai",
    "deploy": "đì ploi",
    "commit": "com mít",
    "merge": "mơ ch",
    "review": "rì viu",
    "server": "sơ vơ",
    "cache": "két",
    "debug": "đì bắc",
    "fix": "phích",
}


def strip_punct(tok: str) -> str:
    return re.sub(r"^[^\wÀ-ỹ]+|[^\wÀ-ỹ]+$", "", tok, flags=re.UNICODE)


def apply_phonetic_map(disp_text: str, phonetic_map: dict[str, str]):
    """Convert display text into (tts_text, token_plans) where each entry in token_plans
    is (clean_disp_word, expected_tts_subwords).
    """
    lower_map = {k.lower(): v for k, v in phonetic_map.items()}
    tts_tokens: list[str] = []
    plans: list[tuple[str, int]] = []

    for raw in disp_text.split():
        clean = strip_punct(raw)
        if not clean:
            tts_tokens.append(raw)
            continue

        # Preserve leading/trailing punctuation for natural TTS prosody
        lead = raw[: len(raw) - len(raw.lstrip(".,!?;:\"'“”‘’()[]…"))]
        trail_start = len(raw.rstrip(".,!?;:\"'“”‘’()[]…"))
        trail = raw[trail_start:]

        repl = phonetic_map.get(clean)
        if repl is None:
            repl = lower_map.get(clean.lower())

        spoken = repl if repl is not None else clean
        tts_tokens.append(f"{lead}{spoken}{trail}")

        subwords = [t for t in re.findall(r"[\wÀ-ỹ]+", spoken, flags=re.UNICODE)]
        plans.append((clean, max(1, len(subwords))))

    return " ".join(tts_tokens), plans


def decode_mp3_to_mono48k(mp3_bytes: bytes) -> np.ndarray:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is required on PATH to decode edge-tts audio.")
    proc = subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-f", "mp3", "-i", "pipe:0",
            "-ar", str(SR), "-ac", "1", "-f", "f32le", "pipe:1",
        ],
        input=mp3_bytes,
        capture_output=True,
        check=True,
    )
    return np.frombuffer(proc.stdout, dtype="<f4").astype(np.float64)


async def synth_segment(tts_text: str, voice: str, rate: str):
    comm = edge_tts.Communicate(tts_text, voice, rate=rate, boundary="WordBoundary")
    buf = bytearray()
    bounds: list[dict[str, Any]] = []
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            buf.extend(chunk["data"])
        elif chunk["type"] == "WordBoundary":
            bounds.append(
                {
                    "word": chunk["text"],
                    "start": chunk["offset"] / 1e7,
                    "end": (chunk["offset"] + chunk["duration"]) / 1e7,
                }
            )
    if not buf:
        raise RuntimeError(f"edge-tts returned empty audio for text: {tts_text!r}")
    if not bounds:
        raise RuntimeError(f"edge-tts returned no WordBoundary events for text: {tts_text!r}")
    samples = decode_mp3_to_mono48k(bytes(buf))
    return samples, bounds


def map_bounds_to_display(bounds: list[dict[str, Any]], plans: list[tuple[str, int]], tag: str):
    expected_total = sum(k for _, k in plans)
    mapped: list[tuple[str, float, float]] = []

    if expected_total == len(bounds):
        idx = 0
        for clean, k in plans:
            s = float(bounds[idx]["start"])
            e = float(bounds[idx + k - 1]["end"])
            mapped.append((clean, s, e))
            idx += k
        return mapped

    # Graceful fallback if edge-tts tokenized hyphenated/numeric words differently
    print(
        f"  [warn] {tag}: token count mismatch (expected {expected_total}, got {len(bounds)} bounds); "
        "using proportional alignment."
    )
    n_disp = len(plans)
    n_b = len(bounds)
    for i, (clean, _) in enumerate(plans):
        b0 = min(n_b - 1, int(math.floor(i * n_b / n_disp)))
        b1 = min(n_b - 1, max(b0, int(math.floor((i + 1) * n_b / n_disp)) - 1))
        mapped.append((clean, float(bounds[b0]["start"]), float(bounds[b1]["end"])))
    return mapped


def write_wav_24bit_mono(path: Path, audio: np.ndarray) -> None:
    q = np.clip(np.round(audio * 8388607.0), -8388608, 8388607).astype("<i4")
    data = np.ascontiguousarray(q).view(np.uint8).reshape(len(audio), 4)[:, :3].tobytes()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(3)
        w.setframerate(SR)
        w.writeframes(data)


def format_srt_timestamp(seconds: float) -> str:
    ms = max(0, int(round(float(seconds) * 1000)))
    hours, rem = divmod(ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, millis = divmod(rem, 1_000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def chunk_words_for_srt(
    words: list[dict[str, Any]],
    max_words: int = 4,
    max_chars: int = 22,
    hard_gap_sec: float = 0.28,
    clause_gap_sec: float = 0.13,
) -> list[dict[str, Any]]:
    """Group word timings into 2-4 word subtitle cues matching remotion/src/shared/Subtitles.tsx."""
    clean = [
        {"word": str(w.get("word", "")).strip(), "start": float(w["start"]), "end": float(w["end"])}
        for w in (words or [])
        if str(w.get("word", "")).strip()
    ]
    if not clean:
        return []

    punct_end = (".", ",", "!", "?", ":", ";", "…")
    # 1. Split into natural phrases at punctuation, long pauses (>0.28s), or clause pauses (>=0.13s after >=2 words)
    phrases: list[list[dict[str, Any]]] = []
    cur_p: list[dict[str, Any]] = []
    for w in clean:
        if cur_p:
            prev = cur_p[-1]
            gap = w["start"] - prev["end"]
            if prev["word"].endswith(punct_end) or gap > hard_gap_sec or (gap >= clause_gap_sec and len(cur_p) >= 2):
                phrases.append(cur_p)
                cur_p = []
        cur_p.append(w)
    if cur_p:
        phrases.append(cur_p)

    # Merge isolated 1-word phrases with adjacent phrase when separated by <= hard_gap_sec
    merged_phrases: list[list[dict[str, Any]]] = []
    for i in range(len(phrases)):
        p = phrases[i]
        if len(p) == 1:
            next_p = phrases[i + 1] if i + 1 < len(phrases) else None
            prev_p = merged_phrases[-1] if merged_phrases else None
            can_join_next = next_p is not None and (next_p[0]["start"] - p[0]["end"]) <= hard_gap_sec
            can_join_prev = prev_p is not None and (p[0]["start"] - prev_p[-1]["end"]) <= hard_gap_sec
            if can_join_next and next_p is not None:
                phrases[i + 1] = [p[0], *next_p]
                continue
            if can_join_prev and prev_p is not None:
                merged_phrases[-1] = [*prev_p, p[0]]
                continue
        merged_phrases.append(p)

    # 2. Pack each phrase into 2-4 word chunks (<= max_chars), avoiding 1-word trailing orphans
    raw_chunks: list[list[dict[str, Any]]] = []
    for phrase in merged_phrases:
        p_chunks: list[list[dict[str, Any]]] = []
        buf: list[dict[str, Any]] = []
        buf_chars = 0
        for i, w in enumerate(phrase):
            w_len = len(w["word"])
            next_chars = buf_chars + (1 if buf else 0) + w_len
            remaining = len(phrase) - i
            if buf and (len(buf) >= max_words or (len(buf) >= 2 and next_chars > max_chars)):
                p_chunks.append(buf)
                buf = [w]
                buf_chars = w_len
            elif len(buf) == 3 and remaining == 2:
                p_chunks.append(buf)
                buf = [w]
                buf_chars = w_len
            else:
                buf.append(w)
                buf_chars = next_chars
        if buf:
            if len(buf) == 1 and p_chunks:
                prev_c = p_chunks[-1]
                prev_len = len(" ".join(x["word"] for x in prev_c))
                if len(prev_c) < max_words and prev_len + 1 + len(buf[0]["word"]) <= max_chars + 2:
                    prev_c.append(buf[0])
                elif len(prev_c) >= 3:
                    borrowed = prev_c.pop()
                    p_chunks.append([borrowed, buf[0]])
                else:
                    p_chunks.append(buf)
            else:
                p_chunks.append(buf)
        raw_chunks.extend(p_chunks)

    # 3. Assign non-overlapping display windows matching Subtitles.tsx
    cues: list[dict[str, Any]] = []
    prev_end = 0.0
    for i, ch in enumerate(raw_chunks):
        start = max(prev_end, max(0.0, ch[0]["start"] - 0.04))
        raw_end = ch[-1]["end"] + 0.18
        if i + 1 < len(raw_chunks):
            next_start = max(0.0, raw_chunks[i + 1][0]["start"] - 0.04)
            if raw_end >= next_start - 0.02:
                end = max(start, next_start)
            else:
                end = max(start, min(raw_end, next_start - 0.02))
        else:
            end = max(start, raw_end)
        if end <= start:
            end = start + 0.10
        prev_end = end
        cues.append(
            {
                "index": i + 1,
                "start": start,
                "end": end,
                "text": " ".join(x["word"] for x in ch),
            }
        )
    return cues


def write_srt_from_words(words: list[dict[str, Any]], srt_path: Path) -> int:
    cues = chunk_words_for_srt(words)
    blocks = [
        f"{c['index']}\n{format_srt_timestamp(c['start'])} --> {format_srt_timestamp(c['end'])}\n{c['text']}\n"
        for c in cues
    ]
    srt_path.parent.mkdir(parents=True, exist_ok=True)
    srt_path.write_text("\n".join(blocks), encoding="utf-8")
    return len(cues)


def resolve_video_slug(video: dict[str, Any], repo: Path) -> str | None:
    slug = str(video.get("slug", "")).strip()
    if slug:
        return slug
    comp_id = str(video.get("id", "")).strip()
    root_tsx = repo / "remotion" / "src" / "Root.tsx"
    if comp_id and root_tsx.is_file():
        src = root_tsx.read_text(encoding="utf-8")
        comp_to_slug: dict[str, str] = {}
        for m in re.finditer(r'import\s+\{([^}]+)\}\s+from\s+["\']\./videos/([^/"\']+)/Bridge["\']', src):
            s = m.group(2).strip()
            for sym in m.group(1).split(","):
                sym = sym.strip().split(" as ")[-1].strip()
                if sym:
                    comp_to_slug[sym] = s
        for m in re.finditer(r"<Composition\b([^>]+)>", src, flags=re.S):
            attrs = m.group(1)
            mid = re.search(r'\bid=["\']([^"\']+)["\']', attrs)
            mcomp = re.search(r"\bcomponent=\{\s*([A-Za-z0-9_]+)\s*\}", attrs)
            if mid and mcomp and mid.group(1).strip() == comp_id:
                found = comp_to_slug.get(mcomp.group(1).strip())
                if found:
                    return found
    if comp_id:
        base = comp_id[:-5] if comp_id.endswith("Short") and len(comp_id) > 5 else comp_id
        snake = re.sub(r"(?<!^)(?=[A-Z])", "_", base).lower()
        return snake
    return None


async def process_video(video: dict[str, Any], defaults: dict[str, Any], repo: Path, update_shots: bool) -> None:
    comp_id = video["id"]
    voice = video.get("voice", defaults.get("voice", DEFAULT_VOICE))
    rate = video.get("rate", defaults.get("rate", DEFAULT_RATE))
    fps = int(video.get("fps", defaults.get("fps", 30)))
    lead_sec = float(video.get("lead_sec", defaults.get("lead_sec", 0.15)))

    phonetic_map = dict(DEFAULT_PHONETIC_MAP)
    phonetic_map.update(defaults.get("phonetic_map", {}))
    phonetic_map.update(video.get("phonetic_map", {}))

    segments = video.get("segments", [])
    if not segments:
        raise ValueError(f"Video '{comp_id}' has no segments.")

    vid_dir = repo / "videos" / comp_id
    voice_dir = vid_dir / "voice"
    voice_dir.mkdir(parents=True, exist_ok=True)

    chunks = [np.zeros(int(round(lead_sec * SR)), dtype=np.float64)]
    cur_t = lead_sec
    all_words: list[dict[str, Any]] = []
    seg_records: list[dict[str, Any]] = []

    print(f"\n=== [{comp_id}] voice={voice} rate={rate} segments={len(segments)} ===")
    for idx, seg in enumerate(segments, start=1):
        tag = seg.get("tag", f"shot_{idx}")
        disp_text = seg["text"].strip()
        pause_after = float(seg.get("pause_after", 0.20))

        if seg.get("tts_text"):
            tts_text = seg["tts_text"].strip()
            _, plans = apply_phonetic_map(disp_text, phonetic_map)
        else:
            tts_text, plans = apply_phonetic_map(disp_text, phonetic_map)

        samples, bounds = await synth_segment(tts_text, voice, rate)
        mapped = map_bounds_to_display(bounds, plans, tag)

        # Trim silence: 25ms before first word, 45ms after last word
        trim_s = max(0.0, bounds[0]["start"] - 0.025)
        trim_e = min(len(samples) / SR, bounds[-1]["end"] + 0.045)
        i0 = int(round(trim_s * SR))
        i1 = max(i0 + 1, int(round(trim_e * SR)))
        clip = samples[i0:i1].copy()

        # 5 ms cosine edge fade to avoid splice clicks
        fade_n = min(int(0.005 * SR), len(clip) // 4)
        if fade_n > 0:
            ramp = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0, 1, fade_n))
            clip[:fade_n] *= ramp
            clip[-fade_n:] *= ramp[::-1]

        seg_audio_start = cur_t
        chunks.append(clip)

        seg_first_word_t = cur_t + (mapped[0][1] - trim_s)
        for clean_w, ws_raw, we_raw in mapped:
            ws = round(max(0.0, cur_t + (ws_raw - trim_s)), 3)
            we = round(max(ws, cur_t + (we_raw - trim_s)), 3)
            if all_words and ws < all_words[-1]["end"]:
                ws = all_words[-1]["end"]
                if we < ws:
                    we = ws
            all_words.append({"word": clean_w, "start": ws, "end": we})
        seg_last_word_t = all_words[-1]["end"]

        cur_t += len(clip) / SR
        if pause_after > 0:
            gap_dur = max(0.02, pause_after - 0.05)
            chunks.append(np.zeros(int(round(gap_dur * SR)), dtype=np.float64))
            cur_t += gap_dur

        seg_records.append(
            {
                "id": idx,
                "tag": tag,
                "text": disp_text,
                "tts_text": tts_text,
                "start": round(seg_audio_start, 3),
                "speech_start": round(seg_first_word_t, 3),
                "speech_end": round(seg_last_word_t, 3),
                "end": round(cur_t, 3),
                "light": seg.get("light", "day"),
                "dropout": bool(seg.get("dropout", False)),
                "sfx": seg.get("sfx", []),
            }
        )

    audio = np.concatenate(chunks)
    # 40 Hz 2nd-order Butterworth high-pass filter
    sos = signal.butter(2, 40.0, btype="highpass", fs=SR, output="sos")
    audio = signal.sosfilt(sos, audio)

    # Peak normalize to -2.0 dBFS
    pk = float(np.max(np.abs(audio)))
    if pk > 0:
        audio = audio * (10 ** (-2.0 / 20.0) / pk)

    # Pad to exact integer frame count @ fps so voice.wav aligns cleanly with frame boundaries
    total_frames = max(1, int(math.ceil((len(audio) / SR) * fps)))
    target_samples = int(round((total_frames / fps) * SR))
    if len(audio) < target_samples:
        audio = np.pad(audio, (0, target_samples - len(audio)))
    else:
        audio = audio[:target_samples]

    wav_path = voice_dir / "voice.wav"
    write_wav_24bit_mono(wav_path, audio)

    words_path = voice_dir / "words.json"
    words_path.write_text(json.dumps(all_words, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Sanity check: zero overlaps
    for i in range(1, len(all_words)):
        assert all_words[i]["start"] >= all_words[i - 1]["end"], (
            f"Overlap at word {i}: {all_words[i-1]} vs {all_words[i]}"
        )

    # Export SRT subtitles matching Subtitles.tsx 2-4 word chunks
    srt_path = voice_dir / "subtitles.srt"
    srt_cues = write_srt_from_words(all_words, srt_path)

    # Automatically sync words.json -> remotion/src/videos/<slug>/words.json if scene directory exists
    synced_words_path: Path | None = None
    slug = resolve_video_slug(video, repo)
    if slug:
        scene_dir = repo / "remotion" / "src" / "videos" / slug
        if scene_dir.is_dir():
            synced_words_path = scene_dir / "words.json"
            shutil.copy2(words_path, synced_words_path)

    # Build shot frame boundaries from segment end times
    shots_list = []
    prev_f = 0
    for idx, sr_rec in enumerate(seg_records):
        b_f = total_frames if idx == len(seg_records) - 1 else min(total_frames - 1, max(prev_f + 1, int(round(sr_rec["end"] * fps))))
        shots_list.append({"id": idx + 1, "a": prev_f, "b": b_f})
        sr_rec["frame_a"] = prev_f
        sr_rec["frame_b"] = b_f
        prev_f = b_f

    segments_path = voice_dir / "segments.json"
    segments_path.write_text(
        json.dumps({"fps": fps, "total_frames": total_frames, "duration": round(total_frames / fps, 3), "segments": seg_records}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    shots_path = vid_dir / "shots.json"
    if update_shots or not shots_path.exists():
        shots_path.write_text(
            json.dumps({"shots": shots_list, "xfade": [], "planned": []}, indent=2) + "\n",
            encoding="utf-8",
        )

    dur = len(audio) / SR
    print(f"  voice.wav : {wav_path} ({dur:.3f}s, {total_frames}f @ {fps}fps, {SR}Hz mono 24-bit)")
    print(f"  words.json: {words_path} ({len(all_words)} words, {len(all_words)/dur:.2f} w/s, 0 overlaps)")
    print(f"  subtitles : {srt_path} ({srt_cues} cues)")
    if synced_words_path is not None:
        print(f"  synced    : {synced_words_path}")
    for rec in seg_records:
        print(f"    [{rec['id']}] {rec['tag']:12s}: {rec['speech_start']:6.3f}s -> {rec['speech_end']:6.3f}s (f{rec['frame_a']}..f{rec['frame_b']})")


async def async_main() -> None:
    ap = argparse.ArgumentParser(description="Batch-generate Vietnamese edge-tts voiceovers and words.json")
    ap.add_argument("--manifest", required=True, help="Path to batch.json manifest")
    ap.add_argument("--repo", default=".", help="Path to animated-shorts-colab repository root")
    ap.add_argument("--only", default="", help="Comma-separated Composition IDs to process")
    ap.add_argument("--update-shots", action="store_true", help="Overwrite existing videos/<CompId>/shots.json")
    args = ap.parse_args()

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    defaults = manifest.get("defaults", {})
    videos = manifest.get("videos", [])
    repo = Path(args.repo).resolve()

    only_set = {x.strip() for x in args.only.split(",") if x.strip()}
    if only_set:
        videos = [v for v in videos if v["id"] in only_set]

    if not videos:
        raise SystemExit("No matching videos found in manifest.")

    for v in videos:
        await process_video(v, defaults, repo, update_shots=args.update_shots)


if __name__ == "__main__":
    asyncio.run(async_main())
