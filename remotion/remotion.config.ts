import fs from "node:fs";
import { Config } from "@remotion/cli/config";

type OpenGlRenderer =
  | "angle"
  | "angle-egl"
  | "egl"
  | "swangle"
  | "swiftshader"
  | "vulkan";

type HardwareAcceleration = "disable" | "if-possible" | "required";
type VideoImageFormat = "jpeg" | "png" | "none";
type X264Preset =
  | "ultrafast"
  | "superfast"
  | "veryfast"
  | "faster"
  | "fast"
  | "medium"
  | "slow"
  | "slower"
  | "veryslow"
  | "placebo";

const VALID_GL = new Set<OpenGlRenderer>([
  "angle",
  "angle-egl",
  "egl",
  "swangle",
  "swiftshader",
  "vulkan",
]);

const VALID_HW_ACCEL = new Set<HardwareAcceleration>([
  "disable",
  "if-possible",
  "required",
]);

const VALID_IMAGE_FORMAT = new Set<VideoImageFormat>(["jpeg", "png", "none"]);

const VALID_X264_PRESET = new Set<X264Preset>([
  "ultrafast",
  "superfast",
  "veryfast",
  "faster",
  "fast",
  "medium",
  "slow",
  "slower",
  "veryslow",
  "placebo",
]);

