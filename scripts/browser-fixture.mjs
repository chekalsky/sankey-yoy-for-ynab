import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const directory = process.argv[2] || "dist";
const html = readFileSync(join(directory, "index.html"), "utf8");
const fixture = html.replace(
  "<head>",
  "<head><script>" + readFileSync("tests/browser-fixture.js", "utf8") + "</script>",
);
writeFileSync(
  join(directory, "check.html"),
  fixture,
);
writeFileSync(join(directory, "preview.html"), fixture);
// Keep the outer browser context stable while the fixture reloads its own page.
writeFileSync(
  join(directory, "reload-check.html"),
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Fictional reload regression check</title><style>body{margin:0}iframe{display:block;width:100%;height:1300px;border:0}</style><iframe title="Fictional YNAB reload and cache checks"></iframe><script>document.querySelector("iframe").src = "/check.html" + location.search;</script></html>',
);
