// Plain-language words for a check result, shared by the home page's live
// verdict and the full result on /check, so both always say the same thing.

import { describeAge, formatZec, type CheckResult, type Risk } from "@ail/core";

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
  return "This withdrawal blends in with the crowd.";
}

/** One or two short sentences for the live verdict, from the same numbers. */
export function shortSentence(r: Result): string {
  const n = r.anonymitySet;
  const age = r.newestAgeMs === null ? "" : describeAge(r.newestAgeMs);
  // Say so when the match is on the amount plus a usual fee, or the count reads as a mistake.
  const fee = r.feeZat === 0 ? "" : ` once ${r.feeKnown ? "your" : "a usual"} ${formatZec(r.feeZat)} ZEC fee is added`;
  if (n === 0) return `Nothing deposited in the last 30 days has this amount${r.feeKnown ? (r.feeZat === 0 ? "" : " plus your fee") : ", or this amount plus a usual fee"}, so there is no recent deposit to tie it to.`;
  if (r.risk === "high") {
    return `Only ${n === 1 ? "1 recent deposit fits" : `${n} recent deposits fit`} this amount${fee}, the newest ${age} ago. If one is yours, this withdrawal points back to it.`;
  }
  if (r.risk === "medium") {
    return `${n === 1 ? "1 deposit fits" : `${n} deposits fit`}${fee}, the newest ${age} ago. The link is weaker, but it is still there.`;
  }
  return `${n.toLocaleString("en-US")} deposits fit this amount${fee}. Yours hides in the crowd.`;
}

/** "matching deposit" or "matching deposits". */
export const matchWord = (n: number) => (n === 1 ? "matching deposit" : "matching deposits");
