// GET /api/health
//
// For an uptime service: 200 while the data is fresh, 503 when it has stalled
// or cannot be read (lib/health.ts has the rule). Reads only the small public
// stats file and says nothing that file does not.
//
// A healthy answer is cached for up to an hour, but never past the moment the
// data would turn stale, so frequent checks do not keep the database awake and
// a stall still shows on time. A bad answer is never cached.

import type { StatsPayload } from "@ail/core";
import { healthOf, healthyFor } from "@/lib/health";
import { snapshotHandler } from "@/lib/snapshotRoute";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const stats = snapshotHandler("stats-v1");

const answer = (body: object, status: number, cache: string) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache } });

export async function GET(request: Request) {
  // Same rule as the data files: parameters would only bypass the cache.
  if (new URL(request.url).search !== "") return answer({ error: "This endpoint takes no parameters." }, 400, "no-store");
  try {
    const payload = await stats.json<StatsPayload>();
    const now = Date.now();
    const health = healthOf(payload, now);
    if (health.status === "ok") return answer(health, 200, `public, max-age=0, s-maxage=${healthyFor(health, now)}`);
    return answer(health, 503, "no-store");
  } catch {
    return answer({ status: "unavailable" }, 503, "no-store");
  }
}
