import fs from "node:fs";
import { Config } from "@remotion/cli/config";

type OpenGlRenderer =
  | "angle"
  | "angle-egl"
  | "egl"
  | "swangle"
  | "swiftshader"
  | "vulkan";

const VALID_GL = new Set<OpenGlRenderer>([
  "angle",
  "angle-egl",
  "egl",
  "swangle",
  "swiftshader",
  "vulkan",
]);

const chromeExeEnv = process.env.REMOTION_CHROME_EXE;
if (chromeExeEnv === undefined) {
  // Keep local CPU VM default when unset
  Config.setBrowserExecutable("/usr/bin/google-chrome");
} else if (chromeExeEnv === "auto") {
  const detected = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((p) => fs.existsSync(p));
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

const chromeModeEnv = process.env.REMOTION_CHROME_MODE;
if (
  chromeModeEnv === "headless-shell" ||
  chromeModeEnv === "chrome-for-testing"
) {
  Config.setChromeMode(chromeModeEnv);
}

const glEnv = process.env.REMOTION_GL;
const gl: OpenGlRenderer =
  glEnv && VALID_GL.has(glEnv as OpenGlRenderer)
    ? (glEnv as OpenGlRenderer)
    : "angle";
Config.setChromiumOpenGlRenderer(gl);

const flags: Record<string, string | boolean> = {
  "disable-dev-shm-usage": true,
};

if (process.getuid?.() === 0) {
  flags["no-sandbox"] = true;
  flags["disable-setuid-sandbox"] = true;
  flags["disable-gpu-sandbox"] = true;
}

if (process.env.REMOTION_ANGLE) {
  flags["use-angle"] = process.env.REMOTION_ANGLE;
}

const swiftshaderEnv = process.env.REMOTION_SWIFTSHADER;
const useSwiftshader =
  swiftshaderEnv === undefined
    ? true
    : !["0", "false", "no", "off"].includes(swiftshaderEnv.toLowerCase());

if (useSwiftshader) {
  flags["enable-unsafe-swiftshader"] = true;
} else {
  flags["ignore-gpu-blocklist"] = true;
}

if (process.env.REMOTION_CHROME_ARGS) {
  for (const raw of process.env.REMOTION_CHROME_ARGS.split(/\s+/)) {
    const token = raw.trim();
    if (!token) continue;
    const stripped = token.replace(/^--/, "");
    const eq = stripped.indexOf("=");
    const key = (eq === -1 ? stripped : stripped.slice(0, eq)).toLowerCase();
    if (
      !/^[a-z0-9][a-z0-9_-]*$/.test(key) ||
      key === "user-data-dir" ||
      key.startsWith("remote-debugging-")
    ) {
      continue;
    }
    flags[key] = eq === -1 ? true : stripped.slice(eq + 1);
  }
}

Config.setChromiumFlags(flags);
