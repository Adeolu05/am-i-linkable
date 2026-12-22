// One collector cycle: verify recent hashes (reorg check), fetch new blocks,
// and write everything in a single transaction. The public snapshots are
// rebuilt from an in-memory window (memory.ts), not by re-reading the database,
// and at most every snapshotMinMs, to keep database egress tiny.

import type { DbHandle } from "./db/client";
import {
  deleteFromHeight,
  firstSuspectBlock,
  getMeta,
  lastBlocks,
  maxIndexedHeight,
  pruneBefore,
  refreshAggregates,
  RETENTION_DAYS,
  setBlockHash,
  setMeta,
  setRunMeta,
  writeBlocks,
} from "./db/store";
import { describeError } from "./env";
import { blockToRows, type BlockRows, type SourceBlock } from "./ingest";
import { isSourceNotReady } from "./source-errors";
import { WindowMemory } from "./memory";
import { formatSnapshot, writeSnapshots, type SnapshotInfo } from "./snapshot";

export interface BlockSource {
  tipHeight(): Promise<number>;
  block(height: number): Promise<SourceBlock>;
  blockHash(height: number): Promise<string>;
}

export interface CycleOptions {
  source: BlockSource;
  openDb: () => DbHandle;
  now?: () => Date;
  /** How many recent stored blocks to re-verify. */
  reorgDepth?: number;
  /** Upper bound on blocks fetched per cycle; the collector loops again immediately if it falls behind. */
  maxBlocksPerCycle?: number;
  pruneEveryMs?: number;
  /** Rebuild the public snapshots after writing (default true). */
  snapshot?: boolean;
  /**
   * The collector's in-memory window, kept across cycles. Without one, a
   * temporary window is loaded from the database (a full read) for this cycle.
   */
  memory?: WindowMemory;
  /** Minimum time between snapshot rebuilds (default 30 minutes). */
  snapshotMinMs?: number;
  /**
   * With an empty database, start this many days back instead of near the tip,
   * so the collector rebuilds the whole window from its block source by itself
   * (no dump-based backfill needed). 0 or unset: start near the tip.
   */
  emptyStartDaysBack?: number;
}

export interface CycleResult {
  blocksAdded: number;
  eventsAdded: number;
  migrationsAdded: number;
  tipHeight: number;
  indexedHeight: number | null;
  /** Lowest height rolled back because its stored hash no longer matched, if any. */
  reorgFrom: number | null;
  pruned: number;
  /** Blocks still between the indexed height and the tip after this cycle. */
  behind: number;
  /**
   * First block the source listed but has not processed yet, when this cycle
   * stopped there. The collector then waits a full interval instead of
   * catching up, because asking again sooner cannot help.
   */
  sourceStalledAt: number | null;
  /** The rebuilt public payload, or null when skipped or failed. */
  snapshot: SnapshotInfo | null;
  /** Why no snapshot was written this cycle (unchanged, or not due yet). */
  snapshotSkipped: string | null;
  /** Log-safe reason the snapshot failed; the cycle's blocks are still committed. */
  snapshotError: string | null;
  durationMs: number;
}

const DAY_MS = 86_400_000;

/**
 * The first height whose block time is at or after `sinceMs`, found from block
 * times alone (no assumption about block spacing beyond a starting guess).
 * Costs a few dozen block requests, once, on an empty database.
 */
