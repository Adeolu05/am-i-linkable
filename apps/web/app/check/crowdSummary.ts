// The crowd around an amount, read out in one plain sentence. Shown under the
// crowd chart, and kept pure so it can be tested.

import type { Crowd } from "@ail/core";

/** The plain-language reading of the crowd, used as the chart's visible caption. */
export function crowdSummary(crowd: Crowd, amountText: string): string {
  const n = crowd.inBand;
  const tone = n <= 2 ? "With so few, a withdrawal of this amount stands out." : n < 10 ? "A handful is still a small crowd." : "That is a large crowd to blend into.";
  return `${n} deposit${n === 1 ? "" : "s"} in the last 30 days ${n === 1 ? "falls" : "fall"} in your matching zone (${amountText} ZEC up to 0.001 ZEC more), and ${crowd.nearby} more ${crowd.nearby === 1 ? "is" : "are"} nearby but outside it. ${tone}`;
}
