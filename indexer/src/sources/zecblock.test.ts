// ZecBlock source. The transactions below are real mainnet data from
// api.zecblock.com (19 Dec 2026, blocks 3,693,766 to 3,693,822, after NU8),
// trimmed to the fields the mapping reads.
import { describe, expect, it } from "vitest";
import { SourceNotReadyError } from "../source-errors";
import { classifyTx } from "../turnstile";
import { retryAfterMs, ZecBlockClient, zecBlockToSourceBlock, zecBlockTxToRawTx, type ZecBlockBlock, type ZecBlockTx } from "./zecblock";
import { emptyStartDaysFromEnv, sourceFromEnv } from "./select";

const vb = (total: string, p: { sapling?: string; orchard?: string; ironwood?: string } = {}) => ({
  value_balance: total,
  value_balance_sapling: p.sapling ?? "0",
  value_balance_orchard: p.orchard ?? "0",
  value_balance_ironwood: p.ironwood ?? "0",
});

const TX = {
  // Shield: one t-address into Ironwood.
  shield: {
    txid: "f5fe1415acd812acc8a92efdb18e89dfea628aa39cc047cd5ffe1ddeef0dcfc4",
    is_coinbase: false,
    fee: "5000",
    ...vb("-3997174001", { ironwood: "-3997174001" }),
    inputs: [{ address: "t1HyrKim9WAD8TR197q3ZRZUXXSGofWhhXm", value: "3997179001" }],
    outputs: [],
  },
  // Deshield from Sapling (Sapling is closed to new value since NU8, exits still work).
  saplingExit: {
    txid: "caa20327b7aa5ba1588366329001e247d593b7f3bdf43233d6f7c15cfd8856bf",
    is_coinbase: false,
    fee: "3000",
    ...vb("1192970100", { sapling: "1192970100" }),
    inputs: [],
    outputs: [{ address: "t1PGeRYKYG1GziJFiUYBsUSZbfeG7LRL7Ai", value: "1192967100" }],
  },
  // Fully shielded: only the fee leaves Ironwood.
  feeOnly: {
    txid: "35a8ed292081d63e7473f45c685cbb4623bf2d1a7aa28c29593ff1764f0240c7",
    is_coinbase: false,
    fee: "2000",
    ...vb("2000", { ironwood: "2000" }),
    inputs: [],
    outputs: [],
  },
  // Shielded coinbase straight into Ironwood.
  coinbase: {
    txid: "4d9b3e67155ced6bab251595f8643f6917c634a5ed4cb0e42502a8d631269613",
    is_coinbase: true,
    fee: null,
    ...vb("-41685468", { ironwood: "-41685468" }),
    inputs: [],
    outputs: [],
  },
  // v7 deshield to a post-quantum (Bonsai) transparent address.
  bonsai: {
    txid: "35a1b3932eed9eee9043c3737581c46b3426d78407cc46db578c2b8827afad6a",
    is_coinbase: false,
    fee: "4000",
    ...vb("5910798", { ironwood: "5910798" }),
    inputs: [],
    outputs: [{ address: "tu1pervn6pwhm5q6vjmcun3c64sgsfvcp4lyrdwrqt0rsk68570hltpjuvmmrmszc9rmn2ggp49ylk2kknfnydmm7ae", value: "5906798" }],
  },
  // Transparent only, with a zero-value data output that has no address.
  transparent: {
    txid: "b194ac55f076259279d8d1fb3a5b50950c6154169c02c14c3527cf9c05382d9b",
    is_coinbase: false,
    fee: "20000",
    ...vb("0"),
    inputs: [{ address: "t1VJtgsnUrd7a7cSH3E2QjMBBoZ2fHai8dW", value: "731950000" }],
    outputs: [
      { address: "t1JZHcqnibJxTv35jNahwsq86VPwZ4fE567", value: "731930000" },
      { address: null, value: "0" },
    ],
  },
} satisfies Record<string, ZecBlockTx>;

