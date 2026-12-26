// Is the live data still moving? Used by the "monitor" workflow, and handy by
// hand (an uptime service watches /api/health, which has the same rule):
//
//   node apps/web/scripts/check-freshness.mjs https://am-i-linkable.vercel.app
//
// Reads the two public files every visitor gets (nothing private, no secrets)
// and exits 1 when either of these is older than MAX_AGE_HOURS (default 3):
//   - the stats snapshot (the collector has stopped publishing), or
//   - the newest deposit (blocks still arrive but carry no data, which is how
//     the 3xpl freeze of December 2026 looked).
// Deposits normally arrive dozens of times an hour, so 3 hours of silence is
// a real stall, and it is reported before the site's own 6-hour "paused" notice.

const base = (process.argv[2] ?? "http://localhost:3107").replace(/\/$/, "");
const maxAgeHours = Number(process.env.MAX_AGE_HOURS ?? 3);
if (!Number.isFinite(maxAgeHours) || maxAgeHours <= 0) throw new Error("MAX_AGE_HOURS must be a positive number");

async function getJson(path) {
  const res = await fetch(base + path, { headers: { "User-Agent": "am-i-linkable-monitor" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json();
}

const hours = (ms) => (ms / 3_600_000).toFixed(1);
const now = Date.now();
const problems = [];

try {
  const [stats, shields] = await Promise.all([getJson("/api/v1/stats"), getJson("/api/v1/shields")]);

  const published = Date.parse(stats.generatedAt);
  if (!Number.isFinite(published)) problems.push("the stats file has no readable generatedAt");
  else {
    console.log(`stats published ${hours(now - published)} h ago (${stats.generatedAt}), block ${stats.tipHeight}`);
    if (now - published > maxAgeHours * 3_600_000) problems.push(`the stats file is ${hours(now - published)} h old`);
  }

  const rows = Array.isArray(shields.rows) ? shields.rows : [];
  if (rows.length === 0 || !Number.isFinite(shields.baseTime)) problems.push("the deposits file has no rows");
  else {
    let newest = 0;
    for (const row of rows) if (row[0] > newest) newest = row[0];
    const newestMs = (shields.baseTime + newest) * 1000;
    console.log(`${rows.length} deposits, newest ${hours(now - newestMs)} h ago (${new Date(newestMs).toISOString()})`);
    if (now - newestMs > maxAgeHours * 3_600_000) problems.push(`the newest deposit is ${hours(now - newestMs)} h old`);
  }
} catch (err) {
  problems.push(`could not read the data: ${err instanceof Error ? err.message : String(err)}`);
}

if (problems.length > 0) {
  console.error(`STALE (limit ${maxAgeHours} h): ${problems.join("; ")}`);
  console.error("Check the collector's log on Railway, then the block source (docs/RUNNING.md, \"When the data stalls\").");
  process.exit(1);
}
console.log(`fresh (limit ${maxAgeHours} h)`);
