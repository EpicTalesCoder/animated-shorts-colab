# "Cây Cầu Phần Mềm" — Giới thiệu môn Công nghệ Phần mềm

- **Format:** Vertical 1080x1920 (2K export 1440x2560), 30 fps, ~57–64 s (~3.4–3.8 words/s), steady deadpan-warm Vietnamese narration, 2D bean-head cartoon cards in a painted 3D toon world (`NOINK` character layer, ink outlines on 3D geometry, `day` & `golden` presets).
- **Target audience:** University IT / CS students entering the **Công nghệ Phần mềm** (Software Engineering) course.
- **Word count (`[VO]` spoken lines):** 223 words (~61.9 s at 3.6 words/s).
- **Rules:** No captions or text overlays in video. Narration never describes what the viewer literally already sees on screen. Visual reactions land 0–3 frames before their trigger word.

## Facts & Sources
- **Hook fact (Ariane 5 Flight 501, 4 June 1996):** The inaugural launch of ESA's Ariane 5 rocket self-destructed 37 seconds after liftoff (loss ~\$370M / €370M) due to an unhandled 64-bit floating-point to 16-bit signed integer overflow in reused Ariane 4 inertial reference software (`SRI`) carrying out a computation not needed for Ariane 5. *(Source: Ariane 5 Flight 501 Inquiry Board Report, ESA, 1996)*
- **Core course concepts woven in:** Requirements engineering (*hỏi kỹ yêu cầu*), Software Architecture & Design (*thiết kế kiến trúc*), Collaborative Coding & Version Control (*phối hợp nhóm qua Git*), Verification / QA (*kiểm thử cẩn thận*), Deployment & Operations (*vận hành*, scalability & maintainability).

---

## Narration (`[VO]`)

> **Note for `@voice-audio`:** Spoken lines below contain zero markdown clutter or stage cues. Keep steady, brisk conversational pacing (~3.5–3.7 words/s, minimal pauses >0.25 s, slight beat pause only between Hook/Flash and the Deadpan pair).

**[Hook]**
[VO] Một dòng code bỏ quên từng làm nổ tung quả tên lửa gần bốn trăm triệu đô chỉ sau ba mươi bảy giây.

**[Setting]**
[VO] Nhiều sinh viên cứ nghĩ làm phần mềm chỉ là ngồi gõ phím một mình. Nam cũng tin thế khi làm sản phẩm đầu tay.

**[Action — Beat 1: Feature creep]**
[VO] Lúc đầu chạy mượt lắm. Nhưng rồi yêu cầu mới dồn tới: giỏ hàng, thanh toán, trò chuyện.

**[Action — Beat 2: Uncoordinated team]**
[VO] Nam kéo thêm ba bạn viết chung, mỗi người một kiểu mà chẳng theo bản vẽ hay Git nào.

**[Action — Beat 3: Cascading bugs]**
[VO] Sửa một nút bấm lại hỏng cả trang chủ, còn lỗi thì sinh sôi chóng mặt.

**[Snap]**
[VO] Đúng ngày báo cáo, Nam vừa bấm chạy thử thì hệ thống lập tức sụp đổ.

**[Deadpan Double Line]**
[VO] May mà lỗi đó chỉ hiện trên máy tính cá nhân.
[VO] Xui là nó đang nối thẳng lên máy chiếu giữa lớp.

**[Explanation — Bridge Analogy & 5 SE Pillars]**
[VO] Thật ra, Công nghệ Phần mềm giống như xây một cây cầu lớn.
[VO] Ngoài viết code, bạn cần hỏi kỹ yêu cầu, thiết kế kiến trúc, phối hợp nhóm qua Git, kiểm thử cẩn thận rồi mới vận hành.

**[Consequence]**
[VO] Môn học này giúp bạn xây hệ thống chịu tải hàng nghìn người dùng, thay vì thức trắng hai giờ sáng vá lỗi.

**[Callback Twist]**
[VO] Và đồ án của bạn sẽ chạy êm ru, chứ không nổ tung như quả tên lửa kia trước mặt thầy giáo.

---

## Cast & Key 3D Sets

