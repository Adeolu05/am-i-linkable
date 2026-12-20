// Chooses the collector's block source from the environment.

import type { BlockSource } from "../cycle";
import { minIntervalFromEnv, threeXplBlockSource, ThreeXplClient } from "./threexpl";
import { ZecBlockClient, zecBlockSource } from "./zecblock";

/** DATA_SOURCE picks where blocks come from: "3xpl" (default) or "zecblock". */
export function sourceFromEnv(env: NodeJS.ProcessEnv): { source: BlockSource; label: string } {
  const name = (env.DATA_SOURCE ?? "3xpl").trim().toLowerCase();
  if (name === "zecblock") {
    const raw = env.ZECBLOCK_MIN_INTERVAL_MS?.trim();
    const minIntervalMs = raw ? Number(raw) : undefined;
    if (minIntervalMs !== undefined && !(Number.isFinite(minIntervalMs) && minIntervalMs >= 0)) {
      throw new Error("ZECBLOCK_MIN_INTERVAL_MS must be zero or more");
    }
    const client = new ZecBlockClient({ minIntervalMs });
    return { source: zecBlockSource(client), label: client.base };
  }
  if (name !== "3xpl") throw new Error(`DATA_SOURCE must be "3xpl" or "zecblock", not "${name}"`);
  const client = new ThreeXplClient({
    apiKey: env.THREEXPL_API_KEY,
    minIntervalMs: minIntervalFromEnv(env.THREEXPL_MIN_INTERVAL_MS),
    log: (m) => console.log(`3xpl: ${m}`),
  });
  return { source: threeXplBlockSource(client), label: client.base };
}
