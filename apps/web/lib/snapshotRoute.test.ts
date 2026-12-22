// Database egress guard for the snapshot endpoints: counts every query and every
// body the route pulls from the (mocked) database.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const JSON_BODY = Buffer.from(JSON.stringify({ v: 1, rows: Array.from({ length: 50 }, (_, i) => [i, i * 1000, 3, "abcdef012345"]) }));
const db = {
  etag: 'W/"v1"',
  json: JSON_BODY,
  queries: [] as string[],
  bodyDownloads: 0,
  /** "down": every connection fails. "hangs": it never answers. "drops": it fails while sending a body. */
  mode: "up" as "up" | "down" | "hangs" | "drops",
  connections: 0,
  gone: false,
};
const row = () => ({ gzip: gzipSync(db.json), br: brotliCompressSync(db.json) });

vi.mock("@/lib/db", () => ({
  withReadonlyClient: async <T>(fn: (c: unknown) => Promise<T>) => {
    db.connections++;
    if (db.mode === "down") throw new Error("no database");
    if (db.mode === "hangs") return new Promise<T>(() => {});
    return fn({
      query: async (sql: string, params: unknown[]) => {
        if (db.gone) return { rows: [] };
        if (db.mode === "drops" && sql.includes("as body")) throw new Error("connection lost");
        db.queries.push(sql.replace(/\s+/g, " ").trim());
        const r = row();
        if (sql.includes("case when")) {
          db.bodyDownloads++;
          const wantBr = params[1] === true;
          return { rows: [{ etag: db.etag, has_br: true, br: wantBr ? r.br : null, gzip: wantBr ? null : r.gzip }] };
        }
        if (sql.includes("as body")) {
          db.bodyDownloads++;
          if (params[1] !== db.etag) return { rows: [] };
          return { rows: [{ body: sql.includes("body_br") ? r.br : r.gzip }] };
        }
        return { rows: [{ etag: db.etag, has_br: true }] };
      },
    });
  },
}));

const { snapshotHandler } = await import("./snapshotRoute");

const req = (headers: Record<string, string> = {}, query = "") => new Request(`http://localhost/api/v1/shields${query}`, { headers });
let now = 1_800_000_000_000;

