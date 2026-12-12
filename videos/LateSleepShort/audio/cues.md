# LateSleepShort — Soundtrack Cue Sheet

- File: `audio/mix.wav` (48 kHz, stereo, 24-bit, 1,008,000 samples = 21.000 s / 630 frames @ 30 fps)
- Integrated: **-15.00 LUFS**, True Peak: **-1.83 dBTP**, LRA: 2.4 LU, Master Gain: -0.26 dB
- Silence check (`silencedetect n=-45dB d=0.3`): **none**

## ffmpeg ebur128
```
Summary:
  Integrated loudness:
    I:         -15.0 LUFS
    Threshold: -25.3 LUFS
  Loudness range:
    LRA:         2.4 LU
    Threshold: -35.3 LUFS
    LRA low:   -16.6 LUFS
    LRA high:  -14.2 LUFS
  True peak:
    Peak:       -1.8 dBFS
```

## Music Cues
| time s | cue |
|---|---|
| 0.00 | hook: comedy/golden pattern (20 beats) |
| 4.90 | action_alarm: comedy/day pattern (15 beats) |
| 8.57 | action_zombie: comedy/day pattern (15 beats) |
| 12.27 | snap_deadpan: dropout + comedic plunk |
| 16.90 | twist: comedy/golden pattern (17 beats) |

## SFX Events
| time s | cue | kind | applied LU |
|---|---|---|---|
| 0.000 | amb_bed | bed | -28.5 |
| 0.000 | typing | event | -10.0 |
| 0.700 | clock_tick | event | -15.0 |
| 4.900 | whoosh | event | -15.0 |
| 5.600 | alarm | event | -10.0 |
| 6.050 | thud | event | -10.0 |
| 8.567 | whoosh | event | -15.0 |
| 9.267 | zap | event | -10.0 |
| 12.267 | whoosh | event | -15.0 |
| 12.967 | scratch | event | -10.0 |
| 13.417 | error_bong | event | -10.0 |
| 16.900 | whoosh | event | -15.0 |
| 17.600 | clock_tick | event | -15.0 |
| 18.050 | blink | event | -15.0 |
