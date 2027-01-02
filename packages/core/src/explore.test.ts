import { describe, expect, it } from "vitest";
import { checkWithdrawal, crowdAround, formatZec, MATCH_SPAN_ZAT, pickCommonExample, pickRiskyExample, ShieldIndex, type ShieldEvent } from "./index";

const NOW = Date.parse("2026-10-16T12:00:00Z");
const H = 3_600_000;
let n = 0;
const ev = (amountZat: number, hoursAgo: number): ShieldEvent => ({ time: NOW - hoursAgo * H, amountZat, pool: "ironwood", txidPrefix: String(++n).padStart(12, "0") });

const crowd = Array.from({ length: 30 }, (_, i) => ev(99_985_000, 2 + i * 5));
const unique = ev(512_345_678, 3);
const index = new ShieldIndex([...crowd, unique, ev(700_000_000, 24 * 20)]);

describe("examples", () => {
  it("picks a risky example that really is high risk", () => {
    const p = pickRiskyExample(index, NOW, () => 0)!;
    expect(p).toBe(512_345_678);
    const r = checkWithdrawal(BigInt(p), NOW, index);
    expect(r.kind === "result" && r.risk).toBe("high");
  });

  it("picks a common example that really is low risk", () => {
    const p = pickCommonExample(index, NOW, () => 0)!;
    expect(p).toBe(99_985_000);
    const r = checkWithdrawal(BigInt(p), NOW, index);
    expect(r.kind === "result" && r.risk).toBe("low");
  });

  it("picks the same risky examples as checking every recent deposit in full", () => {
    // 3,000 deposits over two days: mostly crowds on round amounts, some unique.
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const events = Array.from({ length: 3000 }, () =>
      ev(rnd() < 0.8 ? [100_000_000, 250_000_000, 1_000_000_000][Math.floor(rnd() * 3)]! : 5_000_000 + Math.floor(rnd() * 900_000_000), 0.1 + rnd() * 47),
    );
    // The newest deposits: a pair (crowd of two, still high risk) and a triple (crowd of three, not).
    events.push(ev(333_333_333, 0.01), ev(333_333_333, 0.02), ev(444_444_444, 0.03), ev(444_444_444, 0.04), ev(444_444_444, 0.05));
    const big = new ShieldIndex(events);
    // The slow way: a full check of every recent deposit, newest first.
    const slow: number[] = [];
    for (const e of [...events].sort((a, b) => b.time - a.time)) {
      const p = e.amountZat;
      const r = checkWithdrawal(BigInt(p), NOW, big);
      if (r.kind === "result" && r.risk === "high") slow.push(p);
      if (slow.length >= 5) break;
    }
    expect(slow).toHaveLength(5);
    expect(slow.slice(0, 2)).toEqual([333_333_333, 333_333_333]);
    expect(slow).not.toContain(444_444_444);
    for (let i = 0; i < 5; i++) expect(pickRiskyExample(big, NOW, () => i / 5)).toBe(slow[i]);
  });

  it("returns null when nothing qualifies", () => {
    const empty = new ShieldIndex([]);
    expect(pickRiskyExample(empty, NOW)).toBeNull();
    expect(pickCommonExample(empty, NOW)).toBeNull();
  });
});

describe("crowdAround", () => {
  it("splits deposits into matching ones and nearby ones", () => {
    const c = crowdAround(index, 99_985_000, NOW);
    expect(c.inBand).toBe(30);
    expect(c.lo).toBeLessThan(99_985_000);
    expect(c.hi).toBeGreaterThan(99_985_000 + MATCH_SPAN_ZAT);
    expect(c.points.filter((p) => p.inBand)).toHaveLength(30);
  });

  it("matches only the amount and the amount plus a usual fee, not what lies between", () => {
    const p = 300_000_000;
    const idx = new ShieldIndex([ev(p, 1), ev(p + 3_000, 2), ev(p + 4_000, 3), ev(p + 15_000, 4), ev(p + 1, 5), ev(p + 10_000, 6), ev(p + 90_000, 7), ev(p - 3_000, 8)]);
    const c = crowdAround(idx, p, NOW);
    expect(c.inBand).toBe(4);
    expect(c.nearby).toBe(4);
    expect(c.points.filter((x) => x.inBand).map((x) => x.amountZat).sort((a, b) => a - b)).toEqual([p, p + 3_000, p + 4_000, p + 15_000]);
  });

  it("keeps the range in whole zatoshis, so it can be shown as ZEC", () => {
    // 5% of 73,891,895 is 3,694,594.75: the range used to carry the fraction and crash formatting.
    const c = crowdAround(index, 73_891_895, NOW);
    expect(Number.isInteger(c.lo)).toBe(true);
    expect(Number.isInteger(c.hi)).toBe(true);
    expect(() => formatZec(c.lo) + formatZec(c.hi)).not.toThrow();
  });

  it("samples nearby points but keeps every in-band one", () => {
    const many = new ShieldIndex([...Array.from({ length: 2000 }, (_, i) => ev(200_000_000 + (i % 400) * 10_000, 1 + (i % 600))), ev(200_000_000, 1)]);
    const c = crowdAround(many, 200_000_000, NOW, 100);
    expect(c.points.filter((p) => !p.inBand).length).toBeLessThanOrEqual(100);
    expect(c.points.filter((p) => p.inBand)).toHaveLength(c.inBand);
  });
});
