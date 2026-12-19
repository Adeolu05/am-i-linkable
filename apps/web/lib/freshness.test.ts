import { describe, expect, it } from "vitest";
import { pausedNotice, PAUSED_MS } from "./freshness";

describe("pausedNotice", () => {
  const at = "2026-12-16T22:55:29.535Z";
  const t = Date.parse(at);

  it("stays quiet while the data is current or only a little stale", () => {
    expect(pausedNotice(at, t)).toBeNull();
    expect(pausedNotice(at, t + PAUSED_MS - 1)).toBeNull();
  });

  it("names the UTC time the data stopped and what is missing", () => {
    const n = pausedNotice(at, t + 59 * 3_600_000);
    expect(n).toContain("16 Dec, 22:55 UTC");
    expect(n).toMatch(/not included/);
  });

  it("ignores an unreadable timestamp", () => {
    expect(pausedNotice("not a date", t)).toBeNull();
  });
});
