// Plain-language words for a check result, shared by the home page's live
// verdict and the full result on /check, so both always say the same thing.

import { COMMON_SET_SIZE, RECENT_MS, describeAge, type CheckResult, type Risk } from "@ail/core";

type Result = Extract<CheckResult, { kind: "result" }>;

export const RISK_LABEL: Record<Risk, string> = { high: "High risk", medium: "Medium risk", low: "Low risk" };

/** Tailwind classes for a risk: its colour, and its tint for badges and panels. */
export const RISK_TONE: Record<Risk, { text: string; bg: string; border: string }> = {
  high: { text: "text-risk-high", bg: "bg-risk-high-bg", border: "border-risk-high" },
  medium: { text: "text-risk-medium", bg: "bg-risk-medium-bg", border: "border-risk-medium" },
  low: { text: "text-risk-low", bg: "bg-risk-low-bg", border: "border-risk-low" },
};

/** The one-line answer, written for the person withdrawing. */
export function headline(r: Result): string {
  if (r.anonymitySet === 0) return "No recent deposit matches this amount.";
  if (r.risk === "high") return "Someone could connect this withdrawal to a recent deposit.";
  if (r.risk === "medium") return "This withdrawal could be linked, though the link is weaker.";
  // Low also covers a handful of older deposits, which is no crowd to blend in with.
  if (r.anonymitySet < COMMON_SET_SIZE) return `Only ${r.anonymitySet} deposits match this amount, but none in the last ${RECENT_MS / 86_400_000} days.`;
  return "This withdrawal blends in with the crowd.";
}

/** One or two short sentences for the live verdict, from the same numbers. */
export function shortSentence(r: Result): string {
  const n = r.anonymitySet;
  const newest = r.matches[0]?.ageMs;
  const age = newest === undefined ? "" : describeAge(newest);
  if (n === 0) return "Nothing deposited in the last 30 days has this amount, so there is no recent deposit to tie it to.";
  if (r.risk === "high") {
    return `Only ${n === 1 ? "1 recent deposit fits" : `${n} recent deposits fit`} this amount, the newest ${age} ago. If one is yours, this withdrawal points back to it.`;
  }
  if (r.risk === "medium") {
    return `${n === 1 ? "1 deposit fits" : `${n} deposits fit`}, the newest ${age} ago. The link is weaker, but it is still there.`;
  }
  if (n >= COMMON_SET_SIZE) return `${n} deposits fit this amount. Yours hides in the crowd.`;
  return `${n === 1 ? "1 deposit fits" : `${n} deposits fit`}, but the newest was ${age} ago, so timing weakens any link.`;
}

/** "matching deposit" or "matching deposits". */
export const matchWord = (n: number) => (n === 1 ? "matching deposit" : "matching deposits");
