#!/usr/bin/env python3
"""Batch procedural music + SFX + voice-ducking audio mixer.

Reads each video's voice/voice.wav, voice/words.json, voice/segments.json (optional),
and shots.json, synthesizes mood-matched music + SFX + continuous ambience bed,
ducks music -3.0 dB during speech, masters to -15.0 LUFS / <= -1.2 dBTP,
and writes videos/<CompId>/audio/mix.wav (48 kHz stereo 24-bit) + cues.md.

Usage:
  python3 batch_audio.py --manifest batch.json --repo /path/to/animated-shorts-colab
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from scipy import ndimage, signal

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from audio_dsp import (  # noqa: E402
    SR, ns, dbg, rng, read_wav, write_wav, integrated, momentary, momentary_max,
    short_term, lra, true_peak, fades, lp, hp, pan, st, place, make_ir, convolve_st,
)
import audio_synth as S  # noqa: E402

TARGET_LUFS = -15.0
CEIL_DBTP = -1.2
DUCK_DB = -3.0
SFX_DB = -6.0


def _w_times(w: dict[str, Any]) -> tuple[float, float]:
    return float(w.get("start", w.get("s", 0.0))), float(w.get("end", w.get("e", 0.0)))


def load_voice(voice_wav: Path, N: int) -> np.ndarray:
    x, sr = read_wav(str(voice_wav))
    if sr != SR:
        raise ValueError(f"{voice_wav}: expected {SR} Hz, got {sr} Hz")
    v = x[0] if x.shape[0] == 1 else x.mean(0)
    out = np.zeros(N, dtype=np.float64)
    out[: min(N, len(v))] = v[:N]
    return st(out)


def speech_spans(words: list[dict[str, Any]], merge: float = 0.25) -> list[list[float]]:
    sp: list[list[float]] = []
    for w in words:
        s, e = _w_times(w)
        if sp and s - sp[-1][1] < merge:
            sp[-1][1] = max(sp[-1][1], e)
        else:
            sp.append([s, e])
    return sp


def duck_db(spans: list[list[float]], dur: float, N: int, depth: float = DUCK_DB,
            pre: float = 0.07, post: float = 0.10, att: float = 0.06, rel: float = 0.35) -> np.ndarray:
    ctrl = 1000
    nc = int(dur * ctrl) + 2
    va = np.zeros(nc)
    for s, e in spans:
        va[max(0, int((s - pre) * ctrl)): min(nc, int((e + post) * ctrl))] = 1.0
    ka, kr = 1 - np.exp(-1 / (att * ctrl)), 1 - np.exp(-1 / (rel * ctrl))
    env = np.zeros(nc)
    e = 0.0
    for i in range(nc):
        tgt = va[i]
        e += (tgt - e) * (ka if tgt > e else kr)
        env[i] = e
    return np.interp(np.arange(N) / SR, np.arange(nc) / ctrl, depth * env)


def build_music(N: int, dur: float, sections: list[dict[str, Any]], mood: str, bpm: float, key_midi: int, seed: int):
    R = rng(seed)
    rr = lambda: rng(int(R.integers(1 << 30)))
    tracks: dict[str, np.ndarray] = {}
    sends: dict[str, float] = {}
    cues: list[tuple[float, str]] = []

    def add(name: str, x: np.ndarray, t: float, p: float = 0.0, g: float = 1.0, send: float = 0.14):
        if name not in tracks:
            tracks[name] = np.zeros((2, N))
            sends[name] = send
        place(tracks[name], pan(x, p) if np.ndim(x) == 1 else x, t, g)

    q = 60.0 / max(70.0, min(180.0, bpm))
    scale_maj = [0, 2, 4, 5, 7, 9, 11, 12]
    F = S.m2f

    for idx, sec in enumerate(sections):
        a = float(sec["a_t"])
        b = float(sec["b_t"])
        sdur = b - a
        if sdur <= 0.15:
            continue
        dropout = bool(sec.get("dropout", False))
        light = sec.get("light", "day")

        if dropout:
            # Comedic deadpan dropout + tiny final button plunk near end
            if sdur > 0.7:
                t_btn = max(a + 0.3, b - 0.35)
                add("pluck", S.pluck(F(key_midi - 12), 0.50, rr(), dur=0.45, bright=0.45), t_btn, -0.1, send=0.12)
                add("triangle", S.triangle(0.28, rr(), dur=0.5, f=1480.0), t_btn + 0.06, 0.25, send=0.14)
            cues.append((a, f"{sec['tag']}: dropout + comedic plunk"))
            continue

        # Pad chord across section
        root = key_midi + ([0, 5, 7, -3][idx % 4])
        chord = [F(root), F(root + 4), F(root + 7), F(root + 11 if light == "golden" else root + 12)]
        add("pad", S.pad(chord, max(0.3, sdur - 0.2), 0.38, rr(), att=0.2, rel=0.35), a, 0.0, send=0.22)

        # Rhythmic melodic & bass pattern across section beats
        t_cur = a + 0.04
        step = 0
        dt = q * (0.5 if mood in ("comedy", "upbeat") else 0.75)
        while t_cur < b - 0.15:
            deg = scale_maj[(step * 2 + idx) % len(scale_maj)]
            mel_m = key_midi + 12 + deg
            bass_m = root - 12 + (7 if step % 2 else 0)
            if light == "golden":
                add("vibes", S.vibes(F(mel_m), 0.46, rr(), dur=min(1.1, b - t_cur)), t_cur, -0.18 if step % 2 else 0.18, send=0.20)
                if step % 2 == 0:
                    add("musicbox", S.musicbox(F(mel_m + 12), 0.35, rr(), dur=0.8), t_cur, 0.22, send=0.22)
            else:
                add("glock", S.glock(F(mel_m), 0.45, rr(), dur=0.45), t_cur, -0.2 if step % 2 else 0.2, send=0.15)
                add("pluck", S.pluck(F(bass_m), 0.58, rr(), dur=0.36, bright=0.65), t_cur, -0.1, send=0.12)
                if mood in ("comedy", "upbeat") and step % 2 == 1:
                    add("brush", S.brush(0.42, rr(), dur=0.16), t_cur, 0.08, send=0.08)
                elif mood == "dramatic" and step % 2 == 0:
                    add("snare", S.snare(0.42, rr(), dur=0.20), t_cur, 0.05, send=0.10)
            if step == 0 and idx > 0 and mood in ("upbeat", "dramatic"):
                add("cymbal", S.cymbal(0.28, rr(), dur=0.9), a, 0.0, send=0.16)
            t_cur += dt
            step += 1
        cues.append((a, f"{sec['tag']}: {mood}/{light} pattern ({step} beats)"))

    target_inst = {
        "pad": -4.5, "vibes": -2.5, "musicbox": -3.5, "glock": -5.0,
        "pluck": -3.5, "brush": -10.5, "snare": -6.0, "cymbal": -11.5, "triangle": -13.5,
    }
    dry = np.zeros((2, N))
    wet = np.zeros((2, N))
    ref = -20.0
    for k, x in tracks.items():
        if not np.any(x):
            continue
        L = integrated(x)
        if not np.isfinite(L):
            continue
        g = dbg(ref + target_inst.get(k, -5.0) - L)
        xg = x * g
        dry += xg
        wet += sends[k] * xg

    hall = make_ir(0.85, seed + 7, pre=0.012, hf=1.4)
    out = dry + 0.45 * convolve_st(wet.mean(0), hall)
    out = hp(out, 30, 2)
    end = ns(max(0.0, dur - 0.04))
    if end < N:
        out[:, end:] *= np.linspace(1, 0, N - end)[None, :] ** 1.5
    return out, cues


def section_automation(m_ducked: np.ndarray, v: np.ndarray, sections: list[dict[str, Any]], dur: float, N: int):
    gains: dict[str, float] = {}
    for sec in sections:
        name = sec["tag"]
        seg = slice(ns(sec["a_t"]), ns(sec["b_t"]))
        Lm, Lv = integrated(m_ducked[:, seg]), integrated(v[:, seg])
        if np.isfinite(Lm) and np.isfinite(Lv):
            gains[name] = Lv - 10.5 - Lm
        elif np.isfinite(Lm):
            gains[name] = -24.0 - Lm
        else:
            gains[name] = 0.0

    curve = np.zeros(N)
    t = np.arange(N) / SR
    for sec in sections:
        curve[t >= sec["a_t"]] = gains[sec["tag"]]
    curve = ndimage.uniform_filter1d(curve, max(1, ns(0.22)), mode="nearest")
    return curve, gains


def build_sfx(N: int, dur: float, v_ref: float, sections: list[dict[str, Any]], seed: int):
    R = rng(seed + 101)
    rr = lambda: rng(int(R.integers(1 << 30)))
    out = np.zeros((2, N))
    send = np.zeros(N)
    sfx_log: list[dict[str, Any]] = []

    # Continuous subtle ambience bed across full video (guarantees zero silence flags)
    amb = S.breeze(dur, rr(), level=0.58, gust=0.16, bright=850.0)
    amb += pan(S.bird_chirps(dur, rr(), density=0.45) * 0.07, 0.45)
    amb += pan(S.bird_chirps(dur, rr(), density=0.30) * 0.05, -0.45)
    amb = fades(amb, 0.04, 0.03)
    L_amb = integrated(amb)
    if np.isfinite(L_amb):
        amb *= dbg((v_ref - 28.5) - L_amb)
    place(out, amb, 0.0)
    sfx_log.append({"t": 0.0, "name": "amb_bed", "kind": "bed", "applied_lu": -28.5})

    for idx, sec in enumerate(sections):
        a = float(sec["a_t"])
        b = float(sec["b_t"])
        sdur = b - a
        ev_list = list(sec.get("sfx", []))
        if idx > 0 and "whoosh" not in ev_list:
            ev_list.insert(0, "whoosh")

        for k, kind in enumerate(ev_list):
            t_ev = a + (0.0 if k == 0 else min(sdur * 0.65, 0.25 + 0.45 * k))
            if t_ev >= dur - 0.05:
                continue
            clip = S.sfx_event(kind, rr(), dur=min(1.5, max(0.2, sdur * 0.7)))
            clip_st = pan(clip, (k % 3 - 1) * 0.18) if clip.ndim == 1 else clip
            cur = momentary_max(clip_st)
            naive = -9.0 if kind in ("whoosh", "clock_tick", "blink") else -4.0
            applied = naive + SFX_DB
            if np.isfinite(cur):
                clip_st = clip_st * dbg((v_ref + applied) - cur)
            clip_st = lp(clip_st, 8500, 1)
            place(out, clip_st, t_ev)
            # Mono send for subtle room glue
            m_sig = 0.14 * clip_st.mean(0)
            i0 = ns(t_ev)
            a0, b0 = max(0, i0), min(N, i0 + len(m_sig))
            if b0 > a0:
                send[a0:b0] += m_sig[a0 - i0: b0 - i0]
            sfx_log.append({"t": round(t_ev, 3), "name": kind, "kind": "event", "applied_lu": applied})

    hall = make_ir(0.75, seed + 42, pre=0.008, hf=1.5, early=[(0.05, 0.35, -0.4), (0.10, 0.25, 0.5)])
    out += 0.38 * convolve_st(send, hall)
    out = hp(out, 28, 2)
    end = ns(max(0.0, dur - 0.04))
    if end < N:
        out[:, end:] *= np.linspace(1, 0, N - end)[None, :] ** 2
    return out, sfx_log


def limiter(x: np.ndarray, ceil_db: float = CEIL_DBTP, look: float = 0.003, rel: float = 0.08):
    c = dbg(ceil_db)
    n = x.shape[1]
    up = np.abs(signal.resample_poly(x, 4, 1, axis=-1)).max(0)
    pk = np.pad(up, (0, max(0, 4 * n - len(up))))[: 4 * n].reshape(n, 4).max(1)
    gr = np.minimum(1.0, c / np.maximum(pk, 1e-12))
    La = max(1, ns(look))
    g1 = ndimage.minimum_filter1d(gr, 2 * La + 1, mode="nearest")
    g2 = g1.copy()
    idx = np.flatnonzero(g1 < 1.0)
    if len(idx):
        kr = 1 - np.exp(-1 / (rel * SR))
        gap = ns(rel * 8)
        brk = np.flatnonzero(np.diff(idx) > gap)
        starts = np.concatenate([[idx[0]], idx[brk + 1]])
        ends = np.concatenate([idx[brk], [idx[-1]]])
        for a, b_ in zip(starts, ends):
            e = min(n, b_ + gap)
            seg = g1[a:e]
            out = np.empty(len(seg))
            g = 1.0
            for k in range(len(seg)):
                g = min(seg[k], g + (1 - g) * kr)
                out[k] = g
            g2[a:e] = out
    g3 = np.minimum(ndimage.uniform_filter1d(g2, 2 * La + 1, mode="nearest"), 1.0)
    return x * g3[None, :], g3


def ffmpeg_checks(path: Path) -> tuple[str, str]:
    if not shutil.which("ffmpeg"):
        return "ffmpeg not found", "unknown"
    eb, sil = "", "none"
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, text=True, timeout=120,
    )
    txt = r.stderr
    i = txt.rfind("Summary:")
    if i >= 0:
        lines = []
        for line in txt[i:].splitlines():
            lines.append(line.rstrip())
            if line.strip().startswith("Peak:"):
                break
        eb = "\n".join(l for l in lines if l)
    else:
        eb = txt[-800:]

    r2 = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-"],
        capture_output=True, text=True, timeout=120,
    )
    slines = [l.split("] ")[-1].strip() for l in r2.stderr.splitlines() if "silence_" in l]
    sil = "; ".join(slines) if slines else "none"
    return eb, sil


def mix_video(video: dict[str, Any], defaults: dict[str, Any], repo: Path) -> None:
    t0 = time.time()
    comp_id = video["id"]
    fps = int(video.get("fps", defaults.get("fps", 30)))
    target_lufs = float(video.get("target_lufs", defaults.get("target_lufs", TARGET_LUFS)))
    ceil_dbtp = float(video.get("ceil_dbtp", defaults.get("ceil_dbtp", CEIL_DBTP)))
    duck_depth = float(video.get("duck_db", defaults.get("duck_db", DUCK_DB)))
    mood = video.get("mood", defaults.get("mood", "comedy"))
    bpm = float(video.get("tempo_bpm", defaults.get("tempo_bpm", 124)))
    key_midi = int(video.get("key_midi", defaults.get("key_midi", 60)))

    vid_dir = repo / "videos" / comp_id
    voice_wav = vid_dir / "voice" / "voice.wav"
    words_json = vid_dir / "voice" / "words.json"
    shots_json = vid_dir / "shots.json"
    segments_json = vid_dir / "voice" / "segments.json"
    audio_dir = vid_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    if not voice_wav.is_file():
        raise FileNotFoundError(f"Missing {voice_wav}. Run batch_voice.py first.")
    if not words_json.is_file():
        raise FileNotFoundError(f"Missing {words_json}. Run batch_voice.py first.")
    if not shots_json.is_file():
        raise FileNotFoundError(f"Missing {shots_json}.")

    shots_meta = json.loads(shots_json.read_text(encoding="utf-8"))
    shots = shots_meta.get("shots", [])
    total_frames = max((int(s["b"]) for s in shots), default=0)
    if total_frames <= 0:
        raise ValueError(f"{shots_json}: invalid total_frames={total_frames}")

    dur = total_frames / fps
    N = ns(dur)

    words = json.loads(words_json.read_text(encoding="utf-8"))
    seg_meta = json.loads(segments_json.read_text(encoding="utf-8"))["segments"] if segments_json.is_file() else []
    man_segs = video.get("segments", [])

    sections: list[dict[str, Any]] = []
    for idx, sh in enumerate(shots):
        mseg = man_segs[idx] if idx < len(man_segs) else (seg_meta[idx] if idx < len(seg_meta) else {})
        sections.append(
            {
                "id": sh["id"],
                "tag": mseg.get("tag", f"shot_{sh['id']}"),
                "a_t": sh["a"] / fps,
                "b_t": sh["b"] / fps,
                "light": mseg.get("light", "day"),
                "dropout": bool(mseg.get("dropout", False)),
                "sfx": mseg.get("sfx", []),
            }
        )

    v = load_voice(voice_wav, N)
    v_ref = integrated(v)
    if not np.isfinite(v_ref):
        v_ref = -20.0

    spans = speech_spans(words)
    seed = sum(ord(c) for c in comp_id) * 131 + total_frames
    m_raw, music_cues = build_music(N, dur, sections, mood, bpm, key_midi, seed)
    dk = duck_db(spans, dur, N, depth=duck_depth)
    m_d = m_raw * dbg(dk)[None, :]
    sec_curve, sec_gains = section_automation(m_d, v, sections, dur, N)
    m = m_d * dbg(sec_curve)[None, :]

    s_st, sfx_log = build_sfx(N, dur, v_ref, sections, seed)

    mix0 = v + m + s_st
    cur_l = integrated(mix0)
    G = (target_lufs - cur_l) if np.isfinite(cur_l) else 0.0
    y = mix0
    g3 = np.ones(N)
    for _ in range(5):
        y, g3 = limiter(mix0 * dbg(G), ceil_db=ceil_dbtp)
        L = integrated(y)
        if not np.isfinite(L) or abs(L - target_lufs) < 0.02:
            break
        G += target_lufs - L

    y = fades(y, 0.0, 0.025)
    assert y.shape == (2, N), f"Expected (2, {N}), got {y.shape}"

    mix_path = audio_dir / "mix.wav"
    write_wav(str(mix_path), y, bits=24)

    I_val = integrated(y)
    TP_val = true_peak(y)
    LRA_val = lra(y)
    eb, sil = ffmpeg_checks(mix_path)

    cues_lines = [
        f"# {comp_id} — Soundtrack Cue Sheet",
        "",
        f"- File: `audio/mix.wav` (48 kHz, stereo, 24-bit, {N:,} samples = {dur:.3f} s / {total_frames} frames @ {fps} fps)",
        f"- Integrated: **{I_val:.2f} LUFS**, True Peak: **{TP_val:.2f} dBTP**, LRA: {LRA_val:.1f} LU, Master Gain: {G:+.2f} dB",
        f"- Silence check (`silencedetect n=-45dB d=0.3`): **{sil}**",
        "",
        "## ffmpeg ebur128",
        "```",
        eb,
        "```",
        "",
        "## Music Cues",
        "| time s | cue |",
        "|---|---|",
    ]
    for tm, desc in music_cues:
        cues_lines.append(f"| {tm:.2f} | {desc} |")
    cues_lines += ["", "## SFX Events", "| time s | cue | kind | applied LU |", "|---|---|---|---|"]
    for ev in sfx_log:
        cues_lines.append(f"| {ev['t']:.3f} | {ev['name']} | {ev['kind']} | {ev['applied_lu']:+.1f} |")

    (audio_dir / "cues.md").write_text("\n".join(cues_lines) + "\n", encoding="utf-8")

    print(
        f"[{comp_id}] mix.wav ({dur:.3f}s, {N} samples) -> "
        f"I={I_val:.2f} LUFS, TP={TP_val:.2f} dBTP, silences={sil} ({time.time() - t0:.1f}s)"
    )


def main() -> None:
    ap = argparse.ArgumentParser(description="Batch-mix procedural music, SFX, and ducked voice to -15.0 LUFS / -1.2 dBTP")
    ap.add_argument("--manifest", required=True, help="Path to batch.json manifest")
    ap.add_argument("--repo", default=".", help="Path to animated-shorts-colab repository root")
    ap.add_argument("--only", default="", help="Comma-separated Composition IDs to mix")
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
        mix_video(v, defaults, repo)


if __name__ == "__main__":
    main()
