# "Ngủ Quá Nhiều" (`OversleepShort`) — Script & Shot Plan

- **Format:** Vertical 1080x1920 (2K export 1440x2560), 30 fps, **13.05 s (~391 frames)**, 45 Vietnamese words (~3.45 words/s), steady-deadpan comedic Vietnamese narration (`vi-VN-NamMinhNeural`, `+12%`), 2D bean-head cartoon cards in a painted 3D toon bedroom/street (`NOINK` character layer, ink outlines on 3D geometry, `golden` morning & `day` noon lighting presets).
- **Audio deliverables:**
  - Voice: `voice/voice.wav` (48 kHz mono 24-bit, `13.049 s`), `voice/words.json` (45 words, verified `edge-tts` `WordBoundary` timestamps).
  - Final mix (Phase 2): `audio/mix.wav` (48 kHz stereo, exact frame-locked length matching `out/shots.json`, -15 LUFS, zero silence flags).
- **Visual rules:** **ZERO text captions, subtitles, or readable labels in video.** Use pure visual cues only: floating `Zzz` cards, unlit analog clock face with spinning hands, stacked ringing alarm bells, sun arcing from warm golden morning to scorching bright noon, and a pictorial Sunday calendar icon (6 grey squares + 1 highlighted red square with a sun dot — no letters or numbers). Visual reactions land 0–3 frames before their trigger word.

---

## Narration (`[VO]`) — 45 Words (`13.049 s`)

**[Beat 1 — Hook / Setting (Morning 6:30): `0.185s -> 3.232s` | `f6 -> f97`]**
[VO] Sáu giờ rưỡi sáng, Nam lẩm bẩm ngủ thêm năm phút nữa thôi.

**[Beat 2 — Action (Snooze + Sun Timelapse + Alarm Stack): `3.452s -> 6.800s` | `f104 -> f204`]**
[VO] Đập tắt báo thức, mặt trời vút qua trưa, chuông réo loạn xạ.

**[Beat 3 — Snap (Panic Wake-Up): `7.040s -> 9.362s` | `f211 -> f281`]**
[VO] Giật mình bật dậy: Chết, muộn làm rồi!

**[Beat 4 — Punchline (Deadpan Twist): `9.562s -> 12.614s` | `f287 -> f378`]**
[VO] May mà vẫn kịp giờ...
[VO] Xui là hôm nay Chủ nhật!

---

## Key Word Cue Timestamps (from `voice/words.json`, 30 fps)

| Word / Phrase | Start (s) | End (s) | Frame (`start * 30`) | Visual / Audio Cue |
| :--- | :---: | :---: | :---: | :--- |
| `Sáu giờ rưỡi sáng` | 0.185 | 1.111 | `f6` | Cozy bedroom (`golden` morning), analog clock at 6:30, `Zzz` cards drifting, soft snores |
| `ngủ thêm năm phút nữa thôi` | 1.926 | 3.232 | `f58` | Nam snuggles deeper under puffy blanket (`happy`/`sleepy` closed eyes) |
| `Đập tắt báo thức` | 3.452 | 4.300 | `f104` | Snooze slap lands (`f101–103`), 7-frame flip `KICK`, ringing alarm squashes |
| `mặt trời vút qua trưa` | 4.490 | 5.651 | `f135` | Timelapse: sun rockets across window sky (`golden` -> bright `day` noon), clock hands spin |
| `chuông réo loạn xạ` | 5.807 | 6.800 | `f174` | 3–4 stacked alarm bells bounce & ring violently on nightstand |
| `Giật mình bật dậy` | 7.040 | 7.978 | `f211` | Hard cut / snap: eyes snap wide open (`shocked`), blankets fly off |
| `Chết, muộn làm rồi!` | 8.167 | 9.362 | `f245` | `jawdrop` panic jump out of bed, 7-frame flip `KICK`, grabbing work bag |
| `May mà vẫn kịp giờ` | 9.562 | 10.856 | `f287` | Nam dashes to front door/window (`sweat`/`proud` relief) |
| `Xui là hôm nay Chủ nhật` | 11.196 | 12.614 | `f336` | Deadpan freeze (`deadpan`): pictorial Sunday calendar icon + empty quiet street; blink & comic sting (`12.6–13.05s`) |

---

## Cast & 3D Sets

### 2D Bean-Head Cast (`NOINK` layer, plum ink `#241726`)
- **`nam`** (Protagonist): Messy hair, cozy pajamas (striped/pastel shirt), carrying work backpack/briefcase in Beat 4. Expressions: `sleepy` (closed happy arc eyes + open mouth snore), `smug`/`cozy`, `shocked` (wide eyes), `jawdrop` (full panic scream), `nervous_smile` / `relieved` (at door), `deadpan` (flat eyelids + tiny dot mouth at twist).
- **2D Effect Cards (`NOINK`):** Floating `Zzz` cloud/letter icon cards (stylized sleepy graphic), radial impact/snooze starburst on alarm slap, exclamation `!` spark card on wake-up snap, comic sweat drops.

