import { readFileSync, writeFileSync } from "node:fs";
const html = readFileSync("dist/index.html", "utf8");
writeFileSync(
  "dist/check.html",
  html.replace(
    "<head>",
    "<head><script>" +
      readFileSync("tests/browser-fixture.js", "utf8") +
      "</script>",
  ),
);
// Keep the outer browser context stable while the fixture reloads its own page.
writeFileSync(
  "dist/reload-check.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Fictional reload regression check</title><style>body{margin:0}iframe{display:block;width:100%;height:1300px;border:0}</style><iframe title="Fictional YNAB reload and cache checks"></iframe><script>document.querySelector("iframe").src = "/check.html" + location.search;</script></html>',
);
