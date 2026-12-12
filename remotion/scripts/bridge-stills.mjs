// usage: node scripts/bridge-stills.mjs [--comp <CompositionId>] <outPrefix> <frame,frame,...> [scale]  (bundles once, jpeg)
// BRIDGE_ENTRY=src/sandboxes/<name>/index.tsx renders a sandbox copy instead of the main project entry.
// Composition ID precedence: --comp <id> CLI flag > REMOTION_COMP env > COMP_ID env > "SEIntroShort".
import fs from "node:fs";
import path from "node:path";
if (process.env.REMOTION_TMP) {
  fs.mkdirSync(process.env.REMOTION_TMP, { recursive: true });
  process.env.TEMP = process.env.TMP = process.env.REMOTION_TMP;
}
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const rawArgs = process.argv.slice(2);
let cliComp = "";
const positional = [];
for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (a === "--comp" || a === "-c") {
    if (i + 1 >= rawArgs.length || rawArgs[i + 1].startsWith("-")) {
      console.error("Missing value for --comp");
      process.exit(1);
    }
    cliComp = rawArgs[++i];
  } else if (a.startsWith("--comp=")) {
    cliComp = a.slice("--comp=".length);
  } else {
    positional.push(a);
  }
}

const [prefix, frames, scale = "0.5"] = positional;
if (!prefix || !frames) {
  console.error("Usage: node scripts/bridge-stills.mjs [--comp <CompositionId>] <outPrefix> <frame,frame,...> [scale]");
  process.exit(1);
}
fs.mkdirSync(path.dirname(path.resolve(prefix + "0.jpg")), { recursive: true });

const browserExecutable =
  process.env.REMOTION_CHROME_EXE ||
  process.env.REMOTION_CHROME ||
  (["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => fs.existsSync(p)) ?? null);
const gl = process.env.REMOTION_GL || "angle";
const chromiumOptions = {
  gl,
  flags: { "enable-unsafe-swiftshader": true },
};
const compId = cliComp || process.env.REMOTION_COMP || process.env.COMP_ID || "SEIntroShort";
console.log(`Rendering stills for composition: ${compId}`);

const serveUrl = await bundle({
  entryPoint: path.resolve(process.env.BRIDGE_ENTRY || "src/index.ts"),
  publicDir: path.resolve("public"),
});
const composition = await selectComposition({
  serveUrl,
  id: compId,
  ...(browserExecutable ? { browserExecutable } : {}),
  chromiumOptions,
});
const onBrowserLog = (l) => {
  if (l.type === "error" || l.type === "warning") console.log(`[${l.type}]`, l.text.slice(0, 300));
};
for (const f of frames.split(",").map(Number)) {
  const t0 = Date.now();
  await renderStill({
    composition,
    serveUrl,
    frame: f,
    output: `${prefix}${f}.jpg`,
    imageFormat: "jpeg",
    jpegQuality: 88,
    scale: Number(scale),
    ...(browserExecutable ? { browserExecutable } : {}),
    chromiumOptions,
    timeoutInMilliseconds: 180000,
    onBrowserLog,
  });
  console.log("still", f, ((Date.now() - t0) / 1000).toFixed(1) + "s");
}
