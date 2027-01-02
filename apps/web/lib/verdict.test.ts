import { ShieldIndex, checkWithdrawal } from "@ail/core";
import { describe, expect, it } from "vitest";
import { headline, matchWord, shortSentence } from "./verdict";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 12);
const ev = (ageMs: number, amountZat: number, id: string) => ({ time: NOW - ageMs, amountZat, pool: "orchard" as const, txidPrefix: id });
const result = (events: ReturnType<typeof ev>[], amount: bigint, fee: bigint | null = null) => {
  const r = checkWithdrawal(amount, NOW, new ShieldIndex(events), fee);
  if (r.kind !== "result") throw new Error(r.kind);
  return r;
};

describe("verdict words", () => {
  it("a single recent match is high risk and says so plainly", () => {
    const r = result([ev(45 * 60_000, 1_248_312_000, "a"), ev(DAY, 500_000_000, "b")], 1_248_312_000n);
    expect(r.risk).toBe("high");
    expect(headline(r)).toBe("Someone could connect this withdrawal to a recent deposit.");
    expect(shortSentence(r)).toContain("Only 1 recent deposit fits this amount, the newest 45 minutes ago");
  });

  it("a crowd of ten or more blends in", () => {
    const r = result(Array.from({ length: 12 }, (_, i) => ev((i + 1) * DAY, 1_000_000_000, `c${i}`)), 1_000_000_000n);
    expect(r.risk).toBe("low");
    expect(headline(r)).toBe("This withdrawal blends in with the crowd.");
    expect(shortSentence(r)).toBe("12 deposits fit this amount. Yours hides in the crowd.");
  });

  it("a handful of older deposits is medium, and never called a crowd", () => {
    for (const n of [3, 4, 9]) {
      const r = result(Array.from({ length: n }, (_, i) => ev((8 + i) * DAY, 10_000_000_000, `o${i}`)), 10_000_000_000n);
      expect(r.risk).toBe("medium");
      expect(headline(r)).toBe("This withdrawal could be linked, though the link is weaker.");
      expect(shortSentence(r)).toBe(`${n} deposits fit, the newest 8 days ago. The link is weaker, but it is still there.`);
    }
    const ten = result(Array.from({ length: 10 }, (_, i) => ev((8 + i) * DAY, 10_000_000_000, `t${i}`)), 10_000_000_000n);
    expect(headline(ten)).toBe("This withdrawal blends in with the crowd.");
  });

  it("no match at all has nothing recent to tie it to", () => {
    const r = result([ev(DAY, 500_000_000, "b")], 777_777_000n);
    expect(headline(r)).toBe("No recent deposit matches this amount.");
    expect(shortSentence(r)).toContain("no recent deposit to tie it to");
  });

  it("says when the match is on the amount plus a fee, and whose fee it is", () => {
    const events = [ev(2 * 3_600_000, 300_003_000, "a"), ev(DAY, 500_000_000, "b")];
    // No fee given: found by adding a usual fee.
    const guessed = result(events, 300_000_000n);
    expect(guessed.risk).toBe("high");
    expect(shortSentence(guessed)).toContain("Only 1 recent deposit fits this amount once a usual 0.00003 ZEC fee is added, the newest 2 hours ago");
    // Fee given: the same deposit, by the person's own fee.
    const known = result(events, 300_000_000n, 3_000n);
    expect(shortSentence(known)).toContain("once your 0.00003 ZEC fee is added");
    // A different fee given: that total matches nothing, and no usual fee is tried.
    const other = result(events, 300_000_000n, 4_000n);
    expect(headline(other)).toBe("No recent deposit matches this amount.");
    expect(shortSentence(other)).toBe("Nothing deposited in the last 30 days has this amount plus your fee, so there is no recent deposit to tie it to.");
    // Fee of zero: the amount is the total.
    expect(shortSentence(result(events, 300_000_000n, 0n))).toBe("Nothing deposited in the last 30 days has this amount, so there is no recent deposit to tie it to.");
    expect(shortSentence(result(events, 777_000_000n))).toBe("Nothing deposited in the last 30 days has this amount, or this amount plus a usual fee, so there is no recent deposit to tie it to.");
  });

  it("counts read naturally", () => {
    expect(matchWord(1)).toBe("matching deposit");
    expect(matchWord(2)).toBe("matching deposits");
  });
});
