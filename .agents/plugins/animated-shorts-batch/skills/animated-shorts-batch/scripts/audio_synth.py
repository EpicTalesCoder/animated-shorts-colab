"""Self-contained procedural instruments & SFX generators for animated-shorts-batch."""
import numpy as np
from audio_dsp import (
    SR, TAU, ns, tt, rng, lp, hp, bp, peq, colored, smooth_noise,
    ramp, fades, phase, modal, pan, st, place,
)


def m2f(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12.0)


def _env(n: int, att: float, dur_n: int, rel: float, curve_p: float = 1.5) -> np.ndarray:
    e = np.ones(n)
    a = max(1, ns(att))
    e[:a] = np.linspace(0, 1, a) ** curve_p
    if dur_n < n:
        e[dur_n:] *= np.linspace(1, 0, n - dur_n) ** 2
    return e


# ---------------------------------------------------------------- instruments
def brass(f: float, dur: float, vel: float = 0.8, r=None, kind: str = "tuba", scoop: float = -22.0, rel: float = 0.07) -> np.ndarray:
    r = r or rng(0)
    n = ns(dur + rel)
    t = np.arange(n) / SR
    att = {"tuba": 0.035, "horn": 0.025, "stab": 0.012, "soft": 0.09}[kind]
    env = _env(n, att, ns(dur), rel)
    env *= 1 + (0.25 if kind == "stab" else 0.14) * vel * np.exp(-((t - att) / 0.035) ** 2)
    cents = scoop * np.exp(-t / 0.03) + 4 * smooth_noise(n, r, 3.0)
    ph = phase(f * 2 ** (cents / 1200))
    form = {"tuba": (420, 260), "horn": (900, 450), "stab": (1100, 700), "soft": (380, 220)}[kind]
    top = {"tuba": 2400, "horn": 5000, "stab": 7000, "soft": 1500}[kind]
    K = max(1, int(min(40, top / max(f, 20.0))))
    bc = (1.8 + 6.5 * vel * env ** 1.4) * (1.3 if kind == "stab" else 1.0)
    y = np.zeros(n)
    for k in range(1, K + 1):
        fk = k * f
        ak = k ** -0.75 / (1 + (k / bc) ** 3) * (1 + 1.2 * np.exp(-((fk - form[0]) / form[1]) ** 2))
        y += ak * np.sin(k * ph + r.uniform(0, TAU))
    nz = bp(r.standard_normal(n), 300, 3000, 1) * np.exp(-t / 0.02) * 0.04 * vel
    return (y * env + nz) * vel


def glock(f: float, vel: float = 0.7, r=None, dur: float = 1.4) -> np.ndarray:
    r = r or rng(0)
    t = tt(dur)
    k = (880.0 / max(f, 80.0)) ** 0.35
    y = modal(dur, [(f, 1.0, 1.1 * k), (f * 2.756, 0.30 * vel, 0.22 * k), (f * 5.404, 0.12 * vel, 0.07)], r)
    click = hp(r.standard_normal(len(t)), 3000) * np.exp(-t / 0.0007) * 0.25 * vel
    return fades((y + click) * vel, 0.0005, 0.05)


def vibes(f: float, vel: float = 0.6, r=None, dur: float = 1.4) -> np.ndarray:
    r = r or rng(0)
    t = tt(dur)
    y = modal(dur, [(f, 1.0, 2.0), (f * 3.98, 0.16 * vel, 0.32), (f * 9.9, 0.04 * vel, 0.06)], r)
    y += hp(r.standard_normal(len(t)), 1500) * np.exp(-t / 0.0015) * 0.05 * vel
    y *= 1 - 0.22 * (0.5 + 0.5 * np.sin(TAU * 5.2 * t + r.uniform(0, TAU)))
    return fades(y * vel, 0.002, 0.05)


def musicbox(f: float, vel: float = 0.6, r=None, dur: float = 1.2) -> np.ndarray:
    r = r or rng(0)
    t = tt(dur)
    y = modal(dur, [(f, 1.0, 1.0), (f * 2.0, 0.04, 0.35), (f * 6.27, 0.13 * vel, 0.08)], r)
    y += hp(r.standard_normal(len(t)), 4000) * np.exp(-t / 0.0006) * 0.12 * vel
    return fades(y * vel, 0.0005, 0.05)


def triangle(vel: float = 0.5, r=None, dur: float = 1.0, f: float = 1320.0) -> np.ndarray:
    r = r or rng(0)
    modes = [(f, 1.0, 1.2), (f * 2.71, 0.6, 0.8), (f * 4.63, 0.45, 0.6), (f * 6.02, 0.3, 0.4)]
    y = modal(dur, modes, r)
    t = tt(dur)
    y += hp(r.standard_normal(len(t)), 5000) * np.exp(-t / 0.001) * 0.3
    return fades(y * vel * 0.4, 0.0003, 0.08)


