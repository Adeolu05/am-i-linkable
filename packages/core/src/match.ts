// "Before you move": how linkable would withdrawing (unshielding) a given amount be?
//
// Pure and synchronous. The scoring is deliberately simple so every result can
// be explained in a sentence; docs/MATCHING.md describes it and its limits.

import { DUST_MESSAGE, isDust } from "./dust";
import type { Pool, ShieldEvent } from "./shields";
import { formatZec } from "./zat";

/**
 * Every amount in the data is what crossed a pool's turnstile: a deposit is what
 * entered the pool, and a withdrawal is everything that left it, the fee
 * included. So a deposit of X that is later withdrawn in full shows up as a
 * withdrawal of exactly X, and only an exact match ties the two together.
 * (The first version counted every deposit up to 100,000 zat above the
 * withdrawal as a match. Measured on 30 days of mainnet data, 1 January 2027:
 * a difference of exactly 0 is more than four times as common as any other
 * difference, and the other differences are as common below zero, where no
 * fee can explain them, as above it. They are coincidences between amounts
 * on a common grid, not a crowd to hide in. docs/MATCHING.md has the numbers.)
 *
 * Someone planning a withdrawal usually knows what should arrive, not what
 * leaves the pool, so unless they give their wallet's fee a planned amount is
 * checked as typed and with each usual fee added. A usual fee is one that paid
 * for at least 1 in 20 of the 442 non-dust withdrawals in a sample of every
 * 15th block over the 15 days to 1 January 2027 (blocks 3,722,335 to
 * 3,739,600): 3,000 zat paid for 58%, 15,000 for 17% and 4,000 for 7%, 82%
 * together. The next, 5,000 and 6,000, paid for 4% each. The idea of
 * checking against the usual fees instead of a band is skazistp-cpu's
 * (ZecHub/zechub-wiki#1623).
 */
export const USUAL_FEES_ZAT: readonly number[] = [3_000, 4_000, 15_000];
/** The widest gap between a planned amount and a pool-side amount it is checked against. */
export const MATCH_SPAN_ZAT = 15_000;
/** At or above this many candidate deposits, a withdrawal blends in. */
export const COMMON_SET_SIZE = 10;
/** Candidates newer than this are "recent". */
export const RECENT_MS = 7 * 86_400_000;
/** Deposits shown and projected; matches the dataset window. */
export const WINDOW_DAYS = 30;

export type Risk = "high" | "medium" | "low";

export interface Match {
  time: number;
  ageMs: number;
  amountZat: number;
  pool: Pool;
  /** First 12 hex characters of the deposit's transaction id. */
  txidPrefix: string;
  /** "exact": the amount as typed; "near": the amount plus a usual fee. */
  kind: "exact" | "near";
  /** The deposit's amount minus the amount typed: 0, or the usual fee that was added. */
  differenceZat: number;
}

/** A planned amount read one way: as typed (fee 0), with one usual fee added, or with the fee the person gave. */
export interface PoolSideView {
  /** 0 when the amount is read as typed. */
  feeZat: number;
  /** What would leave the pool, and so what is compared with deposits. */
  poolAmountZat: number;
  /** Deposits of exactly that amount. */
  count: number;
  /** Age of the newest of them; null when there is none. */
  newestAgeMs: number | null;
  risk: Risk;
}

export interface CommonAmount {
  /** What to enter as the amount: the pool-side amount less the fee given, or the pool-side amount itself when none was. */
  amountZat: number;
  /** What has to leave the pool, fee included, to blend in. */
  poolAmountZat: number;
  /** Deposits of exactly `poolAmountZat`. */
  anonymitySet: number;
}

export interface Suggestions {
  /** How the risk level changes if you wait (only when waiting helps). */
  wait?: { afterDays: number; risk: Risk }[];
  /** Lower pool-side amounts that many deposits share exactly. */
  commonAmounts?: CommonAmount[];
  /** Parts that each blend in; only offered when no single common amount is close. */
  split?: CommonAmount[];
}

export type CheckResult =
  | { kind: "dust"; message: string }
  | { kind: "no-data"; message: string }
  | {
      kind: "result";
      amountZat: number;
      /** The worst of the views: a result is only as safe as its riskiest reading. */
      risk: Risk;
      reasons: string[];
      /** Deposits of exactly the amount typed. */
      exactCount: number;
      /** The crowd in the view that decided the result: deposits of exactly `poolAmountZat`. */
      anonymitySet: number;
      /** The pool-side amount that decided the result, and the fee it adds to the amount typed (0: none). */
      poolAmountZat: number;
      feeZat: number;
      /** True when the person gave the fee, so there is one reading and nothing is guessed. */
      feeKnown: boolean;
      /** Age of the newest deposit in the deciding view; null when nothing matches. */
      newestAgeMs: number | null;
      /** Every reading of the amount, as typed first. */
      views: PoolSideView[];
      /** Deposits in the deciding view, newest first, at most 10. */
      matches: Match[];
      suggestions: Suggestions;
      caveat: string;
    };

