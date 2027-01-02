import { MATCH_SPAN_ZAT, type Crowd, type CrowdPoint } from "@ail/core";
import { describe, expect, it } from "vitest";
import { crowdSummary } from "./crowdSummary";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 21);
const AMOUNT = 14_774_714_597; // 147.74714597 ZEC

function crowd(points: CrowdPoint[]): Crowd {
  const span = Math.max(AMOUNT * 0.05, 300_000);
  return {
    lo: AMOUNT - span,
    hi: AMOUNT + MATCH_SPAN_ZAT + span,
    from: NOW - 30 * DAY,
    to: NOW,
    inBand: points.filter((p) => p.inBand).length,
    nearby: points.filter((p) => !p.inBand).length,
    points,
  };
}

const match = (ageMs: number): CrowdPoint => ({ time: NOW - ageMs, amountZat: AMOUNT, inBand: true });
const near = (ageMs: number, deltaZat: number): CrowdPoint => ({ time: NOW - ageMs, amountZat: AMOUNT + deltaZat, inBand: false });

describe("crowdSummary", () => {
  it("counts exact matches apart from deposits that are only close", () => {
    const s = crowdSummary(crowd([match(DAY), near(DAY, 900_000)]), "147.74714597");
    expect(s).toContain("1 deposit in the last 30 days is exactly 147.74714597 ZEC or that plus a usual fee");
    expect(s).toContain("1 more is close in amount but does not match");
    expect(s).toContain("not a crowd to hide in");
  });
  it("reads several matches and no neighbours", () => {
    const s = crowdSummary(crowd(Array.from({ length: 4 }, (_, i) => match((i + 1) * DAY))), "2.5");
    expect(s).toContain("4 deposits in the last 30 days are exactly 2.5 ZEC or that plus a usual fee");
    expect(s).toContain("0 more are close in amount but do not match");
  });
  it("groups thousands", () => {
    const s = crowdSummary(crowd([...Array.from({ length: 1200 }, (_, i) => match(i + 1)), ...Array.from({ length: 2345 }, (_, i) => near(i + 1, 40_000))]), "1.0");
    expect(s).toContain("1,200 deposits");
    expect(s).toContain("2,345 more are close");
  });
});
