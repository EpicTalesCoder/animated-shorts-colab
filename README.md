# Animated Shorts — Google Colab GPU Studio

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/EpicTalesCoder/animated-shorts-colab/blob/main/render_colab.ipynb)

Kho lưu trữ đóng gói các video short dựng bằng **Remotion + React Three Fiber (Three.js)** cùng âm thanh master sẵn (`mix.wav`), plugin Antigravity **`animated-shorts-batch`** để sản xuất hàng loạt, và notebook **Google Colab GPU** để render hàng loạt + chạy kiểm tra QA tự động.

---

## Các video có sẵn (`videos/`)

| Composition ID | Tiêu đề | Thời lượng | Nội dung |
| :--- | :--- | :--- | :--- |
| **`OversleepShort`** | *Ngủ quá nhiều* | 13.07s (392 frames @ 30fps) | Tắt báo thức thêm 5 phút, mặt trời vút qua trưa, hoảng loạn chạy ra cửa — cú twist Chủ nhật. |
| **`SEIntroShort`** | *Cây Cầu Phần Mềm* | 59.5s (1785 frames @ 30fps) | Giới thiệu môn Công nghệ Phần mềm qua phép ẩn dụ cây cầu và 5 trụ cột SE. |

---

## Sản xuất hàng loạt với Antigravity Plugin (`animated-shorts-batch`)

Plugin **`animated-shorts-batch`** tái sử dụng toàn bộ hệ thống nhân vật 2D bean-head (`toon.ts` / `cast.ts`), mô hình 3D (`_template/`), và pipeline giọng đọc tiếng Việt (`edge-tts` `vi-VN-NamMinhNeural`, `words.json`, mixer `-15.0 LUFS` / `-1.2 dBTP`).

### 1. Cài đặt / Kích hoạt plugin
- **Tự động trong repo (Project-level):** Plugin đã nằm sẵn tại `.agents/plugins/animated-shorts-batch/` — khi mở repo này trong Antigravity, plugin được nhận diện tự động.
- **Cài đặt toàn cục (Global install):** Sao chép thư mục plugin vào cấu hình Antigravity cá nhân để dùng cho mọi workspace:
  ```bash
  mkdir -p ~/.gemini/config/plugins
  cp -r .agents/plugins/animated-shorts-batch ~/.gemini/config/plugins/animated-shorts-batch
  ```

### 2. Quy trình tạo hàng loạt video từ danh sách chủ đề (`batch.json`)
1. **Chuẩn bị manifest `batch.json`** (xem mẫu tại `.agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/examples/batch_example.json`) gồm danh sách `id` (Composition ID), `slug`, kịch bản thoại tiếng Việt, và `shots`.
2. **Tạo giọng đọc & `words.json` hàng loạt** (tự động áp dụng từ điển phiên âm tiếng Việt và tách timestamp từng từ):
   ```bash
   python3 .agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/scripts/batch_voice.py \
     --manifest batch.json --repo .
   ```
3. **Khởi tạo scene Remotion mới từ `_template/`** cho từng video (tự động copy `_template/` → `remotion/src/videos/<slug>/`, đổi tên export, đăng ký `<Composition>` trong `remotion/src/Root.tsx`, và tạo sẵn thư mục `videos/<CompId>/`):
   ```bash
   python3 .agents/plugins/animated-shorts-batch/skills/animated-shorts-batch/scripts/new_short.py \
     --id <CompId> --slug <folder_slug> --repo .
   ```
   Sau đó chỉnh `story.ts`, `cast.ts`, `world.ts` theo từng `shots.json` & `words.json` (tái sử dụng 3D props/sets trong `references/REUSABLE_MODELS.md`).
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

## Hướng dẫn Batch Render trên Google Colab (Tiếng Việt)

1. Nhấn nút **Open In Colab** ở trên để mở [`render_colab.ipynb`](./render_colab.ipynb).
2. Trên thanh menu Colab, bật GPU: **Runtime → Change runtime type → T4 GPU** (hoặc **L4 GPU**).
3. Chạy **Cell 1 (Setup Environment)**:
   - Kiểm tra GPU (`nvidia-smi`), tự tìm `libEGL_nvidia.so*` / `libGLX_nvidia.so*` để tạo manifest `10_nvidia.json` / `nvidia_icd.json` (nếu thiếu) và in chẩn đoán rõ ràng xem container có driver NVIDIA OpenGL/EGL hay Colab chỉ cấp CUDA (WebGL chạy CPU).
   - Clone/pull repo này, cài Node.js 22, Google Chrome + thư viện WebGL/Vulkan/EGL, `ffmpeg`, thư viện Python QA (`numpy`, `pillow`, `scipy`) và `npm ci` trong `remotion/`.
