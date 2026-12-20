"use client";

// "Before you move": everything below runs in the browser. The typed amount is
// never sent anywhere; the only download is the public snapshot everyone gets.
// An amount typed on the home page is handed over in memory, never in a URL;
// the two examples arrive as /check#risky or /check#common.

import {
  FEE_BAND_ZAT,
  checkWithdrawal,
  crowdAround,
  describeAge,
  formatZec,
  parseZecToZat,
  pickCommonExample,
  pickRiskyExample,
  riskFor,
  type CheckResult,
  type Risk,
  type ShieldIndex,
} from "@ail/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { Prompt } from "@/components/Prompt";
import { Panel } from "@/components/Panel";
import { clearHash, readAmountHash, takeHandedAmount, type HashIntent } from "@/lib/amountHash";
import { requestCount, useRequestLog } from "@/lib/requestLog";
import { freshness, useShields } from "@/lib/useShields";
import { pausedNotice } from "@/lib/freshness";
import { crowdSummary } from "./crowdSummary";
import { CrowdChart } from "./CrowdChart";
import { Netlog } from "./Netlog";

type Shown = { result: CheckResult; amount: string; at: number; key: number };

const RISK: Record<Risk, { label: string; text: string; border: string; cells: number }> = {
  high: { label: "High risk", text: "text-risk-high", border: "border-risk-high", cells: 3 },
  medium: { label: "Medium risk", text: "text-risk-medium", border: "border-risk-medium", cells: 2 },
  low: { label: "Low risk", text: "text-risk-low", border: "border-risk-low", cells: 1 },
};

const POOL: Record<string, string> = { sprout: "Sprout", sapling: "Sapling", orchard: "Orchard", ironwood: "Ironwood" };

function verdict(r: Extract<CheckResult, { kind: "result" }>): string {
  if (r.anonymitySet === 0) return "No recent deposit matches this amount.";
  if (r.risk === "high") return "This withdrawal may be linkable to a recent deposit.";
  if (r.risk === "medium") return "This withdrawal may be linkable, though the link is weaker.";
  return "This withdrawal blends in with many recent deposits.";
}

