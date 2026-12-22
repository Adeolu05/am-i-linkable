// Serves one pre-built snapshot row (written by the collector) as a public,
// identical-for-everyone JSON response: no parameters, no cookies, no
// per-request logging. Browsers revalidate every time (cheap, via ETag/304);
// shared caches may keep a copy for 5 minutes. The database role used here
// (web_readonly) can read the snapshots table and nothing else.
//
// Database egress is kept to a minimum: each server instance asks for the
// snapshot's ETag at most once every 5 minutes (a few bytes), and downloads a
// body only when the ETag changes, as the small brotli copy, which it unpacks
// once and keeps. The request that is due a check waits for it, so a quiet
// spell never ends with hours-old data; the copy in memory is the answer only
// while it is under 5 minutes old, or when the database fails or is slow.
//
// The response itself is always plain JSON with no Content-Encoding: Next.js
// 16.4.5+ drops a route handler's Content-Encoding header (GHSA-pc58-hwjq-p385)
// and 16.4.6 compresses route responses itself, so a pre-compressed body
// reached browsers compressed twice and unreadable (19 Dec 2026). Next.js and
// Vercel compress the plain body once, for whatever the browser accepts.
//
// Local development: set SNAPSHOT_FIXTURES_DIR to a folder holding
// <key>.json files (see `pnpm --filter indexer export-fixtures`) and the
// database is never contacted.

import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompress, constants, gunzip, gzip } from "node:zlib";
import { withReadonlyClient } from "@/lib/db";

const brotliAsync = promisify(brotliCompress);
const unbrotli = promisify(brotliDecompress);
const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

/** How often each server instance asks the database whether a newer snapshot exists. */
const CHECK_MS = 5 * 60_000;
/** How long a request waits for that check before it is answered from memory. */
const WAIT_MS = 4_000;
/** After a failed or slow check, answer from memory for this long before trying again. */
const RETRY_MS = 60_000;
const CACHE_HEADER = "public, max-age=0, s-maxage=300, stale-while-revalidate=600";

type Encoding = "br" | "gzip" | "identity";

interface State {
  etag: string;
  hasBr: boolean;
  checkedAt: number;
  /** Kept until the ETag changes; filled lazily (one download, the rest made locally). */
  bodies: Partial<Record<Encoding, Buffer>>;
  /** In-flight work per encoding, so concurrent requests share one download. */
  pending: Partial<Record<Encoding, Promise<Buffer>>>;
  /** Other layouts of the same snapshot (see `derived`), made once per ETag from the copy in memory. */
  derived: Map<string, Buffer>;
}

