/**
 * Centralized Display Formatters
 *
 * All phone-number and currency display formatting should go through
 * these helpers so that a single change propagates app-wide.
 */

// ─── Country code → flag mapping ────────────────────────────────────────────
interface CountryEntry {
  code: string;
  flag: string;
}

/**
 * Ordered longest-code-first so that "+353" is matched before "+3".
 * Add new countries here as needed.
 */
const COUNTRY_MAP: CountryEntry[] = [
  { code: "+353", flag: "🇮🇪" },
  { code: "+64", flag: "🇳🇿" },
  { code: "+61", flag: "🇦🇺" },
  { code: "+44", flag: "🇬🇧" },
  { code: "+27", flag: "🇿🇦" },
  { code: "+1", flag: "🇺🇸" }, // also matches Canada — first match wins
];

const DEFAULT_FLAG = "🇿🇦";

// ─── Phone Formatting ───────────────────────────────────────────────────────

/**
 * Format a stored phone number (E.164 or local) for display.
 *
 * Examples:
 *   "+27712345678"  →  "🇿🇦 071 234 5678"
 *   "+447911123456" →  "🇬🇧 791 112 3456"
 *   "0712345678"    →  "🇿🇦 071 234 5678"
 *   undefined / ""  →  fallback (default: "No phone linked")
 *
 * @param phone    The raw stored phone string (E.164 or local digits).
 * @param fallback Text returned when `phone` is falsy.
 */
export function formatPhoneNumber(
  phone: string | undefined | null,
  fallback = "No phone linked",
): string {
  if (!phone) return fallback;

  let flag = DEFAULT_FLAG;
  let digits = phone;

  // Try to match and strip a country code
  for (const entry of COUNTRY_MAP) {
    if (phone.startsWith(entry.code)) {
      flag = entry.flag;
      digits = phone.slice(entry.code.length);
      break;
    }
  }

  // Remove any remaining non-digit characters
  digits = digits.replace(/\D/g, "");

  // Prepend the leading "0" that is stripped in E.164
  if (!digits.startsWith("0")) {
    digits = `0${digits}`;
  }

  // Apply spacing mask: XXX XXX XXXX
  let masked: string;
  if (digits.length <= 3) {
    masked = digits;
  } else if (digits.length <= 6) {
    masked = `${digits.slice(0, 3)} ${digits.slice(3)}`;
  } else {
    masked = `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 10)}`;
  }

  return `${flag} ${masked}`;
}

// ─── Currency Formatting ────────────────────────────────────────────────────

export interface FormatCurrencyOptions {
  /**
   * Compact label form (no thousands separator, no space after "R", and no
   * decimal portion). Suitable for small chips / tags such as
   * addon prices: `"+R15"`.
   */
  compact?: boolean;
  /**
   * Number of decimal places. Defaults to `2` (or `0` when `compact` is true).
   */
  decimals?: number;
}

/**
 * Format a numeric value as South African Rand for display.
 *
 * Examples (default):
 *   150       →  "R 150.00"
 *   1234.5    →  "R 1 234.50"
 *   0         →  "R 0.00"
 *   -42.1     →  "R -42.10"
 *
 * Examples (compact):
 *   15        →  "R15"
 *   150       →  "R150"
 *
 * Uses space-separated thousands for readability (SA convention).
 *
 * @param value   The numeric amount (number or numeric string).
 * @param options Optional formatting flags (see `FormatCurrencyOptions`).
 */
export function formatCurrency(
  value: number | string,
  options: FormatCurrencyOptions = {},
): string {
  const { compact = false } = options;
  const decimals = options.decimals ?? (compact ? 0 : 2);

  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) {
    return compact ? "R0" : "R 0.00";
  }

  const isNegative = num < 0;
  const abs = Math.abs(num);

  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");

  if (compact) {
    return `R${isNegative ? "-" : ""}${intPart}${decPart ? `.${decPart}` : ""}`;
  }

  // Insert thousands separator (space) — non-compact mode
  const withSep = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");

  return `R ${isNegative ? "-" : ""}${withSep}${decPart ? `.${decPart}` : ""}`;
}
