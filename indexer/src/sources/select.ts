// Chooses the collector's block source from the environment.

import type { BlockSource } from "../cycle";
import { minIntervalFromEnv, threeXplBlockSource, ThreeXplClient } from "./threexpl";
import { ZecBlockClient, zecBlockSource } from "./zecblock";

export type SourceKind = "3xpl" | "zecblock";

/**
 * How far back the collector starts when its database is empty.
 * EMPTY_START_DAYS sets it. By default ZecBlock rebuilds the whole window
 * (`windowDays`), because nothing else can: the dump-based backfill reads
 * 3xpl, which stopped processing Zcash in December 2026. 3xpl keeps starting
 * near the tip (0), after `pnpm --filter indexer backfill`.
 */
export function emptyStartDaysFromEnv(env: NodeJS.ProcessEnv, kind: SourceKind, windowDays: number): number {
  const raw = env.EMPTY_START_DAYS?.trim();
  if (!raw) return kind === "zecblock" ? windowDays : 0;
  const days = Number(raw);
  if (!Number.isFinite(days) || days < 0 || days > windowDays) throw new Error(`EMPTY_START_DAYS must be between 0 and ${windowDays}`);
  return days;
}

/** DATA_SOURCE picks where blocks come from: "3xpl" (default) or "zecblock". */
export function sourceFromEnv(env: NodeJS.ProcessEnv): { source: BlockSource; label: string; kind: SourceKind } {
  const name = (env.DATA_SOURCE ?? "3xpl").trim().toLowerCase();
  if (name === "zecblock") {
    const raw = env.ZECBLOCK_MIN_INTERVAL_MS?.trim();
    const minIntervalMs = raw ? Number(raw) : undefined;
    if (minIntervalMs !== undefined && !(Number.isFinite(minIntervalMs) && minIntervalMs >= 0)) {
      throw new Error("ZECBLOCK_MIN_INTERVAL_MS must be zero or more");
    }
    const client = new ZecBlockClient({ minIntervalMs });
    return { source: zecBlockSource(client), label: client.base, kind: "zecblock" };
  }
  if (name !== "3xpl") throw new Error(`DATA_SOURCE must be "3xpl" or "zecblock", not "${name}"`);
  const client = new ThreeXplClient({
    apiKey: env.THREEXPL_API_KEY,
    minIntervalMs: minIntervalFromEnv(env.THREEXPL_MIN_INTERVAL_MS),
    log: (m) => console.log(`3xpl: ${m}`),
  });
  return { source: threeXplBlockSource(client), label: client.base, kind: "3xpl" };
}
