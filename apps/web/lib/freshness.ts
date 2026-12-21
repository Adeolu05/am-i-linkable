// "updated 5 minutes ago" for snapshot timestamps, plus the short form the nav uses.

export function freshness(generatedAt: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - Date.parse(generatedAt)) / 60_000));
  if (mins <= 1) return "updated just now";
  if (mins < 120) return `updated ${mins} minutes ago`;
  // Rounds down like the nav's short form, so the two never disagree.
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `updated ${hours} hours ago`;
  return `updated ${Math.floor(hours / 24)} days ago`;
}

/** Snapshots older than this are shown as stale (amber, no pulse). */
export const STALE_MS = 2 * 3_600_000;

/** "8m old", "5h old", "3d old". Rounds down, so a fresh snapshot never reads as old as the stale threshold. */
export function snapshotAge(generatedAt: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - Date.parse(generatedAt)) / 60_000));
  if (mins < 60) return `${mins}m old`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h old`;
  return `${Math.floor(hours / 24)}d old`;
}

/** Past this age the data is described as paused, not merely stale. */
export const PAUSED_MS = 6 * 3_600_000;

const utc = (t: number) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
};

/**
 * A plain warning for data that stopped updating, or null while it is current.
 * Checks still run against the deposits we have, so the warning says what is missing.
 *
 * The snapshot can be rebuilt (a new generatedAt) while the chain data behind it
 * is still stuck, so the date shown is the newest deposit's when we have one:
 * that is when the data actually ends. Either one being old counts as paused;
 * normally several deposits arrive every hour.
 */
export function pausedNotice(generatedAt: string, newestDepositMs: number | null = null, now = Date.now()): string | null {
  const g = Date.parse(generatedAt);
  const n = newestDepositMs !== null && Number.isFinite(newestDepositMs) ? newestDepositMs : null;
  const snapshotOld = Number.isFinite(g) && now - g >= PAUSED_MS;
  const depositsOld = n !== null && now - n >= PAUSED_MS;
  if (!snapshotOld && !depositsOld) return null;
  if (n !== null) {
    return `Data paused: the newest deposit we have is from ${utc(n)}. Deposits after that are not included, so recent crowds may look smaller than they are.`;
  }
  return `Data paused since ${utc(g)}: no new blocks have come in since then. Deposits after that are not included, so recent crowds may look smaller than they are.`;
}
