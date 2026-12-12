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
