# "Chê Mấy Đứa Ngủ Muộn" (`LateSleepShort`) — Script & Shot Plan

- **Format:** Vertical 1080x1920 (2K export 1440x2560), 30 fps, **21.000 s (630 frames)**, 75 Vietnamese words (~3.57 words/s), brisk deadpan comedic Vietnamese narration (`vi-VN-NamMinhNeural`, `+7%`), 2D bean-head cartoon cards (`NOINK` layer, plum ink `#241726`) inside painted 3D toon sets (`golden` night/twilight & `day` morning/classroom lighting presets).
- **Audio deliverables:**
  - Voice: `voice/voice.wav` (48 kHz mono 24-bit, `21.000 s`), `voice/words.json` (75 words, 0 overlaps, verified `edge-tts` `WordBoundary` timestamps), `voice/segments.json`.
  - Final mix (Phase 2): `audio/mix.wav` (48 kHz stereo 24-bit, exact frame-locked length matching `shots.json` `TOTAL`, `-15.0 LUFS`, `<= -1.2 dBTP`, `SILENCES: none`).
- **Visual rules:** **ZERO text captions, subtitles, or readable labels in video.** Use pure visual cues only: analog alarm clock faces (`2:00` vs `7:00`), glowing unlit monitor (`monitorTex`), stacked coffee mugs, vibrating twin-bell alarm clocks + `fxRingBell` + `fxSnoozeArm`, dizzy `fxStars` + `fxBug` critters, floating `fxZzz` cards, and expressive 2D bean-head reactions landing 0–3 frames before trigger words.

---

## Narration (`[VO]`) — 75 Words (`21.000 s` / `630 f`)

**[Beat 1 — Hook (2 AM Night Owl): `0.175s -> 4.681s` | `f0 -> f147`]**
[VO] Đứa nào cũng thề mười một giờ ngủ. Kết quả hai giờ sáng vẫn ôm máy lướt.

**[Beat 2 — Action (Morning Alarm Chaos): `4.921s -> 8.344s` | `f147 -> f257`]**
[VO] Bốn giờ mới chợp mắt, sáng chuông réo như cháy nhà vẫn cố đập tắt.

**[Beat 3 — Action (Class Zombie): `8.584s -> 12.042s` | `f257 -> f368`]**
[VO] Lết tới lớp mặt đơ mất hồn, đầu óc quay cuồng như dính đàn bọ.

**[Beat 4 — Deadpan Snap (Asleep at Podium): `12.302s -> 16.621s` | `f368 -> f507`]**
[VO] May mà vẫn kịp điểm danh... Xui là ngủ gật thẳng mặt thầy trên bục!

**[Beat 5 — Callback Twist (2 AM Again): `16.921s -> 20.574s` | `f507 -> f630`]**
[VO] Thề tối nay ngủ sớm á? Tối nay lại hai giờ sáng tiếp!

---

## Key Word Cue Timestamps (from `voice/words.json`, 30 fps)

| Word / Phrase | Start (s) | End (s) | Frame (`start * 30`) | Visual / Audio Cue |
| :--- | :---: | :---: | :---: | :--- |
| `Đứa nào cũng thề mười một giờ ngủ` | 0.175 | 1.962 | `f5 -> f59` | Dim twilight/night bedroom & dev desk (`golden`), clock at `2:00`, `NAM_PAJAMA` (`focused`/`smug`) |
| `Kết quả hai giờ sáng` | 2.742 | 3.887 | `f82 -> f117` | Camera creeps in on `NAM_PAJAMA` wide awake at glowing monitor + stacked coffee mugs (`f82` beat) |
| `vẫn ôm máy lướt` | 3.887 | 4.681 | `f117 -> f140` | Typing/scrolling finger motion (`["type", phase]`), monitor glow pulsing |
| `Bốn giờ mới chợp mắt` | 4.921 | 6.019 | `f148 -> f181` | Cut to morning bed (`golden` -> `day`), `NAM_PAJAMA` (`sleepy`) buried under puffy blanket |
| `sáng chuông réo như cháy nhà` | 6.218 | 7.561 | `f187 -> f227` | Stacked twin-bell alarm clocks (`7:00`) vibrate violently with `fxRingBell` comic arcs |
| `vẫn cố đập tắt` | 7.561 | 8.344 | `f227 -> f250` | `fxSnoozeArm` stretches & slams clock at `"đập"` (`f239`), 7-frame flip `KICK` (`f236..f243`) |
| `Lết tới lớp mặt đơ mất hồn` | 8.584 | 10.196 | `f258 -> f306` | Campus plaza / benches (`day`), `NAM` (`dazed` spiral eyes) staggering; `TEAMMATE` (`shock`/`confused`) reacts |
| `đầu óc quay cuồng như dính đàn bọ` | 10.348 | 12.042 | `f310 -> f361` | `fxStars` spinning & `fxBug` critters circling Nam's head on `"quay cuồng"` (`f322`) and `"đàn bọ"` (`f346`) |
| `May mà vẫn kịp điểm danh` | 12.302 | 13.856 | `f369 -> f416` | Demo podium / front bench (`day`), `NAM` (`nervous_smile`/`relief`) slumped upright in front row |
| `Xui là ngủ gật thẳng mặt thầy trên bục` | 14.635 | 16.621 | `f439 -> f499` | Deadpan music dropout! `NAM` drops into `sleepy` + floating `fxZzz` right in front of `LECTURER` (`stern` -> `deadpan` stare at `f439`) |
| `Thề tối nay ngủ sớm á?` | 16.921 | 18.264 | `f508 -> f548` | Hard cut back to dim night desk (`golden`), clock at `2:00`, `NAM_PAJAMA` (`nervous_smile` -> `smug`) |
| `Tối nay lại hai giờ sáng tiếp!` | 19.044 | 20.574 | `f571 -> f617` | 3 stacked coffee mugs + glowing screen + slow 4f comic blink & final sting (`f571 -> f630`) |