### 2D Bean-Head Cast (`NOINK` layer, plum ink `#241726`)
1. **`nam`** (Protagonist): Student in hoodie + round glasses. Expressions: `smug`, `proud`, `sweat`, `shocked`, `jawdrop`, `nervous_smile`, `curious`, `happy`.
2. **`teammate1`, `teammate2`, `teammate3`**: Three classmates in distinct muted shirt/cap colors (`teal`, `ochre`, `terracotta`). Expressions: `casual`, `confused`, `panicked`, `dizzy`, `focused`.
3. **`lecturer`** (Architect / Professor): Senior figure in navy blazer, glasses, holding clipboard/blueprint roll. Expressions: `stern`, `jawdrop`, `deadpan`, `calm`, `smile` (thumbs-up in Shot 13).
4. **`qa_tester`**: Classmate with oversized magnifying glass prop. Expressions: `focused`, `alert`.
5. **`engineer`** (Hook shot): Tiny hard-hat technician near launchpad. Expressions: `panicked`.
6. **`spectators`**: 6–8 seated student silhouettes/cards in foreground rows during Demo Day (Shot 9).
7. **`bugs`** (Effect/Critter cards): Cartoon purple-red beetle critters with `!` antenna sparks.

### 3D Sets & Landmarks (`day` & `golden`)
- **Zone A — Launchpad Corner** (Hook, far edge of world): Concrete pad, small gantry frame, red-white cartoon rocket prop, warning beacon. Isolated so it never enters plaza camera lines.
- **Zone B — Campus Plaza & Software Bridge/Tower** (Centerpiece): Painted university campus buildings (muted cream/brick/ochre/terracotta, 7–9.8 m) bordering a river/canal chasm spanned by the central **Software Bridge / Code Tower** (interlocking modular blocks, gears, server racks, icon blocks with unlit faces).
- **Zone C — Demo Podium & Giant Projector Screen** (Plaza front): Wooden podium with giant red "RUN" button, laptop/monitor prop, thick cable snaking to a tall unlit-face projector screen behind the stage.

---

## Shot Plan (13 Shots, ~60.5 s @ 30 fps)

