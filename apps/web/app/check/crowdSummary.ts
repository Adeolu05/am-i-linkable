// The crowd around an amount, read out in one plain sentence. Shown under the
// crowd chart, and kept pure so it can be tested.

import type { Crowd } from "@ail/core";

/**
 * The plain-language reading of the crowd, used as the chart's visible caption.
 * It counts deposits across every amount the check compares, so it can be more
 * than the result's own count, which is for the riskiest of those amounts.
 */
export function crowdSummary(crowd: Crowd, amountText: string): string {
  const n = crowd.inBand;
  return `${n.toLocaleString("en-US")} deposit${n === 1 ? "" : "s"} in the last 30 days ${n === 1 ? "is" : "are"} exactly ${amountText} ZEC or that plus a usual fee, and ${crowd.nearby.toLocaleString("en-US")} more ${crowd.nearby === 1 ? "is" : "are"} close in amount but ${crowd.nearby === 1 ? "does" : "do"} not match. Only an exact match ties a withdrawal to a deposit, so the nearby ones are not a crowd to hide in.`;
}