---

## Cast & 3D Sets

### 2D Bean-Head Cast (`NOINK` layer, plum ink `#241726`)
- **`NAM_PAJAMA`** (Shots 1, 2, 5): Striped blue-cream pajamas (`#6593c4`), messy dark hair. Expressions: `focused`, `smug`, `sleepy`, `pained`, `nervous_smile`.
- **`NAM`** (Shots 3, 4): Blue hoodie (`#3f6fa3`), round glasses. Expressions: `dazed` (spiral eyes), `nervous_smile` / `relief`, `sleepy` (passed out in front row).
- **`TEAMMATE`** (`teammate(0)` / `teammate(1)`, Shot 3): Campus classmate watching Nam stagger past (`shock` / `confused`).
- **`LECTURER`** (Shot 4): Navy blazer, red tie, glasses, grey hair/moustache (`stern` -> `deadpan` stare at sleeping Nam).
- **2D Effect Cards (`NOINK`):** `fxRingBell` (Shot 2 vibrating alarm arcs), `fxSnoozeArm` (Shot 2 stretchy slap arm), `fxStars` & `fxBug` (Shot 3 dizzy orbit around Nam), `fxZzz` (Shot 4 sleeping cards above Nam), `fxSweat` (Shot 4/5).

### 3D Props & Sets (Reused from `se_intro` & `oversleep`)
- **Night Bedroom & Dev Desk (Shots 1 & 5):** `woodDeskHD()`, unlit glowing `monitorTex`, keyboard, 2–3 stacked coffee mugs, stool, analog wall/desk clock set to `2:00` (`setClockTime`), dim `golden`/twilight ambience.
- **Morning Bed & Alarm Stack (Shot 2):** Wooden bed frame, pillow, puffy `blanketQuiltHD()`, nightstand with stacked twin-bell alarm clocks set to `7:00`, squashing snooze plunger, window transitioning `golden` -> `day`.
- **Campus Plaza & Benches (Shot 3):** Daytime campus walkway (`day`), benches (`bench`), trees/bushes (`VEG`).
- **Demo Podium & Front Bench (Shot 4):** Wood/iron podium (`(10, D0, -35)`), laptop, front spectator bench so `NAM` is clearly visible without chest/face railing occlusion, `LECTURER` standing at podium.

---

## Shot Plan (5 Shots, `21.000 s` / `630 frames @ 30 fps`)

| Shot | Tag | Time / Frames | Light | Setting & 3D Props | Cast & Expressions | Camera Motion & DOF | Audio / SFX Cues |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `hook` | `0.000 -> 4.900 s` (`f0 -> f147`) | `golden` (dim night/twilight) | Bedroom dev desk, glowing monitor, stacked coffee mugs, clock at `2:00` | `NAM_PAJAMA` (`focused` -> `smug`, `["type", phase]`) | MS creeping push-in (`pushK`), slight tilt toward monitor glow | Comedy beat (`126 BPM`), `typing`, `clock_tick` |
| **2** | `action_alarm` | `4.900 -> 8.567 s` (`f147 -> f257`) | `golden` -> `day` | Bed + puffy blanket, nightstand with stacked vibrating alarm clocks at `7:00` | `NAM_PAJAMA` (`sleepy` -> `pained`) + `fxRingBell` + `fxSnoozeArm` | Smootherstep glide to clock + bed; 7f flip `KICK` at `f237` (snooze slap) | `whoosh`, frantic `alarm`, slap `thud` |
| **3** | `action_zombie` | `8.567 -> 12.267 s` (`f257 -> f368`) | `day` | Campus plaza walkway & benches | `NAM` (`dazed` spiral eyes) + `fxStars` + `fxBug`; `TEAMMATE` (`shock`/`confused`) | MS tracking/glide across plaza; 7f `KICK` on `"quay cuồng"` (`f320`) | `whoosh`, `zap` dizzy sting |
| **4** | `snap_deadpan` | `12.267 -> 16.900 s` (`f368 -> f507`) | `day` | Classroom podium & front bench (clear sightline, zero rail occlusion) | `NAM` (`nervous_smile` -> `sleepy` + `fxZzz`); `LECTURER` (`stern` -> `deadpan`) | Smootherstep cut to 2-shot podium + front row; deadpan hold on `"Xui"` (`f439`) | Music **dropout**, `whoosh`, `scratch`, `error_bong` |
| **5** | `twist` | `16.900 -> 21.000 s` (`f507 -> f630`) | `golden` (dim night/twilight) | Callback hard cut to 2:00 AM dev desk, 3 stacked coffee mugs, glowing monitor | `NAM_PAJAMA` (`nervous_smile` -> `smug`), final 4f blink | Hard cut to MS + steady `pushK` creep (`f507 -> f630`) | Music returns, `whoosh`, `clock_tick`, final `blink` |
