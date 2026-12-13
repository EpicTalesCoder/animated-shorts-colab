# "Nỗi Khổ Dân UA Check Camp Mỗi Ngày" (`UACampShort`)

- **Format:** Vertical 1080×1920 (2K export 1440×2560), 30 fps, `28.033 s` (`841` frames), Vietnamese `vi-VN-NamMinhNeural` (`+7%`), Vietnamese karaoke subtitles (`Subtitles.tsx` + `.srt`, zero text inside 3D textures).
- **Word count:** `103` words (`3.67 words/s`, `29` subtitle cues, `0` overlaps).

## Narration (`[VO]`)
1. **[Hook — 6:00 AM Check Camp]** (`f0..f161`, `golden`):
   Sáu giờ sáng chưa kịp đánh răng, dân UA đã ôm máy check camp xem đêm qua tiền có bay sạch không.
2. **[Action 1 — Scale Ngân Sách → Đỏ Lòm]** (`f161..f372`, `day`):
   Thấy CPI xanh đẹp, hí hửng tăng ngân sách một phát. Chưa đầy tiếng sau cả bảng đỏ lòm, chuông réo inh ỏi!
3. **[Action 2 — Camp Xanh/Chết Yểu & Chai Quảng Cáo]** (`f372..f527`, `day`):
   Camp này vừa xanh thì camp kia chết yểu, quảng cáo chai sạch, đầu óc quay cuồng như dính đàn bọ.
4. **[Snap — Deadpan Double Line Phòng Họp]** (`f527..f693`, `day`, `dropout: true`):
   May mà chỉ tụt một chiến dịch... Xui là sếp đang chiếu thẳng bảng số lên màn hình phòng họp!
5. **[Callback Twist — 2:00 AM Canh Camp Tiếp]** (`f693..f841`, `night`):
   Hứa tối nay tắt máy ngủ sớm á? Hai giờ sáng lại trợn mắt canh camp tiếp!

## Shot Plan (5 Shots, 841 Frames @ 30 fps)
| Shot | Frames | Light | 3D Set & Visual Props | Cast & Expressions | Key Cues (`words.json`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `0–161` | `golden` | Sunrise bedroom (`BX=-80`): wooden bed, nightstand with 6:00 alarm clock + glowing bedside laptop (`uaDashTex("mixed")`). | `NAM_PAJAMA` (`sleepy` → `focused` → `sweat` + `fxSweat` + `fxAlertSign`). | `f63` check camp, `f124` tiền bay sạch |
| **2** | `161–372` | `day` | UA war-room desk (`x=-10`): green/red boost button, 3 desk alarm clocks, giant wall dashboard flipping `uaDashTex("green")` → `uaDashTex("red")`. | `NAM` (`proud` → `smug` → `jawdrop` → `panicked` + `fxCheck`/`fxSparkle`/`fxBurst`/`fxAlertSign`/`fxRingBell`). | `f220` boost button, `f300` red crash + `KICK`, `f332` alarms |
| **3** | `372–527` | `day` | Campus plaza & bridge: coin, cart & warning crates tipping/dropping (`CRATE_DROP_T`), foreground stone bollard. | `NAM` (`sweat` → `panicked` → `dazed` + `fxStars` + 5 `fxBug`), `TEAMMATE[0..1]` (`confused` → `shock`). | `f413` crate drop + `KICK`, `f468` stars, `f502` bugs |
| **4** | `527–693` | `day` | Meeting room podium (`x=9.35`) + error laptop → pull-back reveals giant red projector (`uaDashTex("red")`) + seated team bench. | `NAM` (`nervous_smile` → `jawdrop`), `LECTURER` as Boss (`stern` → `deadpan` + `fxAlertSign`), `TEAMMATE[0,2]`. | `f599` pull-back reveal + `KICK` |
| **5** | `693–841` | `night` | 2:00 AM night bedroom desk (`BX+2.15`): starry window, warm lamp, 3 stacked coffee mugs, 2:00 clock, glowing mixed chart monitor. | `NAM_PAJAMA` (`nervous_smile` → `shock` typing + `fxSweat` + `fxAlertSign`, blink `f822..825`). | `f766` 2 AM wide-eyed stare |
