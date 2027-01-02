// Exact conversion between ZEC as people type it and zatoshis.
// String-based: no floating point is ever involved.

export const ZAT_PER_ZEC = 100_000_000n;
/** Total ZEC supply cap. Anything larger cannot be a real amount. */
export const MAX_ZEC = 21_000_000n;
export const MAX_ZAT = MAX_ZEC * ZAT_PER_ZEC;

export type ParseResult = { ok: true; zat: bigint } | { ok: false; error: string };

/**
 * Parses an amount in ZEC ("1", "1.5", "0.00000001", ".5", "1,000.25") into zatoshis.
 * Commas are accepted only as thousands separators before the decimal point.
 */
export function parseZecToZat(input: string): ParseResult {
  const s = input.trim().replace(/\s+/g, "");
  if (s === "") return { ok: false, error: "Enter an amount in ZEC." };
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(s) || s === ".") {
    return { ok: false, error: "Use digits and an optional decimal point, for example 1.25." };
  }
  const [wholeRaw = "", frac = ""] = s.replace(/,/g, "").split(".");
  if (frac.length > 8) return { ok: false, error: "ZEC has at most 8 decimal places." };
  const whole = BigInt(wholeRaw === "" ? "0" : wholeRaw);
  const zat = whole * ZAT_PER_ZEC + BigInt(frac.padEnd(8, "0") || "0");
  if (zat === 0n) return { ok: false, error: "Enter an amount greater than zero." };
  if (zat > MAX_ZAT) return { ok: false, error: "That is more than the total ZEC supply." };
  return { ok: true, zat };
}

/** Above this a typed fee is taken for a slip: the largest fee on 442 sampled withdrawals was 0.002 ZEC (see match.ts). */
export const MAX_FEE_ZAT = 1_000_000n;

export type FeeParseResult = { ok: true; zat: bigint | null } | { ok: false; error: string };

/**
 * The optional "fee your wallet shows" field. Empty means unknown (null). Zero
 * is allowed: it says the amount already includes the fee.
 */
export function parseFeeToZat(input: string): FeeParseResult {
  const s = input.trim().replace(/\s+/g, "");
  if (s === "") return { ok: true, zat: null };
  if (/^0*(\.0*)?$/.test(s) && s !== ".") return { ok: true, zat: 0n };
  const tooLarge = "That is too large for a network fee. Most withdrawals pay 0.00003 ZEC; check the number your wallet shows.";
  const parsed = parseZecToZat(s);
  if (!parsed.ok) {
    if (parsed.error.includes("total ZEC supply")) return { ok: false, error: tooLarge };
    // Zero was handled above, so what is left is a format problem: reword the amount's example for a fee.
    return { ok: false, error: parsed.error.replace("for example 1.25", "for example 0.00003") };
  }
  if (parsed.zat > MAX_FEE_ZAT) return { ok: false, error: tooLarge };
  return { ok: true, zat: parsed.zat };
}

/** Formats zatoshis as ZEC with trailing zeros trimmed (keeps at least one decimal). */
export function formatZec(zat: bigint | number): string {
  const z = BigInt(zat);
  const sign = z < 0n ? "-" : "";
  const abs = z < 0n ? -z : z;
  const whole = abs / ZAT_PER_ZEC;
  const frac = (abs % ZAT_PER_ZEC).toString().padStart(8, "0").replace(/0+$/, "");
  return `${sign}${whole.toLocaleString("en-US")}.${frac === "" ? "0" : frac}`;
}