const H = 3_693_766;
const T = "2026-12-19T16:20:42.000Z";
const classify = (tx: ZecBlockTx) => classifyTx(zecBlockTxToRawTx(tx, H, T)!);

describe("ZecBlock transactions as balance effects", () => {
  it("reads a shield into Ironwood like 3xpl did: amount into the pool, fee separate", () => {
    const r = classify(TX.shield);
    expect(r.class).toBe("turnstile");
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ pool: "ironwood", direction: "in", amountZat: "3997174001", feeZat: "5000" });
    expect(r.events[0]!.transparentInputs).toEqual([{ address: "t1HyrKim9WAD8TR197q3ZRZUXXSGofWhhXm", addressType: "transparent", amountZat: "3997179001" }]);
  });

  it("reads a Sapling exit as a withdrawal of the pool amount", () => {
    expect(classify(TX.saplingExit).events[0]).toMatchObject({ pool: "sapling", direction: "out", amountZat: "1192970100", feeZat: "3000" });
  });

  it("keeps a v7 deshield to a post-quantum (Bonsai) address", () => {
    const r = classify(TX.bonsai);
    expect(r.class).toBe("turnstile");
    expect(r.events[0]).toMatchObject({ pool: "ironwood", direction: "out", amountZat: "5910798" });
    expect(r.events[0]!.transparentOutputs[0]).toMatchObject({ addressType: "transparent", amountZat: "5906798" });
  });

  it("records nothing for fee-only shielded, transparent-only and coinbase transactions", () => {
    expect(classify(TX.feeOnly)).toMatchObject({ class: "shielded-internal", events: [] });
    expect(classify(TX.transparent)).toMatchObject({ class: "transparent-only", events: [] });
    expect(zecBlockTxToRawTx(TX.coinbase, H, T)).toBeNull();
  });

  it("balances every real transaction to zero", () => {
    for (const tx of [TX.shield, TX.saplingExit, TX.feeOnly, TX.bonsai, TX.transparent]) {
      const sum = zecBlockTxToRawTx(tx, H, T)!.effects.reduce((s, e) => s + e.effectZat, 0n);
      expect(sum, tx.txid).toBe(0n);
    }
  });

  it("marks a transaction that does not balance as unknown instead of recording wrong amounts", () => {
    const broken = { ...TX.shield, fee: "6000" };
    expect(classify(broken)).toMatchObject({ class: "unknown", events: [], unknownAddresses: ["zecblock-unbalanced"] });
  });

  it("puts Sprout's share of the total value balance on the Sprout pool", () => {
    const sprout: ZecBlockTx = { ...TX.saplingExit, txid: "s".repeat(64), ...vb("1000010000"), outputs: [{ address: "t1PGeRYKYG1GziJFiUYBsUSZbfeG7LRL7Ai", value: "1000000000" }], fee: "10000" };
    expect(classify(sprout).events[0]).toMatchObject({ pool: "sprout", direction: "out", amountZat: "1000010000" });
  });
});

function block(txs: ZecBlockTx[], over: Partial<ZecBlockBlock> = {}): ZecBlockBlock {
  return { height: String(H), hash: "00000000007392552f5709a67c4530db14242343bf0eda30cdc70192c60675ba", timestamp: "1797697242", transaction_count: txs.length, transactions: txs, ...over };
}

describe("ZecBlock blocks", () => {
  it("converts height, unix time and transactions, leaving the coinbase out", () => {
    const b = zecBlockToSourceBlock(block([TX.coinbase, TX.shield, TX.bonsai]));
    expect(b).toMatchObject({ height: H, hash: "00000000007392552f5709a67c4530db14242343bf0eda30cdc70192c60675ba", time: "2026-12-19T16:20:42.000Z", source: "api" });
    expect(b.txs.map((t) => t.txid)).toEqual([TX.shield.txid, TX.bonsai.txid]);
  });
});

