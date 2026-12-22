// Compact wire format for recent shield events (GET /api/v1/shields) and its decoder.
//
// Rows are arrays rather than objects to keep the payload small:
//   [timeOffsetSeconds, amountZat, poolIndex, txidPrefix]
// where time = baseTime + timeOffsetSeconds. Amounts fit safely in a JS number:
// the 21M ZEC cap is 2.1e15 zatoshis, below 2^53.
//
// Only the first 12 hex characters of each txid are sent: full txids were 85%
// of the payload, and 12 characters (48 bits) are plenty to compare against the
// id shown in your own wallet.

import type { LinkStats } from "./stats";

export type Pool = "sprout" | "sapling" | "orchard" | "ironwood";

export const TXID_PREFIX_LENGTH = 12;

export interface ShieldsPayload {
  v: 1;
  generatedAt: string;
  tipHeight: number | null;
  windowDays: number;
  /** Unix seconds that row time offsets are relative to. */
  baseTime: number;
  pools: Pool[];
  rows: [number, number, number, string][];
  /** Aggregate counts only (no events), added by the collector for the home page. */
  stats?: LinkStats;
}

export interface ShieldEvent {
  /** Unix milliseconds. */
  time: number;
  amountZat: number;
  pool: Pool;
  /** First TXID_PREFIX_LENGTH hex characters of the transaction id. */
  txidPrefix: string;
}

/** A shield event as stored by the indexer, with the full txid. */
export type FullShieldEvent = Omit<ShieldEvent, "txidPrefix"> & { txid: string };

export function decodeShields(p: ShieldsPayload): ShieldEvent[] {
  if (p.v !== 1) throw new Error(`unsupported shields payload version ${String(p.v)}`);
  return p.rows.map(([dt, amountZat, poolIndex, txidPrefix]) => {
    const pool = p.pools[poolIndex];
    if (!pool) throw new Error(`unknown pool index ${poolIndex}`);
    return { time: (p.baseTime + dt) * 1000, amountZat, pool, txidPrefix };
  });
}

export function encodeShields(
  events: FullShieldEvent[],
  meta: { generatedAt: string; tipHeight: number | null; windowDays: number; stats?: LinkStats },
): ShieldsPayload {
  const pools: Pool[] = ["sprout", "sapling", "orchard", "ironwood"];
  // Fully deterministic order, so the same deposits always encode to the same bytes (and ETag).
  const sorted = [...events].sort(
    (a, b) => a.time - b.time || (a.txid < b.txid ? -1 : a.txid > b.txid ? 1 : 0) || a.amountZat - b.amountZat || a.pool.localeCompare(b.pool),
  );
  const baseTime = sorted.length > 0 ? Math.floor(sorted[0]!.time / 1000) : 0;
  return {
    v: 1,
    ...meta,
    baseTime,
    pools,
    rows: sorted.map((e) => [Math.floor(e.time / 1000) - baseTime, e.amountZat, pools.indexOf(e.pool), e.txid.slice(0, TXID_PREFIX_LENGTH)]),
  };
}

// Version 2: the same deposits, laid out so a page can use them before the
// download has finished.
//
// The body is one JSON object written in two parts, with a single line break
// between them:
//
//   {"v":2, ...,"t":[...],"a":[...],"p":"3313...",      <- times, amounts, pools
//   "x":"78408c0a5ac1850db330a9cd..."}                   <- every txid prefix, joined
//
// Counting matches needs only the first part, which is about 40% of the
// download; the transaction ids (which hardly compress) follow. A reader that
// streams the body can start at the line break; any other reader parses the
// whole body as ordinary JSON. Rows are in the same order as version 1, and
// JSON never contains a raw line break, so the first one is always the seam.

export interface ShieldsHeadV2 {
  v: 2;
  generatedAt: string;
  tipHeight: number | null;
  windowDays: number;
  /** Unix seconds the first row's time is relative to. */
  baseTime: number;
  pools: Pool[];
  /** Seconds since the previous row (for the first row, since baseTime). */
  t: number[];
  /** Amounts in zatoshis. */
  a: number[];
  /** One digit per row: its index into `pools`. */
  p: string;
  stats?: LinkStats;
}

const TXID_PREFIX_SHAPE = new RegExp(`^[0-9a-f]{${TXID_PREFIX_LENGTH}}$`);

/** The version 2 body for a version 1 payload: same deposits, same order. */
export function shieldsV2Text(p: ShieldsPayload): string {
  if (p.v !== 1) throw new Error(`unsupported shields payload version ${String(p.v)}`);
  if (p.pools.length > 10) throw new Error("version 2 holds at most 10 pools");
  let previous = 0;
  const t: number[] = [];
  const a: number[] = [];
  let pools = "";
  let txids = "";
  for (const [dt, amountZat, poolIndex, txidPrefix] of p.rows) {
    if (!p.pools[poolIndex]) throw new Error(`unknown pool index ${poolIndex}`);
    if (!TXID_PREFIX_SHAPE.test(txidPrefix)) throw new Error("txid prefix has the wrong shape");
    t.push(dt - previous);
    previous = dt;
    a.push(amountZat);
    pools += String(poolIndex);
    txids += txidPrefix;
  }
  const head: ShieldsHeadV2 = {
    v: 2,
    generatedAt: p.generatedAt,
    tipHeight: p.tipHeight,
    windowDays: p.windowDays,
    baseTime: p.baseTime,
    pools: p.pools,
    t,
    a,
    p: pools,
    ...(p.stats ? { stats: p.stats } : {}),
  };
  return `${JSON.stringify(head).slice(0, -1)},\n"x":"${txids}"}`;
}

/** The first part of a version 2 body: the text before its line break. */
export function parseShieldsV2Head(headText: string): ShieldsHeadV2 {
  const head = JSON.parse(`${headText.replace(/,\s*$/, "")}}`) as ShieldsHeadV2;
  if (head.v !== 2) throw new Error(`unsupported shields payload version ${String(head.v)}`);
  if (!Array.isArray(head.t) || !Array.isArray(head.a) || typeof head.p !== "string" || head.t.length !== head.a.length || head.t.length !== head.p.length) {
    throw new Error("shields payload is malformed");
  }
  return head;
}

/** The deposits from a version 2 head. Their txid prefixes are empty until applyShieldsV2Txids runs. */
export function decodeShieldsV2(head: ShieldsHeadV2): ShieldEvent[] {
  let seconds = head.baseTime;
  return head.t.map((dt, i) => {
    seconds += dt;
    const pool = head.pools[Number(head.p[i])];
    if (!pool) throw new Error(`unknown pool index ${head.p[i]}`);
    return { time: seconds * 1000, amountZat: head.a[i]!, pool, txidPrefix: "" };
  });
}

/** Fills in the txid prefixes from the second part of a version 2 body (the text after its line break). */
export function applyShieldsV2Txids(events: ShieldEvent[], tailText: string): void {
  const { x } = JSON.parse(`{${tailText}`) as { x?: unknown };
  if (typeof x !== "string" || x.length !== events.length * TXID_PREFIX_LENGTH) throw new Error("shields payload is malformed");
  for (let i = 0; i < events.length; i++) events[i]!.txidPrefix = x.slice(i * TXID_PREFIX_LENGTH, (i + 1) * TXID_PREFIX_LENGTH);
}
