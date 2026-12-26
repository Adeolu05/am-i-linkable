import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const file: { value: unknown } = { value: undefined };
vi.mock("@/lib/snapshotRoute", () => ({
  snapshotHandler: () => ({
    json: async () => {
      if (file.value === undefined) throw new Error("postgres://user:secret@host is down");
      return file.value;
    },
  }),
}));
const { GET } = await import("./route");

const NOW = Date.parse("2026-12-26T06:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const get = (query = "") => GET(new Request(`https://example.test/api/health${query}`));

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    file.value = { generatedAt: ago(20), newestDepositAt: ago(25) };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers 200 and may be cached briefly while the data is fresh", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=3600");
    expect(await r.json()).toMatchObject({ status: "ok", staleAfterMinutes: 180 });
  });

  it("is never cached past the moment the data would turn stale", async () => {
    file.value = { generatedAt: ago(5), newestDepositAt: ago(170) };
    expect((await get()).headers.get("cache-control")).toBe("public, max-age=0, s-maxage=600");
  });

  it.each([
    ["the collector stopped publishing", { generatedAt: ago(181), newestDepositAt: ago(181) }],
    ["publishing goes on but the source is frozen (3xpl, December 2026)", { generatedAt: ago(5), newestDepositAt: ago(181) }],
    ["there are no deposits at all", { generatedAt: ago(5), newestDepositAt: null }],
    ["the file does not say when the newest deposit was", { generatedAt: ago(5) }],
    ["the times are unreadable", { generatedAt: "soon", newestDepositAt: "later" }],
  ])("answers 503, uncached, when %s", async (_why, value) => {
    file.value = value;
    const r = await get();
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toMatchObject({ status: "stale" });
  });

  it("answers 503 without details when the data cannot be read", async () => {
    file.value = undefined;
    const r = await get();
    expect(r.status).toBe(503);
    expect(await r.text()).toBe('{"status":"unavailable"}');
  });

  it("refuses query parameters", async () => {
    expect((await get("?x=1")).status).toBe(400);
  });
});
