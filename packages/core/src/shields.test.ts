import { describe, expect, it } from "vitest";
import {
  applyShieldsV2Txids,
  decodeShields,
  decodeShieldsV2,
  encodeShields,
  parseShieldsV2Head,
  shieldsV2Text,
  type FullShieldEvent,
  type Pool,
  type ShieldsPayload,
} from "./index";

// 500 made-up deposits, some sharing a second and an amount.
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join("");
const POOLS: Pool[] = ["sprout", "sapling", "orchard", "ironwood"];
const events: FullShieldEvent[] = Array.from({ length: 500 }, () => ({
  time: (1_795_000_000 + Math.floor(rnd() * 2_592_000)) * 1000,
  amountZat: rnd() < 0.5 ? 1_000_000_000 : 1 + Math.floor(rnd() * 2_000_000_000_000),
  pool: POOLS[Math.floor(rnd() * 4)]!,
  txid: hex(64),
}));
const v1: ShieldsPayload = encodeShields(events, { generatedAt: "2026-12-22T19:39:07.119Z", tipHeight: 3_704_611, windowDays: 30 });
const text = shieldsV2Text(v1);

describe("shields wire format, version 2", () => {
  it("is ordinary JSON with exactly one line break, between the two parts", () => {
    expect(text.split("\n")).toHaveLength(2);
    const whole = JSON.parse(text) as Record<string, unknown>;
    expect(whole.v).toBe(2);
    expect(Object.keys(whole).at(-1)).toBe("x");
    expect(text).toBe(shieldsV2Text(v1));
  });

  it("gives the same deposits as version 1 from the first part alone, before any txid has arrived", () => {
    const seam = text.indexOf("\n");
    const early = decodeShieldsV2(parseShieldsV2Head(text.slice(0, seam)));
    const want = decodeShields(v1);
    expect(early).toHaveLength(500);
    expect(early.map((e) => [e.time, e.amountZat, e.pool])).toEqual(want.map((e) => [e.time, e.amountZat, e.pool]));
    expect(early.every((e) => e.txidPrefix === "")).toBe(true);

    applyShieldsV2Txids(early, text.slice(seam + 1));
    expect(early).toEqual(want);
  });

  it("carries the head fields and the stats along", () => {
    const stats = { some: "stats" } as unknown as NonNullable<ShieldsPayload["stats"]>;
    const head = parseShieldsV2Head(shieldsV2Text({ ...v1, stats }).split("\n")[0]!);
    expect(head).toMatchObject({ v: 2, generatedAt: v1.generatedAt, tipHeight: 3_704_611, windowDays: 30, baseTime: v1.baseTime, pools: v1.pools, stats });
  });

  it("handles an empty window", () => {
    const empty = shieldsV2Text(encodeShields([], { generatedAt: "2026-12-22T19:39:07.119Z", tipHeight: null, windowDays: 30 }));
    const [head, tail] = empty.split("\n");
    const none = decodeShieldsV2(parseShieldsV2Head(head!));
    applyShieldsV2Txids(none, tail!);
    expect(none).toEqual([]);
  });

  it("refuses a body it cannot trust", () => {
    const seam = text.indexOf("\n");
    const early = decodeShieldsV2(parseShieldsV2Head(text.slice(0, seam)));
    // A tail cut short, or belonging to another file.
    expect(() => applyShieldsV2Txids(early, '"x":"abc"}')).toThrow(/malformed/);
    expect(() => parseShieldsV2Head('{"v":2,"t":[1,2],"a":[1],"p":"3",')).toThrow(/malformed/);
    expect(() => parseShieldsV2Head(JSON.stringify(v1).slice(0, -1))).toThrow(/version/);
    // A txid prefix of the wrong shape would shift every id after it.
    const bad: ShieldsPayload = { ...v1, rows: [[0, 5, 3, "xyz"]] };
    expect(() => shieldsV2Text(bad)).toThrow(/txid/);
  });
});