const errorJson = (text: string, status: number) =>
  new Response(text, { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

/** The snapshot row (or fixture file) does not exist. */
export class MissingSnapshot extends Error {}

/** Local fixture: a saved <key>.json served from disk, compressed in memory once. */
async function fixtureState(dir: string, key: string): Promise<State> {
  const json = await readFile(path.resolve(dir, `${key}.json`)).catch((err: NodeJS.ErrnoException) => {
    throw err.code === "ENOENT" ? new MissingSnapshot(key) : err;
  });
  const etag = `W/"${createHash("sha256").update(json).digest("base64url").slice(0, 22)}"`;
  const [g, b] = await Promise.all([gzipAsync(json, { level: 9 }), brotliAsync(json, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })]);
  return { etag, hasBr: true, checkedAt: Number.POSITIVE_INFINITY, bodies: { identity: json, gzip: g, br: b }, pending: {}, derived: new Map() };
}

/** The promise's result, or an error if it takes longer than `ms`. The work itself carries on. */
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the database is slow")), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

export interface SnapshotHandler {
  (request: Request): Promise<Response>;
  /** The snapshot as parsed JSON (same cache and ETag checks as the endpoint). */
  json<T>(): Promise<T>;
  /**
   * An endpoint serving another layout of the same snapshot. `make` turns the
   * snapshot's JSON into the other body; it runs once per ETag, on the copy
   * already in memory, so the second layout costs no database read at all.
   */
  derived(name: string, make: (json: Buffer) => Buffer): (request: Request) => Promise<Response>;
}

/** The ETag of a derived layout: the snapshot's own, marked with the layout's name. */
const derivedEtag = (etag: string, name: string) => etag.replace(/"$/, `.${name}"`);

export function snapshotHandler(snapshotKey: string, opts: { onMissing?: () => Response } = {}): SnapshotHandler {
  const fixturesDir = process.env.SNAPSHOT_FIXTURES_DIR?.trim() || null;
  let state: State | undefined;
  let checking: Promise<State> | undefined;
  let retryAt = 0;

  const fresh = (etag: string, hasBr: boolean): State => ({ etag, hasBr, checkedAt: Date.now(), bodies: {}, pending: {}, derived: new Map() });

  /**
   * Is there a newer snapshot? A tiny query: only the ETag crosses the network.
   * If it changed, the new body is downloaded before the old copy is let go,
   * so a failure halfway leaves something to serve.
   */
  function check(): Promise<State> {
    checking ??= withReadonlyClient(async (client) => {
      const r = await client.query<{ etag: string; has_br: boolean }>("select etag, body_br is not null as has_br from snapshots where key = $1", [snapshotKey]);
      const row = r.rows[0];
      if (!row) throw new MissingSnapshot(snapshotKey);
      if (state?.etag === row.etag) return (state = { ...state, hasBr: row.has_br, checkedAt: Date.now() });
      const next = fresh(row.etag, row.has_br);
      const column = row.has_br ? "body_br" : "body_gzip";
      // Pinned to the ETag we advertise, so headers and body always match.
      const b = await client.query<{ body: Buffer | null }>(`select ${column} as body from snapshots where key = $1 and etag = $2`, [snapshotKey, row.etag]);
      const body = b.rows[0]?.body;
      if (!body) throw new Error("snapshot changed while reading");
      next.bodies[row.has_br ? "br" : "gzip"] = body;
      return (state = next);
    }).finally(() => {
      checking = undefined;
    });
    return checking;
  }

  /** Cold start: one query for the ETag and the one body this client needs. */
  function coldLoad(want: "br" | "gzip"): Promise<State> {
    checking ??= withReadonlyClient(async (client) => {
      const r = await client.query<{ etag: string; has_br: boolean; br: Buffer | null; gzip: Buffer | null }>(
        `select etag, body_br is not null as has_br,
                case when $2 then body_br end as br,
                case when not $2 or body_br is null then body_gzip end as gzip
           from snapshots where key = $1`,
        [snapshotKey, want === "br"],
      );
      const row = r.rows[0];
      if (!row) throw new MissingSnapshot(snapshotKey);
      const s = fresh(row.etag, row.has_br);
      if (row.br) s.bodies.br = row.br;
      if (row.gzip) s.bodies.gzip = row.gzip;
      state = s;
      return s;
    }).finally(() => {
      checking = undefined;
    });
    return checking;
  }

  async function current(want: "br" | "gzip"): Promise<State> {
    if (fixturesDir) return (state ??= await fixtureState(fixturesDir, snapshotKey));
    if (!state) return coldLoad(want);
    if (Date.now() - state.checkedAt < CHECK_MS || Date.now() < retryAt) return state;
    try {
      return await within(check(), WAIT_MS);
    } catch (err) {
      if (err instanceof MissingSnapshot) throw err; // gone, not unreachable
      retryAt = Date.now() + RETRY_MS;
      return state;
    }
  }

  /** The uncompressed JSON, from whichever body is already in memory. */
  async function rawFromCache(s: State): Promise<Buffer | null> {
    if (s.bodies.identity) return s.bodies.identity;
    if (s.bodies.br) return unbrotli(s.bodies.br);
    if (s.bodies.gzip) return gunzipAsync(s.bodies.gzip);
    return null;
  }

  async function produce(s: State, encoding: Encoding): Promise<Buffer> {
    const raw = await rawFromCache(s);
    if (raw) {
      // Made locally from the copy we already have: no second download.
      if (encoding === "identity") return raw;
      if (encoding === "gzip") return gzipAsync(raw, { level: 9 });
      return brotliAsync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
    }
    // Nothing cached for this ETag yet: download exactly one body (brotli if it exists).
    const column = s.hasBr && encoding !== "gzip" ? "body_br" : "body_gzip";
    const body = await withReadonlyClient(async (client) => {
      // Pinned to the ETag we advertise, so headers and body always match.
      const r = await client.query<{ body: Buffer | null }>(`select ${column} as body from snapshots where key = $1 and etag = $2`, [snapshotKey, s.etag]);
      return r.rows[0]?.body ?? null;
    });
    if (!body) throw new Error("snapshot changed while reading");
    s.bodies[column === "body_br" ? "br" : "gzip"] = body;
    return produce(s, encoding);
  }

  function bodyFor(s: State, encoding: Encoding): Promise<Buffer> {
    const have = s.bodies[encoding];
    if (have) return Promise.resolve(have);
    s.pending[encoding] ??= produce(s, encoding)
      .then((b) => (s.bodies[encoding] = b))
      .finally(() => {
        delete s.pending[encoding];
      });
    return s.pending[encoding]!;
  }

  let parsed: { etag: string; value: unknown } | undefined;
  async function json<T>(): Promise<T> {
    const s = await current("br");
    if (parsed?.etag !== s.etag) parsed = { etag: s.etag, value: JSON.parse((await bodyFor(s, "identity")).toString("utf8")) };
    return parsed.value as T;
  }

  /** The body to send for this state: the snapshot itself, or one of its derived layouts. */
  async function bodyOf(s: State, variant?: { name: string; make: (json: Buffer) => Buffer }): Promise<Buffer> {
    const json = await bodyFor(s, "identity");
    if (!variant) return json;
    let made = s.derived.get(variant.name);
    if (!made) s.derived.set(variant.name, (made = variant.make(json)));
    return made;
  }

  async function serve(request: Request, variant?: { name: string; make: (json: Buffer) => Buffer }) {
    // Identical for everyone: refuse parameters (they would also bypass caches).
    if (new URL(request.url).search !== "") return errorJson(`{"error":"This endpoint takes no parameters."}`, 400);

    let s: State;
    try {
      s = await current("br");
    } catch (err) {
      if (err instanceof MissingSnapshot && opts.onMissing) return opts.onMissing();
      return errorJson(`{"error":"Data is temporarily unavailable."}`, 503);
    }

    const tag = (st: State) => (variant ? derivedEtag(st.etag, variant.name) : st.etag);
    const common = (st: State) => ({ "Cache-Control": CACHE_HEADER, Vary: "Accept-Encoding", ETag: tag(st) });
    const strip = (t: string) => t.trim().replace(/^W\//, "");
    if (request.headers.get("if-none-match")?.split(",").some((t) => strip(t) === strip(tag(s)))) {
      return new Response(null, { status: 304, headers: common(s) });
    }

    let body: Buffer;
    try {
      body = await bodyOf(s, variant);
    } catch {
      // The snapshot was replaced between the ETag check and the read: re-check once.
      try {
        s = await check();
        body = await bodyOf(s, variant);
      } catch {
        return errorJson(`{"error":"Data is temporarily unavailable."}`, 503);
      }
    }
    // Plain JSON, never a Content-Encoding header: see the note at the top of this file.
    const headers: Record<string, string> = { ...common(s), "Content-Type": "application/json; charset=utf-8" };
    return new Response(new Uint8Array(body), { status: 200, headers });
  }

  const GET = (request: Request) => serve(request);
  const derived = (name: string, make: (json: Buffer) => Buffer) => (request: Request) => serve(request, { name, make });

  return Object.assign(GET, { json, derived });
}
