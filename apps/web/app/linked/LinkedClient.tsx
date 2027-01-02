"use client";

// "Have I been linked?": everything below runs in the browser. The address is
// validated and hashed (SHA-256) here; only the bucket of its hash prefix is
// requested, or every bucket in paranoid mode. Matching happens locally.

import {
  addressHash,
  addressVerdict,
  bucketOfHash,
  checkAddress,
  explainEvent,
  findInBucket,
  formatZec,
  type DecodedEvent,
  type Risk,
} from "@ail/core";
import { useEffect, useId, useRef, useState } from "react";
import { Prompt } from "@/components/Prompt";
import { Panel } from "@/components/Panel";
import { RISK_TONE } from "@/lib/verdict";
import { fetchAllBuckets, fetchBucket, formatMB, loadPlan, PlanChanged, type Plan } from "@/lib/buckets";
import { requestMark, startedSince, useRequestLog } from "@/lib/requestLog";
import { Netlog } from "../check/Netlog";

type Outcome =
  | { kind: "explain"; message: string }
  | { kind: "found"; address: string; fromTex?: string; events: DecodedEvent[]; rule?: "exact" }
  | { kind: "absent"; address: string; fromTex?: string };

const RISK: Record<Risk, { label: string; text: string; border: string }> = {
  high: { label: "High risk", text: "text-risk-high", border: "border-risk-high" },
  medium: { label: "Medium risk", text: "text-risk-medium", border: "border-risk-medium" },
  low: { label: "Low risk", text: "text-risk-low", border: "border-risk-low" },
};

const VERDICT: Record<Risk, string> = {
  high: "Some of this address's recent activity may be linkable.",
  medium: "Some activity may be linkable, though the links are weaker.",
  low: "None of this address's recent activity stands out.",
};

const POOL: Record<string, string> = { sprout: "Sprout", sapling: "Sapling", orchard: "Orchard", ironwood: "Ironwood" };

function eventTitle(e: DecodedEvent): string {
  if (e.direction === "unshield") return e.role === "output" ? "Withdrawal to this address" : "Paid into a withdrawal from this address";
  return e.role === "input" ? "Deposit from this address" : "Change returned to this address in a deposit";
}

function adviceFor(e: DecodedEvent, risk: Risk): string | null {
  if (risk === "low") return null;
  if (e.direction === "unshield") return "Before withdrawing, check the amount on Before you move. Prefer a common amount, and leave more time after a matching deposit.";
  return "Deposit common amounts, and avoid withdrawing everything you deposited in one go soon after depositing: the amount leaving the pool would equal the amount that entered it.";
}