function client(responses: Array<{ status: number; body?: unknown; headers?: Record<string, string> }>) {
  const calls: { url: string; ua: string | null }[] = [];
  const slept: number[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, ua: new Headers(init?.headers).get("user-agent") });
    const r = responses.shift()!;
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  }) as unknown as typeof fetch;
  const c = new ZecBlockClient({ fetchImpl, minIntervalMs: 0, sleepImpl: async (ms) => void slept.push(ms) });
  return { c, calls, slept };
}

describe("ZecBlock client", () => {
  it("reads the tip from the newest block and names itself in the User-Agent", async () => {
    const { c, calls } = client([{ status: 200, body: { data: [{ height: "3693822" }] } }]);
    expect(await c.tipHeight()).toBe(3_693_822);
    expect(calls[0]!.url).toBe("https://api.zecblock.com/v1/blocks?limit=1");
    expect(calls[0]!.ua).toMatch(/am-i-linkable/);
  });

  it("treats a missing or half-indexed block as not ready", async () => {
    const missing = client([{ status: 404 }]);
    await expect(missing.c.block(H)).rejects.toBeInstanceOf(SourceNotReadyError);
    const partial = client([{ status: 200, body: { data: { ...block([TX.shield]), transaction_count: 3 } } }]);
    await expect(partial.c.block(H)).rejects.toBeInstanceOf(SourceNotReadyError);
    const orphan = client([{ status: 200, body: { data: block([TX.shield], { isOrphaned: true }) } }]);
    await expect(orphan.c.block(H)).rejects.toBeInstanceOf(SourceNotReadyError);
  });

  it("waits as long as Retry-After says on 429, then retries", async () => {
    const { c, slept, calls } = client([
      { status: 429, headers: { "retry-after": "7" } },
      { status: 200, body: { data: block([TX.shield]) } },
    ]);
    expect((await c.block(H)).hash).toBe(block([]).hash);
    expect(slept).toContain(7000);
    expect(calls).toHaveLength(2);
  });

  it("gives up after repeated server errors instead of looping forever", async () => {
    const { c } = client(Array.from({ length: 5 }, () => ({ status: 503 })));
    await expect(c.tipHeight()).rejects.toThrow(/503/);
  });

  it("caps Retry-After and reads the HTTP-date form", () => {
    expect(retryAfterMs("3")).toBe(3000);
    expect(retryAfterMs("99999")).toBe(600_000);
    expect(retryAfterMs(new Date(10_000).toUTCString(), 0)).toBe(10_000);
    expect(retryAfterMs(null)).toBeNull();
  });
});

describe("DATA_SOURCE", () => {
  it("defaults to 3xpl and switches to ZecBlock when asked", () => {
    expect(sourceFromEnv({}).label).toMatch(/3xpl/);
    expect(sourceFromEnv({ DATA_SOURCE: "zecblock" }).label).toBe("https://api.zecblock.com");
    expect(() => sourceFromEnv({ DATA_SOURCE: "blockchair" })).toThrow(/DATA_SOURCE/);
  });

  it("rebuilds an empty database from ZecBlock by default, and only starts near the tip with 3xpl", () => {
    expect(sourceFromEnv({ DATA_SOURCE: "zecblock" }).kind).toBe("zecblock");
    expect(emptyStartDaysFromEnv({}, "zecblock", 30)).toBe(30);
    expect(emptyStartDaysFromEnv({}, "3xpl", 30)).toBe(0);
    expect(emptyStartDaysFromEnv({ EMPTY_START_DAYS: "0" }, "zecblock", 30)).toBe(0);
    expect(emptyStartDaysFromEnv({ EMPTY_START_DAYS: "7" }, "3xpl", 30)).toBe(7);
    expect(() => emptyStartDaysFromEnv({ EMPTY_START_DAYS: "31" }, "zecblock", 30)).toThrow(/EMPTY_START_DAYS/);
    expect(() => emptyStartDaysFromEnv({ EMPTY_START_DAYS: "soon" }, "zecblock", 30)).toThrow(/EMPTY_START_DAYS/);
  });
});
