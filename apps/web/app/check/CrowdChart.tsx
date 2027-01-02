// The crowd around an amount, as a dot plot: every deposit of the last 30 days
// near the amount, by time (left to right, 30 days ago to now) and by amount
// (bottom to top). Deposits of exactly a compared amount (the amount, or the
// amount plus a usual fee) are drawn in the risk colour; every other deposit
// nearby is grey, also one that lies between two compared amounts; the amount
// itself is a line in the text colour, so it never blends with a risk colour.
//
// The compared amounts span only 0.00015 ZEC, far less than one pixel at most
// amounts, so the vertical scale is piecewise: that span (the match zone)
// gets a fixed band of the plot's height, and amounts below and above it
// share the rest. The note under the chart says so.
//
// The drawing is sized to its box in real pixels, so the labels stay readable
// on a phone instead of being scaled down with the whole picture.

"use client";

import { formatZec, MATCH_SPAN_ZAT, type Crowd, type Risk } from "@ail/core";
import { useEffect, useRef, useState } from "react";

const PAD = { top: 14, right: 12, bottom: 30, left: 12 };
const BAND = 26; // pixels given to the match zone
const DAY = 86_400_000;

const RISK_COLOR: Record<Risk, string> = {
  high: "var(--color-risk-high)",
  medium: "var(--color-risk-medium)",
  low: "var(--color-risk-low)",
};

export function CrowdChart({ crowd, amountZat, risk }: { crowd: Crowd; amountZat: number; risk: Risk }) {
  const boxRef = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const update = () => setW(Math.max(280, Math.round(box.getBoundingClientRect().width)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  // A little taller when wide, so the plot keeps a readable shape.
  const H = Math.round(Math.min(300, Math.max(240, W * 0.3)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const bandLo = amountZat;
  const bandHi = amountZat + MATCH_SPAN_ZAT;
  // Pixel rows (from the top): above the zone, the zone, below the zone.
  const restH = plotH - BAND;
  const aboveSpan = Math.max(1, crowd.hi - bandHi);
  const belowSpan = Math.max(1, bandLo - crowd.lo);
  const aboveH = restH * (aboveSpan / (aboveSpan + belowSpan));
  const zoneTop = PAD.top + aboveH;
  const zoneBottom = zoneTop + BAND;

  const y = (z: number) => {
    if (z > bandHi) return zoneTop - ((z - bandHi) / aboveSpan) * aboveH;
    if (z >= bandLo) return zoneBottom - ((z - bandLo) / Math.max(1, bandHi - bandLo)) * BAND;
    return zoneBottom + ((bandLo - z) / belowSpan) * (plotH - aboveH - BAND);
  };
  const x = (t: number) => PAD.left + ((t - crowd.from) / Math.max(1, crowd.to - crowd.from)) * plotW;

  const nearby = crowd.points.filter((p) => !p.inBand);
  const matches = crowd.points.filter((p) => p.inBand);
  const ticks = [30, 15, 0].map((d) => ({ x: x(crowd.to - d * DAY), label: d === 0 ? "now" : `${d} days ago` }));
  const color = RISK_COLOR[risk];

  return (
    <figure ref={boxRef} className="m-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Deposits near ${formatZec(amountZat)} ZEC over the last 30 days: ${crowd.inBand} of exactly this amount or this amount plus a usual fee, ${crowd.nearby} nearby that do not match.`}
      >
        {/* the match zone */}
        <rect x={PAD.left} y={zoneTop} width={plotW} height={BAND} fill={color} opacity={0.1} />
        <line x1={PAD.left} x2={PAD.left + plotW} y1={zoneTop} y2={zoneTop} stroke={color} strokeOpacity={0.35} strokeDasharray="3 4" />
        <line x1={PAD.left} x2={PAD.left + plotW} y1={zoneBottom} y2={zoneBottom} stroke={color} strokeOpacity={0.35} strokeDasharray="3 4" />

        {/* time axis */}
        <line x1={PAD.left} x2={PAD.left + plotW} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--color-line-strong)" />
        {ticks.map((t) => (
          <g key={t.label}>
            <line x1={t.x} x2={t.x} y1={H - PAD.bottom} y2={H - PAD.bottom + 5} stroke="var(--color-line-strong)" />
            <text
              x={t.x}
              y={H - 8}
              fontSize={12}
              fill="var(--color-ink-muted)"
              textAnchor={t.label === "now" ? "end" : t.label.startsWith("30") ? "start" : "middle"}
            >
              {t.label}
            </text>
          </g>
        ))}

        {/* your amount, under the dots so exact matches stay visible */}
        <line x1={PAD.left} x2={PAD.left + plotW} y1={zoneBottom} y2={zoneBottom} stroke="var(--color-ink)" strokeWidth={2} />

        {/* deposits: grey first, so matches sit on top */}
        {nearby.map((p, i) => (
          <circle key={`n${i}`} cx={x(p.time)} cy={y(p.amountZat)} r={3} fill="var(--color-dim)" />
        ))}
        {matches.map((p, i) => (
          <circle key={`m${i}`} cx={x(p.time)} cy={y(p.amountZat)} r={4.5} fill={color} stroke="var(--color-sheet)" strokeWidth={1.5} />
        ))}

        {/* amount range, top and bottom: drawn last, with a halo, so dots never hide it */}
        <text x={PAD.left + 4} y={PAD.top + 10} fontSize={12} fill="var(--color-ink-muted)" stroke="var(--color-sheet)" strokeWidth={4} paintOrder="stroke">
          {formatZec(crowd.hi)} ZEC
        </text>
        <text x={PAD.left + 4} y={H - PAD.bottom - 6} fontSize={12} fill="var(--color-ink-muted)" stroke="var(--color-sheet)" strokeWidth={4} paintOrder="stroke">
          {formatZec(crowd.lo)} ZEC
        </text>

      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-ink-muted">
        <span className="inline-flex items-center gap-2">
          <svg width="10" height="10" aria-hidden="true">
            <circle cx="5" cy="5" r="4.5" fill={color} />
          </svg>
          Matching deposit
        </span>
        <span className="inline-flex items-center gap-2">
          <svg width="10" height="10" aria-hidden="true">
            <circle cx="5" cy="5" r="3.5" fill="var(--color-dim)" />
          </svg>
          Nearby, not matching
        </span>
        <span className="inline-flex items-center gap-2">
          <svg width="16" height="10" aria-hidden="true">
            <line x1="0" x2="16" y1="5" y2="5" stroke="var(--color-ink)" strokeWidth="2" />
          </svg>
          Your amount
        </span>
        <span>The shaded zone (your amount up to {formatZec(MATCH_SPAN_ZAT)} ZEC more, the largest usual fee) is drawn taller than it is so it can be seen.</span>
      </figcaption>
    </figure>
  );
}
