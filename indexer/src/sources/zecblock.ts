// ZecBlock (https://zecblock.com) block source.
//
// Added in December 2026 when 3xpl stopped processing Zcash at NU8. One
// request per block: GET /v1/blocks/:height returns every transaction with its
// transparent inputs and outputs (address and value), its value balance per
// shielded pool and its fee. Each transaction is turned into the same
// balance-effect shape 3xpl produced ("ironwood-pool", "the-void", addresses),
// so the classifier, the reorg check and the snapshots run unchanged.
//
// ZecBlock's terms (zecblock.com/terms, section 5) ask users not to abuse the
// API with excessive automated requests. The client keeps a minimum gap
// between requests, honours Retry-After on 429, and names itself in the
// User-Agent.

import type { BlockSource } from "../cycle";
import type { SourceBlock } from "../ingest";
import { SourceNotReadyError } from "../source-errors";
import type { BalanceEffect, RawTx } from "../turnstile";

export const ZECBLOCK_BASE = "https://api.zecblock.com";
export const ZECBLOCK_MIN_INTERVAL_MS = 500;
const USER_AGENT = "am-i-linkable-collector (+https://github.com/Adeolu05/am-i-linkable)";
const MAX_ATTEMPTS = 5;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface ZecBlockLeg {
  address: string | null;
  value: string;
}

export interface ZecBlockTx {
  txid: string;
  is_coinbase: boolean;
  fee: string | null;
  value_balance: string;
  value_balance_sapling: string;
  value_balance_orchard: string;
  value_balance_ironwood: string;
  inputs: ZecBlockLeg[];
  outputs: ZecBlockLeg[];
}

export interface ZecBlockBlock {
  height: string;
  hash: string;
  /** Unix seconds, as a decimal string. */
  timestamp: string;
  transaction_count: number;
  isOrphaned?: boolean;
  transactions: ZecBlockTx[];
}

const big = (v: string | null | undefined): bigint => (v === null || v === undefined || v === "" ? 0n : BigInt(v));

/**
 * One ZecBlock transaction as 3xpl-style balance effects, or null for a
 * coinbase (new coins: the classifier ignores those anyway).
 *
 * Zcash's value balance is positive when value leaves a shielded pool, so the
 * pool's effect is its negation. A transaction whose effects do not sum to
 * zero (something this mapping does not understand) is given an unknown
 * pseudo-address, so the classifier reports it as unknown rather than
 * recording wrong amounts.
 */
export function zecBlockTxToRawTx(tx: ZecBlockTx, blockHeight: number, time: string): RawTx | null {
  if (tx.is_coinbase) return null;
  const effects: BalanceEffect[] = [];
  // A leg with value but no address is a nonstandard script; ZecBlock does not
  // give its script, so it gets a fixed placeholder in 3xpl's "script-<hex>" form.
  for (const leg of tx.inputs) {
    const v = big(leg.value);
    if (v !== 0n) effects.push({ address: leg.address ?? "script-00", effectZat: -v });
  }
  for (const leg of tx.outputs) {
    const v = big(leg.value);
    if (v !== 0n) effects.push({ address: leg.address ?? "script-01", effectZat: v });
  }
  const sapling = big(tx.value_balance_sapling);
  const orchard = big(tx.value_balance_orchard);
  const ironwood = big(tx.value_balance_ironwood);
  // The per-pool fields cover Sapling, Orchard and Ironwood; whatever is left of
  // the total value balance is Sprout.
  const sprout = big(tx.value_balance) - sapling - orchard - ironwood;
  for (const [pool, vb] of [["sprout", sprout], ["sapling", sapling], ["orchard", orchard], ["ironwood", ironwood]] as const) {
    if (vb !== 0n) effects.push({ address: `${pool}-pool`, effectZat: -vb });
  }
  const fee = big(tx.fee);
  if (fee !== 0n) effects.push({ address: "the-void", effectZat: fee });

  const sum = effects.reduce((s, e) => s + e.effectZat, 0n);
  if (sum !== 0n) effects.push({ address: "zecblock-unbalanced", effectZat: -sum });
  return { txid: tx.txid, blockHeight, time, effects };
}

export function zecBlockToSourceBlock(b: ZecBlockBlock): SourceBlock {
  const height = Number(b.height);
  const time = new Date(Number(b.timestamp) * 1000).toISOString();
  const txs: RawTx[] = [];
  for (const tx of b.transactions) {
    const raw = zecBlockTxToRawTx(tx, height, time);
    if (raw) txs.push(raw);
  }
  return { height, hash: b.hash, time, source: "api", txs };
}

/** True when a block response is complete enough to store. */
function isReady(b: ZecBlockBlock | undefined, height: number): b is ZecBlockBlock {
  if (!b || Number(b.height) !== height || !b.hash || !Number(b.timestamp)) return false;
  if (b.isOrphaned) return false;
  return Array.isArray(b.transactions) && b.transactions.length === b.transaction_count;
}

export interface ZecBlockClientOptions {
  base?: string;
  minIntervalMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

export class ZecBlockClient {
  readonly base: string;
  private readonly minIntervalMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private lastRequestAt = 0;
  requests = 0;

  constructor(opts: ZecBlockClientOptions = {}) {
    this.base = (opts.base ?? ZECBLOCK_BASE).replace(/\/+$/, "");
    this.minIntervalMs = opts.minIntervalMs ?? ZECBLOCK_MIN_INTERVAL_MS;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleepImpl = opts.sleepImpl ?? sleep;
  }

  /** GET a JSON path; null on 404. Waits between requests and on 429/5xx. */
  private async get<T>(path: string): Promise<T | null> {
    for (let attempt = 1; ; attempt++) {
      const wait = this.lastRequestAt + this.minIntervalMs - Date.now();
      if (wait > 0) await this.sleepImpl(wait);
      this.lastRequestAt = Date.now();
      this.requests++;
      const res = await this.fetchImpl(`${this.base}${path}`, { headers: { accept: "application/json", "user-agent": USER_AGENT } });
      if (res.status === 404) return null;
      if (res.ok) return (await res.json()) as T;
      if ((res.status === 429 || res.status >= 500) && attempt < MAX_ATTEMPTS) {
        await this.sleepImpl(retryAfterMs(res.headers.get("retry-after")) ?? 2 ** attempt * 1000);
        continue;
      }
      throw new Error(`zecblock: ${path} answered ${res.status}`);
    }
  }

  async tipHeight(): Promise<number> {
    const r = await this.get<{ data: { height: string }[] }>("/v1/blocks?limit=1");
    const h = Number(r?.data?.[0]?.height);
    if (!Number.isInteger(h) || h <= 0) throw new Error("zecblock: no tip height");
    return h;
  }

  /** The full block, or SourceNotReadyError while ZecBlock has not indexed it completely. */
  async block(height: number): Promise<ZecBlockBlock> {
    const r = await this.get<{ data: ZecBlockBlock }>(`/v1/blocks/${height}`);
    if (!isReady(r?.data, height)) throw new SourceNotReadyError(height);
    return r!.data;
  }
}

/** Retry-After as milliseconds (seconds or an HTTP date), capped at 10 minutes. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const s = Number(header);
  const ms = Number.isFinite(s) ? s * 1000 : Date.parse(header) - now;
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.min(ms, 10 * 60_000);
}

/** Adapts the ZecBlock client to the collector's BlockSource interface. */
export function zecBlockSource(client: ZecBlockClient): BlockSource {
  return {
    tipHeight: () => client.tipHeight(),
    block: async (height) => zecBlockToSourceBlock(await client.block(height)),
    blockHash: async (height) => (await client.block(height)).hash,
  };
}