4. Chạy **Cell 2 (Batch Render Parameters & Discovery)** để chọn chế độ render:
   - `COMPOSITION`:
     - **`"ALL"`**: tự động quét mọi `<Composition id="...">` trong `remotion/src/Root.tsx` (bỏ qua `_template`) có thư mục `videos/<CompId>/` đầy đủ `audio/mix.wav` và `shots.json`.
     - **Tên 1 video**: `"OversleepShort"`, `"SEIntroShort"`, hoặc tên `<CompId>` mới.
     - **Danh sách tùy chọn**: nhập các Composition ID cách nhau bởi dấu phẩy, ví dụ `"OversleepShort,Video3,Video4"`.
   - `SCALE`: chọn `"1.0"` cho **Full HD dọc (1080×1920)** (mặc định, ổn định & nhanh trên Colab), hoặc `"1.333333"` để xuất **2K (1440×2560)** (`"0.5"` / `"0.75"` để test nhanh).
   - `GL_BACKEND`: để `"auto"` để notebook tự benchmark các backend WebGL (`angle-egl`, `egl`, `angle-gl`, `angle-vulkan`, và tự động gộp thêm `swiftshader` khi không có `nvidia_icd.json` / `10_nvidia.json` để so tốc độ với Mesa `llvmpipe`) rồi chọn backend **nhanh nhất**.
   - `CONCURRENCY`: `"auto"` (mặc định: benchmark 4 frame `concurrency=2` vs `1` ở `SCALE` hiện tại để chọn mức nhanh hơn mà ổn định; hoặc chọn `"1"`, `"2"`, `"4"`).
   - `FAST_MODE`: mặc định `True` trên Colab (truyền `--props={"fastMode":true}` để giảm MSAA `4→0`, Bloom `6→4` levels và giảm 50% sample DOF trong `lensblur.ts` giúp tăng tốc rõ rệt; render local vẫn giữ mặc định `fastMode: false` để đạt chất lượng tối đa).
   - `FRAMES`: để trống `""` để render toàn bộ video, hoặc nhập `"0-29"` để test nhanh 1 giây đầu.
   - `SKIP_EXISTING`: tích chọn nếu muốn bỏ qua các video đã có sẵn `out/<comp>/video.mp4`.
5. Chạy **Cell 3 (Auto-detect & Batch Render)**:
   - Bundle Remotion **1 lần duy nhất**, benchmark backend WebGL + auto-detect `CONCURRENCY`, stream log trực tiếp ra Colab và lần lượt render `out/<comp>/video.mp4` (`h264`, `--crf=16`) kèm tự động fallback (`--concurrency=1` → `--scale=1.0`) nếu gặp lỗi bộ nhớ.
6. Chạy **Cell 4 (Batch Mux & QA)**:
   - Ghép `video.mp4` với `videos/<comp>/audio/mix.wav` bằng `ffmpeg` (`AAC 192 kbps`) → `out/<comp>/final.mp4`.
   - Chạy `python3 remotion/scripts/short_qa.py` đối chiếu `videos/<comp>/shots.json` → `out/<comp>/qa/`.
   - In **bảng tổng hợp** trạng thái render, thời gian, dung lượng, loudness (LUFS) và kết quả QA (`PASS` / `CHECK`) cho tất cả video.
7. Chạy **Cell 5 (View & 1-Click Batch ZIP Download)**:
   - Hiển thị `qa/report.md` và toàn bộ contact sheet `qa/sheet_*.jpg` của từng video ngay trong Colab.
   - Tự động nén toàn bộ video thành **`out/batch_finals.zip`** và toàn bộ báo cáo/ảnh QA thành **`out/batch_qa.zip`** để tải về bằng 1 click.

---

## Cấu trúc thư mục

```text
animated-shorts-colab/
├── .agents/plugins/animated-shorts-batch/  # Antigravity Plugin (rules, skill, scripts, references)
├── render_colab.ipynb                      # Notebook 1-click Colab GPU Batch Render + QA
├── README.md
├── .gitignore
├── remotion/                               # Remotion + Three.js project
│   ├── remotion.config.ts                  # Đọc REMOTION_GL / REMOTION_ANGLE / REMOTION_CHROME_EXE / REMOTION_SWIFTSHADER
│   ├── package.json
│   ├── tsconfig.json
│   ├── scripts/
│   │   ├── short_qa.py                     # Kiểm tra specs, loudness, black/white/frozen/pops & tạo contact sheets
│   │   └── bridge-stills.mjs               # Render ảnh tĩnh keyframe nhanh (--comp <CompId> / REMOTION_COMP)
│   └── src/
│       ├── index.ts
│       ├── Root.tsx
│       └── videos/
│           ├── _template/                  # Starter template chuẩn cho new_short.py
│           ├── se_intro/                   # SEIntroShort
│           └── oversleep/                  # OversleepShort
└── videos/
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
ffmpeg -y -i ../out/OversleepShort/video.mp4 -i ../videos/OversleepShort/audio/mix.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -shortest ../out/OversleepShort/final.mp4
python3 scripts/short_qa.py ../out/OversleepShort/final.mp4 ../out/OversleepShort/qa ../videos/OversleepShort/shots.json
```
