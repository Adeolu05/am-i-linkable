// GET /api/v1/shields and GET /api/v2/shields
//
// Every non-dust shield (transparent -> shielded) event from the last 30 days,
// built and compressed by the collector each cycle; see lib/snapshotRoute.ts.
// Two layouts of the same deposits, defined in packages/core:
//
//   v1  rows of [time, amount, pool, txid prefix]. Kept for other sites that
//       read it (ZecHub's tools page).
//   v2  times, amounts and pools first, every txid prefix after, so the page
//       can count matches before the download has finished. Smaller too.
//
// Both come from the one stored snapshot: v2 is made on the server, once per
// update, from the copy already in memory. One route serves both versions so
// that they share that copy, and the database sends the snapshot only once.

import { shieldsV2Text, type ShieldsPayload } from "@ail/core";
import { snapshotHandler } from "@/lib/snapshotRoute";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const v1 = snapshotHandler("shields-v1");
const v2 = v1.derived("v2", (json) => Buffer.from(shieldsV2Text(JSON.parse(json.toString("utf8")) as ShieldsPayload), "utf8"));

const notFound = () =>
  new Response(`{"error":"Unknown version. Use /api/v1/shields or /api/v2/shields."}`, {
    status: 404,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

export async function GET(request: Request, { params }: { params: Promise<{ version: string }> }) {
  const { version } = await params;
  if (version === "v1") return v1(request);
  if (version === "v2") return v2(request);
  return notFound();
}
