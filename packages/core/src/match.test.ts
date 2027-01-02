import { describe, expect, it } from "vitest";
import {
  checkWithdrawal,
  COMMON_SET_SIZE,
  decidingView,
  decodeShields,
  DUST_MESSAGE,
  encodeShields,
  formatZec,
  MATCH_SPAN_ZAT,
  MAX_FEE_ZAT,
  parseFeeToZat,
  parseZecToZat,
  poolSideAmounts,
  riskAfter,
  riskFor,
  ShieldIndex,
  USUAL_FEES_ZAT,
  viewsFor,
  type ShieldEvent,
} from "./index";

const NOW = Date.parse("2026-10-14T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ZEC = 100_000_000;

let seq = 0;
function shield(amountZat: number, ageMs: number, pool: ShieldEvent["pool"] = "ironwood"): ShieldEvent {
  seq++;
  return { time: NOW - ageMs, amountZat, pool, txidPrefix: seq.toString(16).padStart(12, "0") };
}

/** Background noise: deposits far from the amounts under test. */
const noise = Array.from({ length: 50 }, (_, i) => shield(7 * ZEC + i * 3_333_337, (i + 1) * DAY / 3));

const result = (zat: bigint | number, events: ShieldEvent[]) => {
  const r = checkWithdrawal(BigInt(zat), NOW, events);
  if (r.kind !== "result") throw new Error(`expected a result, got ${r.kind}`);
  return r;
};
/** The same, with the fee the wallet shows. */
const result2 = (zat: bigint | number, events: ShieldEvent[], fee: bigint) => {
  const r = checkWithdrawal(BigInt(zat), NOW, events, fee);
  if (r.kind !== "result") throw new Error(`expected a result, got ${r.kind}`);
  return r;
};

describe("parseZecToZat", () => {
  it("converts exactly, without floating point", () => {
    expect(parseZecToZat("1")).toEqual({ ok: true, zat: 100_000_000n });
    expect(parseZecToZat("0.1")).toEqual({ ok: true, zat: 10_000_000n });
    expect(parseZecToZat("0.3")).toEqual({ ok: true, zat: 30_000_000n }); // 0.1 + 0.2 trap
    expect(parseZecToZat("0.00000001")).toEqual({ ok: true, zat: 1n });
    expect(parseZecToZat("1.23456789")).toEqual({ ok: true, zat: 123_456_789n });
    expect(parseZecToZat(".5")).toEqual({ ok: true, zat: 50_000_000n });
    expect(parseZecToZat("2.")).toEqual({ ok: true, zat: 200_000_000n });
    expect(parseZecToZat(" 1,000.5 ")).toEqual({ ok: true, zat: 100_050_000_000n });
    expect(parseZecToZat("21000000")).toEqual({ ok: true, zat: 2_100_000_000_000_000n });
  });

  it("rejects bad input with a readable error", () => {
    for (const bad of ["", " ", ".", "abc", "1.2.3", "-1", "1e5", "1,00", "0x10", "1.123456789", "0", "0.00000000", "21000000.00000001"]) {
      const r = parseZecToZat(bad);
      expect(r.ok, bad).toBe(false);
    }
    expect(parseZecToZat("1.123456789")).toMatchObject({ error: expect.stringMatching(/8 decimal places/) });
  });

  it("round-trips through formatZec", () => {
    expect(formatZec(123_456_789n)).toBe("1.23456789");
    expect(formatZec(100_000_000)).toBe("1.0");
    expect(formatZec(985_000)).toBe("0.00985");
    expect(formatZec(100_050_000_000n)).toBe("1,000.5");
  });
});

describe("parseFeeToZat", () => {
  it("reads an empty field as unknown, zero as zero, and a fee exactly", () => {
    for (const blank of ["", " ", "\t"]) expect(parseFeeToZat(blank)).toEqual({ ok: true, zat: null });
    for (const zero of ["0", "0.0", "0.", ".0", "00.000", "0.00000000"]) expect(parseFeeToZat(zero), zero).toEqual({ ok: true, zat: 0n });
    expect(parseFeeToZat("0.00003")).toEqual({ ok: true, zat: 3_000n });
    expect(parseFeeToZat(" 0.00015 ")).toEqual({ ok: true, zat: 15_000n });
    expect(parseFeeToZat("0.00000001")).toEqual({ ok: true, zat: 1n });
    expect(parseFeeToZat("0.01")).toEqual({ ok: true, zat: MAX_FEE_ZAT });
  });

  it("rejects anything else with a readable error, and a fee too large to be one", () => {
    for (const bad of [".", "abc", "-0.00003", "1e-5", "0,00003", "0x10", "0.000000001", "3000 zat"]) expect(parseFeeToZat(bad).ok, bad).toBe(false);
    expect(parseFeeToZat("0.000000001")).toMatchObject({ error: expect.stringMatching(/8 decimal places/) });
    expect(parseFeeToZat("abc")).toMatchObject({ error: expect.stringMatching(/for example 0\.00003/) });
    for (const big of ["0.01000001", "0.03", "1", "3000", "21000001"]) expect(parseFeeToZat(big), big).toMatchObject({ ok: false, error: expect.stringMatching(/too large for a network fee/) });
  });
});

describe("riskFor", () => {
  it("follows the documented table", () => {
    expect(riskFor(0, null)).toBe("low");
    expect(riskFor(1, HOUR)).toBe("high");
    expect(riskFor(2, 6 * DAY)).toBe("high");
    expect(riskFor(1, 8 * DAY)).toBe("medium");
    expect(riskFor(5, DAY)).toBe("medium");
    expect(riskFor(3, 8 * DAY)).toBe("medium");
    expect(riskFor(9, 29 * DAY)).toBe("medium");
    expect(riskFor(COMMON_SET_SIZE, HOUR)).toBe("low");
  });
});

describe("checkWithdrawal", () => {
  it("unique exact match from a few hours ago is high", () => {
    const target = 2 * ZEC + 34_567_891;
    const r = result(target, [...noise, shield(target, 3 * HOUR, "sapling")]);
    expect(r.risk).toBe("high");
    expect(r.exactCount).toBe(1);
    expect(r.anonymitySet).toBe(1);
    expect(r.matches).toHaveLength(1);
    expect(r.matches[0]).toMatchObject({ kind: "exact", pool: "sapling", differenceZat: 0 });
    expect(r.reasons.join(" ")).toMatch(/may be linkable/);
    expect(r.reasons.join(" ")).not.toMatch(/is linked/);
    expect(r.reasons.join(" ")).toMatch(/3 hours ago/);
  });

  it("a common amount is described as typed when a smaller crowd sits one fee above it", () => {
    const many = (amount: number, n: number) => Array.from({ length: n }, (_, i) => shield(amount, (i + 1) * HOUR));
    const r = result(41_652_468, [...noise, ...many(41_652_468, 54), ...many(41_656_468, 20)]);
    expect(r).toMatchObject({ risk: "low", anonymitySet: 54, feeZat: 0, poolAmountZat: 41_652_468 });
    expect(r.reasons).toEqual(["54 recent deposits are exactly 0.41652468 ZEC, so a withdrawal of this size blends in with many others."]);
  });

  it("a common amount is low", () => {
    const common = 99_985_000;
    const crowd = Array.from({ length: 40 }, (_, i) => shield(common, (i + 1) * HOUR));
    const r = result(common, [...noise, ...crowd]);
    expect(r.risk).toBe("low");
    expect(r.anonymitySet).toBe(40);
    expect(r.suggestions).toEqual({});
  });

  it("an old unique match is lower than a fresh one", () => {
    const target = 3 * ZEC + 1_234_567;
    const fresh = result(target, [...noise, shield(target, 2 * HOUR)]);
    const old = result(target, [...noise, shield(target, 20 * DAY)]);
    expect(fresh.risk).toBe("high");
    expect(old.risk).toBe("medium");
    expect(old.reasons.join(" ")).toMatch(/20 days ago/);
  });

  it("matches the amount plus a usual fee, and nothing in between", () => {
    const deposit = 5 * ZEC + 777_777;
    const events = [...noise, shield(deposit, 5 * HOUR)];
    // Typed: what should arrive. The pool pays that plus the fee, which is the deposit exactly.
    for (const fee of USUAL_FEES_ZAT) {
      const arrives = result(deposit - fee, events);
      expect(arrives).toMatchObject({ risk: "high", anonymitySet: 1, exactCount: 0, feeZat: fee, poolAmountZat: deposit });
      expect(arrives.matches[0]).toMatchObject({ kind: "near", differenceZat: fee, amountZat: deposit });
      expect(arrives.reasons.join(" ")).toContain(`plus a usual ${formatZec(fee)} ZEC fee`);
    }

    // The first version counted every deposit up to 100,000 zat above the amount. None of these is a match now.
    for (const off of [1, 2_999, 3_001, 14_999, 15_001, 50_000, 100_000]) {
      const r = result(deposit - off, events);
      expect(r, String(off)).toMatchObject({ risk: "low", anonymitySet: 0, matches: [] });
    }

    // A deposit smaller than the withdrawal cannot have funded it.
    const smaller = result(deposit + 1, events);
    expect(smaller.anonymitySet).toBe(0);
  });

  it("does not let deposits of nearby amounts pass for a crowd", () => {
    // One deposit of exactly the amount, an hour ago, among 30 deposits a little larger.
    // The first version counted 31 matches and called this low.
    const target = 1 * ZEC + 23_456_789;
    const near = Array.from({ length: 30 }, (_, i) => shield(target + 1_000 + i * 3_001, (i + 2) * HOUR));
    const r = result(target, [...noise, ...near, shield(target, HOUR)]);
    expect(r).toMatchObject({ risk: "high", anonymitySet: 1, exactCount: 1, feeZat: 0 });
    expect(r.matches).toHaveLength(1);
  });

  it("is as risky as its riskiest reading, and says which reading is safe", () => {
    // 40 deposits of exactly 1 ZEC, and one of 1 ZEC plus the 3,000-zat fee two hours ago.
    const crowd = Array.from({ length: 40 }, (_, i) => shield(ZEC, (i + 3) * HOUR));
    const r = result(ZEC, [...noise, ...crowd, shield(ZEC + 3_000, 2 * HOUR)]);
    expect(r).toMatchObject({ risk: "high", anonymitySet: 1, exactCount: 40, feeZat: 3_000, poolAmountZat: ZEC + 3_000, newestAgeMs: 2 * HOUR });
    expect(r.views.map((v) => [v.feeZat, v.count, v.risk])).toEqual([
      [0, 40, "low"],
      [3_000, 1, "high"],
      [4_000, 0, "low"],
      [15_000, 0, "low"],
    ]);
    // The table lists the deciding reading's deposits, not the crowd's.
    expect(r.matches).toHaveLength(1);
    expect(r.reasons.join(" ")).toContain("If exactly 1.0 ZEC leaves the pool, fee included, 40 deposits match and it blends in.");
    // Waiting a week turns the fresh single deposit into an old one: medium, never low.
    expect(r.suggestions.wait?.find((s) => s.afterDays === 7)?.risk).toBe("medium");
    expect(riskAfter(r.views, 30 * DAY)).toBe("medium");
  });

  it("returns the dust message at or below 0.001 ZEC", () => {
    expect(checkWithdrawal(100_000n, NOW, noise)).toEqual({ kind: "dust", message: DUST_MESSAGE });
    expect(checkWithdrawal(1n, NOW, noise)).toEqual({ kind: "dust", message: DUST_MESSAGE });
    expect(checkWithdrawal(100_001n, NOW, noise).kind).toBe("result");
  });

  it("handles empty data honestly", () => {
    expect(checkWithdrawal(5n * BigInt(ZEC), NOW, [])).toMatchObject({ kind: "no-data" });
  });

  it("no match at all is low, and says which fees were tried", () => {
    const r = result(123_456_789_012, noise);
    expect(r).toMatchObject({ risk: "low", anonymitySet: 0, matches: [] });
    expect(r.reasons).toEqual([
      "No deposit into the shielded pools in the last 30 days is exactly 1,234.56789012 ZEC, or 1,234.56789012 ZEC plus a usual fee.",
      "Fees tried: 0.00003, 0.00004 and 0.00015 ZEC. If your wallet shows a different fee, enter it for an exact answer.",
    ]);
    // With the fee given, nothing was guessed, so there is nothing to add.
    expect(result2(123_456_789_012, noise, 3_000n).reasons).toHaveLength(1);
  });

  it("suggests waiting only when it lowers the risk, and shows the projection", () => {
    const target = 4 * ZEC + 4_444_444;
    const r = result(target, [...noise, shield(target, DAY)]);
    expect(r.suggestions.wait?.find((s) => s.afterDays === 7)?.risk).toBe("medium");
    expect(r.suggestions.wait?.[0]).toEqual({ afterDays: 1, risk: "high" });
  });

  it("a few old deposits are medium, get a better amount, and are not told that waiting fixes it", () => {
    const target = 20 * ZEC;
    const crowd = Array.from({ length: 25 }, (_, i) => shield(19 * ZEC, (i + 2) * HOUR));
    const r = result(target, [...crowd, ...[18, 20, 25, 27].map((d) => shield(target, d * DAY))]);
    expect(r).toMatchObject({ risk: "medium", anonymitySet: 4 });
    expect(r.reasons.join(" ")).toMatch(/may be linkable to them, though the time gap weakens the link/);
    expect(r.suggestions.commonAmounts?.[0]?.anonymitySet).toBeGreaterThanOrEqual(COMMON_SET_SIZE);
    expect(r.suggestions.wait).toBeUndefined();
  });

  it("suggests lower totals that many deposits share exactly", () => {
    const common = 2 * ZEC - 15_000; // 1.99985
    const crowd = Array.from({ length: 25 }, (_, i) => shield(common, (i + 2) * HOUR));
    const target = 2 * ZEC + 12_345_678; // unique, recent
    const events = [...noise, ...crowd, shield(target, HOUR)];
    const r = result(target, events);
    expect(r.risk).toBe("high");
    // No fee given: the suggestion is the total itself, to be checked with a fee of 0.
    expect(r.suggestions.commonAmounts).toEqual([{ amountZat: common, poolAmountZat: common, anonymitySet: 25 }]);
    expect(result2(common, events, 0n)).toMatchObject({ risk: "low", anonymitySet: 25 });
  });

  it("with the fee given, checks that one total and guesses nothing", () => {
    // 40 deposits of exactly 1 ZEC, one of 1.00003 two hours ago, one of 1.00005 a day ago.
    const crowd = Array.from({ length: 40 }, (_, i) => shield(ZEC, (i + 3) * HOUR));
    const events = [...noise, ...crowd, shield(ZEC + 3_000, 2 * HOUR), shield(ZEC + 5_000, DAY)];
    // Fee 0: the amount is the total, and only the crowd of 40 counts.
    const total = result2(ZEC, events, 0n);
    expect(total).toMatchObject({ risk: "low", anonymitySet: 40, feeZat: 0, feeKnown: true, poolAmountZat: ZEC });
    expect(total.views).toHaveLength(1);
    // A fee no usual-fee guess covers is still checked exactly.
    const odd = result2(ZEC, events, 5_000n);
    expect(odd).toMatchObject({ risk: "high", anonymitySet: 1, feeZat: 5_000, feeKnown: true, poolAmountZat: ZEC + 5_000, exactCount: 40 });
    expect(odd.matches[0]).toMatchObject({ kind: "near", differenceZat: 5_000 });
    expect(odd.reasons.join(" ")).toContain("exactly 1.00005 ZEC (1.0 ZEC plus your 0.00005 ZEC fee)");
    expect(odd.views).toHaveLength(1);
    // A fee whose total matches nothing: no match, whatever the usual fees would have found.
    const none = result2(ZEC, events, 7_000n);
    expect(none).toMatchObject({ risk: "low", anonymitySet: 0, matches: [] });
    expect(none.reasons[0]).toBe("No deposit into the shielded pools in the last 30 days is exactly 1.00007 ZEC (1.0 ZEC plus your 0.00007 ZEC fee).");
    // Without the fee, the same amount is as risky as its riskiest reading.
    expect(result(ZEC, events)).toMatchObject({ risk: "high", feeZat: 3_000, feeKnown: false });
  });

  it("with the fee given, suggests amounts whose total with that fee blends in", () => {
    const crowd = Array.from({ length: 25 }, (_, i) => shield(2 * ZEC, (i + 2) * HOUR));
    const target = 2 * ZEC + 12_345_678;
    const events = [...noise, ...crowd, shield(target + 3_000, HOUR)];
    const r = result2(target, events, 3_000n);
    expect(r.risk).toBe("high");
    // 1.99997 + 0.00003 = 2 ZEC exactly: the crowd of 25.
    expect(r.suggestions.commonAmounts).toEqual([{ amountZat: 2 * ZEC - 3_000, poolAmountZat: 2 * ZEC, anonymitySet: 25 }]);
    expect(result2(2 * ZEC - 3_000, events, 3_000n)).toMatchObject({ risk: "low", anonymitySet: 25 });
  });

  it("suggests a total even when the same number typed as what arrives would be risky", () => {
    // A crowd of 25 at 2 ZEC, and a single deposit of 2 ZEC plus the 3,000-zat fee.
    const crowd = Array.from({ length: 25 }, (_, i) => shield(2 * ZEC, (i + 2) * HOUR));
    const target = 2 * ZEC + 12_345_678;
    const events = [...noise, ...crowd, shield(2 * ZEC + 3_000, 4 * HOUR), shield(target, HOUR)];
    const r = result(target, events);
    expect(r.suggestions.commonAmounts).toEqual([{ amountZat: 2 * ZEC, poolAmountZat: 2 * ZEC, anonymitySet: 25 }]);
    // As a total (fee 0) it blends in; typed with no fee given, the riskiest reading still decides.
    expect(result2(2 * ZEC, events, 0n)).toMatchObject({ risk: "low", anonymitySet: 25 });
    expect(result(2 * ZEC, events)).toMatchObject({ risk: "high", feeZat: 3_000 });
  });

  it("orders suggestions by crowd, then by closeness to the plan, and keeps three", () => {
    const many = (amount: number, n: number) => Array.from({ length: n }, (_, i) => shield(amount, (i + 2) * HOUR));
    const target = 1 * ZEC + 53_804_745; // 1.53804745, unique and recent
    const events = [...noise, ...many(99_960_000, 60), ...many(80_000_000, 30), ...many(90_000_000, 30), ...many(85_000_000, 12), ...many(70_000_000, 50), shield(target, HOUR)];
    const picks = result(target, events).suggestions.commonAmounts ?? [];
    // 0.7 ZEC is under half the plan, so it is not offered; 0.85 ZEC is the fourth crowd.
    expect(picks.map((c) => [c.amountZat, c.anonymitySet])).toEqual([[99_960_000, 60], [90_000_000, 30], [80_000_000, 30]]);
  });

  it("does not treat deposits of slightly different amounts as one crowd to aim for", () => {
    // 60 deposits around 0.9996 ZEC, but no more than 9 of any one amount: no amount here blends in.
    const crowd = Array.from({ length: 60 }, (_, i) => shield(99_960_000 + (i % 7) * 1_111, (i + 2) * HOUR));
    const target = 1 * ZEC + 53_804_745;
    const r = result(target, [...noise, ...crowd, shield(target, HOUR)]);
    expect(r.suggestions.commonAmounts).toBeUndefined();
  });

  it("offers a split only when no single common amount is close", () => {
    const a = 3 * ZEC; // crowd of 30
    const b = 2 * ZEC; // crowd of 30
    const crowds = [...Array.from({ length: 30 }, (_, i) => shield(a, (i + 2) * HOUR)), ...Array.from({ length: 30 }, (_, i) => shield(b, (i + 3) * HOUR))];
    const target = 5 * ZEC; // unique deposit of exactly 5 ZEC an hour ago
    const r = result(target, [...noise, ...crowds, shield(target, HOUR)]);
    expect(r.risk).toBe("high");
    expect(r.suggestions.split?.map((s) => s.amountZat).sort()).toEqual([b, a].sort());
    // With a known fee each part is what to enter: the crowd's total less the fee, and the parts still fit the plan.
    const withFee = result2(target - 3_000, [...noise, ...crowds, shield(target, HOUR)], 3_000n);
    expect(withFee.risk).toBe("high");
    expect(withFee.suggestions.split?.map((s) => [s.amountZat, s.poolAmountZat]).sort()).toEqual([[b - 3_000, b], [a - 3_000, a]].sort());

    // If a common amount within 5% exists, no split is offered.
    const near = Array.from({ length: 20 }, (_, i) => shield(target - 10 * 1_000_000, (i + 2) * HOUR)); // 4.9 ZEC
    const r2 = result(target, [...noise, ...crowds, ...near, shield(target, HOUR)]);
    expect(r2.suggestions.split).toBeUndefined();
  });

  it("ignores deposits in the future relative to now", () => {
    const target = 6 * ZEC + 1;
    const r = result(target, [...noise, { ...shield(target, 0), time: NOW + HOUR }]);
    expect(r.anonymitySet).toBe(0);
  });
});

describe("views of a planned amount", () => {
  it("reads the amount as typed and with each usual fee, in that order", () => {
    expect(USUAL_FEES_ZAT).toEqual([3_000, 4_000, 15_000]);
    expect(MATCH_SPAN_ZAT).toBe(Math.max(...USUAL_FEES_ZAT));
    expect(poolSideAmounts(ZEC)).toEqual([ZEC, ZEC + 3_000, ZEC + 4_000, ZEC + 15_000]);
    // With the fee known there is one reading; zero means the amount is the total.
    expect(poolSideAmounts(ZEC, 5_000)).toEqual([ZEC + 5_000]);
    expect(poolSideAmounts(ZEC, 0)).toEqual([ZEC]);
  });

  it("counts exact deposits per view and leaves out ones stamped after now", () => {
    const idx = new ShieldIndex([shield(ZEC, 2 * HOUR), shield(ZEC, 9 * HOUR), shield(ZEC + 4_000, 3 * DAY), { ...shield(ZEC, 0), time: NOW + HOUR }, shield(ZEC + 1, HOUR)]);
    expect(viewsFor(idx, ZEC, NOW)).toEqual([
      { feeZat: 0, poolAmountZat: ZEC, count: 2, newestAgeMs: 2 * HOUR, risk: "high" },
      { feeZat: 3_000, poolAmountZat: ZEC + 3_000, count: 0, newestAgeMs: null, risk: "low" },
      { feeZat: 4_000, poolAmountZat: ZEC + 4_000, count: 1, newestAgeMs: 3 * DAY, risk: "high" },
      { feeZat: 15_000, poolAmountZat: ZEC + 15_000, count: 0, newestAgeMs: null, risk: "low" },
    ]);
  });

  it("decides by risk, then the smaller crowd, then the newer deposit; an empty view never hides a crowd", () => {
    const v = (feeZat: number, count: number, newestAgeMs: number | null) => ({ feeZat, poolAmountZat: ZEC + feeZat, count, newestAgeMs, risk: riskFor(count, newestAgeMs) });
    expect(decidingView([v(0, 40, HOUR), v(3_000, 5, HOUR), v(4_000, 1, HOUR)]).feeZat).toBe(4_000); // high beats medium beats low
    expect(decidingView([v(0, 2, HOUR), v(3_000, 1, DAY)]).feeZat).toBe(3_000); // both high: the smaller crowd
    expect(decidingView([v(0, 1, DAY), v(3_000, 1, HOUR)]).feeZat).toBe(3_000); // same crowd: the newer deposit
    expect(decidingView([v(0, 0, null), v(3_000, 12, HOUR), v(4_000, 40, HOUR)]).feeZat).toBe(3_000); // all low: the smallest real crowd
    expect(decidingView([v(0, 0, null), v(3_000, 0, null)]).feeZat).toBe(0);
    // All low and the amount as typed has a crowd of its own: say that, not the smaller crowd one fee up.
    expect(decidingView([v(0, 54, HOUR), v(3_000, 0, null), v(4_000, 20, HOUR)]).feeZat).toBe(0);
    // But a risky reading still decides, whatever the crowd as typed.
    expect(decidingView([v(0, 54, HOUR), v(4_000, 2, HOUR)]).feeZat).toBe(4_000);
  });
});

describe("ShieldIndex and the wire format", () => {
  it("counts amounts in a range", () => {
    const idx = new ShieldIndex([shield(10, 1), shield(10, 2), shield(20, 3), shield(30, 4)]);
    expect(idx.countBetween(10, 20)).toBe(3);
    expect(idx.countBetween(11, 29)).toBe(1);
    expect(idx.distinctAmountsBetween(0, 100)).toEqual([10, 20, 30]);
    expect(idx.exact(10)).toHaveLength(2);
    expect(idx.exact(11)).toEqual([]);
  });

  it("encodes compactly, sends only a 12-character txid prefix, and decodes back", () => {
    const full = "ab".repeat(32);
    const events = [shield(985_000, 2 * HOUR, "sapling"), shield(99_975_000, HOUR, "ironwood")].map(({ txidPrefix: _, ...e }) => ({ ...e, txid: full }));
    const payload = encodeShields(events, { generatedAt: "2026-10-14T12:00:00.000Z", tipHeight: 3_517_499, windowDays: 30 });
    expect(payload.rows[0]).toEqual([0, 985_000, 1, "abababababab"]);
    expect(JSON.stringify(payload)).not.toContain(full);
    const back = decodeShields(JSON.parse(JSON.stringify(payload)));
    expect(back[0]!.txidPrefix).toBe("abababababab");
    expect(back.map((e) => [Math.floor(e.time / 1000), e.amountZat, e.pool])).toEqual(
      events.map((e) => [Math.floor(e.time / 1000), e.amountZat, e.pool]),
    );
  });
});
