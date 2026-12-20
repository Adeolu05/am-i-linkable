"use client";

// Live numbers for the home page, from GET /api/v1/stats: aggregate counts only,
// identical for every visitor. Leads with the withdrawals that stood out (only
// 1 or 2 possible deposits), not raw amount matches, which include crowds.
// Every count compares each withdrawal with a fixed lookback that lies fully
// inside the data (see docs/MATCHING.md), so older withdrawals are not
// flagged just because their history is missing.

import { Panel } from "@/components/Panel";
import { freshness } from "@/lib/freshness";
import { useStats } from "@/lib/useStats";

const n = (v: number) => v.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function Row({ label, value, note, tone = "text-ink" }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-line py-3 last:border-b-0">
      <dt className="text-[15px]">
        {label}
        {note && <span className="mt-0.5 block text-sm text-ink-muted">{note}</span>}
      </dt>
      <dd className={`serif text-[28px] leading-none min-[1400px]:text-[32px] ${tone}`}>{value}</dd>
    </div>
  );
}

export function StatsWindow() {
  const data = useStats();
  const p = data.status === "ready" ? data.payload : null;
  const s = p?.stats ?? null;
  // Older snapshots (v1) carried a biased 30-day count; show only what is fair.
  const fair = s && "fair" in s ? s.fair : null;

  return (
    <Panel
      title="Last 24 hours"
      status={p ? freshness(p.generatedAt) : data.status === "error" ? "unavailable" : "loading"}
      aria-label="Live from the chain"
      aria-busy={data.status === "loading"}
    >
      <div className="px-5 pb-4 pt-1">
        {data.status === "loading" && <p className="py-4 text-ink-muted">Fetching the latest numbers…</p>}
        {data.status === "error" && <p className="py-4 text-ink-muted">Numbers are unavailable right now. The check still works.</p>}
        {s && (
          <dl>
            <Row label="Withdrawals" value={n(s.last24h.withdrawals)} />
            <Row
              label="Stood out"
              note={`${pct(s.last24h.standOut, s.last24h.withdrawals)}% had only 1–2 possible deposits`}
              value={n(s.last24h.standOut)}
              tone="text-risk-high"
            />
            <Row label="Blended in" note="a crowd of 10+ deposits" value={n(s.last24h.blendedIn)} tone="text-risk-low" />
            {fair && (
              <Row
                label={`Stood out over ${fair.periodDays} days`}
                note={`of ${n(fair.withdrawals)} compared with ${fair.lookbackDays} days before each`}
                value={n(fair.standOut)}
                tone="text-risk-high"
              />
            )}
          </dl>
        )}
      </div>
    </Panel>
  );
}

/** value: a number, null while loading, or undefined when this snapshot lacks it (shown as a dash). */
function Cell({ label, value, note, tone = "text-ink" }: { label: string; value: number | null | undefined; note: string; tone?: string }) {
  return (
    <div>
      <span className="label block">{label}</span>
      <b className={`serif mt-2 block text-[36px] font-medium leading-none min-[1400px]:text-[44px] ${tone}`}>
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
  const fair = s && "fair" in s ? s.fair : null;
  const deposits30d = s && "deposits30d" in s ? s.deposits30d : null;
  /** null while loading; undefined once loaded if this snapshot lacks the value. */
  const v = (x: number | null | undefined) => (p ? (x ?? undefined) : data.status === "error" ? undefined : null);
  const days = fair ? `${fair.periodDays} days` : "23 days";
  const back = fair?.lookbackDays ?? 7;

  return (
    <section aria-label="Withdrawals compared with the days before them">
      <div className="cells">
        <Cell label={`Stood out, last ${days}`} value={v(fair?.standOut)} note={`only 1–2 possible deposits in the ${back} days before`} tone="text-risk-high" />
        <Cell label="Compared" value={v(fair?.withdrawals)} note={`each with ${back} full days of history`} />
        <Cell label="Blended in" value={v(fair?.blendedIn)} note="a crowd of 10+ deposits" />
        <Cell label="Deposits, last 30 days" value={v(deposits30d)} note="into the shielded pools" />
      </div>
      <p className="mt-4 max-w-[72ch] text-[15px] leading-relaxed text-ink-muted">
        A withdrawal &ldquo;stands out&rdquo; when only one or two deposits in its lookback had the same amount, or the
        same plus a typical fee. Every withdrawal counted has its full lookback in our data, so older ones are not
        flagged just because their history is missing. Such withdrawals may be linkable; this is a risk signal, not
        proof.
      </p>
    </section>
  );
}