def snare(vel: float = 0.7, r=None, dur: float = 0.25) -> np.ndarray:
    r = r or rng(0)
    n = ns(dur)
    t = np.arange(n) / SR
    ph = phase(196 * (1 + 0.07 * vel * np.exp(-t / 0.01)))
    body = 0.9 * np.exp(-t / 0.045) * np.sin(ph) + 0.4 * np.exp(-t / 0.03) * np.sin(1.593 * ph + 1)
    wires = peq(bp(r.standard_normal(n), 1700, 10500, 2) * np.exp(-t / 0.06), 4200, 3, 0.8)
    click = hp(r.standard_normal(n), 2500) * np.exp(-t / 0.0007)
    return fades(0.55 * body * vel + 0.8 * wires * vel + 0.3 * click * vel, 0.0002, 0.02)


def brush(vel: float = 0.5, r=None, dur: float = 0.22) -> np.ndarray:
    r = r or rng(0)
    n = ns(dur)
    t = np.arange(n) / SR
    return bp(r.standard_normal(n), 900, 9000, 1) * np.exp(-t / 0.045) * (1 - np.exp(-t / 0.003)) * vel * 0.5


def cymbal(vel: float = 0.6, r=None, dur: float = 1.4) -> np.ndarray:
    r = r or rng(0)
    n = ns(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for f in np.exp(r.uniform(np.log(380), np.log(12000), 80)):
        tau = 1.2 * (900 / f) ** 0.45
        y += r.uniform(0.3, 1.0) * np.exp(-t / tau) * np.sin(TAU * f * t + r.uniform(0, TAU)) / np.sqrt(80)
    hiss = hp(r.standard_normal(n), 5200, 2) * np.exp(-t / 0.6) * 0.6
    return fades(((y + hiss) * (1 - np.exp(-t / 0.002))) * vel, 0.0005, 0.15)


def pluck(f: float, vel: float = 0.7, r=None, dur: float = 0.75, bright: float = 0.5) -> np.ndarray:
    r = r or rng(0)
    t = tt(dur)
    K = max(1, int(min(24, 6500 / max(f, 30.0))))
    tau0 = 0.55 * (110 / max(f, 30.0)) ** 0.35
    y = np.zeros_like(t)
    for k in range(1, K + 1):
        ak = abs(np.sin(np.pi * k * 0.17)) / k ** (1.3 - 0.6 * bright)
        tau = tau0 / (1 + 0.45 * (k - 1) * (f / 150) ** 0.4)
        y += ak * np.exp(-t / tau) * np.sin(TAU * k * f * t + r.uniform(0, TAU))
    y += lp(r.standard_normal(len(t)), 700) * np.exp(-t / 0.008) * 0.15
    return fades(y * vel * (1 - np.exp(-t / 0.0015)), 0.0005, 0.05)


def pad(freqs, dur: float, vel: float = 0.45, r=None, att: float = 0.4, rel: float = 0.6, warm: float = 900.0) -> np.ndarray:
    r = r or rng(0)
    n = ns(dur + rel)
    t = np.arange(n) / SR
    env = np.ones(n)
    a = min(n, ns(att))
    env[:a] = ramp(a)
    d = min(n, ns(dur))
    if d < n:
        env[d:] *= ramp(n - d)[::-1]
    out = np.zeros((2, n))
    for f in freqs:
        for dc, pn in [(-6.0, -0.5), (0.0, 0.0), (6.0, 0.5)]:
            cents = dc + 3 * np.sin(TAU * r.uniform(0.15, 0.35) * t + r.uniform(0, TAU))
            ph = phase(f * 2 ** (cents / 1200))
            K = max(1, int(min(20, 3500 / max(f, 30.0))))
            y = np.zeros(n)
            for k in range(1, K + 1):
                y += (1 / k) / (1 + (k * f / warm) ** 2) * np.sin(k * ph + r.uniform(0, TAU))
            th = (pn + 1) * np.pi / 4
            out[0] += y * np.cos(th)
            out[1] += y * np.sin(th)
    return out * env[None, :] * vel / np.sqrt(max(1, len(freqs)) * 3)


# ---------------------------------------------------------------- ambience & SFX
def breeze(dur: float, r, level: float = 0.6, gust: float = 0.15, bright: float = 850.0) -> np.ndarray:
    n = ns(dur)
    out = np.zeros((2, n))
    for ch in range(2):
        x = lp(colored(n, r, 1.3), bright, 1)
        g = 1.0 + gust * smooth_noise(n, r, 0.25)
        out[ch] = x * np.clip(g, 0.2, 2.0) * level
    return out


def bird_chirps(dur: float, r, density: float = 0.5) -> np.ndarray:
    n = ns(dur)
    out = np.zeros(n)
    cnt = max(1, int(dur * density))
    for _ in range(cnt):
        t0 = r.uniform(0.1, max(0.2, dur - 0.3))
        f0 = r.uniform(2400, 4200)
        d = r.uniform(0.06, 0.13)
        tc = tt(d)
        f = f0 * (1 + 0.28 * np.sin(np.pi * tc / d))
        ch = np.sin(phase(f)) * np.sin(np.pi * tc / d) ** 1.4
        i0 = ns(t0)
        m = min(len(ch), n - i0)
        if m > 0:
            out[i0: i0 + m] += ch[:m] * 0.4
    return out


def sfx_event(kind: str, r, dur: float = 0.5) -> np.ndarray:
    """Synthesize a named procedural SFX clip (mono or stereo)."""
    if kind == "whoosh":
        d = min(0.45, dur)
        n = ns(d)
        t = np.arange(n) / SR
        e = np.sin(np.pi * t / d) ** 1.5
        return fades(bp(r.standard_normal(n), 320, 2200, 2) * e * 0.8, 0.01, 0.04)

    if kind == "clock_tick":
        d = 0.12
        t = tt(d)
        y = modal(d, [(1580, 1.0, 0.012), (3100, 0.45, 0.008)], r)
        y += hp(r.standard_normal(len(t)), 2800) * np.exp(-t / 0.001) * 0.5
        return fades(y, 0.0005, 0.02)

    if kind == "typing":
        d = min(1.6, max(0.6, dur))
        n = ns(d)
        y = np.zeros(n)
        t = 0.04
        while t < d - 0.08:
            cl = modal(0.06, [(r.uniform(1400, 2800), 0.7, 0.007), (r.uniform(3500, 5800), 0.5, 0.004)], r)
            cl += hp(r.standard_normal(len(cl)), 2500) * np.exp(-tt(0.06) / 0.0008) * 0.6
            i = ns(t)
            m = min(len(cl), n - i)
            if m > 0:
                y[i: i + m] += cl[:m] * r.uniform(0.6, 1.0)
            t += r.uniform(0.07, 0.14)
        return fades(y, 0.005, 0.04)

    if kind in ("pop", "chime"):
        f0 = 523.25 if kind == "chime" else 440.0
        d = 0.45 if kind == "chime" else 0.18
        t = tt(d)
        if kind == "pop":
            f = f0 * (1 + 0.8 * np.exp(-t / 0.015))
            return fades(np.sin(phase(f)) * np.exp(-t / 0.04), 0.001, 0.02)
        return fades(glock(f0, 0.75, r, d) + glock(f0 * 1.5, 0.45, r, d) * 0.5, 0.001, 0.05)

    if kind in ("thud", "boom"):
        d = 0.75 if kind == "boom" else 0.40
        t = tt(d)
        f = (62.0 if kind == "boom" else 88.0) * (1 + 1.2 * np.exp(-t / 0.025))
        sub = np.sin(phase(f)) * np.exp(-t / (0.22 if kind == "boom" else 0.08))
        nz = lp(r.standard_normal(len(t)), 900 if kind == "boom" else 550, 2) * np.exp(-t / 0.14) * 0.7
        return fades(sub + nz, 0.001, 0.06)

    if kind in ("alarm", "alert"):
        d = 0.65
        t = tt(d)
        ring = np.sin(TAU * 2200 * t) + 0.5 * np.sin(TAU * 3310 * t)
        gate = np.where(np.sin(TAU * 18 * t) > 0, 1.0, 0.2)
        return fades(ring * gate * np.exp(-t / 0.45) * 0.5, 0.002, 0.05)

    if kind in ("zap", "sparkle"):
        d = 0.45
        t = tt(d)
        f = np.linspace(1800, 420, len(t)) if kind == "zap" else np.linspace(660, 2200, len(t))
        return fades(np.sin(phase(f)) * np.exp(-t / 0.18) * 0.6, 0.002, 0.04)

    if kind in ("scratch", "error_bong"):
        d = 0.55
        t = tt(d)
        if kind == "scratch":
            f = 460 * (1 - 0.65 * (t / d) ** 1.3) + 120 * np.sin(TAU * 36 * t)
            return fades(bp(np.sin(phase(f)) + 0.3 * r.standard_normal(len(t)), 250, 3800, 2) * np.exp(-t / 0.25), 0.002, 0.04)
        return fades(brass(m2f(41), d, 0.8, r, "stab") + brass(m2f(42), d, 0.65, r, "stab") * 0.8, 0.002, 0.06)

    if kind == "blink":
        d = 0.14
        t = tt(d)
        return fades(np.sin(phase(920 * (1 + 0.4 * np.exp(-t / 0.01)))) * np.exp(-t / 0.025), 0.001, 0.02)

    # Generic soft whoosh fallback
    n = ns(0.28)
    t = np.arange(n) / SR
    return fades(bp(r.standard_normal(n), 400, 2000, 2) * np.sin(np.pi * t / 0.28) * 0.5, 0.01, 0.04)
