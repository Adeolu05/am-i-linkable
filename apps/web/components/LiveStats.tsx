"use client";

// Live numbers for the home page, from GET /api/v1/stats: aggregate counts only,
// identical for every visitor. Leads with the withdrawals that stood out (only
// 1 or 2 possible deposits), not raw amount matches, which include crowds.
// Every count compares each withdrawal with a fixed lookback that lies fully
// inside the data (see docs/MATCHING.md), so older withdrawals are not
// flagged just because their history is missing.

import { freshness } from "@/lib/freshness";
import { useStats } from "@/lib/useStats";

const n = (v: number) => v.toLocaleString("en-US");

/** value: a number, null while loading, or undefined when this snapshot lacks it (shown as a dash). */
function Cell({ label, value, note, tone = "text-ink" }: { label: string; value: number | null | undefined; note: string; tone?: string }) {
  return (
    <div>
      <span className="label block">{label}</span>
      <b className={`serif mt-2 block text-[clamp(34px,3.2vw,46px)] font-medium leading-none ${tone}`}>
        {value === null ? <span className="inline-block h-9 w-28 animate-pulse rounded bg-panel align-middle" /> : value === undefined ? <span className="text-ink-muted">–</span> : n(value)}
      </b>
      <small className="mt-2 block text-sm text-ink-muted">{note}</small>
    </div>
  );
}

export function StatsStrip() {
  const data = useStats();
  const p = data.status === "ready" ? data.payload : null;
  const s = p?.stats ?? null;
  const day = s?.last24h ?? null;
  const fair = s && "fair" in s ? s.fair : null;
  const deposits30d = s && "deposits30d" in s ? s.deposits30d : null;
  /** null while loading; undefined once loaded if this snapshot lacks the value. */
  const v = (x: number | null | undefined) => (p ? (x ?? undefined) : data.status === "error" ? undefined : null);
  const back = day?.lookbackDays ?? 29;

  return (
    <section aria-labelledby="chain-h">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="chain-h" className="text-[15px] font-semibold">
          On the Zcash chain, last 24 hours
        </h2>
        {p && <p className="text-sm text-ink-muted">Data {freshness(p.generatedAt)}</p>}
      </div>
      <div className="cells mt-4">
        <Cell label="Withdrawals" value={v(day?.withdrawals)} note="out of the shielded pools" />
        <Cell label="Stood out" value={v(day?.standOut)} note="only 1–2 possible deposits" tone="text-risk-high" />
        <Cell label="Blended in" value={v(day?.blendedIn)} note="a crowd of 10+ deposits" tone="text-risk-low" />
        <Cell label="Deposits, last 30 days" value={v(deposits30d)} note="what each check compares against" />
      </div>
      <details className="explain mt-4 max-w-[72ch] text-ink-muted">
        <summary className="text-ink">What does &ldquo;stood out&rdquo; mean?</summary>
        <p className="mt-2 text-[15px] leading-relaxed">
          A withdrawal stands out when only one or two deposits in the {back} days before it had {p?.rule === "exact" ? "exactly the same amount" : "the same amount, or the same plus a typical fee"}.
          {fair ? ` Over the last ${fair.periodDays} days, comparing each withdrawal with the ${fair.lookbackDays} days before it, ${n(fair.standOut)} of ${n(fair.withdrawals)} stood out.` : ""} Such
          withdrawals may be linkable; this is a risk signal, not proof.
        </p>
      </details>
    </section>
  );
}
