import { checkWithdrawal, ShieldIndex } from "@ail/core";
import { describe, expect, it } from "vitest";
import { poolLayout, scatter } from "./pool";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 12);
const ev = (ageDays: number, amountZat: number, id: string) => ({ time: NOW - ageDays * DAY, amountZat, pool: "orchard" as const, txidPrefix: id });

describe("poolLayout", () => {
  const index = new ShieldIndex([
    ev(0.5, 250_000_000, "aaaaaaaaaaaa"),
    ev(3, 250_000_000, "bbbbbbbbbbbb"),
    ev(5, 250_000_000 + 1, "cccccccccccc"),
    ev(12, 100_000_000, "dddddddddddd"),
    ev(40, 250_000_000, "eeeeeeeeeeee"),
    ev(2, 400_003_000, "ffffffffffff"),
  ]);

  it("matches the same deposits the check counts, newest first", () => {
    const r = checkWithdrawal(250_000_000n, NOW, index);
    if (r.kind !== "result") throw new Error("expected a result");
    const l = poolLayout(index, NOW, r.poolAmountZat);
    expect(r.anonymitySet).toBe(3);
    expect(l.matches).toBe(3);
    expect(l.hits).toHaveLength(3);
    expect(l.hits[0]!.x).toBeGreaterThan(l.hits[1]!.x);
  });

  it("lights the deposit found by adding a usual fee, when that reading decides the result", () => {
    const r = checkWithdrawal(400_000_000n, NOW, index);
    if (r.kind !== "result") throw new Error("expected a result");
    expect(r).toMatchObject({ anonymitySet: 1, feeZat: 3_000, poolAmountZat: 400_003_000 });
    expect(poolLayout(index, NOW, r.poolAmountZat).matches).toBe(1);
    // The amount as typed matches nothing, and a near miss is not lit.
    expect(poolLayout(index, NOW, 400_000_000).matches).toBe(0);
    expect(poolLayout(index, NOW, 250_000_001 - 1).matches).toBe(3);
  });

  it("stretches the frame instead of dropping matches when the data is older than 30 days", () => {
    const l = poolLayout(index, NOW, 250_000_000);
    for (const p of l.hits) expect(p.x).toBeGreaterThanOrEqual(0);
    expect(Math.min(...l.hits.map((p) => p.x))).toBe(0);
  });

  it("puts time across (now on the right) and keeps every dot inside the frame", () => {
    const l = poolLayout(index, NOW, null);
    expect(l.idle).toHaveLength(6);
    expect(l.hits).toHaveLength(0);
    for (const p of l.idle) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0.06);
      expect(p.y).toBeLessThanOrEqual(0.94);
    }
    // The oldest deposit here is 40 days old, so the frame is 40 days wide.
    expect(Math.max(...l.idle.map((p) => p.x))).toBeCloseTo(1 - 0.5 / 40, 5);
  });

  it("samples the idle dots and caps the threads", () => {
    const many = new ShieldIndex(Array.from({ length: 2000 }, (_, i) => ev((i % 29) + 0.1, 100_000_000, `id${i}`)));
    const l = poolLayout(many, NOW, 100_000_000, { maxIdle: 300, maxHits: 50 });
    expect(l.idle.length).toBeLessThanOrEqual(300);
    expect(l.hits).toHaveLength(50);
    expect(l.matches).toBe(2000);
  });

  it("places a deposit in the same spot every time", () => {
    expect(scatter("7300d2df8b84")).toBe(scatter("7300d2df8b84"));
    expect(scatter("7300d2df8b84")).not.toBe(scatter("7300d2df8b85"));
  });

  it("draws the same picture before and after the transaction ids arrive", () => {
    const withIds = [ev(1, 250_000_000, "aaaaaaaaaaaa"), ev(2, 250_050_000, "bbbbbbbbbbbb"), ev(3, 990_000_000, "cccccccccccc")];
    const without = withIds.map((e) => ({ ...e, txidPrefix: "" }));
    expect(poolLayout(new ShieldIndex(without), NOW, 250_000_000)).toEqual(poolLayout(new ShieldIndex(withIds), NOW, 250_000_000));
  });
});