const CAVEAT =
  "This is a risk indicator based on public amounts and timing, not proof. A low result does not guarantee privacy; a high result means a pattern exists, not that anyone has linked you.";

const DAY = 86_400_000;

/** Deposits by amount, for fast exact and range queries. */
export class ShieldIndex {
  readonly events: ShieldEvent[];
  private readonly amounts: number[];
  private readonly byAmount = new Map<number, ShieldEvent[]>();

  constructor(events: ShieldEvent[]) {
    this.events = events;
    this.amounts = events.map((e) => e.amountZat).sort((a, b) => a - b);
    for (const e of events) {
      const list = this.byAmount.get(e.amountZat);
      if (list) list.push(e);
      else this.byAmount.set(e.amountZat, [e]);
    }
  }

  get size() {
    return this.events.length;
  }

  private lowerBound(x: number) {
    let lo = 0;
    let hi = this.amounts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.amounts[mid]! < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Number of deposits with amount in [lo, hi]. */
  countBetween(lo: number, hi: number) {
    return this.lowerBound(hi + 1) - this.lowerBound(lo);
  }

  /** Deposits of exactly `x`, in no particular order. */
  exact(x: number): readonly ShieldEvent[] {
    return this.byAmount.get(x) ?? [];
  }

  /** Distinct deposit amounts in [lo, hi], ascending. */
  distinctAmountsBetween(lo: number, hi: number): number[] {
    const out: number[] = [];
    for (let i = this.lowerBound(lo); i < this.amounts.length && this.amounts[i]! <= hi; i++) {
      if (out[out.length - 1] !== this.amounts[i]) out.push(this.amounts[i]!);
    }
    return out;
  }
}

/**
 * The pool-side amounts a plan of `p` is compared with. Fee unknown (null):
 * `p` as typed, then `p` plus each usual fee. Fee known: `p` plus that fee, alone.
 */
export function poolSideAmounts(p: number, feeZat: number | null = null): number[] {
  return feeZat === null ? [p, ...USUAL_FEES_ZAT.map((f) => p + f)] : [p + feeZat];
}

/** The core rule, in one place. A small crowd is never low: time weakens a link, it doesn't add deposits to hide among. */
export function riskFor(anonymitySet: number, newestAgeMs: number | null): Risk {
  if (anonymitySet === 0 || newestAgeMs === null) return "low";
  if (anonymitySet >= COMMON_SET_SIZE) return "low";
  return anonymitySet <= 2 && newestAgeMs <= RECENT_MS ? "high" : "medium";
}

const RISK_ORDER: Record<Risk, number> = { high: 3, medium: 2, low: 1 };

/** Every reading of a planned amount, as typed first. Deposits stamped after `now` are not counted. */
export function viewsFor(index: ShieldIndex, p: number, now: number, feeZat: number | null = null): PoolSideView[] {
  return poolSideAmounts(p, feeZat).map((poolAmountZat) => {
    let count = 0;
    let newest = -Infinity;
    for (const e of index.exact(poolAmountZat)) {
      if (e.time > now) continue;
      count++;
      if (e.time > newest) newest = e.time;
    }
    const newestAgeMs = count > 0 ? now - newest : null;
    return { feeZat: poolAmountZat - p, poolAmountZat, count, newestAgeMs, risk: riskFor(count, newestAgeMs) };
  });
}

/**
 * The view that decides a result: the riskiest one. Between equally risky
 * views the smaller crowd wins, then the newer deposit, then the smaller fee.
 * When every view is low nothing needs a warning, so the amount as typed is
 * shown if it has a crowd of its own (the plainest true statement about it),
 * and otherwise a view with a crowd before an empty one.
 */
export function decidingView(views: PoolSideView[]): PoolSideView {
  const typed = views[0];
  if (typed && typed.feeZat === 0 && typed.count >= COMMON_SET_SIZE && views.every((v) => v.risk === "low")) return typed;
  const crowd = (v: PoolSideView) => (v.count === 0 ? Infinity : v.count);
  return [...views].sort(
    (a, b) =>
      RISK_ORDER[b.risk] - RISK_ORDER[a.risk] ||
      crowd(a) - crowd(b) ||
      (a.newestAgeMs ?? Infinity) - (b.newestAgeMs ?? Infinity) ||
      a.feeZat - b.feeZat,
  )[0]!;
}

/** The risk of the same views after waiting `addMs` longer: the worst of them, as now. */
export function riskAfter(views: PoolSideView[], addMs: number): Risk {
  return views.reduce<Risk>((worst, v) => {
    const r = riskFor(v.count, v.newestAgeMs === null ? null : v.newestAgeMs + addMs);
    return RISK_ORDER[r] > RISK_ORDER[worst] ? r : worst;
  }, "low");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function describeAge(ms: number): string {
  if (ms < 3_600_000) return plural(Math.max(1, Math.round(ms / 60_000)), "minute");
  if (ms < DAY) return plural(Math.round(ms / 3_600_000), "hour");
  return plural(Math.round(ms / DAY), "day");
}

/**
 * Lower amounts that blend in: pool-side amounts that 10 or more deposits
 * share exactly, from half the plan up to the plan. A suggestion is a total
 * to take out of the pool, fee included, because that is the only thing an
 * exact crowd can be promised for. `amountZat` is what to enter to get there:
 * the total less the fee when the fee is known, the total itself otherwise
 * (to be checked with a fee of 0). The three largest crowds are returned,
 * the one closest to the plan first among equals.
 */
function commonAmounts(index: ShieldIndex, p: number, feeZat: number | null, limit = 3): CommonAmount[] {
  const fee = feeZat ?? 0;
  const all: CommonAmount[] = [];
  for (const x of index.distinctAmountsBetween(Math.ceil(p / 2) + fee, p + fee)) {
    const n = index.exact(x).length;
    const a = x - fee;
    if (n >= COMMON_SET_SIZE && !isDust(BigInt(a))) all.push({ amountZat: a, poolAmountZat: x, anonymitySet: n });
  }
  return all.sort((a, b) => b.anonymitySet - a.anonymitySet || b.amountZat - a.amountZat).slice(0, limit);
}

/** Up to three parts, each blending in, covering at least 95% of the plan. Parts are totals, as in commonAmounts. */
function splitPlan(index: ShieldIndex, p: number, feeZat: number | null): CommonAmount[] | undefined {
  const fee = feeZat ?? 0;
  const pool: CommonAmount[] = [];
  for (const x of index.distinctAmountsBetween(Math.ceil(p * 0.05) + fee, p + fee)) {
    const n = index.exact(x).length;
    const a = x - fee;
    if (n >= COMMON_SET_SIZE && a > 0 && !isDust(BigInt(a))) pool.push({ amountZat: a, poolAmountZat: x, anonymitySet: n });
  }
  if (pool.length === 0) return undefined;
  // Keep the search small and favour well-populated amounts.
  const top = pool.sort((a, b) => b.anonymitySet - a.anonymitySet).slice(0, 150).sort((a, b) => a.amountZat - b.amountZat);
  const target = p * 0.95;
  let best: { parts: CommonAmount[]; total: number } | undefined;
  const consider = (parts: CommonAmount[]) => {
    const total = parts.reduce((s, x) => s + x.amountZat, 0);
    if (total > p || total < target) return;
    if (!best || parts.length < best.parts.length || (parts.length === best.parts.length && total > best.total)) best = { parts, total };
  };
  for (let i = 0; i < top.length; i++) {
    for (let j = i; j < top.length; j++) {
      consider([top[j]!, top[i]!]);
      if (best && best.parts.length === 2) continue;
      for (let k = j; k < top.length; k++) consider([top[k]!, top[j]!, top[i]!]);
    }
  }
  return best?.parts;
}

/** "0.00003, 0.00004 and 0.00015". */
function listFees(fees: readonly number[]): string {
  const parts = fees.map((f) => formatZec(f));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "");
}

/** "exactly 1.5 ZEC", or "exactly 1.50003 ZEC (1.5 ZEC plus a usual 0.00003 ZEC fee)"; "your" fee when it was given. */
function describeView(v: PoolSideView, amount: string, feeKnown: boolean): string {
  return v.feeZat === 0 ? `exactly ${amount}` : `exactly ${formatZec(v.poolAmountZat)} ZEC (${amount} plus ${feeKnown ? "your" : "a usual"} ${formatZec(v.feeZat)} ZEC fee)`;
}

/**
 * @param feeZat the fee the wallet will charge on top of the amount, when the
 * person knows it (0: the amount already includes it). Left out or null, the
 * amount is read as typed and with each usual fee added, and the riskiest
 * reading decides.
 */
export function checkWithdrawal(amountZat: bigint, now: number, shields: ShieldEvent[] | ShieldIndex, feeZat: bigint | null = null): CheckResult {
  if (isDust(amountZat)) return { kind: "dust", message: DUST_MESSAGE };
  const index = shields instanceof ShieldIndex ? shields : new ShieldIndex(shields);
  if (index.size === 0) {
    return { kind: "no-data", message: "Recent deposit data is not available right now, so this amount cannot be checked." };
  }
  const p = Number(amountZat);

  const fee = feeZat === null ? null : Number(feeZat);
  const feeKnown = fee !== null;
  const views = viewsFor(index, p, now, fee);
  const view = decidingView(views);
  const candidates = index
    .exact(view.poolAmountZat)
    .filter((e) => e.time <= now)
    .sort((a, b) => b.time - a.time);
  const matches: Match[] = candidates.slice(0, 10).map((e) => ({
    time: e.time,
    ageMs: now - e.time,
    amountZat: e.amountZat,
    pool: e.pool,
    txidPrefix: e.txidPrefix,
    kind: view.feeZat === 0 ? "exact" : "near",
    differenceZat: view.feeZat,
  }));
  const n = view.count;
  // Always the amount as typed, also when a known fee means it was not one of the views.
  const exactCount = feeKnown ? viewsFor(index, p, now, 0)[0]!.count : views[0]!.count;
  const newestAge = view.newestAgeMs;
  const risk = view.risk;

  const amount = `${formatZec(p)} ZEC`;
  const what = describeView(view, amount, feeKnown);
  const reasons: string[] = [];
  if (n === 0) {
    if (feeKnown) reasons.push(`No deposit into the shielded pools in the last ${WINDOW_DAYS} days is ${what}.`);
    else {
      reasons.push(`No deposit into the shielded pools in the last ${WINDOW_DAYS} days is exactly ${amount}, or ${amount} plus a usual fee.`);
      // About 1 withdrawal in 5 pays another fee: say which were tried, so a different one is not taken for covered.
      reasons.push(`Fees tried: ${listFees(USUAL_FEES_ZAT)} ZEC. If your wallet shows a different fee, enter it for an exact answer.`);
    }
  } else if (n >= COMMON_SET_SIZE) {
    reasons.push(`${plural(n, "recent deposit")} are ${what}, so a withdrawal of this size blends in with many others.`);
  } else {
    reasons.push(`Only ${plural(n, "deposit")} in the last ${WINDOW_DAYS} days ${n === 1 ? "is" : "are"} ${what}.`);
    reasons.push(`The most recent was ${describeAge(newestAge!)} ago.`);
    if (risk === "high") reasons.push(`Withdrawing ${amount} soon may be linkable to ${n === 1 ? "that deposit" : "those deposits"} by amount and timing.`);
    else reasons.push(`A withdrawal of ${amount} may be linkable to ${n === 1 ? "it" : "them"}, though ${newestAge! > RECENT_MS ? "the time gap" : "the small crowd"} weakens the link.`);
    // The same amount read another way may be safe: say which way, so there is something to act on.
    const safe = views.filter((v) => v !== view && v.count >= COMMON_SET_SIZE).sort((a, b) => b.count - a.count)[0];
    if (safe) reasons.push(`If exactly ${formatZec(safe.poolAmountZat)} ZEC leaves the pool, fee included, ${safe.count.toLocaleString("en-US")} deposits match and it blends in.`);
  }

  const suggestions: Suggestions = {};
  if (risk !== "low" && newestAge !== null) {
    const steps = [1, 3, 7, 14, 30].map((d) => ({ afterDays: d, risk: riskAfter(views, d * DAY) }));
    const firstBetter = steps.find((s) => s.risk !== risk);
    if (firstBetter) suggestions.wait = steps;
    const common = commonAmounts(index, p, fee);
    if (common.length > 0) suggestions.commonAmounts = common;
    // Splitting only helps if no single common amount gets close to the plan.
    const closeEnough = common.some((c) => c.amountZat >= p * 0.95);
    if (!closeEnough) {
      const split = splitPlan(index, p, fee);
      if (split) suggestions.split = split;
    }
  }

  return {
    kind: "result",
    amountZat: p,
    risk,
    reasons,
    exactCount,
    anonymitySet: n,
    poolAmountZat: view.poolAmountZat,
    feeZat: view.feeZat,
    feeKnown,
    newestAgeMs: newestAge,
    views,
    matches,
    suggestions,
    caveat: CAVEAT,
  };
}
