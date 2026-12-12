import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
it("ships a visible boot fallback and forbids remote scripts, frames and workers", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const headers = readFileSync(
    new URL("../public/_headers", import.meta.url),
    "utf8",
  );
  expect(html).toContain("Loading the app");
  expect(html).toContain("<noscript>");
  expect(headers).toContain("script-src 'self';");
  expect(headers).toContain("connect-src 'self' https://api.ynab.com;");
  expect(headers).toContain("worker-src 'none'");
  expect(headers).not.toMatch(/analytics|google|sentry/i);
});
