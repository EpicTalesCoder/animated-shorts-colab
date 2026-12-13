# UACampShort — Soundtrack Cue Sheet

- File: `audio/mix.wav` (48 kHz, stereo, 24-bit, 1,345,600 samples = 28.033 s / 841 frames @ 30 fps)
- Integrated: **-15.01 LUFS**, True Peak: **-1.20 dBTP**, LRA: 1.6 LU, Master Gain: +0.95 dB
- Silence check (`silencedetect n=-45dB d=0.3`): **none**

## ffmpeg ebur128
```
Summary:
  Integrated loudness:
    I:         -15.0 LUFS
    Threshold: -25.2 LUFS
  Loudness range:
    LRA:         1.6 LU
    Threshold: -35.2 LUFS
    LRA low:   -16.0 LUFS
    LRA high:  -14.4 LUFS
  True peak:
    Peak:       -1.2 dBFS
```

## Music Cues
| time s | cue |
|---|---|
| 0.00 | hook: comedy/golden pattern (22 beats) |
| 5.37 | action_scale: comedy/day pattern (29 beats) |
| 12.40 | action_chaos: comedy/day pattern (21 beats) |
| 17.57 | snap_deadpan: dropout + comedic plunk |
| 23.10 | twist: comedy/golden pattern (20 beats) |

## SFX Events
| time s | cue | kind | applied LU |
|---|---|---|---|
| 0.000 | amb_bed | bed | -28.5 |
| 0.000 | alarm | event | -10.0 |
| 0.700 | typing | event | -10.0 |
| 5.367 | whoosh | event | -15.0 |
| 6.067 | chime | event | -10.0 |
| 6.517 | boom | event | -10.0 |
| 6.967 | alarm | event | -10.0 |
| 12.400 | whoosh | event | -15.0 |
| 13.100 | thud | event | -10.0 |
| 13.550 | zap | event | -10.0 |
| 17.567 | whoosh | event | -15.0 |
| 18.267 | scratch | event | -10.0 |
| 18.717 | error_bong | event | -10.0 |
| 23.100 | whoosh | event | -15.0 |
| 23.800 | clock_tick | event | -15.0 |
| 24.250 | blink | event | -15.0 |