const fmtDate = (t: number) => new Date(t).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export function LinkedClient() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planError, setPlanError] = useState(false);
  const [input, setInput] = useState("");
  const [paranoid, setParanoid] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [summary, setSummary] = useState<React.ReactNode>(null);
  const [checksRun, setChecksRun] = useState(0);
  const [baseline, setBaseline] = useState<number | null>(null);
  /** Changes on every check, so each result mounts fresh. */
  const [ranKey, setRanKey] = useState<number | null>(null);
  const paranoidId = useId();
  const resultRef = useRef<HTMLDivElement>(null);
  const entries = useRequestLog();
  const since = startedSince(entries, baseline);

  useEffect(() => {
    loadPlan().then(setPlan, () => setPlanError(true));
  }, []);

  const check = async () => {
    setRanKey(Date.now());
    const c = checkAddress(input);
    if (c.kind !== "transparent") {
      // Nothing is sent for anything that is not a transparent address.
      setOutcome({ kind: "explain", message: c.message });
      setSummary("Nothing was sent: this check stopped on your device.");
      return;
    }
    if (!plan) return;
    // Counted before any request, so the receipt shows exactly what this check sent.
    setBaseline(requestMark());
    setChecksRun((n) => n + 1);
    const hash = addressHash(c.address);
    let current = plan;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const index = bucketOfHash(hash, current.bits);
          let events: DecodedEvent[] | null;
          if (paranoid) {
            setBusy(`Downloading all ${current.bucketCount} buckets…`);
            const all = await fetchAllBuckets(current, (d) => setBusy(`Downloading all buckets: ${d} of ${current.bucketCount}…`));
            events = findInBucket(all[index]!, hash);
            setSummary(
              <>
                <strong className="font-semibold">All {current.bucketCount} buckets</strong> were downloaded, the same files everyone can get. The server
                cannot tell which address you checked.
              </>,
            );
          } else {
            setBusy("Downloading your bucket…");
            const bucket = await fetchBucket(current.bits, index);
            events = findInBucket(bucket, hash);
            setSummary(
              <>
                <strong className="font-semibold">1 request:</strong> bucket {index + 1} of {current.bucketCount}, shared with{" "}
                {bucket.addresses.length.toLocaleString("en-US")} addresses. The server sees only that bucket&rsquo;s number, never your address or its hash.
              </>,
            );
          }
          setOutcome(events ? { kind: "found", address: c.address, fromTex: c.fromTex, events, rule: current.rule } : { kind: "absent", address: c.address, fromTex: c.fromTex });
          break;
        } catch (err) {
          if (err instanceof PlanChanged && attempt === 0) {
            current = await loadPlan();
            setPlan(current);
            continue;
          }
          throw err;
        }
      }
    } catch {
      setOutcome({ kind: "explain", message: "The address data could not be loaded right now. Please try again in a moment." });
    } finally {
      setBusy(null);
      requestAnimationFrame(() => resultRef.current?.focus({ preventScroll: true }));
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start min-[1400px]:grid-cols-[minmax(0,1fr)_25rem] min-[1400px]:gap-12">
      <div className="min-w-0 space-y-8">
        <Prompt
          label="Your transparent address"
          placeholder="t1… or t3…"
          mode="address"
          value={input}
          onChange={setInput}
          onSubmit={() => void check()}
          error={null}
          disabled={!plan || busy !== null}
        >
          <div className="mt-4 flex max-w-[600px] items-start gap-3 rounded-[4px] border border-line bg-sheet px-4 py-3">
            <input
              id={paranoidId}
              type="checkbox"
              checked={paranoid}
              onChange={(e) => setParanoid(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-ink)]"
            />
            <label htmlFor={paranoidId} className="text-sm leading-relaxed text-ink-muted">
              <span className="font-semibold text-ink">Paranoid mode:</span> download all {plan ? plan.bucketCount : "the"} buckets
              {plan ? ` (${formatMB(plan.totalGzipBytes)})` : ""} instead of one, so the server cannot tell which address you checked.
            </label>
          </div>
          <p className="mt-3 flex items-center gap-2.5 text-sm text-ink-muted" role="status">
            {(busy || (!plan && !planError)) && (
              <span className="inline-block h-3 w-3 shrink-0 rounded-full border-2 border-line-strong border-t-ink motion-safe:animate-[spin_0.9s_linear_infinite]" aria-hidden="true" />
            )}
            {busy ??
              (planError ? (
                <span className="text-risk-high">Address data could not be loaded. Please try again later.</span>
              ) : plan ? (
                <span>
                  <b className="font-semibold text-ink">{plan.totalAddresses.toLocaleString("en-US")}</b> addresses with activity in the last 30 days, in{" "}
                  <b className="font-semibold text-ink">{plan.bucketCount}</b> buckets of at least{" "}
                  <b className="font-semibold text-ink">{plan.minBucketSize.toLocaleString("en-US")}</b>.
                </span>
              ) : (
                "Loading the bucket plan…"
              ))}
          </p>
          <p className="mt-1.5 text-sm text-ink-muted">Check your own addresses. Looking up someone else&rsquo;s address can expose them.</p>
        </Prompt>

        <div ref={resultRef} tabIndex={-1} aria-live="polite" className="scroll-mt-6 outline-none">
          {outcome && ranKey !== null && <Report key={ranKey} outcome={outcome} since={since} />}
        </div>
      </div>

      <aside className="min-w-0 lg:sticky lg:top-6">
        <Netlog checksRun={checksRun} baseline={baseline} summary={summary} subject="address" />
      </aside>
    </div>
  );
}

