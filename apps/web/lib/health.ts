// Is the data still moving? The rule behind GET /api/health.

import type { StatsPayload } from "@ail/core";

/**
 * Deposits normally arrive many times an hour (the longest quiet gap in 30
 * days of data was 27 minutes), so 3 hours of silence is a real stall.
 */
export const STALE_AFTER_MS = 3 * 60 * 60_000;

export interface Health {
  status: "ok" | "stale";
  /** When the collector last published. */
  publishedAt: string | null;
  /** When the newest deposit was made. Stops moving when the block source freezes, even if publishing goes on. */
  newestDepositAt: string | null;
  staleAfterMinutes: number;
}

/** A healthy answer may be cached this long, so that frequent checks do not keep the database awake. */
export const MAX_CACHE_S = 60 * 60;

/** Seconds a healthy answer stays true: never past the moment it would turn stale. */
export function healthyFor(health: Health, now: number): number {
  const staleAt = Math.min(Date.parse(health.publishedAt ?? ""), Date.parse(health.newestDepositAt ?? "")) + STALE_AFTER_MS;
  return Math.min(MAX_CACHE_S, Math.max(0, Math.floor((staleAt - now) / 1000)));
}

/** Healthy only if both times are known and recent: a missing or unreadable time counts as stale. */
export function healthOf(stats: Pick<StatsPayload, "generatedAt" | "newestDepositAt">, now: number): Health {
  const recent = (iso: string | null | undefined) => typeof iso === "string" && now - Date.parse(iso) <= STALE_AFTER_MS;
  return {
    status: recent(stats.generatedAt) && recent(stats.newestDepositAt) ? "ok" : "stale",
    publishedAt: stats.generatedAt ?? null,
    newestDepositAt: stats.newestDepositAt ?? null,
    staleAfterMinutes: STALE_AFTER_MS / 60_000,
  };
}
