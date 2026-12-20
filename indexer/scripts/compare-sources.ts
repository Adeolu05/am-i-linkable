// Compares the turnstile events two sources produce for the same blocks.
//
//   pnpm --filter indexer exec tsx scripts/compare-sources.ts zecblock.json 3xpl.json
//
// zecblock.json: { [height]: { hash, ts, txs: [{ txid, fee, vb: [total, sapling, orchard, ironwood], i: [[addr, zat]], o: [[addr, zat]] }] } }
// 3xpl.json:     { [height]: { hash, time, txs: { [txid]: [[address, effectZat]] } } }
// Only transactions that touch a shielded pool need to be included.
// Prints every difference and exits 1 if there is any.

import { readFileSync } from "node:fs";
import { zecBlockTxToRawTx } from "../src/sources/zecblock";
import { classifyTx, type RawTx } from "../src/turnstile";

type ZbBlock = { hash: string; ts: string; txs: { txid: string; fee: string | null; vb: [string, string, string, string]; i: [string | null, string][]; o: [string | null, string][] }[] };
type XBlock = { hash: string | null; time: string; txs: Record<string, [string, string][]> };

const [zbPath, xPath] = process.argv.slice(2);
if (!zbPath || !xPath) throw new Error("usage: compare-sources.ts zecblock.json 3xpl.json");
const zb = JSON.parse(readFileSync(zbPath, "utf8")) as Record<string, ZbBlock>;
const x = JSON.parse(readFileSync(xPath, "utf8")) as Record<string, XBlock>;

type Leg = { address: string; amountZat: string };
const legs = (ls: Leg[]) => ls.map((l) => `${l.address}:${l.amountZat}`).join("|");
// Every field the collector stores, transparent legs included.
const key = (e: { txid: string; pool: string; direction: string; amountZat: string; feeZat: string; transparentInputs: Leg[]; transparentOutputs: Leg[] }) =>
  `${e.txid} ${e.pool} ${e.direction} ${e.amountZat} fee ${e.feeZat} in ${legs(e.transparentInputs)} out ${legs(e.transparentOutputs)}`;
const events = (txs: RawTx[]) =>
  txs.flatMap((t) => {
    const c = classifyTx(t);
    if (c.class === "unknown") return [`${t.txid} UNKNOWN ${c.unknownAddresses.join(",")}`];
    return c.events.map(key).concat(c.migration ? [`${t.txid} migration`] : []);
  });

const heights = [...new Set([...Object.keys(zb), ...Object.keys(x)])].map(Number).sort((a, b) => a - b);
let diffs = 0;
let total = 0;
let hashMismatch = 0;
for (const h of heights) {
  const a = zb[h];
  const b = x[h];
  if (!a || !b) {
    console.log(`${h}: only in ${a ? "zecblock" : "3xpl"}`);
    diffs++;
    continue;
  }
  if (b.hash && a.hash !== b.hash) {
    console.log(`${h}: hash differs ${a.hash} vs ${b.hash}`);
    hashMismatch++;
  }
  const time = new Date(Number(a.ts) * 1000).toISOString();
  const zEvents = events(
    a.txs.map((t) =>
      zecBlockTxToRawTx(
        {
          txid: t.txid,
          is_coinbase: false,
          fee: t.fee,
          value_balance: t.vb[0],
          value_balance_sapling: t.vb[1],
          value_balance_orchard: t.vb[2],
          value_balance_ironwood: t.vb[3],
          inputs: t.i.map(([address, value]) => ({ address, value })),
          outputs: t.o.map(([address, value]) => ({ address, value })),
        },
        h,
        time,
      )!,
    ),
  ).sort();
  const xEvents = events(
    Object.entries(b.txs).map(([txid, effs]) => ({ txid, blockHeight: h, time, effects: effs.map(([address, e]) => ({ address, effectZat: BigInt(e) })) })),
  ).sort();
  total += xEvents.length;
  const za = new Set(zEvents);
  const xa = new Set(xEvents);
  for (const e of xEvents) if (!za.has(e)) (console.log(`${h}: 3xpl only   ${e}`), diffs++);
  for (const e of zEvents) if (!xa.has(e)) (console.log(`${h}: zecblock only ${e}`), diffs++);
}
console.log(`${heights.length} blocks, ${total} events from 3xpl, ${diffs} differences, ${hashMismatch} hash mismatches`);
process.exit(diffs + hashMismatch > 0 ? 1 : 0);