function Report({ outcome, since }: { outcome: Outcome; since: number | null }) {
  const panel = (children: React.ReactNode) => (
    // A check here is expected to download a bucket, so the count is neutral, not a warning.
    <Panel title="Result" status={`Requests since check: ${since ?? 0}`} aria-label="Result">
      {children}
    </Panel>
  );
  const texNote =
    outcome.kind !== "explain" && outcome.fromTex ? (
      <p className="mx-5 mb-5 text-sm leading-relaxed text-ink-muted">
        You entered a TEX address; we checked its transparent form <span className="break-all font-mono text-[13px] text-ink">{outcome.address}</span>, which is
        how it appears on chain. The conversion happened on your device.
      </p>
    ) : null;

  if (outcome.kind === "explain") {
    return panel(<p className="px-5 py-5 text-ink-muted">{outcome.message}</p>);
  }

  if (outcome.kind === "absent") {
    return panel(
      <>
        <div className="finding m-5 border-line-strong">
          <p className="serif text-[clamp(21px,2.4vw,26px)] leading-snug">No shield or unshield activity above 0.001 ZEC for this address in the last 30 days.</p>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
            That doesn&rsquo;t prove anything about older activity, smaller movements, or transparent-to-transparent payments, which this tool doesn&rsquo;t cover.
          </p>
        </div>
        {texNote}
      </>,
    );
  }

  const verdicts = outcome.events.map((e) => ({ e, v: explainEvent(e, outcome.rule) }));
  const overall = addressVerdict(outcome.events);
  const style = RISK[overall];
  const advice = [...new Set(verdicts.map(({ e, v }) => adviceFor(e, v.risk)).filter((a): a is string => a !== null))];
  const counts = { high: 0, medium: 0, low: 0 };
  for (const { v } of verdicts) counts[v.risk]++;

  return (
    <div className="space-y-10">
      {panel(
        <>
          <div className="px-5 pt-6 sm:px-7">
            <p className="text-sm font-semibold text-ink-muted">What this means for you</p>
            <p className={`badge mt-4 ${RISK_TONE[overall].bg} ${style.text}`}>
              <i />
              {style.label}
            </p>
            <h2 className="serif mt-4 max-w-[26ch] text-[clamp(26px,3vw,38px)] leading-[1.15]">{VERDICT[overall]}</h2>
            <details className="explain mt-4">
              <summary>What does linkable mean?</summary>
              <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-muted">
                A move is linkable when its deposit and withdrawal can be matched by amount and timing, because few other deposits or withdrawals fit.
              </p>
            </details>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-6 sm:grid-cols-4">
            {(
              [
                ["Events", outcome.events.length, "text-ink"],
                ["High risk", counts.high, "text-risk-high"],
                ["Medium risk", counts.medium, "text-risk-medium"],
                ["Low risk", counts.low, "text-risk-low"],
              ] as const
            ).map(([label, n, tone]) => (
              <div key={label}>
                <dt className="label">{label}</dt>
                <dd className={`serif mt-1 text-[26px] leading-tight ${tone}`}>{n}</dd>
              </div>
            ))}
          </dl>
          {texNote}
        </>,
      )}

      <section aria-labelledby="timeline">
        <h2 id="timeline" className="serif text-[22px]">
          Activity, newest first
        </h2>
        <ol className="mt-4 space-y-6">
          {[...verdicts]
            .sort((a, b) => b.e.time - a.e.time)
            .map(({ e, v }, i) => (
              <li key={`${e.txidPrefix}-${e.role}-${i}`} className={`finding space-y-1 ${RISK[v.risk].border}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-semibold">{eventTitle(e)}</p>
                  <span className={`risk text-sm ${RISK[v.risk].text}`}>
                    <i />
                    {RISK[v.risk].label}
                  </span>
                </div>
                <p className="text-sm text-ink-muted">
                  <time dateTime={new Date(e.time).toISOString()}>{fmtDate(e.time)}</time>, <span className="text-ink">{formatZec(e.amountZat)} ZEC</span>,{" "}
                  {POOL[e.pool] ?? e.pool}, <span className="font-mono text-[13px]">{e.txidPrefix}…</span>
                </p>
                <p className="pt-1.5 text-[15px] font-medium">{v.headline}</p>
                <p className="text-sm leading-relaxed text-ink-muted">{v.detail}</p>
              </li>
            ))}
        </ol>
        <p className="mt-3 max-w-[72ch] text-sm leading-relaxed text-ink-muted">
          Counts are of other people&rsquo;s deposits and withdrawals, never who made them. Transaction IDs show their first 12 characters; compare them with your
          wallet. We don&rsquo;t link to block explorers, because opening one would tell that site which transaction you&rsquo;re interested in.
        </p>
      </section>

      {advice.length > 0 && (
        <section aria-labelledby="next">
          <h2 id="next" className="serif text-[22px]">
            For next time
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed marker:text-line-strong">
            {advice.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>
      )}

      <p className="max-w-[72ch] text-sm leading-relaxed text-ink-muted">
        This is a risk indicator based on public amounts and timing in our 30-day window, not proof. A low result does not guarantee privacy; a high result
        means a public pattern exists, not that anyone has linked you.
      </p>
    </div>
  );
}
