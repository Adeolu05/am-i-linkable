"use client";

// "Before you move": everything below runs in the browser. The typed amount is
// never sent anywhere; the only download is the public snapshot everyone gets.
// An amount typed on the home page is handed over in memory, never in a URL;
// the two examples arrive as /check#risky or /check#common.

import {
  checkWithdrawal,
  crowdAround,
  describeAge,
  formatZec,
  parseFeeToZat,
  parseZecToZat,
  pickCommonExample,
  pickRiskyExample,
  riskAfter,
  COMMON_SET_SIZE,
  type CheckResult,
  type PoolSideView,
  type ShieldIndex,
} from "@ail/core";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Prompt } from "@/components/Prompt";
import { PoolCanvas } from "@/components/PoolCanvas";
import { clearHash, readAmountHash, takeHandedAmount, type HashIntent } from "@/lib/amountHash";
import { requestMark, startedSince, useRequestLog } from "@/lib/requestLog";
import { freshness, useShields } from "@/lib/useShields";
import { pausedNotice } from "@/lib/freshness";
import { poolLayout } from "@/lib/pool";
import { RISK_LABEL, RISK_TONE, headline } from "@/lib/verdict";
import { crowdSummary } from "./crowdSummary";
import { CrowdChart } from "./CrowdChart";
import { Netlog } from "./Netlog";

type Shown = { result: CheckResult; amount: string; at: number; key: number };

const POOL: Record<string, string> = { sprout: "Sprout", sapling: "Sapling", orchard: "Orchard", ironwood: "Ironwood" };

