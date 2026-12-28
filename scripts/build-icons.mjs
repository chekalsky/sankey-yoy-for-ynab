// Run with Node and ImageMagick 7 after changing the shared SVG mark.
// The generated icons are committed, so normal builds need no image tools.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../public/", import.meta.url));
const svg = readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8");
writeFileSync(
  new URL("../public/safari-pinned-tab.svg", import.meta.url),
  svg.replaceAll(/fill="#[\da-f]{6}"/gi, 'fill="#000000"'),
);

function render(...args) {
  execFileSync("magick", [
    "-background", "none", "-density", "3840", "msvg:favicon.svg",
    "-strip", "-depth", "8", ...args,
  ], { cwd });
}

for (const size of [16, 32, 48, 96]) {
  render("-resize", String(size), `PNG32:favicon-${size}x${size}.png`);
}
render("-define", "icon:auto-resize=64,48,32,24,16", "favicon.ico");

// Keep the full mark within the circular safe area of a maskable icon.
for (const [file, size, scale] of [
  ["apple-touch-icon", 180, 0.8],
  ["android-chrome-192x192", 192, 0.8],
  ["android-chrome-512x512", 512, 0.8],
  ["maskable-icon-512x512", 512, 0.62],
  ["mstile-150x150", 150, 0.8],
]) {
  render(
    "-resize", String(Math.round(size * scale)),
    "-background", "white", "-gravity", "center", "-extent", `${size}x${size}`,
    "-alpha", "remove", `PNG24:${file}.png`,
  );
}
