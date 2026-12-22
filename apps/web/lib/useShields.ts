"use client";

// Loads the public deposits file once per visit and shares it between pages.
// The same file is served to everyone, so downloading it says nothing about you.
//
// The file comes in two parts in one download (see packages/core, shields v2):
// times and amounts first, transaction ids after. Counting matches needs only
// the first part, so the data is "ready" as soon as that has arrived, and
// "complete" when the ids are in too. The home page draws from ready data; the
// check page waits for complete data, so that pressing Check never happens
// while a download is still running.

import {
  applyShieldsV2Txids,
  decodeShields,
  decodeShieldsV2,
  parseShieldsV2Head,
  ShieldIndex,
  type LinkStats,
  type ShieldEvent,
  type ShieldsPayload,
} from "@ail/core";
import { useEffect, useState } from "react";

export type ShieldsData =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      index: ShieldIndex;
      generatedAt: string;
      tipHeight: number | null;
      stats: LinkStats | null;
      /** False while the transaction ids are still downloading. */
      complete: boolean;
    };

let state: ShieldsData = { status: "loading" };
let started = false;
const listeners = new Set<(s: ShieldsData) => void>();

function publish(next: ShieldsData) {
  state = next;
  for (const listener of listeners) listener(next);
}

/** Version 2, read as it arrives. False when the server has no version 2 to give. */
async function loadStreamed(): Promise<boolean> {
  // Always revalidate (ETag makes an unchanged copy a tiny 304): recent deposits matter most.
  const res = await fetch("/api/v2/shields", { cache: "no-cache" });
  if (!res.ok) return false;

  let text = "";
  let scanned = 0;
  let seam = -1;
  const part: { events: ShieldEvent[] | null } = { events: null };
  // As soon as the line break between the two parts has arrived, the first part is usable.
  const takeHead = () => {
    if (part.events) return;
    seam = text.indexOf("\n", scanned);
    scanned = text.length;
    if (seam < 0) return;
    const head = parseShieldsV2Head(text.slice(0, seam));
    part.events = decodeShieldsV2(head);
    publish({ status: "ready", index: new ShieldIndex(part.events), generatedAt: head.generatedAt, tipHeight: head.tipHeight, stats: head.stats ?? null, complete: false });
  };

  const reader = res.body?.getReader();
  if (!reader) {
    // A browser without streams: the whole body at once.
    text = await res.text();
    takeHead();
  } else {
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (value) text += decoder.decode(value, { stream: true });
      takeHead();
      if (done) break;
    }
    text += decoder.decode();
    takeHead();
  }

  if (!part.events || state.status !== "ready") throw new Error("the deposits file has no first part");
  applyShieldsV2Txids(part.events, text.slice(seam + 1));
  publish({ ...state, complete: true });
  return true;
}

/** Version 1, whole: the fallback. */
async function loadWhole(): Promise<void> {
  const res = await fetch("/api/v1/shields", { cache: "no-cache" });
  if (!res.ok) throw new Error(String(res.status));
  const p = (await res.json()) as ShieldsPayload;
  publish({ status: "ready", index: new ShieldIndex(decodeShields(p)), generatedAt: p.generatedAt, tipHeight: p.tipHeight, stats: p.stats ?? null, complete: true });
}

async function load() {
  try {
    let streamed = false;
    try {
      streamed = await loadStreamed();
    } catch {
      // A broken or interrupted version 2: try the plain file once.
    }
    if (!streamed) await loadWhole();
  } catch {
    started = false; // allow a retry on the next visit
    publish({ status: "error" });
  }
}

export function useShields(): ShieldsData {
  const [data, setData] = useState<ShieldsData>({ status: "loading" });
  useEffect(() => {
    listeners.add(setData);
    setData(state);
    if (!started) {
      started = true;
      void load();
    }
    return () => {
      listeners.delete(setData);
    };
  }, []);
  return data;
}

export { freshness } from "./freshness";
