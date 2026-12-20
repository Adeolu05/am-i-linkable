import { FEE_BAND_ZAT, type Crowd, type CrowdPoint } from "@ail/core";
import { describe, expect, it } from "vitest";
import { crowdSummary } from "./crowdSummary";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 21);
const AMOUNT = 14_774_714_597; // 147.74714597 ZEC

function crowd(points: CrowdPoint[]): Crowd {
  const span = Math.max(AMOUNT * 0.05, 3 * FEE_BAND_ZAT);
  return {
    lo: AMOUNT - span,
    hi: AMOUNT + FEE_BAND_ZAT + span,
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
  it("reads one match as standing out", () => {
    const s = crowdSummary(crowd([match(DAY), near(DAY, 900_000)]), "147.74714597");
    expect(s).toContain("1 deposit in the last 30 days falls in your matching zone");
    expect(s).toContain("1 more is nearby");
    expect(s).toContain("stands out");
  });
  it("reads a handful as a small crowd", () => {
    const s = crowdSummary(crowd(Array.from({ length: 4 }, (_, i) => match((i + 1) * DAY))), "2.5");
    expect(s).toContain("4 deposits in the last 30 days fall");
    expect(s).toContain("0 more are nearby");
    expect(s).toContain("small crowd");
  });
  it("reads ten or more as a crowd", () => {
    const s = crowdSummary(crowd(Array.from({ length: 10 }, (_, i) => match((i + 1) * DAY))), "1.0");
    expect(s).toContain("10 deposits in the last 30 days fall");
    expect(s).toContain("large crowd");
  });
});
