// Where each deposit sits in the live pool, and which ones a withdrawal amount
// would match. Pure functions of the public snapshot, so the picture is the
// same for everyone and computing it sends nothing anywhere.
//
// Across: time, 30 days ago on the left and now on the right, where "you" are.
// Down: a stable scatter from the deposit's own time and amount, so it keeps
// its place between renders and between visits. (Not from its transaction id:
// the ids are the last part of the download, and the picture is drawn before
// they arrive.)

import { WINDOW_DAYS, type ShieldIndex } from "@ail/core";

const DAY = 86_400_000;

export type PoolPoint = { x: number; y: number };
export type PoolLayout = {
  /** A sample of all recent deposits, drawn as idle dots. */
  idle: PoolPoint[];
  /** Matching deposits, newest first, at most `maxHits`. */
  hits: PoolPoint[];
  /** All matching deposits in the window, which can be more than are drawn. */
  matches: number;
};

/** A number in [0, 1) from a string: FNV-1a, so the same ID always lands in the same place. */
export function scatter(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x1_0000_0000;
}

/**
 * Positions in [0, 1] x [0, 1]. `amountZat` null draws the pool with nothing
 * matched. Matches are the deposits of exactly `amountZat`: pass the pool-side
 * amount that decided the check (its `poolAmountZat`), so the dots lit here
 * are the ones the result counts.
 */
export function poolLayout(
  index: ShieldIndex,
  now: number,
  amountZat: number | null,
  { maxIdle = 700, maxHits = 120 }: { maxIdle?: number; maxHits?: number } = {},
): PoolLayout {
  // The same deposits the check counts: the whole snapshot up to now. The
  // snapshot is the last 30 days as of when it was made, so when the data is a
  // little old the frame reaches back past 30 days rather than dropping matches.
  const inWindow = index.events.filter((e) => e.time <= now);
  const oldest = inWindow.reduce((m, e) => Math.min(m, e.time), now);
  const from = Math.min(now - WINDOW_DAYS * DAY, oldest);
  const at = (e: { time: number; amountZat: number }): PoolPoint => ({
    x: (e.time - from) / (now - from),
    // Keep a margin top and bottom so dots never touch the edge.
    y: 0.06 + scatter(`${e.time}:${e.amountZat}`) * 0.88,
  });

  const step = Math.max(1, inWindow.length / maxIdle);
  const idle: PoolPoint[] = [];
  for (let i = 0; i < inWindow.length && idle.length < maxIdle; i += step) idle.push(at(inWindow[Math.floor(i)]!));

  if (amountZat === null) return { idle, hits: [], matches: 0 };
  const hitsAll = inWindow
    .filter((e) => e.amountZat === amountZat)
    .sort((a, b) => b.time - a.time);
  return { idle, hits: hitsAll.slice(0, maxHits).map(at), matches: hitsAll.length };
}
