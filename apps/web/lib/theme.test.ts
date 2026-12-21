import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The light theme is written twice in globals.css: once for devices that
// prefer light, once for the header toggle. They must never drift apart.
const css = readFileSync(path.join(__dirname, "../app/globals.css"), "utf8");
const block = (selector: string) => {
  const at = css.indexOf(selector);
  expect(at, `${selector} is missing`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return body.split("\n").map((l) => l.trim()).filter(Boolean).sort();
};

describe("light theme", () => {
  it("is the same whether it comes from the device or the toggle", () => {
    const device = block(':root:not([data-theme="dark"])');
    const toggle = block(':root[data-theme="light"]');
    expect(device.length).toBeGreaterThan(10);
    expect(toggle).toEqual(device);
  });
});