beforeEach(() => {
  db.etag = 'W/"v1"';
  db.json = JSON_BODY;
  db.queries = [];
  db.bodyDownloads = 0;
  db.mode = "up";
  db.connections = 0;
  db.gone = false;
  now = 1_800_000_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  delete process.env.SNAPSHOT_FIXTURES_DIR;
});
afterEach(() => vi.restoreAllMocks());

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("snapshot endpoint egress", () => {
  it("downloads one body on a cold start and answers every client from it", async () => {
    const GET = snapshotHandler("shields-v1");
    for (const ae of ["br, gzip", "gzip", undefined]) {
      const r = await GET(req(ae ? { "accept-encoding": ae } : {}));
      expect(Buffer.from(await r.arrayBuffer()).equals(db.json)).toBe(true);
    }
    expect(db.queries).toHaveLength(1);
    expect(db.bodyDownloads).toBe(1);
  });

  it("sends plain JSON with no Content-Encoding, whatever the client accepts (Next.js 16.4.5+ outage, 19 Dec 2026)", async () => {
    // Next.js now drops a handler's Content-Encoding and compresses the body
    // itself, so a pre-compressed body would reach browsers compressed twice.
    const GET = snapshotHandler("shields-v1");
    for (const ae of ["br", "gzip", "br, gzip, deflate", ""]) {
      const r = await GET(req({ "accept-encoding": ae }));
      expect(r.headers.get("content-encoding"), ae).toBeNull();
      expect(r.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(JSON.parse(Buffer.from(await r.arrayBuffer()).toString())).toEqual(JSON.parse(db.json.toString()));
    }
  });

  it("shares one download between concurrent first requests", async () => {
    const GET = snapshotHandler("shields-v1");
    await Promise.all(Array.from({ length: 5 }, () => GET(req({ "accept-encoding": "br" }))));
    expect(db.bodyDownloads).toBe(1);
  });

  it("answers a matching If-None-Match with 304 and no body", async () => {
    const GET = snapshotHandler("shields-v1");
    await GET(req({ "accept-encoding": "br" }));
    const r = await GET(req({ "if-none-match": 'W/"v1"' }));
    expect(r.status).toBe(304);
    expect(db.bodyDownloads).toBe(1);
  });

  it("checks the ETag at most every 5 minutes and re-downloads only when it changed", async () => {
    const GET = snapshotHandler("shields-v1");
    await GET(req({ "accept-encoding": "br" }));
    now += 4 * 60_000;
    await GET(req({ "accept-encoding": "br" }));
    await settle();
    expect(db.queries).toHaveLength(1); // no check yet

    now += 2 * 60_000; // 6 minutes: one cheap ETag check, unchanged
    await GET(req({ "accept-encoding": "br" }));
    await settle();
    expect(db.queries).toHaveLength(2);
    expect(db.queries[1]).toMatch(/^select etag, body_br is not null as has_br from snapshots/);
    await GET(req({ "accept-encoding": "br" }));
    expect(db.bodyDownloads).toBe(1);

    db.etag = 'W/"v2"';
    now += 6 * 60_000; // check sees a new ETag; the next request downloads once
    await GET(req({ "accept-encoding": "br" }));
    await settle();
    const r = await GET(req({ "accept-encoding": "br" }));
    expect(r.headers.get("etag")).toBe('W/"v2"');
    await GET(req({ "accept-encoding": "gzip" }));
    expect(db.bodyDownloads).toBe(2);
  });

  it("after a quiet spell, the first request already gets the newest snapshot (hours-old copy, 22 Dec 2026)", async () => {
    const GET = snapshotHandler("shields-v1");
    await GET(req());
    db.etag = 'W/"v2"';
    db.json = Buffer.from(JSON.stringify({ v: 1, rows: [] }));
    now += 2 * 60 * 60_000;
    const [a, b] = await Promise.all([GET(req()), GET(req())]);
    for (const r of [a, b]) {
      expect(r.headers.get("etag")).toBe('W/"v2"');
      expect(await r.text()).toBe(db.json.toString());
    }
    // One check and one download, shared by both.
    expect(db.connections).toBe(2);
    expect(db.bodyDownloads).toBe(2);
  });

  it.each(["down", "drops"] as const)("keeps answering from memory when the database goes wrong (%s), and does not retry on every request", async (mode) => {
    const GET = snapshotHandler("shields-v1");
    await GET(req());
    const before = db.json.toString();
    db.etag = 'W/"v2"';
    db.json = Buffer.from(JSON.stringify({ v: 1, rows: [] }));
    db.mode = mode;
    now += 2 * 60 * 60_000;
    for (let i = 0; i < 3; i++) {
      const r = await GET(req());
      expect(r.status).toBe(200);
      expect(r.headers.get("etag")).toBe('W/"v1"');
      expect(await r.text()).toBe(before);
    }
    expect(db.connections).toBe(2);

    // Back up: the next try, a minute later, gets the new snapshot.
    db.mode = "up";
    now += 60_000;
    expect((await GET(req())).headers.get("etag")).toBe('W/"v2"');
  });

  it("does not leave visitors waiting for a database that hangs", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const GET = snapshotHandler("shields-v1");
      await GET(req());
      db.mode = "hangs";
      now += 6 * 60_000;
      const waiting = GET(req());
      await vi.advanceTimersByTimeAsync(4_000);
      expect((await waiting).status).toBe(200);
      // The next one is answered at once.
      expect((await GET(req())).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a snapshot is gone once it has been removed, instead of serving the old copy", async () => {
    const GET = snapshotHandler("bucket", { onMissing: () => new Response("reload", { status: 409 }) });
    await GET(req());
    db.gone = true;
    now += 6 * 60_000;
    expect((await GET(req())).status).toBe(409);
  });

  it("serves a second layout from the same download, made once per update", async () => {
    const GET = snapshotHandler("shields-v1");
    let made = 0;
    const other = GET.derived("v2", (json) => {
      made++;
      return Buffer.from(`second layout of ${json.length} bytes`);
    });

    const a = await other(req());
    expect(await a.text()).toBe(`second layout of ${db.json.length} bytes`);
    expect(a.headers.get("etag")).toBe('W/"v1.v2"');
    expect(a.headers.get("content-type")).toMatch(/^application\/json/);
    expect(a.headers.get("content-encoding")).toBeNull();
    await other(req());
    expect(Buffer.from(await (await GET(req())).arrayBuffer()).equals(db.json)).toBe(true);
    // Three answers, two layouts: one query, one body from the database, one conversion.
    expect(db.queries).toHaveLength(1);
    expect(db.bodyDownloads).toBe(1);
    expect(made).toBe(1);

    // Each layout answers 304 to its own ETag only.
    expect((await other(req({ "if-none-match": 'W/"v1.v2"' }))).status).toBe(304);
    expect((await other(req({ "if-none-match": 'W/"v1"' }))).status).toBe(200);
    expect((await GET(req({ "if-none-match": 'W/"v1.v2"' }))).status).toBe(200);

    // A new snapshot: the second layout is made again, from the new body.
    db.etag = 'W/"v2"';
    db.json = Buffer.from(JSON.stringify({ v: 1, rows: [] }));
    now += 5 * 60_000 + 1;
    await other(req());
    await settle();
    const b = await other(req());
    expect(b.headers.get("etag")).toBe('W/"v2.v2"');
    expect(await b.text()).toBe(`second layout of ${db.json.length} bytes`);
    expect(made).toBe(2);
  });

  it("answers 503, not a broken body, when the second layout cannot be made", async () => {
    const GET = snapshotHandler("shields-v1");
    const other = GET.derived("v2", () => {
      throw new Error("bad rows");
    });
    expect((await other(req())).status).toBe(503);
    // The snapshot itself is still served.
    expect((await GET(req())).status).toBe(200);
  });

  it("refuses query parameters", async () => {
    const GET = snapshotHandler("shields-v1");
    expect((await GET(req({}, "?x=1"))).status).toBe(400);
    expect(db.queries).toHaveLength(0);
  });

  it("never touches the database in fixture mode", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ail-fixtures-"));
    try {
      writeFileSync(path.join(dir, "stats-v1.json"), '{"v":1}');
      process.env.SNAPSHOT_FIXTURES_DIR = dir;
      const GET = snapshotHandler("stats-v1");
      const r = await GET(req({ "accept-encoding": "gzip" }));
      expect(Buffer.from(await r.arrayBuffer()).toString()).toBe('{"v":1}');
      expect(db.queries).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