### 3D Bedroom & Street Props
- **Cozy Bedroom:** Painted wooden bed frame with puffy curved blanket & pillow, nightstand holding chunky unlit-face analog alarm clock (hands rotate from 6:30 to 14:00) + stacked twin-bell alarm clocks in Shot 2, framed wall calendar icon (unlit 7-square grid, 7th square red + sun dot — zero text), bedroom door & coat hook with work bag.
- **Open Window & Painted Town Outside:** Clear sight-line through bedroom window to colorful toon houses, trees, and animated sun disc arcing smoothly from low warm horizon (`golden`) up to bright high noon (`day`).
- **Front Doorway / Quiet Sunday Street:** Porch step & painted neighborhood sidewalk outside the open door — completely empty and peaceful in bright noon `day` light.

---

## Shot Plan (5 Shots, ~13.05 s / ~391 frames @ 30 fps)

| Shot | Beat | Approx Time / Frames | Light | Setting & 3D Props | Characters & Expressions | Camera Framing, Motion & DOF | Key SFX Moments |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Hook / Setting** (6:30 AM) | `0.00 -> 3.33 s` (`f0 -> f100`) | `golden` | Cozy bedroom bathed in warm low-angle morning light through window; nightstand analog clock reads 6:30; `Zzz` cards float up. | `nam` tucked under puffy blanket (`sleepy` snore -> `cozy` smile). | MS creeping push-in (`0.25%/f`) toward bed & pillow, `roll` +3.5°, **DOF 12 px** on Nam; FG: bedpost corner (>2.2 m). | Warm morning bird chirp, rhythmic gentle comical snores, soft 6:30 clock tick. |
| **2** | **Action** (Snooze & Timelapse) | `3.33 -> 6.97 s` (`f100 -> f209`) | `golden` -> `day` | Nightstand alarm rings -> Nam's hand slaps snooze -> window sun rockets from low golden to high bright noon -> clock hands spin wildly -> 3–4 alarm clocks stack & bounce violently. | `nam` arm slaps clock (`sleepy`), then buried under blanket twitching as alarms pile up. | Smootherstep glide (`18 f`) framing nightstand clock + open window; 7-frame flip `KICK` at `f102` (snooze slap); steady creep (`0.35%/f`), **DOF 8 px** on clock. | Sharp alarm ring -> comedic snooze slap *WHACK*, rapid clock-tick whoosh + ascending slide whistle for sun rocket, frantic overlapping alarm bells! |
| **3** | **Snap** (Panic Jump) | `6.97 -> 9.47 s` (`f209 -> f284`) | `day` | Bright scorching noon floods room; blanket pops upward; Nam leaps straight off bed toward door grabbing work bag. | `nam` eyes snap open (`shocked`) -> airborne `jawdrop` panic (`! ` spark card). | Hard cut to low-angle MS; 7-frame flip `KICK` on `"Chết"` (`f244`), fast punch push-in (`0.55%/f`), `roll` -4.5°, **DOF 10 px** on Nam. | Sharp spring-boing + gasp, panicked scrambled footsteps, bag grab zip. |
| **4** | **Punchline A** (Doorway Relief) | `9.47 -> 11.07 s` (`f284 -> f332`) | `day` | Bedroom front door swings open onto bright porch; Nam skids to a stop holding bag, breathing hard. | `nam` (`nervous_smile` / `relieved` sweat drops) looking out door. | Smootherstep glide (`16 f`) from inside doorway to MS on Nam at threshold, creeping push-in (`0.25%/f`), `roll` 0°, **DOF 10 px** on Nam's eyes. | Door fling + comic tire-screech skid-stop, pant/sigh of relief. |
| **5** | **Punchline B** (Sunday Twist) | `11.07 -> 13.05 s` (`f332 -> f391`) | `day` | Pull-back / angle reveals wall calendar icon beside door (6 grey weekday boxes + glowing red 7th box with sun icon) + completely empty sunny street outside. | `nam` drops bag, shifts instantly to `deadpan` stare + slow 4f blink on trailing beat. | Smootherstep pull-back (`18 f`) to reveal Nam + calendar icon + empty street, subtle creep (`0.20%/f`), **DOF 0** (all sharp for comedic payoff). | Comic record-scratch / deadpan bassoon-plucked *wah-wah* sting, single cricket/breeze ambience on final blink. |