const plain = (z: number) => formatZec(z).replace(/,/g, "");
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function CheckClient() {
  const data = useShields();
  const entries = useRequestLog();
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [checksRun, setChecksRun] = useState(0);
  const [lastAmount, setLastAmount] = useState<string | undefined>(undefined);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [exampleNote, setExampleNote] = useState<string | null>(null);
  const [intent, setIntent] = useState<HashIntent>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const ready = data.status === "ready" ? data : null;
  // When the data actually ends: the newest deposit we have (computed once per download).
  const newestDeposit = useMemo(() => (ready ? ready.index.events.reduce((m, e) => Math.max(m, e.time), -Infinity) : null), [ready]);
  const paused = ready ? pausedNotice(ready.generatedAt, newestDeposit !== null && Number.isFinite(newestDeposit) ? newestDeposit : null) : null;
  const since = baseline === null ? null : Math.max(0, entries.length - baseline);

  const run = (raw: string, note: string | null = null) => {
    const parsed = parseZecToZat(raw);
    if (!parsed.ok) {
      setError(parsed.error);
      setShown(null);
      return;
    }
    if (!ready) return;
    setError(null);
    setInput(raw);
    setExampleNote(note);
    const now = Date.now();
    const amount = formatZec(parsed.zat);
    setShown({ result: checkWithdrawal(parsed.zat, now, ready.index), amount, at: now, key: now });
    setChecksRun((n) => n + 1);
    setLastAmount(amount);
    setBaseline(requestCount());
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
    run(
      plain(zat),
      kind === "risky"
        ? "Example: a deposit from the last two days with a unique amount, minus a typical fee. Picked on your device."
        : "Example: one of the most common deposit amounts this month. Picked on your device.",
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
          <Prompt label="Amount you plan to withdraw" placeholder="2.5" unit="ZEC" value={input} onChange={setInput} onSubmit={() => run(input)} error={error} disabled={!ready} />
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
            {data.status === "loading" && (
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
              onTry={(z) => run(plain(z))}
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
    <div>
      <dt className="label">{label}</dt>
      <dd className={`serif mt-1 text-[26px] leading-tight ${tone}`}>{children}</dd>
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
  onTry: (zat: number) => void;
}) {
  const { result, amount } = shown;
  const sinceBad = since !== null && since > 0;
  const panel = (children: React.ReactNode) => (
    <Panel
      title={`Result for ${amount} ZEC`}
      status={`Requests since check: ${since ?? 0}`}
      statusClassName={sinceBad ? "font-semibold text-risk-high" : "text-ink-muted"}
      aria-label="Result"
    >
      {children}
    </Panel>
  );

  if (result.kind !== "result") {
    return panel(<p className="px-5 py-5 text-ink-muted">{result.message}</p>);
  }

  const style = RISK[result.risk];
  const newestAge = result.matches[0]?.ageMs ?? null;
  const crowd = crowdAround(index, result.amountZat, shown.at);
  const { wait, commonAmounts, split } = result.suggestions;
  const firstBetter = wait?.find((w) => w.risk !== result.risk);

  return (
    <div className="space-y-10">
      {note && <p className="text-sm text-ink-muted">{note}</p>}
      {panel(
        <>
          <div className={`finding mx-5 mt-5 ${style.border}`}>
            <p className={`risk text-[15px] font-semibold ${style.text}`}>
              <i />
              {style.label}
            </p>
            <p className="serif mt-1.5 text-[clamp(22px,2.6vw,28px)] leading-snug">{verdict(result)}</p>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-6 sm:grid-cols-3">
            <Fact label="Matching deposits" tone={style.text}>
              {result.anonymitySet.toLocaleString("en-US")}
            </Fact>
            <Fact label="Exact amount" tone={style.text}>
              {result.exactCount.toLocaleString("en-US")}
            </Fact>
            <Fact label="Newest match" tone={style.text}>
              {newestAge === null ? "None" : `${describeAge(newestAge)} ago`}
            </Fact>
          </dl>

          {result.reasons.length > 0 && (
            <ul className="mx-5 space-y-1.5 border-t border-line pt-4 text-[15px] leading-relaxed">
              {result.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}

          <div className="mx-5 mt-6 border-t border-line pt-5">
            <h3 className="text-[15px] font-semibold">The crowd around your amount</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {loaded.toLocaleString("en-US")} deposits from the last 30 days, the same file for everyone. Match zone:{" "}
              {amount} to {formatZec(result.amountZat + FEE_BAND_ZAT)} ZEC.
            </p>
            <div className="mt-4">
              <CrowdChart crowd={crowd} amountZat={result.amountZat} risk={result.risk} />
            </div>
            <p className="mt-4 pb-5 text-[15px] leading-relaxed">{crowdSummary(crowd, amount)}</p>
          </div>
        </>,
      )}

      {result.risk !== "low" && (
        <div className="grid gap-10 md:grid-cols-[1.3fr_1fr]">
          <section aria-labelledby="todo">
            <h2 id="todo" className="serif text-[22px]">
              What you can do
            </h2>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {firstBetter && (
                <li className="flex items-center justify-between gap-3 py-3.5">
                  <div>
                    <p className="font-semibold">Wait {firstBetter.afterDays} days</p>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      Risk drops to <span className={RISK[firstBetter.risk].text}>{firstBetter.risk}</span> for this amount.
                    </p>
                  </div>
                  <span className={`risk text-sm font-medium ${RISK[firstBetter.risk].text}`}>
                    <i />
                    {firstBetter.risk}
                  </span>
                </li>
              )}
              {commonAmounts?.slice(0, 2).map((c) => (
                <li key={c.amountZat} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="font-semibold">Withdraw {formatZec(c.amountZat)} ZEC instead</p>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {c.anonymitySet.toLocaleString("en-US")} others withdrew it. Leave the rest shielded.
                    </p>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => onTry(c.amountZat)}>
                    Check
                  </button>
                </li>
              ))}
              {split && (
                <li className="py-3.5">
                  <p className="font-semibold">Split into {split.map((s) => `${formatZec(s.amountZat)}`).join(" + ")} ZEC</p>
                  <p className="mt-0.5 text-sm text-ink-muted">Send the parts hours or days apart, to different addresses.</p>
                </li>
              )}
              {!firstBetter && !commonAmounts && !split && <li className="py-3.5 text-ink-muted">No simple alternative found in the data.</li>}
            </ul>
          </section>
          <WaitTable anonymitySet={result.anonymitySet} newestAgeMs={newestAge} />
        </div>
      )}

      {result.matches.length > 0 && result.risk !== "low" && (
        <section aria-labelledby="matches">
          <h2 id="matches" className="serif text-[22px]">
            Matching deposits
          </h2>
          <div className="mt-3 overflow-x-auto">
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
                      {m.kind === "near" && <span className="block text-[13px] text-ink-muted sm:ml-1 sm:inline">(+{formatZec(m.differenceZat)})</span>}
                    </td>
                    <td className="py-2.5 pr-4">{POOL[m.pool] ?? m.pool}</td>
                    <td className="break-all py-2.5 font-mono text-[12px] text-ink-muted sm:text-[13px]">{m.txidPrefix}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-[72ch] text-sm leading-relaxed text-ink-muted">
            Transaction IDs show their first 12 characters. We don&rsquo;t link to block explorers: opening one would
            tell that site which transaction you&rsquo;re interested in. Compare this ID with the one in your wallet.
          </p>
        </section>
      )}

      <p className="max-w-[72ch] text-sm leading-relaxed text-ink-muted">{result.caveat}</p>
    </div>
  );
}

/** Risk now and after 1, 3 and 7 days, from the same rule as the main result (riskFor). */
function WaitTable({ anonymitySet, newestAgeMs }: { anonymitySet: number; newestAgeMs: number | null }) {
  const DAY = 86_400_000;
  const steps = [0, 1, 3, 7].map((d) => ({
    label: d === 0 ? "Now" : `In ${d} day${d === 1 ? "" : "s"}`,
    risk: riskFor(anonymitySet, newestAgeMs === null ? null : newestAgeMs + d * DAY),
  }));
  return (
    <section aria-labelledby="wait-title">
      <h2 id="wait-title" className="serif text-[22px]">
        If you wait
      </h2>
      <ol className="mt-3 divide-y divide-line border-y border-line">
        {steps.map((s) => (
          <li key={s.label} className="grid grid-cols-[1fr_auto_5rem] items-center gap-4 py-2.5">
            <span>{s.label}</span>
            <span className={`meter ${RISK[s.risk].text}`} aria-hidden="true">
              {[0, 1, 2].map((c) => (
                <i key={c} className={c < RISK[s.risk].cells ? "on" : ""} />
              ))}
            </span>
            <span className={`text-right font-medium ${RISK[s.risk].text}`}>{s.risk}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        Waiting weakens timing links. Someone who keeps full history can still match a unique amount.
      </p>
    </section>
  );
}
