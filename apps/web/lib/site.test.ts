import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ICON_DATA_URL } from "./site";

describe("tab icon", () => {
  it("is the same drawing as public/icon.svg, written inline", () => {
    const file = readFileSync(path.join(__dirname, "../public/icon.svg"), "utf8").trim().replace(/>\s+</g, "><");
    expect(ICON_DATA_URL.startsWith("data:image/svg+xml,")).toBe(true);
    expect(decodeURIComponent(ICON_DATA_URL.slice("data:image/svg+xml,".length))).toBe(file);
  });
});
