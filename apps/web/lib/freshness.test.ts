import { describe, expect, it } from "vitest";
import { freshness, pausedNotice, PAUSED_MS, snapshotAge } from "./freshness";

describe("pausedNotice", () => {
  const at = "2026-12-16T22:55:29.535Z";
  const t = Date.parse(at);
  const HOUR = 3_600_000;

  it("stays quiet while the data is current or only a little stale", () => {
    expect(pausedNotice(at, null, t)).toBeNull();
    expect(pausedNotice(at, null, t + PAUSED_MS - 1)).toBeNull();
    expect(pausedNotice(at, t - HOUR, t + HOUR)).toBeNull();
  });

  it("names the UTC time the data stopped and what is missing", () => {
    const n = pausedNotice(at, null, t + 59 * HOUR);
    expect(n).toContain("16 Dec, 22:55 UTC");
    expect(n).toMatch(/not included/);
  });

  it("dates the pause by the newest deposit, not by a snapshot rebuilt later", () => {
    // Rebuilt on 19 Dec from data that ends on 16 Dec (what happened during the 3xpl stall).
    const rebuilt = "2026-12-19T15:17:00.000Z";
    const newest = Date.parse("2026-12-16T21:54:10.000Z");
    const n = pausedNotice(rebuilt, newest, Date.parse(rebuilt) + 17 * HOUR);
    expect(n).toContain("16 Dec, 21:54 UTC");
    expect(n).not.toContain("19 Dec");
  });

  it("calls the data paused when deposits stopped even if the snapshot is fresh", () => {
    const fresh = "2026-12-19T15:17:00.000Z";
    const newest = Date.parse("2026-12-16T21:54:10.000Z");
    expect(pausedNotice(fresh, newest, Date.parse(fresh) + 10 * 60_000)).toContain("16 Dec, 21:54 UTC");
  });

  it("ignores an unreadable timestamp", () => {
    expect(pausedNotice("not a date", null, t)).toBeNull();
  });
});

describe("freshness", () => {
  const at = Date.UTC(2026, 11, 20, 12);
  it("agrees with the nav's short form", () => {
    const made = new Date(at - (23 * 60 + 50) * 60_000).toISOString();
    expect(freshness(made, at)).toBe("updated 23 hours ago");
    expect(snapshotAge(made, at)).toBe("23h old");
  });
  it("switches to days after two days, like the nav", () => {
    expect(freshness(new Date(at - 3 * 86_400_000).toISOString(), at)).toBe("updated 3 days ago");
  });
});