const plain = (z: number) => formatZec(z).replace(/,/g, "");
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function CheckClient() {
  const data = useShields();
  const entries = useRequestLog();
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The optional fee. Like the amount, it is only ever used on this device.
  const [feeInput, setFeeInput] = useState("");
  const [feeError, setFeeError] = useState<string | null>(null);
  const feeId = useId();
  const feeHintId = useId();
  const feeErrorId = useId();
  const [shown, setShown] = useState<Shown | null>(null);
  const [checksRun, setChecksRun] = useState(0);
  const [lastAmount, setLastAmount] = useState<string | undefined>(undefined);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [exampleNote, setExampleNote] = useState<string | null>(null);
  const [intent, setIntent] = useState<HashIntent>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  // This page waits for the whole file, transaction ids included: pressing
  // Check must never happen while a download is still running, so the receipt
  // can show that a check adds no request.
  const ready = data.status === "ready" && data.complete ? data : null;
  // When the data actually ends: the newest deposit we have (computed once per download).
  const newestDeposit = useMemo(() => (ready ? ready.index.events.reduce((m, e) => Math.max(m, e.time), -Infinity) : null), [ready]);
  const paused = ready ? pausedNotice(ready.generatedAt, newestDeposit !== null && Number.isFinite(newestDeposit) ? newestDeposit : null) : null;
  const since = startedSince(entries, baseline);

  const run = (raw: string, note: string | null = null, feeRaw: string = feeInput) => {
    const parsed = parseZecToZat(raw);
    const fee = parseFeeToZat(feeRaw);
    setError(parsed.ok ? null : parsed.error);
    setFeeError(fee.ok ? null : fee.error);
    if (!parsed.ok || !fee.ok) {
      setShown(null);
      return;
    }
    if (!ready) return;
    setInput(raw);
    setFeeInput(feeRaw);
    setExampleNote(note);
    const now = Date.now();
    const amount = formatZec(parsed.zat);
    setShown({ result: checkWithdrawal(parsed.zat, now, ready.index, fee.zat), amount, at: now, key: now });
    setChecksRun((n) => n + 1);
    setLastAmount(amount);
    setBaseline(requestMark());
    requestAnimationFrame(() => {
      resultRef.current?.focus({ preventScroll: true });
      resultRef.current?.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
    });
  };

  const tryExample = (kind: "risky" | "common") => {
    if (!ready) return;
    const now = Date.now();
    const zat = kind === "risky" ? pickRiskyExample(ready.index, now) : pickCommonExample(ready.index, now);
    if (zat === null) {
      setExampleNote(kind === "risky" ? "No unique recent deposit to use as an example right now." : "No common amount found right now.");
      return;
    }
    // An example is an amount as it left or entered the pool, so it runs without a fee on top.
    run(
      plain(zat),
      kind === "risky"
        ? "Example: the amount of a deposit from the last two days that almost no other deposit shares. Picked on your device."
        : "Example: one of the most common deposit amounts this month. Picked on your device.",
      "",
    );
  };

  // An amount handed over by the home page (once), or an example named in the
  // fragment (read once, and on later hash changes). Any fragment is cleared.
  useEffect(() => {
    const handed = takeHandedAmount();
    if (handed !== null) {
      setInput(handed);
      setIntent({ kind: "amount", raw: handed });
    }
    const read = () => {
      const i = readAmountHash(window.location.hash);
      clearHash();
      if (i) setIntent(i);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // ...and run it once the deposits are loaded.
  useEffect(() => {
    if (!intent || !ready) return;
    setIntent(null);
    if (intent.kind === "amount") run(intent.raw);
    else tryExample(intent.which);
    // run and tryExample come from this same render, so they see the loaded data.
  }, [intent, ready]);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start min-[1400px]:grid-cols-[minmax(0,1fr)_25rem] min-[1400px]:gap-12">
      <div className="min-w-0 space-y-8">
        <div className="space-y-3">
          <Prompt label="Amount you plan to withdraw" placeholder="2.5" unit="ZEC" value={input} onChange={setInput} onSubmit={() => run(input)} error={error} disabled={!ready}>
            <div className="mt-5 max-w-[600px]">
              <label htmlFor={feeId} className="mb-2 block text-[15px] font-semibold">
                Fee your wallet shows <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <div className="flex w-full max-w-[17rem] items-center gap-2 rounded-[4px] border border-line-strong bg-sheet px-3.5 focus-within:border-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
                <input
                  id={feeId}
                  inputMode="decimal"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="0.00003"
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  aria-invalid={feeError ? true : undefined}
                  aria-describedby={feeError ? `${feeErrorId} ${feeHintId}` : feeHintId}
                  className="min-w-0 flex-1 bg-transparent py-2 text-ink outline-none placeholder:text-ink-muted focus-visible:outline-none"
                />
                <span className="text-[15px] font-medium text-ink-muted">ZEC</span>
              </div>
              {feeError && (
                <p id={feeErrorId} className="mt-2 text-sm text-risk-high">
                  {feeError}
                </p>
              )}
              <p id={feeHintId} className="mt-2 text-sm leading-relaxed text-ink-muted">
                The chain shows what leaves the pool: the amount plus the fee. With the fee, the check is exact. Without it, the amount is checked as typed and with each usual fee
                added. Enter 0 if the amount already includes the fee.
              </p>
            </div>
          </Prompt>
          <p className="text-sm text-ink-muted">
            Or try{" "}
            <button type="button" onClick={() => tryExample("risky")} disabled={!ready} className="lnk text-ink disabled:opacity-40">
              a risky example
            </button>{" "}
            or{" "}
            <button type="button" onClick={() => tryExample("common")} disabled={!ready} className="lnk text-ink disabled:opacity-40">
              a common amount
            </button>
            .
          </p>
          <div className="text-sm text-ink-muted" role="status">
            {!ready && data.status !== "error" && (
              <p className="flex items-center gap-2.5">
                <span className="inline-block h-3 w-3 rounded-full border-2 border-line-strong border-t-ink motion-safe:animate-[spin_0.9s_linear_infinite]" aria-hidden="true" />
                Downloading 30 days of deposits…
              </p>
            )}
            {data.status === "error" && <p className="text-risk-high">Deposits could not be loaded. Try again later.</p>}
            {ready && (
              <>
                <p>
                  <b className="font-semibold text-ink">{ready.index.size.toLocaleString("en-US")}</b> deposits loaded
                  {ready.tipHeight ? (
                    <>
                      , up to block <b className="font-semibold text-ink">{ready.tipHeight.toLocaleString("en-US")}</b>
                    </>
                  ) : null}
                  , {freshness(ready.generatedAt)}.
                </p>
                {paused && <p className="mt-2 max-w-[80ch] border-l-2 border-risk-medium pl-3 text-risk-medium">{paused}</p>}
              </>
            )}
          </div>
        </div>

        <div ref={resultRef} tabIndex={-1} aria-live="polite" className="scroll-mt-6 outline-none">
          {shown && ready && (
            <Result
              key={shown.key}
              shown={shown}
              index={ready.index}
              loaded={ready.index.size}
              note={exampleNote}
              since={since}
              onTry={(z, fee) => run(plain(z), null, fee ?? feeInput)}
            />
          )}
        </div>
      </div>
      <aside className="min-w-0 lg:sticky lg:top-6">
        <Netlog checksRun={checksRun} baseline={baseline} lastLabel={lastAmount} />
      </aside>
    </div>
  );
}

function Fact({ label, children, tone = "text-ink" }: { label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 px-5 py-4 sm:px-7">
      <dt className="label">{label}</dt>
      <dd className={`serif mt-1 text-[clamp(26px,2.6vw,34px)] leading-tight ${tone}`}>{children}</dd>
    </div>
  );
}

function Result({
  shown,
  index,
  loaded,
  note,
  since,
  onTry,
}: {
  shown: Shown;
  index: ShieldIndex;
  loaded: number;
  note: string | null;
  since: number | null;
  /** Checks another amount; `fee` replaces the fee field's text (left out: the field stays as it is). */
  onTry: (zat: number, fee?: string) => void;
}) {
  const { result, amount } = shown;
  const strip = useMemo(
    () => (result.kind === "result" ? poolLayout(index, shown.at, result.poolAmountZat, { maxIdle: 260, maxHits: 80 }) : null),
    [index, shown.at, result],
  );

  if (result.kind !== "result") {
    return (
      <section aria-label="Result" className="rounded-[var(--radius-sheet)] border border-line bg-sheet p-6">
        <p className="text-ink-muted">{result.message}</p>
      </section>
    );
  }

  const tone = RISK_TONE[result.risk];
  const newestAge = result.newestAgeMs;
  const crowd = crowdAround(index, result.amountZat, shown.at);
  const { wait, commonAmounts, split } = result.suggestions;
  const firstBetter = wait?.find((w) => w.risk !== result.risk);
  const best = commonAmounts?.[0];
  const n = result.anonymitySet;
  // A suggestion is a total to take out of the pool. With the fee known it is shown as the amount to enter;
  // without it, as the total itself, and trying it checks that total exactly (a fee of 0).
  const asTotal = !result.feeKnown;
  const tryCommon = (c: { amountZat: number }) => onTry(c.amountZat, asTotal ? "0" : undefined);

  return (
    <div className="space-y-12">
      {note && <p className="text-sm text-ink-muted">{note}</p>}

      <section aria-label="Result" className="overflow-hidden rounded-[var(--radius-sheet)] border border-line bg-sheet">
        <div className="px-5 pb-6 pt-6 sm:px-8 sm:pt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink-muted">What this means for you</p>
            <p className={`text-sm ${since !== null && since > 0 ? "font-semibold text-risk-high" : "text-ink-muted"}`}>Requests since check: {since ?? 0}</p>
          </div>
          <p className={`badge mt-4 ${tone.bg} ${tone.text}`}>
            <i />
            {RISK_LABEL[result.risk]}
          </p>
          <h2 className="serif mt-4 max-w-[24ch] text-[clamp(28px,3.2vw,42px)] leading-[1.12]">{headline(result)}</h2>
          <div className="mt-3 max-w-[64ch] space-y-1.5 text-[16px] leading-relaxed text-ink-muted sm:text-[17px]">
            {result.reasons.map((r) => (
              <p key={r}>{r}</p>
            ))}
          </div>
          <details className="explain mt-4">
            <summary>What does linkable mean?</summary>
            <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-muted">
              A withdrawal is linkable when it can be matched to the deposit that likely paid for it, because the amount and timing fit and few other deposits do.
            </p>
          </details>
        </div>
        {strip && (
          <div className="border-t border-line">
            <PoolCanvas
              layout={strip}
              risk={result.risk}
              height={120}
              dotScale={0.85}
              label={`Deposits from the last 30 days; ${n.toLocaleString("en-US")} match ${formatZec(result.poolAmountZat)} ZEC and are joined to you by a thread.`}
            />
          </div>
        )}
        <dl className="grid grid-cols-2 border-t border-line sm:grid-cols-3 [&>*+*]:border-l [&>*+*]:border-line max-sm:[&>*:nth-child(3)]:col-span-2 max-sm:[&>*:nth-child(3)]:border-l-0 max-sm:[&>*:nth-child(3)]:border-t">
          <Fact label="Matching deposits" tone={tone.text}>
            {n.toLocaleString("en-US")}
          </Fact>
          <Fact label="Newest match" tone={tone.text}>
            {newestAge === null ? "None" : `${describeAge(newestAge)} ago`}
          </Fact>
          <Fact label="To blend in, aim for" tone="text-risk-low">
            {COMMON_SET_SIZE}+
          </Fact>
        </dl>
      </section>

      {result.risk === "low" ? (
        <section className="rounded-[var(--radius-sheet)] bg-risk-low-bg px-6 py-5 text-risk-low">
          <h2 className="text-lg font-semibold">Nothing to change.</h2>
          <p className="mt-1 text-ink">
            {n > 0
              ? `${n.toLocaleString("en-US")} recent deposits are exactly ${formatZec(result.poolAmountZat)} ZEC, so yours does not stand out.`
              : "There is no recent deposit this withdrawal could easily be tied to."}{" "}
            Withdrawing it on its own, to an address you haven&rsquo;t used, keeps it that way.
          </p>
        </section>
      ) : (
        <section aria-labelledby="todo">
          <h2 id="todo" className="serif text-[clamp(26px,2.6vw,34px)]">
            What to do next
          </h2>
          <p className="mt-1 text-ink-muted">Pick whichever suits you. Each one makes the link weaker.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            {best && (
              <article className="flex flex-col gap-2 rounded-[var(--radius-sheet)] border-[1.5px] border-risk-low bg-sheet p-6">
                <p className="text-[13px] font-bold text-risk-low">Best option</p>
                <h3 className="text-[19px] font-semibold">
                  {asTotal ? `Take exactly ${formatZec(best.poolAmountZat)} ZEC out of the pool` : `Withdraw ${formatZec(best.amountZat)} ZEC instead`}
                </h3>
                <p className="flex-1 leading-relaxed text-ink-muted">
                  {asTotal
                    ? `${best.anonymitySet.toLocaleString("en-US")} recent deposits are exactly this amount, so yours hides in the crowd. Pick the amount so that it and the fee add up to it, and leave the rest shielded.`
                    : `${result.feeZat > 0 ? `With your fee, ${formatZec(best.poolAmountZat)} ZEC leaves the pool. ` : ""}${best.anonymitySet.toLocaleString("en-US")} recent deposits are exactly that, so yours hides in the crowd. Leave the rest shielded.`}
                </p>
                <button type="button" className="btn btn-fill btn-sm mt-2 self-start" onClick={() => tryCommon(best)}>
                  {asTotal ? `Check ${formatZec(best.poolAmountZat)} ZEC as the total` : `Check ${formatZec(best.amountZat)} ZEC`}
                </button>
              </article>
            )}
            {firstBetter && (
              <article className="flex flex-col gap-2 rounded-[var(--radius-sheet)] border border-line bg-sheet p-6">
                <p className={`text-[13px] font-bold ${RISK_TONE[firstBetter.risk].text}`}>Takes time</p>
                <h3 className="text-[19px] font-semibold">
                  Wait {firstBetter.afterDays} day{firstBetter.afterDays === 1 ? "" : "s"}
                </h3>
                <p className="flex-1 leading-relaxed text-ink-muted">
                  A bigger gap after the matching deposit weakens the timing link. After that, this amount is {firstBetter.risk} risk.
                </p>
              </article>
            )}
            {split && (
              <article className="flex flex-col gap-2 rounded-[var(--radius-sheet)] border border-line bg-sheet p-6">
                <p className="text-[13px] font-bold text-ink-muted">More steps</p>
                <h3 className="text-[19px] font-semibold">Split it up</h3>
                <p className="flex-1 leading-relaxed text-ink-muted">
                  {asTotal
                    ? `Send parts that take ${split.map((p) => `${formatZec(p.poolAmountZat)} ZEC`).join(" and ")} out of the pool, fee included,`
                    : `Send ${split.map((p) => `${formatZec(p.amountZat)} ZEC`).join(" and ")}${result.feeZat > 0 ? ", each with your fee on top," : ""}`}{" "}
                  hours or days apart, to different addresses, so no part matches the deposit.
                </p>
              </article>
            )}
            {!best && !firstBetter && !split && (
              <p className="text-ink-muted md:col-span-3">No simple alternative was found in the data. Waiting helps, and so does an amount that many recent deposits share exactly.</p>
            )}
          </div>
          {commonAmounts && commonAmounts.length > 1 && (
            <p className="mt-4 text-sm text-ink-muted">
              {asTotal ? "Other totals that many deposits share:" : "Other common amounts nearby:"}{" "}
              {commonAmounts.slice(1).map((c, i) => (
                <span key={c.amountZat}>
                  {i > 0 && ", "}
                  <button type="button" className="lnk text-ink" onClick={() => tryCommon(c)}>
                    {formatZec(c.amountZat)} ZEC
                  </button>{" "}
                  ({c.anonymitySet.toLocaleString("en-US")} deposits)
                </span>
              ))}
              .
            </p>
          )}
        </section>
      )}

      {result.risk !== "low" && <WaitTable views={result.views} />}

      <details className="group rounded-[var(--radius-sheet)] border border-line bg-sheet px-5 sm:px-7">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-semibold [&::-webkit-details-marker]:hidden">
          The details behind this result
          <span className="text-sm font-medium text-ink-muted group-open:hidden">Show</span>
          <span className="hidden text-sm font-medium text-ink-muted group-open:inline">Hide</span>
        </summary>
        <div className="space-y-8 border-t border-line pb-7 pt-6">
          <div>
            <h3 className="text-[15px] font-semibold">The crowd around your amount</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {loaded.toLocaleString("en-US")} deposits from the last 30 days, the same file for everyone. Only a deposit of exactly a compared amount counts as a match.
            </p>
            <div className="mt-4">
              <CrowdChart crowd={crowd} amountZat={result.amountZat} risk={result.risk} />
            </div>
            <p className="mt-4 leading-relaxed">{crowdSummary(crowd, amount)}</p>
          </div>
          <div>
            <h3 className="text-[15px] font-semibold">What was compared</h3>
            <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-ink-muted">
              {result.feeKnown
                ? "The chain shows what leaves the pool: your amount plus the fee you entered. That total is compared with every deposit."
                : "The chain shows what leaves the pool: your amount plus the fee. No fee was entered, so your amount is compared as typed, in case it already includes the fee, and with each usual fee added. The result above is the riskiest row. Enter the fee your wallet shows to check one exact total."}
            </p>
            {/* Focusable, so a keyboard can scroll it sideways when it is wider than the screen. */}
            <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Compared amounts table">
              <table className="w-full border-y border-line text-left text-sm sm:text-[15px]">
                <thead className="text-sm text-ink-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2.5 pr-4 font-medium">Leaves the pool</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Fee added</th>
                    <th scope="col" className="py-2.5 pr-4 font-medium">Deposits of exactly that</th>
                    <th scope="col" className="py-2.5 font-medium">Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {result.views.map((v) => (
                    <tr key={v.feeZat}>
                      <td className="py-2.5 pr-4 tabular-nums">{formatZec(v.poolAmountZat)} ZEC</td>
                      <td className="py-2.5 pr-4 tabular-nums text-ink-muted">{v.feeZat === 0 ? "None, as typed" : `${formatZec(v.feeZat)} ZEC${result.feeKnown ? "" : ", a usual fee"}`}</td>
                      <td className="py-2.5 pr-4 tabular-nums">
                        {v.count.toLocaleString("en-US")}
                        {v.newestAgeMs !== null && <span className="text-ink-muted">, newest {describeAge(v.newestAgeMs)} ago</span>}
                      </td>
                      <td className={`py-2.5 font-semibold ${RISK_TONE[v.risk].text}`}>{v.count === 0 ? "No match" : RISK_LABEL[v.risk].replace(" risk", "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {result.matches.length > 0 && (
            <div>
              <h3 className="text-[15px] font-semibold">
                {n > result.matches.length ? `The newest ${result.matches.length} matching deposits` : "Matching deposits"}
              </h3>
              {/* Focusable, so a keyboard can scroll it sideways when it is wider than the screen. */}
              <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Matching deposits table">
                <table className="w-full border-y border-line text-left text-sm sm:text-[15px]">
                  <thead className="text-sm text-ink-muted">
                    <tr className="border-b border-line">
                      <th scope="col" className="py-2.5 pr-4 font-medium">When</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Amount</th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">Pool</th>
                      <th scope="col" className="py-2.5 font-medium">Transaction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.matches.map((m, i) => (
                      <tr key={`${m.txidPrefix}-${i}`}>
                        <td className="py-2.5 pr-4 text-ink-muted">
                          <time dateTime={new Date(m.time).toISOString()} title={new Date(m.time).toUTCString()}>
                            {describeAge(m.ageMs)} ago
                          </time>
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">
                          {formatZec(m.amountZat)}
                          {m.kind === "near" && <span className="block text-[13px] text-ink-muted sm:ml-1 sm:inline">(your amount + {formatZec(m.differenceZat)} fee)</span>}
                        </td>
                        <td className="py-2.5 pr-4">{POOL[m.pool] ?? m.pool}</td>
                        <td className="break-all py-2.5 font-mono text-[12px] text-ink-muted sm:text-[13px]">{m.txidPrefix}…</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 max-w-[72ch] text-sm leading-relaxed text-ink-muted">
                Transaction IDs show their first 12 characters. We don&rsquo;t link to block explorers: opening one would tell that site which transaction you&rsquo;re interested in. Compare this ID with the one in your wallet.
              </p>
            </div>
          )}
        </div>
      </details>

      <p className="max-w-[72ch] text-sm leading-relaxed text-ink-muted">{result.caveat}</p>
    </div>
  );
}

/** Risk now and after 1, 3 and 7 days, from the same rule as the main result (the worst of the views). */
function WaitTable({ views }: { views: PoolSideView[] }) {
  const DAY = 86_400_000;
  const steps = [0, 1, 3, 7].map((d) => ({
    label: d === 0 ? "Now" : `In ${d} day${d === 1 ? "" : "s"}`,
    risk: riskAfter(views, d * DAY),
  }));
  return (
    <section aria-labelledby="wait-title">
      <h2 id="wait-title" className="serif text-[24px]">
        If you wait
      </h2>
      <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((s) => (
          <li key={s.label} className={`rounded-[10px] px-4 py-3 ${RISK_TONE[s.risk].bg}`}>
            <p className="text-[13px] text-ink-muted">{s.label}</p>
            <p className={`font-bold ${RISK_TONE[s.risk].text}`}>{RISK_LABEL[s.risk].replace(" risk", "")}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        Waiting weakens timing links. Someone who keeps full history can still match a unique amount, so a common amount helps most.
      </p>
    </section>
  );
}
