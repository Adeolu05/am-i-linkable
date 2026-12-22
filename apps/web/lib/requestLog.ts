"use client";

// Every network request this page made, from the browser's own Performance API.
// This is what lets the page prove that a check sends nothing.

import { useEffect, useState } from "react";

export interface RequestEntry {
  /** When the request started, in milliseconds since the page was opened. */
  start: number;
  url: string;
  path: string;
  kind: string;
  bytes: number | null;
  sameOrigin: boolean;
}

/**
 * A mark for "now", taken when a check runs. Requests are counted against it
 * by when they started, not by when the browser finished recording them: a
 * download that was already under way when Check was pressed (the page's own
 * code on a slow connection) is not a request made by the check, and one that
 * starts afterwards always is.
 */
export function requestMark(): number {
  return performance.now();
}

/** How many requests started at or after the mark; null before any check. */
export function startedSince(entries: RequestEntry[], mark: number | null): number | null {
  return mark === null ? null : entries.filter((e) => e.start >= mark).length;
}

function read(): RequestEntry[] {
  return [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")].map((e) => {
    const u = new URL(e.name, location.href);
    const t = e as PerformanceResourceTiming;
    return {
      start: e.startTime,
      url: u.href,
      path: `${u.pathname}${u.search}`,
      kind:
        e.entryType === "navigation"
          ? "page"
          : u.pathname.startsWith("/_next/static/media/")
            ? "font"
            : u.pathname.startsWith("/_next/static/")
              ? "code"
              : t.initiatorType === "fetch"
                ? "data"
                : t.initiatorType || "other",
      bytes: typeof t.transferSize === "number" && t.transferSize > 0 ? t.transferSize : null,
      sameOrigin: u.origin === location.origin,
    };
  });
}

/** The live request list; updates as the browser records new requests. */
export function useRequestLog(): RequestEntry[] {
  const [entries, setEntries] = useState<RequestEntry[]>([]);
  useEffect(() => {
    const update = () => setEntries(read());
    update();
    const observer = new PerformanceObserver(update);
    observer.observe({ type: "resource", buffered: true });
    return () => observer.disconnect();
  }, []);
  return entries;
}

export const formatBytes = (n: number | null) =>
  n === null ? "cached" : n < 1024 ? `${n} B` : n < 1_048_576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1_048_576).toFixed(2)} MB`;
