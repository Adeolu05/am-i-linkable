"use client";

// The privacy receipt: every request this page made, from the
// browser's own record, and how many came after the last check.
// - On /check (subject "amount") a check should add none; any request after it
//   is shown in red, not hidden.
// - On /linked (subject "address") a check adds the bucket download; `summary`
//   says exactly what it sent.

import { useEffect, useState } from "react";
import { Panel } from "@/components/Panel";
import { formatBytes, useRequestLog } from "@/lib/requestLog";

const COLLAPSE_OVER = 6;
const SHOW_WHEN_COLLAPSED = 5;

export function Netlog({
  checksRun,
  baseline,
  summary,
  subject = "amount",
  lastLabel,
}: {
  checksRun: number;
  /** requestCount() taken when the last check ran (null before any check). */
  baseline: number | null;
  /** Exactly what the last check sent, in one line (shown prominently when given). */
  summary?: React.ReactNode;
  /** What the user typed: "amount" on /check, "address" on /linked. */
  subject?: "amount" | "address";
  /** A short name for the last check, e.g. the amount. */
  lastLabel?: string;
}) {
  const entries = useRequestLog();
  const [all, setAll] = useState(false);
  const [host, setHost] = useState("this site");
  useEffect(() => setHost(location.host), []);

  const others = entries.filter((e) => !e.sameOrigin);
  const since = baseline === null ? null : Math.max(0, entries.length - baseline);
  const expectNone = subject === "amount";
  const sinceTone = since === null ? "text-ink-muted" : expectNone ? (since > 0 ? "text-risk-high" : "text-risk-low") : "text-ink";
  const collapsed = !all && entries.length > COLLAPSE_OVER;
  const rows = collapsed ? entries.slice(0, SHOW_WHEN_COLLAPSED) : entries;

  return (
    <Panel
      title={<span id="receipt">Privacy receipt</span>}
      status={since === null ? "No check yet" : `Since check: ${since}`}
      statusClassName={since === null ? "text-ink-muted" : `font-semibold ${sinceTone}`}
      aria-labelledby="receipt"
    >
      <div className="px-5 pb-5 pt-4 text-sm">
        {since !== null && (
          <div className="mb-5">
            <p className={`serif text-[72px] leading-[0.85] ${sinceTone}`}>{since}</p>
            <p className="mt-2 text-[15px] font-semibold text-ink">
              request{since === 1 ? "" : "s"} since you pressed Check
            </p>
            {expectNone && since === 0 && <p className="mt-1 text-[15px] text-ink-muted">Your {subject} never left your device.</p>}
          </div>
        )}
        {summary && (
          <p className="mb-4 border-l-2 border-accent bg-panel px-3 py-2 leading-relaxed text-ink" aria-live="polite">
            {summary}
          </p>
        )}
        <p className="label mb-1.5">Every request this page made</p>
        <ul aria-label="Every request this page made" className="font-mono text-[12px] leading-[1.8]">
          {rows.map((e, i) => (
            <li key={`${e.url}-${i}`} className={`grid grid-cols-[44px_minmax(0,1fr)_auto] gap-2.5 ${e.sameOrigin ? "text-ink-muted" : "text-risk-high"}`}>
              <span>{e.kind}</span>
              <span className={`truncate ${e.sameOrigin ? "text-ink" : ""}`} title={e.url}>
                {e.sameOrigin ? e.path : e.url}
              </span>
              <span>{formatBytes(e.bytes)}</span>
            </li>
          ))}
        </ul>
        {collapsed && (
          <p className="mt-1 text-ink-muted">
            {entries.length - SHOW_WHEN_COLLAPSED} more, {others.length === 0 ? "all same origin" : `${others.length} to other sites`}.{" "}
            <button type="button" className="lnk text-ink" onClick={() => setAll(true)}>
              Show all
            </button>
          </p>
        )}
        <dl className="mt-4 space-y-1.5 border-t border-line pt-3">
          <div className="flex justify-between gap-3">
            <dt className="min-w-0 truncate">
              {entries.length} requests, {others.length === 0 ? `all to ${host}` : `${entries.length - others.length} to ${host}`}
            </dt>
            <dd className={`shrink-0 font-semibold ${others.length === 0 ? "text-risk-low" : "text-risk-high"}`}>{others.length} elsewhere</dd>
          </div>
          {checksRun > 0 && since !== null && (
            <div className="flex justify-between gap-3">
              <dt className="min-w-0 truncate">
                Check {checksRun}
                {lastLabel ? `: ${lastLabel}` : ""}
              </dt>
              <dd className={`shrink-0 font-semibold ${sinceTone}`}>
                +{since} request{since === 1 ? "" : "s"}
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-4 leading-relaxed text-ink-muted">
          <strong className="font-semibold text-ink">Your {subject} never left your device.</strong> This list is your
          browser&rsquo;s own record of the page&rsquo;s requests.{" "}
          {expectNone ? "Checking adds none." : "A check adds only the bucket download described above."}
        </p>
      </div>
    </Panel>
  );
}