const CHROME_CANDIDATES = [
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

// 1. Browser executable (preserve local CPU VM default when unset)
const chromeExeEnv = process.env.REMOTION_CHROME_EXE?.trim();
if (chromeExeEnv === undefined) {
  const detected = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (detected) {
    Config.setBrowserExecutable(detected);
  }
} else if (chromeExeEnv === "auto") {
  const detected = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (detected) {
    Config.setBrowserExecutable(detected);
  }
} else if (
  chromeExeEnv !== "" &&
  chromeExeEnv !== "none" &&
  chromeExeEnv !== "remotion"
) {
  Config.setBrowserExecutable(chromeExeEnv);
}

// 2. OpenGL / WebGL backend
const glEnv = process.env.REMOTION_GL?.trim();
const gl: OpenGlRenderer =
  glEnv && VALID_GL.has(glEnv as OpenGlRenderer)
    ? (glEnv as OpenGlRenderer)
    : "angle";
Config.setChromiumOpenGlRenderer(gl);

const angleEnv = process.env.REMOTION_ANGLE?.trim() ?? "";
const isHardwareGpuBackend =
  gl === "vulkan" ||
  gl === "angle-egl" ||
  gl === "egl" ||
  (gl === "angle" &&
    angleEnv !== "" &&
    !angleEnv.toLowerCase().includes("swiftshader"));

// 3. Chrome mode (chrome-for-testing / --headless=new required for Linux GPU drivers)
const chromeModeEnv = process.env.REMOTION_CHROME_MODE?.trim();
if (
  chromeModeEnv === "headless-shell" ||
  chromeModeEnv === "chrome-for-testing"
) {
  Config.setChromeMode(chromeModeEnv);
} else if (isHardwareGpuBackend) {
  Config.setChromeMode("chrome-for-testing");
}

// 4. Video capture format, JPEG quality, hardware encoder, x264 preset, cache
const imgFormatEnv = process.env.REMOTION_IMAGE_FORMAT?.trim().toLowerCase();
if (imgFormatEnv && VALID_IMAGE_FORMAT.has(imgFormatEnv as VideoImageFormat)) {
  Config.setVideoImageFormat(imgFormatEnv as VideoImageFormat);
}

const jpegQualityEnv = process.env.REMOTION_JPEG_QUALITY?.trim();
if (jpegQualityEnv) {
  const q = Number.parseInt(jpegQualityEnv, 10);
  if (Number.isFinite(q) && q >= 0 && q <= 100) {
    Config.setJpegQuality(q);
  }
}

const hwAccelEnv = process.env.REMOTION_HARDWARE_ACCEL?.trim().toLowerCase();
const hwAccel: HardwareAcceleration | undefined =
  hwAccelEnv && VALID_HW_ACCEL.has(hwAccelEnv as HardwareAcceleration)
    ? (hwAccelEnv as HardwareAcceleration)
    : undefined;
if (hwAccel) {
  Config.setHardwareAcceleration(hwAccel);
}

// Remotion forwards x264Preset as `-preset <val>` even to h264_nvenc, which rejects
// x264-only presets like "veryfast". Only apply x264Preset when NVENC is not enabled.
const x264PresetEnv = process.env.REMOTION_X264_PRESET?.trim().toLowerCase();
if (
  x264PresetEnv &&
  VALID_X264_PRESET.has(x264PresetEnv as X264Preset) &&
  hwAccel !== "if-possible" &&
  hwAccel !== "required"
) {
  Config.setX264Preset(x264PresetEnv as X264Preset);
}

const flags: Record<string, string | boolean> = {
  "disable-dev-shm-usage": true,
};
const features: Record<string, boolean> = {};
const blinkFeatures: Record<string, boolean> = {};

const cacheMbEnv = process.env.REMOTION_CACHE_MB?.trim();
if (cacheMbEnv) {
  const cacheMb = Number.parseFloat(cacheMbEnv);
  if (Number.isFinite(cacheMb) && cacheMb > 0) {
    const bytes = Math.round(cacheMb * 1024 * 1024);
    Config.setOffthreadVideoCacheSizeInBytes(bytes);
    const diskBytes = Math.round(Math.min(cacheMb, 2048) * 1024 * 1024);
    flags["disk-cache-size"] = String(diskBytes);
  }
}

// 5. Root container sandbox flags (Google Colab runs as uid 0; Remotion omits disable-gpu-sandbox)
if (process.getuid?.() === 0) {
  flags["no-sandbox"] = true;
  flags["disable-setuid-sandbox"] = true;
  flags["disable-gpu-sandbox"] = true;
}

// Only override --use-angle when explicitly provided so Config.setChromiumOpenGlRenderer
// flags (vulkan, angle-egl, swangle, egl) remain conflict-free.
if (angleEnv) {
  flags["use-angle"] = angleEnv;
}

// 6. SwiftShader guard: NEVER force --enable-unsafe-swiftshader on real GPU backends,
// while keeping local CPU VM default (unset REMOTION_GL + unset REMOTION_SWIFTSHADER) working.
const swiftshaderEnv = process.env.REMOTION_SWIFTSHADER?.trim().toLowerCase();
const useSwiftshader =
  swiftshaderEnv === undefined
    ? !isHardwareGpuBackend
    : !["0", "false", "no", "off"].includes(swiftshaderEnv);

if (useSwiftshader) {
  flags["enable-unsafe-swiftshader"] = true;
} else {
  flags["ignore-gpu-blocklist"] = true;
  flags["enable-unsafe-swiftshader"] = false;
  if (isHardwareGpuBackend) {
    flags["enable-gpu"] = true;
  }
}

// 7. Extra Chrome args: route feature lists to setChromiumFeatures / setChromiumBlinkFeatures
// so we merge cleanly instead of wiping Remotion's NetworkService/CanvasDrawElement/Vulkan list.
const FEATURE_NAME_RE = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/;
const FLAG_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;

if (process.env.REMOTION_CHROME_ARGS) {
  for (const raw of process.env.REMOTION_CHROME_ARGS.split(/\s+/)) {
    const token = raw.trim();
    if (!token) continue;
    const stripped = token.replace(/^--/, "");
    const eq = stripped.indexOf("=");
    const key = (eq === -1 ? stripped : stripped.slice(0, eq)).toLowerCase();
    const val = eq === -1 ? "" : stripped.slice(eq + 1);

    if (key === "enable-features" || key === "disable-features") {
      const enabled = key === "enable-features";
      for (const feat of val.split(",")) {
        const name = feat.trim();
        if (name && FEATURE_NAME_RE.test(name)) {
          features[name] = enabled;
        }
      }
      continue;
    }

    if (key === "enable-blink-features" || key === "disable-blink-features") {
      const enabled = key === "enable-blink-features";
      for (const feat of val.split(",")) {
        const name = feat.trim();
        if (name && FEATURE_NAME_RE.test(name)) {
          blinkFeatures[name] = enabled;
        }
      }
      continue;
    }

    if (
      !FLAG_NAME_RE.test(key) ||
      key === "user-data-dir" ||
      key.startsWith("remote-debugging-")
    ) {
      continue;
    }

    flags[key] = eq === -1 ? true : val;
  }
}

if (Object.keys(features).length > 0) {
  Config.setChromiumFeatures(features);
}
if (Object.keys(blinkFeatures).length > 0) {
  Config.setChromiumBlinkFeatures(blinkFeatures);
}
Config.setChromiumFlags(flags);