| Shot | Beat | Approx Dur | Light | Setting & 3D Props | Characters & Expressions | Camera Framing, Motion & DOF | Key SFX Moments |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Hook** | ~6.0 s | `day` | Zone A launchpad: cartoon rocket on gantry, tiny dangling red wire/block; 2D starburst + smoke cards on blast; **4-frame white `FLASH_AT` at shot end**. | `engineer` (hard hat) waving arms at pad base (`panicked`). | Low-angle MS creeping push-in (`0.35%/f`), `roll` +4.0°, 7-frame flip `KICK` on "nổ tung"; **DOF 12 px** on rocket; FG: gantry bollard (>2.2 m from lens). | Rocket rumble, countdown beep, comic boom + debris pop, transition flash whoosh. |
| **2** | **Setting 1** (Solo myth) | ~3.8 s | `day` | Zone B campus plaza beside river; warm wooden dev desk with monitor, coffee mug, tidy 3-block starter pedestal. | `nam` typing happily (`smug`) at desk, crisp blink cycle. | Hard cut after flash to MS; slow push-in (`0.25%/f`), `roll` 0°; **DOF 10 px** on Nam's eyes; FG: campus tree branch edge (>2.5 m). | Fast cheerful mechanical keyboard clacks, soft campus birds/ambience. |
| **3** | **Setting 2** (First project) | ~2.8 s | `day` | Behind desk: neat starter **Software Bridge** base rises cleanly (3 tidy blocks + 1 smooth spinning gear). | `nam` leans back grinning (`proud`), hands off keyboard. | Smootherstep glide in (`22 f`) to CU/MS on Nam + starter tower, punch push-in (`0.45%/f`); **DOF 12 px** on Nam. | Bright chime/pop as starter blocks lock in cleanly. |
| **4** | **Action 1** (Feature creep) | ~5.0 s | `day` | **Software Bridge** grows upward fast as 3 oversized feature crates (unlit cart, coin, chat icons) drop crookedly onto the tiny base. | `nam` shifts from `proud` to `sweat` / `shocked` dodging falling crates. | Smootherstep pull-back + tilt-up (`26 f`), `roll` +4.2°, micro `KICK` on each crate drop ("giỏ hàng", "thanh toán", "trò chuyện"); **DOF 7 px**. FG: stacked sticky-note cube on desk edge (>2 m). | Three heavy comic thuds/boings on each feature crate drop, wood creak. |
| **5** | **Action 2** (Teammates, no Git) | ~5.3 s | `day` | Bridge spans chasm with tangled colored cables, crooked beams jutting out; blank ripped whiteboard tipped over nearby. | `teammate1..3` rush in from both sides shoving mismatched blocks out of sync; `nam` (`panicked`) waves arms. | Smootherstep wide-MS tracking glide (`24 f`) across team + crooked tower, continuous creep (`0.2%/f`), **DOF 0** (all 4 readable). | Chaotic footsteps, clashing block clunks, discordant horn/squeak. |
| **6** | **Action 3** (Bugs multiply) | ~4.5 s | `day` | Tower sways side-to-side; gears jam with 2D spark cards; warning beacons flash amber/red on unlit block faces. | `nam` hits side block with wrench -> opposite panel bursts open releasing 6–8 `bugs` critters swarming `teammate1..3` (`dizzy`, `shocked`). | MS with 7-frame flip `KICK` on "hỏng", push-in (`0.45%/f`), `roll` -4.5°; **DOF 10 px** on Nam + bugs. FG: orange hazard cone at corner (>2.2 m). | Wrench clang, glass/spring snap, rapid comical bug buzz/pop multiplication. |
| **7** | **Snap** (Demo collapse) | ~4.2 s | `day` | Zone C demo podium with big red button in front of swaying **Software Bridge**. On "chạy thử", center key-block snaps, 2D dust puffs burst, bridge collapses into blocks. | `nam` (`sweat` -> `jawdrop`) slams button; `lecturer` (`stern` -> `jawdrop`) watches beside podium. | Hard cut to low-angle MS framing podium + full tower; massive 7-frame `KICK` on "sụp đổ", `roll` +4.6°; **DOF 7 px**. | Button click, ominous silence 0.15 s, dramatic timber/block crash & rumble! |
| **8** | **Deadpan 1** ("May mà...") | ~2.8 s | `day` | Tight on smoking little laptop/monitor on podium amid scattered fallen blocks. | `nam` (`nervous_smile`, rapid blinks) hugs/shields monitor. | Hard cut to tight CU on Nam + laptop, slow creep (`0.2%/f`), `roll` 0°; **DOF 14 px** on Nam's eyes. | Tiny pathetic fizzle / single cricket chirp / smoke hiss. |
| **9** | **Deadpan 2** ("Xui là...") | ~3.1 s | `day` | Pull-back reveals thick cable from laptop to a giant unlit red-error projector screen towering behind stage. | `lecturer` (`deadpan` frown) stares at screen; `spectators` row in foreground motionless. | Smootherstep pull-back (`20 f`), `roll` -4.0°; **DOF 0** (sharp reveal of giant screen + audience). FG: top of seated student heads at bottom edge (camera ~2.5 m high, clear of torsos). | Loud projector buzz + harsh Windows-style error bong! |
| **10** | **Explanation 1** (Bridge analogy) | ~4.0 s | `golden` | **8-frame `XFADE`**. Golden sunset over river: grand, symmetrical **Blueprint Software Bridge** on solid stone piers, peach sky & violet-blue shadows. | `lecturer` (`calm`, holding blueprint roll) gestures toward bridge; `nam` (`curious`) listens. | Wide hero establishing shot, sweeping glide (`32 f`), creeping push-in (`0.2%/f`), **DOF 0**; FG: stone bridge bollard (>2.5 m). | Warm harmonic chord swell (music shift from chaotic march to inspiring brass/marimba). |
| **11** | **Explanation 2** (5 SE pillars) | ~7.5 s | `golden` | Along golden Blueprint Bridge, 5 clean stations light up in order: (1) requirement icon board, (2) blueprint wireframe arch, (3) color-coded Git branch blocks, (4) QA scanner zapping a bug, (5) steady server gears + green check. | `nam` & `teammate1..3` cooperate calmly; `qa_tester` scans block with magnifying glass (`focused`). | Smooth tracking glide (`36 f`) along deck + continuous push-in (`0.25%/f`), **DOF 5 px** (golden sway). | 5 rhythmic ascending chimes / soft mechanical clicks synced to each pillar beat. |
| **12** | **Consequence** (Scale & sleep) | ~6.2 s | `day` | **8-frame `XFADE`** back to bright `day`. Completed **Software Bridge** carries smooth stream of clean user/packet avatars across plaza; calm campus background. | `nam` & `teammate1..3` stand relaxed (`happy`, `proud`) on elevated plaza balcony/bank. | Elevated MS-to-Wide glide (`28 f`, lens ~2.5 m high so balcony rails cross legs, never chests), creep (`0.2%/f`), **DOF 7 px**. | Uplifting steady upbeat beat, gentle data-hum / happy crowd bustle. |
| **13** | **Callback Twist** (Smooth rocket!) | ~5.5 s | `day` | Demo podium beside gleaming **Software Bridge**. `nam` presses green/clean button; sleek mini rocket trophy launches smoothly straight up with 2D sparkle trails (no blast!). | `nam` (`proud`), `lecturer` (`smile` + thumbs-up), teammates clapping behind. | Smootherstep glide in (`22 f`) to Nam + Lecturer + rising mini rocket, punch creep (`0.35%/f`) ending on final word; **DOF 10 px**. | Clean launch whoosh, sparkling chime flourish, crisp final chord hit. |
