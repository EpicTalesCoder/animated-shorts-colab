# Animated Shorts — Google Colab GPU/RAM/CPU Turbo Studio

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/EpicTalesCoder/animated-shorts-colab/blob/main/render_colab.ipynb)

Kho lưu trữ đóng gói các video short dựng bằng **Remotion + React Three Fiber (Three.js)** cùng âm thanh master sẵn (`mix.wav`), plugin Antigravity **`animated-shorts-batch`** để sản xuất hàng loạt, và notebook **Google Colab GPU/RAM/CPU Turbo Studio** để mở khóa tăng tốc phần cứng **NVIDIA L4 / T4 WebGL + `h264_nvenc`**, chạy đa luồng tối đa theo **12+ vCPU / 53 GB RAM**, tự động ghép âm thanh và kiểm tra QA từng frame.

---

## Các video có sẵn (`videos/`)

| Composition ID | Tiêu đề | Thời lượng | Nội dung |
| :--- | :--- | :--- | :--- |
| **`UACampShort`** | *Nỗi Khổ Dân UA Check Camp Mỗi Ngày* | 28.03s (841 frames @ 30fps) | 6 giờ sáng chưa kịp đánh răng đã check camp, tăng ngân sách phát đỏ lòm báo động réo, camp xanh/chết yểu quay cuồng, sếp chiếu thẳng bảng số phòng họp — tối lại 2 giờ sáng canh tiếp. |
| **`LateSleepShort`** | *Chê Mấy Đứa Ngủ Muộn* | 21.00s (630 frames @ 30fps) | Thề 11 giờ ngủ nhưng 2 giờ sáng vẫn ôm máy, 7 giờ đập chuông báo thức, lết lên lớp ngủ gật thẳng mặt thầy — rồi tối đó lại 2 giờ sáng tiếp. |
| **`OversleepShort`** | *Ngủ quá nhiều* | 13.07s (392 frames @ 30fps) | Tắt báo thức thêm 5 phút, mặt trời vút qua trưa, hoảng loạn chạy ra cửa — cú twist Chủ nhật. |
| **`SEIntroShort`** | *Cây Cầu Phần Mềm* | 59.50s (1785 frames @ 30fps) | Giới thiệu môn Công nghệ Phần mềm qua phép ẩn dụ cây cầu và 5 trụ cột SE. |

---

## Sản xuất hàng loạt với Antigravity Plugin (`animated-shorts-batch`)

Plugin **`animated-shorts-batch`** tái sử dụng toàn bộ hệ thống nhân vật 2D bean-head (`toon.ts` / `cast.ts`), mô hình 3D (`_template/`), và pipeline giọng đọc tiếng Việt (`edge-tts` `vi-VN-NamMinhNeural`, `words.json`, mixer `-15.0 LUFS` / `-1.2 dBTP`).

