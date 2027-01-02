"use client";

// The home page's hero: type an amount and watch it find its matches in the
// pool of recent deposits, live. Everything runs in this page against the
// public snapshot that everyone downloads; typing sends nothing. "See what to
// do" hands the amount to /check in memory, never in a URL.

import { checkWithdrawal, formatZec, parseZecToZat, pickCommonExample, pickRiskyExample, type CheckResult } from "@ail/core";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PoolCanvas } from "@/components/PoolCanvas";
import { handOverAmount } from "@/lib/amountHash";
import { poolLayout } from "@/lib/pool";
import { useShields } from "@/lib/useShields";
import { RISK_LABEL, RISK_TONE, matchWord, shortSentence } from "@/lib/verdict";

const plain = (z: number) => formatZec(z).replace(/,/g, "");

export function LivePool() {
  const data = useShields();
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState("");
  const [settled, setSettled] = useState("");
  const [now] = useState(() => Date.now());
  const [narrow, setNarrow] = useState(false);
  // Usable as soon as the first part of the download is in; the transaction
  // ids that follow are not needed here. `index` stays the same object when
  // they arrive, so nothing below is worked out twice.
  const ready = data.status === "ready" ? data : null;
  const index = ready?.index ?? null;
  const inputRef = useRef<HTMLInputElement>(null);

  // On a slow connection someone can type before the page's scripts have
  // loaded. The field still holds that text when the page comes alive; take it
  // over, or the next update would wipe it.
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed !== "") {
      setValue(typed);
      setSettled(typed);
    }
  }, []);

  // Wait for a short pause in typing before matching, so the picture doesn't flicker.
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), 140);
    return () => clearTimeout(t);
  }, [value]);

  useEffect(() => {
    const q = window.matchMedia("(max-width: 600px)");
    const set = () => setNarrow(q.matches);
    set();
    q.addEventListener("change", set);
    return () => q.removeEventListener("change", set);
  }, []);

  const parsed = useMemo(() => (settled.trim() === "" ? null : parseZecToZat(settled)), [settled]);
  const result: CheckResult | null = useMemo(
    () => (index && parsed?.ok ? checkWithdrawal(parsed.zat, now, index) : null),
    [index, parsed, now],
  );
  const res = result?.kind === "result" ? result : null;
  // The dots lit are the deposits the result counts: those of the deciding pool-side amount.
  const zat = res ? res.poolAmountZat : null;
  const layout = useMemo(
    () => (index ? poolLayout(index, now, zat, { maxIdle: narrow ? 260 : 700, maxHits: narrow ? 60 : 120 }) : null),
    [index, now, zat, narrow],
  );

  // Two real amounts to try, picked on this device once the data is in.
  const examples = useMemo(() => {
    if (!index) return [];
    const out: { label: string; value: string }[] = [];
    const risky = pickRiskyExample(index, now);
    const common = pickCommonExample(index, now);
    if (risky !== null) out.push({ label: "a risky amount", value: plain(risky) });
    if (common !== null) out.push({ label: "a common amount", value: plain(common) });
    return out;
  }, [index, now]);

  const tone = res ? RISK_TONE[res.risk] : null;
  const error = parsed && !parsed.ok && settled === value ? parsed.error : null;
  const label = !layout
    ? "The pool of recent deposits is loading."
    : res
      ? `${ready!.index.size.toLocaleString("en-US")} recent deposits as dots. ${res.anonymitySet.toLocaleString("en-US")} match ${formatZec(res.poolAmountZat)} ZEC and are joined to you by a thread.`
      : `${ready!.index.size.toLocaleString("en-US")} recent deposits as dots, spread over the last 30 days.`;

  return (
    <section aria-labelledby="hero-h" className="page pb-16 pt-12 sm:pt-16 min-[1400px]:pt-20">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const p = parseZecToZat(value);
          if (!p.ok) {
            setSettled(value);
            return;
          }
          handOverAmount(value);
          router.push("/check");
        }}
        className="grid items-stretch gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12 min-[1400px]:grid-cols-[minmax(0,1fr)_25rem]"
      >
        <div className="flex min-w-0 flex-col gap-5">
          <h1 id="hero-h" className="serif text-[clamp(38px,5.4vw,80px)] leading-[1.02] tracking-[-0.02em]">
            Every deposit leaves a trace. Does yours stand out?
          </h1>
          <p className="max-w-[56ch] text-[17px] leading-relaxed text-ink-muted min-[1400px]:text-[18px]">
            Type the amount you plan to withdraw from a shielded pool. Watch it find its matches among recent deposits, live, on your own device.
          </p>
          <div className="flex max-w-[600px] flex-col gap-2">
            <label htmlFor={inputId} className="text-sm font-semibold">
              Amount you plan to withdraw
            </label>
            <div
              className={`flex items-center gap-3 rounded-[10px] border-[1.5px] bg-sheet px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${tone ? tone.border : "border-line-strong"}`}
            >
              <input
                ref={inputRef}
                id={inputId}
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="2.5"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className="min-w-0 flex-1 bg-transparent py-3 text-[26px] font-semibold text-ink outline-none placeholder:font-medium placeholder:text-ink-muted focus-visible:outline-none"
              />
              <span className="text-lg font-semibold text-ink-muted">ZEC</span>
            </div>
            {error && (
              <p id={errorId} className="text-sm text-risk-high">
                {error}
              </p>
            )}
            {examples.length > 0 && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                <span>Try</span>
                {examples.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setValue(ex.value);
                      setSettled(ex.value);
                    }}
                    className={`min-h-9 rounded-full border px-3.5 text-sm text-ink transition-colors hover:border-ink ${value === ex.value ? "border-ink bg-panel" : "border-line-strong"}`}
                  >
                    {ex.label}
                  </button>
                ))}
              </p>
            )}
          </div>
        </div>

        <div aria-live="polite" className="flex min-w-0 flex-col justify-between gap-5 rounded-[var(--radius-sheet)] border border-line bg-sheet p-6">
          {data.status === "loading" && <Waiting badge="Loading" text="Loading 30 days of deposits so the check can run on your device…" />}
          {data.status === "error" && <Waiting badge="Unavailable" text="Deposits could not be loaded right now. Try again later." />}
          {ready && !result && <Waiting badge="Waiting for an amount" text="Type an amount to see how many recent deposits it could be matched to." />}
          {ready && result && result.kind !== "result" && <Waiting badge="Can't check this" text={result.message} />}
          {res && tone && (
            <div>
              <p className={`badge ${tone.bg} ${tone.text}`}>
                <i />
                {RISK_LABEL[res.risk]}
              </p>
              <p className={`serif mt-4 text-[clamp(64px,7vw,96px)] leading-[0.85] ${tone.text}`}>{res.anonymitySet.toLocaleString("en-US")}</p>
              <p className="mt-2 font-semibold">{matchWord(res.anonymitySet)}</p>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{shortSentence(res)}</p>
            </div>
          )}
          <div className="space-y-4">
            <p className="border-t border-line pt-4 text-sm leading-relaxed text-ink-muted">
              A match is a deposit into a shielded pool in the last 30 days of exactly this amount, or of this amount
              plus a usual fee. What leaves the pool, fee included, is what the chain shows.
            </p>
            <button type="submit" disabled={!ready || !res} className="btn btn-fill w-full">
              See what to do
            </button>
          </div>
        </div>
      </form>

      <figure className="mt-10">
        <div className="overflow-hidden rounded-[var(--radius-sheet)] border border-line bg-sheet">
          <PoolCanvas layout={layout} risk={res ? res.risk : null} height={narrow ? 240 : 340} label={label} dotScale={narrow ? 0.9 : 1} />
        </div>
        <figcaption className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-ink-muted">
          <span>Each dot is a deposit into a shielded pool in the last 30 days, oldest on the left, newest on the right. Matches light up and connect to you.</span>
          {ready && (
            <span>
              {ready.index.size.toLocaleString("en-US")} deposits{layout && layout.idle.length < ready.index.size ? `, ${layout.idle.length} drawn` : ""}
              {res && res.anonymitySet > (layout?.hits.length ?? 0) ? `, newest ${layout?.hits.length} matches shown` : ""}
            </span>
          )}
        </figcaption>
      </figure>
    </section>
  );
}

function Waiting({ badge, text }: { badge: string; text: string }) {
  return (
    <div>
      <p className="badge bg-panel text-ink-muted">
        <i />
        {badge}
      </p>
      <p aria-hidden="true" className="serif mt-4 text-[clamp(64px,7vw,96px)] leading-[0.85] text-line-strong">
        –
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{text}</p>
    </div>
  );
}
