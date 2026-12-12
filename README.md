# Animated Shorts — Google Colab GPU Studio

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/EpicTalesCoder/animated-shorts-colab/blob/main/render_colab.ipynb)

Kho lưu trữ đóng gói các video short dựng bằng **Remotion + React Three Fiber (Three.js)** cùng âm thanh master sẵn (`mix.wav`) và notebook **Google Colab GPU** để render nhanh + chạy kiểm tra QA tự động.

---

## Các video có sẵn (`videos/`)

| Composition ID | Tiêu đề | Thời lượng | Nội dung |
| :--- | :--- | :--- | :--- |
| **`OversleepShort`** | *Ngủ quá nhiều* | 13.07s (392 frames @ 30fps) | Tắt báo thức thêm 5 phút, mặt trời vút qua trưa, hoảng loạn chạy ra cửa — cú twist Chủ nhật. |
| **`SEIntroShort`** | *Cây Cầu Phần Mềm* | 59.5s (1785 frames @ 30fps) | Giới thiệu môn Công nghệ Phần mềm qua phép ẩn dụ cây cầu và 5 trụ cột SE. |

---

## Hướng dẫn render 1-click trên Google Colab (Tiếng Việt)

1. Nhấn nút **Open In Colab** ở trên để mở [`render_colab.ipynb`](./render_colab.ipynb).
2. Trên thanh menu Colab, bật GPU: **Runtime → Change runtime type → T4 GPU** (hoặc **L4 GPU**).
3. Chạy **Cell 1 (Setup Environment)**:
   - Kiểm tra GPU (`nvidia-smi`), clone/pull repo này, cài Node.js 22, Google Chrome + thư viện WebGL/Vulkan/EGL, `ffmpeg`, thư viện Python QA (`numpy`, `pillow`, `scipy`) và `npm ci` trong `remotion/`.
4. Chạy **Cell 2 (Parameters)** để chọn cấu hình:
   - `COMPOSITION`: chọn `"OversleepShort"` hoặc `"SEIntroShort"`.
   - `SCALE`: chọn `1.333333` để xuất **2K (1440×2560)** hoặc `1.0` cho **Full HD dọc (1080×1920)** (`0.5` / `0.75` để test nhanh).
   - `GL_BACKEND`: để `"auto"` để notebook tự dò backend WebGL GPU nhanh nhất (`angle-vulkan` → `angle-egl` → `egl` → `angle-gl` → `swiftshader`).
   - `CONCURRENCY`: `2` (hoặc `1` nếu muốn giảm RAM/VRAM).
   - `FRAMES`: để trống `""` để render toàn bộ video, hoặc nhập `"0-29"` để test nhanh 1 giây đầu.
5. Chạy **Cell 3 (Auto-detect & Render)**:
   - Bundle Remotion một lần duy nhất, chạy probe 2 frame để chọn backend WebGL hoạt động tốt nhất, rồi render `out/<COMPOSITION>/video.mp4` (`h264`, `--crf=16`).
6. Chạy **Cell 4 (Mux & QA)**:
   - Ghép `video.mp4` với `videos/<COMPOSITION>/audio/mix.wav` bằng `ffmpeg` (`AAC 192 kbps`) → `out/<COMPOSITION>/final.mp4`.
   - Chạy `python3 remotion/scripts/short_qa.py` đối chiếu `videos/<COMPOSITION>/shots.json`.
7. Chạy **Cell 5 (View & Download)**:
   - Hiển thị `qa/report.md`, toàn bộ contact sheet `qa/sheet_*.jpg` ngay trong Colab và tự động tải về `final.mp4` + `qa_bundle.zip`.

---

## Cấu trúc thư mục

```text
animated-shorts-colab/
├── render_colab.ipynb            # Notebook 1-click Colab GPU render + QA
├── README.md
├── .gitignore
├── remotion/                     # Remotion + Three.js project
│   ├── remotion.config.ts        # Đọc REMOTION_GL / REMOTION_ANGLE / REMOTION_CHROME_EXE / REMOTION_SWIFTSHADER
│   ├── package.json
│   ├── tsconfig.json
│   ├── scripts/
│   │   ├── short_qa.py           # Kiểm tra specs, loudness, black/white/frozen/pops & tạo contact sheets
│   │   └── bridge-stills.mjs     # Render ảnh tĩnh keyframe nhanh
│   └── src/
│       ├── index.ts
│       ├── Root.tsx
│       └── videos/
│           ├── se_intro/         # SEIntroShort
│           └── oversleep/        # OversleepShort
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
npx remotion render src/index.ts OversleepShort ../out/OversleepShort/video.mp4 --codec=h264 --crf=16 --scale=1.333333
ffmpeg -y -i ../out/OversleepShort/video.mp4 -i ../videos/OversleepShort/audio/mix.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 192k -shortest ../out/OversleepShort/final.mp4
python3 scripts/short_qa.py ../out/OversleepShort/final.mp4 ../out/OversleepShort/qa ../videos/OversleepShort/shots.json
```