### 1. Cài đặt / Kích hoạt plugin
- **Tự động trong repo (Project-level):** Plugin đã nằm sẵn tại `.agents/plugins/animated-shorts-batch/` — khi mở repo này trong Antigravity, plugin được nhận diện tự động.
- **Tải bản đóng gói `.zip` trực tiếp từ GitHub:** Tải [`animated-shorts-batch-plugin.zip`](https://github.com/EpicTalesCoder/animated-shorts-colab/raw/main/dist/animated-shorts-batch-plugin.zip) và giải nén vào `~/.gemini/config/plugins/` (global) hoặc `<project>/.agents/plugins/` (project-level).
- **Cài đặt toàn cục từ repo đã clone (Global install):** Sao chép thư mục plugin vào cấu hình Antigravity cá nhân để dùng cho mọi workspace:
  ```bash
  mkdir -p ~/.gemini/config/plugins
  cp -r .agents/plugins/animated-shorts-batch ~/.gemini/config/plugins/animated-shorts-batch
  ```

### 2. Quy trình tạo hàng loạt video từ danh sách chủ đề (`batch.json`)
1. **Chuẩn bị manifest `batch.json`** (xem mẫu tại `.agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/examples/batch_example.json`) gồm danh sách `id` (Composition ID), `slug`, kịch bản thoại tiếng Việt, và `shots`.
2. **Tạo giọng đọc, `words.json` & phụ đề `.srt` hàng loạt** (tự động áp dụng từ điển phiên âm tiếng Việt, tách timestamp từng từ, xuất `videos/<CompId>/voice/subtitles.srt`, và đồng bộ `words.json` → `remotion/src/videos/<slug>/words.json` nếu thư mục scene đã tồn tại):
   ```bash
   python3 .agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/scripts/batch_voice.py \
     --manifest batch.json --repo .
   ```
3. **Khởi tạo scene Remotion mới từ `_template/`** cho từng video (tự động copy `_template/` → `remotion/src/videos/<slug>/`, đồng bộ sẵn `videos/<CompId>/voice/words.json` nếu đã tạo, đổi tên export, đăng ký `<Composition defaultProps={{ fastMode: false, subtitles: true }} ...>` trong `remotion/src/Root.tsx`, và tạo sẵn thư mục `videos/<CompId>/`):
   ```bash
   python3 .agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/scripts/new_short.py \
     --id <CompId> --slug <folder_slug> --repo .
   ```
   Sau đó chỉnh `story.ts`, `cast.ts`, `world.ts` theo từng `shots.json` & `words.json` (tái sử dụng 3D props/sets trong `references/REUSABLE_MODELS.md`). *Lưu ý: các texture/prop 3D vẫn giữ **0 chữ đọc được** (chỉ dùng icon/biểu tượng); phụ đề karaoke tiếng Việt được vẽ sắc nét ở lớp trên cùng qua `remotion/src/shared/Subtitles.tsx`.*
4. **Kiểm tra TypeScript & render ảnh tĩnh nhanh (`bridge-stills.mjs --comp`)**:
   ```bash
   cd remotion
   npx tsc --noEmit
   node scripts/bridge-stills.mjs --comp <CompId> ../out/<CompId>/stills/f 0,60,120 0.5
   ```
   *(Có thể truyền `--comp <CompId>` hoặc biến môi trường `REMOTION_COMP=<CompId>` mà không cần sửa file script.)*
5. **Trộn nhạc nền, SFX & ducking giọng nói hàng loạt** (`-15.0 LUFS`, `-1.2 dBTP`) → `videos/<CompId>/audio/mix.wav`:
   ```bash
   python3 .agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/scripts/batch_audio.py \
     --manifest batch.json --repo .
   ```
6. **Commit & push lên GitHub**, sau đó chuyển sang Google Colab để render GPU hàng loạt!

---

## Phụ đề Karaoke Tiếng Việt & Xuất `.srt`

Tất cả các short (`LateSleepShort`, `OversleepShort`, `SEIntroShort` và mọi short mới từ `_template/`) tích hợp sẵn lớp phụ đề karaoke tiếng Việt **`remotion/src/shared/Subtitles.tsx`** đồng bộ từng từ với `words.json`:
- **Bật mặc định, tắt/bật linh hoạt:** `defaultProps={{ fastMode: false, subtitles: true }}` trong `remotion/src/Root.tsx`.
  - Trên **Google Colab**: tick/bỏ tick **`SUBTITLES = True`** ngay trong **Cell 2** (tự truyền `"subtitles": true/false` vào `--props` cho cả benchmark và batch render).
  - Trên **Local CLI**: truyền `--props='{"subtitles":false}'` vào `npx remotion render` / `npx remotion still` để xuất bản sạch không có phụ đề gắn cứng.
- **Chuẩn hiển thị tiếng Việt sắc nét:** Cụm ngắn **2–4 từ** (tối đa ~22 ký tự), ngắt tự nhiên theo dấu câu và nhịp nghỉ, tô vàng **`#FFE14D`** từ đang đọc với viền mực tím đậm `#241726` (`paintOrder: stroke fill`, font `Noto Sans` / `DejaVu Sans` được cài sẵn ở Colab **Cell 1** qua `fonts-noto-core fonts-dejavu-core`) bảo toàn tuyệt đối mọi dấu tiếng Việt (`ắ, ề, ỗ, ự, ả, ộ...`).
- **Tự động xuất file `.srt`:** **Cell 4** trên Colab tự sinh **`out/<CompId>/subtitles.srt`** (chuẩn mốc thời gian `HH:MM:SS,mmm`, khớp cụm 2–4 từ) và **Cell 5** đóng gói **`<CompId>_subtitles.srt`** ngay cạnh **`<CompId>_final.mp4`** trong **`out/batch_finals.zip`** để tiện đăng YouTube Shorts / TikTok / Reels.

---

## Hướng dẫn Batch Render trên Google Colab (L4 / T4 GPU Turbo v2)

### Các tối ưu GPU / RAM / CPU đã áp dụng trong `render_colab.ipynb` (Turbo v2)
1. **Mở khóa NVIDIA GPU WebGL thực sự (Cell 1):**
   - In đầy đủ cấu hình phần cứng thực tế (`nvidia-smi` GPU/VRAM/driver, số vCPU, System RAM, Disk free, `/dev/shm`).
   - Quét toàn bộ thư mục thư viện NVIDIA trên Colab (`/usr/lib64-nvidia`, `/usr/lib/x86_64-linux-gnu`, `/usr/local/nvidia/lib64` và `ldconfig -p`) và đăng ký `/etc/ld.so.conf.d/nvidia-colab.conf` + `LD_LIBRARY_PATH` cho cả Chrome lẫn FFmpeg NVENC.
   - Tự động cấp đủ thư viện user-space GL/EGL/Vulkan (`libEGL_nvidia`, `libGLX_nvidia`, `libGLESv2_nvidia`, `libnvidia-glcore`) theo **3 tầng an toàn** (không bao giờ đụng vào kernel driver của Colab):
     1. Dùng trực tiếp thư viện sẵn có nếu đầy đủ.
     2. Cài đúng phiên bản `libnvidia-gl-<major> --no-install-recommends` từ `apt`.
     3. Trích xuất user-space `.so` từ bộ cài NVIDIA `.run --extract-only` khớp đúng phiên bản driver host (đã kiểm chứng trên Colab L4) và nâng cấp `libvulkan1` qua LunarG nếu chạy driver 570+ trên Ubuntu 22.04.
   - **Không cài `mesa-vulkan-drivers` trên máy có GPU NVIDIA**, ghi sạch `/usr/share/glvnd/egl_vendor.d/10_nvidia.json` & `/etc/vulkan/icd.d/nvidia_icd.json`, đồng thời ép `VK_ICD_FILENAMES`, `VK_DRIVER_FILES`, `__EGL_VENDOR_LIBRARY_FILENAMES`, `__GLX_VENDOR_LIBRARY_NAME=nvidia`, `__NV_PRIME_RENDER_OFFLOAD=1` để chặn hoàn toàn việc Mesa `llvmpipe` chiếm quyền GPU.
2. **Bundle Cache thông minh & Probe WebGL dừng sớm (Cell 3A):**
   - Tính chữ ký SHA-256 theo thư mục `remotion/src/` + cấu hình: nếu chạy lại Cell 3 mà không sửa code, tái sử dụng ngay `/tmp/remotion-bundle` trong `0.0s` (tiết kiệm 22–43s).
   - Chạy probe Chrome trực tiếp (`UNMASKED_RENDERER_WEBGL`, ~1s/backend) và **dừng sớm ngay khi xác nhận đủ 2 backend NVIDIA GPU thật** (`angle-egl`, `angle-vulkan`), sau đó chỉ kiểm chứng Remotion 2 frame trên top 2 này (tiết kiệm ~25–30s mỗi lần chạy).
3. **Steady-State Auto-Concurrency Benchmark (Cell 3B):**
   - Benchmark trên lát **48 frame** (`--frames=0-47` trên GPU thật; 12 frame trên CPU), đọc tiến độ `Rendered k/N` theo thời gian thực để **tách riêng thời gian khởi động tab Chrome (startup/shader warmup) khỏi tốc độ vẽ ổn định (`steady_fps`)**, khắc phục lỗi chọn nhầm `concurrency=1` do độ trễ khởi động khi test quá ít frame.
4. **Parallel Batch & Chunk Render (`PARALLEL_JOBS="auto"` — LPT Scheduler):**
   - Dựa trên đỉnh `peakVRAM` / `peakRAM` đo được từ Step 3B (giữ trần an toàn 78% VRAM/RAM) và mô phỏng lịch **LPT (Longest Processing Time first)** theo đúng số frame từng video:
     - **Colab T4 (2 vCPU / 12.7 GB RAM / 15.3 GB VRAM):** Vượt giới hạn `concurrency <= cpu_count` của Remotion bằng cách chạy song song **2 tiến trình độc lập** (`2 video song song` khi render batch — vd `SEIntroShort` 1785f chạy song song với `UACampShort + LateSleepShort + OversleepShort` 1863f, cân tải ~98%; hoặc tự chia **2 chunk frame** + ghép lossless `ffmpeg -f concat -c copy` cho 1 video dài ≥360 frame), tận dụng 2 luồng `h264_nvenc` song song cùng ~5–7 GB RAM & ~3–4 GB VRAM.
     - **Colab L4 (12 vCPU / 53 GB RAM / 22.5 GB VRAM):** Tự cân bằng số tiến trình song song & số tab/tiến trình (`2×c=6`, `3×c=4`, hoặc `4×c=3` — tổng 12 tab Chromium song song) theo độ dài video để tránh 1 worker dài chạy lẻ trong khi các worker khác ngồi chờ; tách 2 chunk × `c=6` cho 1 video đơn ≥900 frame.
   - Mỗi worker có `TMPDIR` cô lập và `NODE_OPTIONS` / `REMOTION_CACHE_MB` tự co giãn theo RAM; giữ nguyên ladder fallback tự động về `x264-veryfast` hoặc render tuần tự nếu gặp lỗi.
5. **Tối ưu truyền frame, mã hóa `--muted` & QA song song (Cell 3C & Cell 4):**
   - Truyền **`--muted`** khi render bằng Remotion (bỏ bước encode audio rỗng vì Cell 4 mux trực tiếp `mix.wav` qua `-map 0:v:0 -map 1:a:0 -c:v copy`).
   - `IMAGE_FORMAT="jpeg"` với **`JPEG_QUALITY="88"`** (mặc định, chỉnh được `82 / 88 / 92 / 95`) giảm ~25% dung lượng ảnh chụp Chrome → Node CDP mà vẫn sắc nét viền toon.
   - `ENCODER="auto"` kiểm chứng runtime 0.1s `h264_nvenc` trên FFmpeg đi kèm Remotion (`--hardware-acceleration=if-possible --video-bitrate=12M`, tự bỏ `--crf` & `--x264-preset`) hoặc fallback `x264-veryfast`.
   - **Cell 4** chạy song song `ffmpeg` mux (`-c:v copy`), xuất `subtitles.srt` và kiểm tra `short_qa.py` qua `ThreadPoolExecutor`.

### Các bước chạy trên Colab
1. Nhấn nút **Open In Colab** ở trên để mở [`render_colab.ipynb`](./render_colab.ipynb).
2. Bật GPU: **Runtime → Change runtime type → L4 GPU** (khuyên dùng) hoặc **T4 GPU**.
3. Chạy **Cell 1 (Setup Environment)** để cấu hình phần cứng, mở khóa NVIDIA GL/EGL/Vulkan, cài font tiếng Việt (`fonts-noto-core`, `fonts-dejavu-core`), Node.js 22, Chrome, `ffmpeg`, thư viện QA Python và `npm ci`.
4. Chọn thông số ở **Cell 2 (Batch Render Parameters & Discovery)**:
   - `COMPOSITION`: `"ALL"` (tự quét mọi `<Composition>` trong `remotion/src/Root.tsx` có đủ `videos/<CompId>/audio/mix.wav` & `shots.json`), 1 video (`"UACampShort"`, `"LateSleepShort"`, `"OversleepShort"`, `"SEIntroShort"`), hoặc danh sách cách nhau bởi dấu phẩy.
   - `SCALE`: `"1.0"` (1080×1920 Full HD dọc), `"1.333333"` (1440×2560 2K), `"0.75"`, `"0.5"`.
   - `GL_BACKEND`: `"auto"` (khuyên dùng) hoặc chọn thủ công `"angle-egl"`, `"angle-vulkan"`, `"vulkan"`, `"egl"`, `"angle-gl"`, `"swiftshader"`.
   - `CONCURRENCY`: `"auto"` (khuyên dùng) hoặc chọn tay `"1"` .. `"12"`.
   - `PARALLEL_JOBS`: `"auto"` (khuyên dùng — tự chọn số tiến trình batch/chunk tối ưu theo LPT + RAM/VRAM) hoặc chọn tay `"1"` .. `"4"`.
   - `FAST_MODE`: `True` (mặc định Colab).
   - `SUBTITLES`: `True` (bật phụ đề karaoke tiếng Việt mặc định; bỏ chọn để render không phụ đề).
   - `IMAGE_FORMAT`: `"jpeg"` (nhanh) hoặc `"png"`.
   - `JPEG_QUALITY`: `"88"` (mặc định cân bằng tốc độ & độ nét) hoặc `"82"`, `"92"`, `"95"`.
   - `ENCODER`: `"auto"` (`nvenc` nếu có → `x264-veryfast`), `"nvenc"`, `"x264-veryfast"`, `"x264-default"`.
   - `FRAMES`: `""` (toàn bộ video) hoặc `"0-29"` để test nhanh 1 giây đầu.
   - `SKIP_EXISTING`: tích chọn nếu muốn bỏ qua các video đã render sẵn `out/<comp>/video.mp4`.
5. Chạy **Cell 3** để bundle (có cache), probe `UNMASKED_RENDERER_WEBGL`, benchmark Steady-State `CONCURRENCY` trên 48 frame, lập lịch song song LPT/chunk và render `out/<comp>/video.mp4` (`--muted`).
6. Chạy **Cell 4** để chạy song song ghép âm thanh `mix.wav` (`ffmpeg -c:v copy` tức thì, `AAC 192 kbps`) → `out/<comp>/final.mp4`, xuất phụ đề **`out/<comp>/subtitles.srt`**, chạy `short_qa.py` → `out/<comp>/qa/` và in bảng tổng hợp (Time, FPS, Concurrency, Encoder, Peak VRAM/RAM, QA, Loudness).
7. Chạy **Cell 5** để xem báo cáo QA, contact sheets ngay trên Colab và tải 1-click **`out/batch_finals.zip`** (gồm `<comp>_final.mp4` + `<comp>_subtitles.srt`) + **`out/batch_qa.zip`**.

---

## Biến môi trường hỗ trợ trong `remotion/remotion.config.ts`

File [`remotion/remotion.config.ts`](./remotion/remotion.config.ts) giữ mặc định chạy ổn định trên CPU VM cục bộ khi không đặt biến môi trường, đồng thời hỗ trợ đầy đủ các biến cho Colab / máy chủ GPU mà không xung đột flag với `@remotion/renderer`:

- `REMOTION_GL`: `angle` | `angle-egl` | `egl` | `swangle` | `swiftshader` | `vulkan`
- `REMOTION_ANGLE`: tùy chọn ghi đè `--use-angle=<val>` (chỉ áp dụng khi khác rỗng)
- `REMOTION_CHROME_EXE`: đường dẫn Chrome, `auto`, hoặc `remotion` / `none` (để Remotion tự tải browser)
- `REMOTION_CHROME_MODE`: `chrome-for-testing` (mặc định tự bật cho backend GPU trên Linux) | `headless-shell`
- `REMOTION_SWIFTSHADER`: `0`/`false` để cấm ép `--enable-unsafe-swiftshader` trên backend GPU thật; `1`/`true` cho CPU fallback
- `REMOTION_CHROME_ARGS`: danh sách flag Chrome bổ sung (tự định tuyến `--enable-features` / `--disable-features` sang `Config.setChromiumFeatures` để không ghi đè feature mặc định `Vulkan,UseSkiaRenderer,CanvasDrawElement` của Remotion)
- `REMOTION_HARDWARE_ACCEL`: `disable` | `if-possible` | `required`
- `REMOTION_IMAGE_FORMAT`: `jpeg` | `png` | `none`
- `REMOTION_JPEG_QUALITY`: `0`–`100`
- `REMOTION_X264_PRESET`: `ultrafast` .. `placebo` (tự động bỏ qua khi `REMOTION_HARDWARE_ACCEL` là `if-possible`/`required` để tránh lỗi `h264_nvenc`)
- `REMOTION_CACHE_MB`: dung lượng cache MB cho `setOffthreadVideoCacheSizeInBytes` & `--disk-cache-size`

---

## Cấu trúc thư mục

```text
animated-shorts-colab/
├── .agents/plugins/animated-shorts-batch/  # Antigravity Plugin (rules, skill, scripts, references)
├── dist/animated-shorts-batch-plugin.zip   # Bản đóng gói .zip của plugin để tải 1-click
├── render_colab.ipynb                      # Notebook 1-click Colab GPU/RAM/CPU Turbo v2 Batch Render + SRT + QA
├── README.md
├── .gitignore
├── remotion/                               # Remotion + Three.js project
│   ├── remotion.config.ts                  # Cấu hình GPU/WebGL/NVENC/Cache qua biến môi trường REMOTION_*
│   ├── package.json
│   ├── tsconfig.json
│   ├── scripts/
│   │   ├── short_qa.py                     # Kiểm tra specs, loudness, black/white/frozen/pops & tạo contact sheets
│   │   └── bridge-stills.mjs               # Render ảnh tĩnh keyframe nhanh (--comp <CompId> / REMOTION_COMP)
│   └── src/
│       ├── index.ts
│       ├── Root.tsx
│       ├── shared/
│       │   └── Subtitles.tsx               # Phụ đề karaoke tiếng Việt (2–4 từ, #FFE14D highlight, #241726 stroke)
│       └── videos/
│           ├── _template/                  # Starter template chuẩn cho new_short.py (kèm words.json)
│           ├── se_intro/                   # SEIntroShort (+ words.json)
│           ├── oversleep/                  # OversleepShort (+ words.json)
│           ├── late_sleep/                 # LateSleepShort (+ words.json)
│           └── ua_camp/                    # UACampShort (+ words.json)
└── videos/
    ├── UACampShort/
    │   ├── SCRIPT.md
    │   ├── shots.json
    │   └── audio/mix.wav
    ├── LateSleepShort/
    │   ├── SCRIPT.md
    │   ├── shots.json
    │   └── audio/mix.wav
    ├── SEIntroShort/
    │   ├── SCRIPT.md
    │   ├── shots.json
    │   └── audio/mix.wav
    └── OversleepShort/
        ├── SCRIPT.md
        ├── shots.json
        └── audio/mix.wav
```

---

## Chạy cục bộ (Local CLI)

```bash
cd remotion
npm ci
npx tsc --noEmit
node scripts/bridge-stills.mjs --comp OversleepShort ../out/OversleepShort/stills/f 0,100,240 0.5
npx remotion render src/index.ts OversleepShort ../out/OversleepShort/video.mp4 --codec=h264 --crf=16 --scale=1.333333
# Hoặc tắt phụ đề gắn cứng:
# npx remotion render src/index.ts OversleepShort ../out/OversleepShort/video.mp4 --codec=h264 --crf=16 --scale=1.333333 --props='{"subtitles":false}'
ffmpeg -y -i ../out/OversleepShort/video.mp4 -i ../videos/OversleepShort/audio/mix.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -shortest ../out/OversleepShort/final.mp4
python3 scripts/short_qa.py ../out/OversleepShort/final.mp4 ../out/OversleepShort/qa ../videos/OversleepShort/shots.json
```