export async function firstHeightAtOrAfter(source: BlockSource, tip: number, sinceMs: number, now: number): Promise<number> {
  const timeAt = async (h: number) => Date.parse((await source.block(h)).time);
  // A first guess of one block every 20 seconds (blocks came about every 25
  // seconds in December 2026), widened until it is old enough, so only recent
  // blocks are ever requested.
  const step = Math.max(1, Math.ceil((now - sinceMs) / 20_000));
  let lo = Math.max(0, tip - step);
  while (lo > 0 && (await timeAt(lo)) >= sinceMs) lo = Math.max(0, lo - step);
  let hi = tip;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await timeAt(mid)) >= sinceMs) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export async function runCycle(opts: CycleOptions): Promise<CycleResult> {
  const now = opts.now ?? (() => new Date());
  const reorgDepth = opts.reorgDepth ?? 10;
  const maxBlocks = opts.maxBlocksPerCycle ?? 500;
  const pruneEveryMs = opts.pruneEveryMs ?? DAY_MS;
  const started = Date.now();

  const handle = opts.openDb();
  try {
    const { db } = handle;
    const tip = await opts.source.tipHeight();

    // Reorg check: compare the last N stored hashes with the source.
    const recent = await lastBlocks(db, reorgDepth);
    let reorgFrom: number | null = null;
    const hashFixes: { height: number; hash: string }[] = [];
    for (const b of recent) {
      if (b.height > tip) {
        reorgFrom = Math.min(reorgFrom ?? b.height, b.height);
        continue;
      }
      let actual: string;
      try {
        actual = await opts.source.blockHash(b.height);
      } catch (err) {
        // The source no longer has (or never had) this block processed: drop it
        // and fetch it again later rather than failing every cycle.
        if (!isSourceNotReady(err)) throw err;
        reorgFrom = Math.min(reorgFrom ?? b.height, b.height);
        continue;
      }
      if (b.hash === null) hashFixes.push({ height: b.height, hash: actual });
      else if (b.hash !== actual) reorgFrom = Math.min(reorgFrom ?? b.height, b.height);
    }

    // Blocks that cannot be real (stored from an unprocessed source block before
    // that was detected) are rolled back too, however far below the tip they are.
    const suspect = await firstSuspectBlock(db);
    if (suspect !== null) reorgFrom = Math.min(reorgFrom ?? suspect, suspect);

    const stored = await maxIndexedHeight(db);
    let from: number;
    if (reorgFrom !== null) from = reorgFrom;
    else if (stored !== null) from = stored + 1;
    // Empty database: rebuild the window from the source when asked to...
    else if ((opts.emptyStartDaysBack ?? 0) > 0) {
      from = await firstHeightAtOrAfter(opts.source, tip, now().getTime() - opts.emptyStartDaysBack! * DAY_MS, now().getTime());
    }
    // ...otherwise start near the tip (the dump-based backfill loads history).
    else from = Math.max(0, tip - maxBlocks + 1);
    const to = Math.min(tip, from + maxBlocks - 1);

    const rows: BlockRows[] = [];
    let sourceStalledAt: number | null = null;
    for (let h = from; h <= to; h++) {
      let block: SourceBlock;
      try {
        block = await opts.source.block(h);
      } catch (err) {
        if (!isSourceNotReady(err)) throw err;
        sourceStalledAt = h;
        break;
      }
      rows.push(blockToRows(block));
    }
    // Highest block actually held after this cycle.
    const heldHeight = rows.length > 0 ? rows[rows.length - 1]!.block.height : reorgFrom !== null ? reorgFrom - 1 : stored;

    const lastPrune = await getMeta<string>(db, "last_prune_at");
    const pruneDue = !lastPrune || now().getTime() - new Date(lastPrune).getTime() >= pruneEveryMs;

    // Everything below happens in one transaction: readers never see a half-applied cycle.
    const result = await db.transaction(async (tx) => {
      const t = tx as unknown as typeof db;
      if (reorgFrom !== null) await deleteFromHeight(t, reorgFrom);
      for (const f of hashFixes) if (reorgFrom === null || f.height < reorgFrom) await setBlockHash(t, f.height, f.hash);
      const written = await writeBlocks(t, rows);
      let pruned = 0;
      if (pruneDue) {
        pruned = await pruneBefore(t, new Date(now().getTime() - RETENTION_DAYS * DAY_MS));
        await setMeta(t, "last_prune_at", now().toISOString(), now());
      }
      await setRunMeta(t, now(), tip);
      return { written, pruned };
    });

    // Update the in-memory window from what was just committed, then rebuild the
    // public snapshots if something changed and a rebuild is due. A failure here
    // is reported but does not undo the cycle; the previous snapshot stays live.
    let snapshot: SnapshotInfo | null = null;
    let snapshotError: string | null = null;
    let snapshotSkipped: string | null = null;
    if (opts.snapshot !== false) {
      const memory = opts.memory ?? new WindowMemory();
      try {
        if (!memory.loaded) {
          await memory.load(db, now());
        } else {
          if (reorgFrom !== null) memory.dropFrom(reorgFrom);
          memory.applyBlocks(rows);
        }
        memory.prune(now().getTime());
        const minMs = opts.snapshotMinMs ?? 30 * 60_000;
        const due = memory.lastSnapshotAt === null || now().getTime() - memory.lastSnapshotAt >= minMs;
        if (!memory.dirty) snapshotSkipped = "snapshot unchanged";
        // Nothing new arrived because the source is stalled: keep the old snapshot,
        // so its generatedAt still says when the data last moved. Rewriting it here
        // only aged old deposits out and made a frozen feed look freshly updated
        // (seen 19 Dec 2026), which hid the pause from the site and the health check.
        else if (sourceStalledAt !== null && rows.length === 0 && reorgFrom === null) snapshotSkipped = "source stalled, snapshot kept";
        else if (!due) snapshotSkipped = `snapshot due in ${Math.ceil((minMs - (now().getTime() - memory.lastSnapshotAt!)) / 60_000)} min`;
        else {
          // Report the last block we really have, not the source's tip: while
          // catching up or stalled the two can differ by thousands of blocks.
          snapshot = await writeSnapshots(db, memory, now(), heldHeight ?? tip);
          await refreshAggregates(db, now(), snapshot.buckets.plan);
          memory.dirty = false;
          memory.lastSnapshotAt = now().getTime();
        }
      } catch (err) {
        snapshotError = describeError(err);
        // If in doubt, start again from the database next cycle.
        memory.loaded = false;
      }
    }

    const indexedHeight = heldHeight;
    return {
      blocksAdded: result.written.blocks,
      eventsAdded: result.written.events,
      migrationsAdded: result.written.migrations,
      tipHeight: tip,
      indexedHeight,
      reorgFrom,
      pruned: result.pruned,
      behind: indexedHeight === null ? tip : Math.max(0, tip - indexedHeight),
      sourceStalledAt,
      snapshot,
      snapshotSkipped,
      snapshotError,
      durationMs: Date.now() - started,
    };
  } finally {
    await handle.close();
  }
}

export function formatCycle(r: CycleResult): string {
  const parts = [
    `+${r.blocksAdded} blocks`,
    `+${r.eventsAdded} events`,
    `+${r.migrationsAdded} migrations`,
    `indexed ${r.indexedHeight ?? "-"}`,
    `tip ${r.tipHeight}`,
  ];
  if (r.behind > 0) parts.push(`behind ${r.behind}`);
  if (r.sourceStalledAt !== null) parts.push(`source has not processed block ${r.sourceStalledAt} yet, waiting`);
  if (r.reorgFrom !== null) parts.push(`reorg from ${r.reorgFrom}`);
  if (r.pruned > 0) parts.push(`pruned ${r.pruned} blocks`);
  if (r.snapshot) parts.push(formatSnapshot(r.snapshot));
  if (r.snapshotSkipped) parts.push(r.snapshotSkipped);
  if (r.snapshotError) parts.push(`snapshot failed: ${r.snapshotError}`);
  parts.push(`${(r.durationMs / 1000).toFixed(1)}s`);
  return `cycle: ${parts.join(", ")}`;
}
