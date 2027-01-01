// Formatting utility functions
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { toNumber } from "./data";

/**
 * Cn.
 *
 * @param inputs - The inputs to use.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Shorten only the first name, preserving compound surnames and punctuation. */
export function abbreviatePlayerName(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${Array.from(first)[0]}. ${rest.join(" ")}` : first;
}

/**
 * Formats record for display.
 *
 * @param wins - The wins to use.
 * @param losses - The losses to use.
 * @param ties - The ties to use.
 * @returns The formatted record.
 */
export function formatRecord(wins: number, losses: number, ties = 0): string {
  if (ties > 0) {
    return `${wins}-${losses}-${ties}`;
  }
  return `${wins}-${losses}`;
}

/**
 * Formats number for display.
 *
 * @param value - The source value to process.
 * @param maxFractionDigits - The max fraction digits to use.
 * @returns The formatted number.
 */
export function formatNumber(
  value: number | string | null | undefined,
  maxFractionDigits = 1,
): string {
  const num = toNumber(value, Number.NaN);
  if (!Number.isFinite(num)) return "-";

  try {
    return Intl.NumberFormat("en-US", {
      maximumFractionDigits: Math.max(0, Math.min(20, maxFractionDigits)),
    }).format(num);
  } catch {
    return String(num);
  }
}

/**
 * Formats money for display.
 *
 * @param value - The source value to process.
 * @param short - The short to use.
 * @returns The formatted money.
 */
export function formatMoney(
  value: number | string | null | undefined,
  short = false,
): string {
  const num = toNumber(value, Number.NaN);
  if (!Number.isFinite(num) || num === 0) return "-";

  try {
    const absNum = Math.abs(num);
    if (absNum >= 1_000_000)
      return `$${(num / 1_000_000).toFixed(short ? 1 : 3)} M`;
    if (absNum >= 10_000) return `$${(num / 1_000).toFixed(0)} k`;

    return Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: short ? 0 : 2,
      minimumFractionDigits: short ? 0 : 2,
    }).format(num);
  } catch {
    return "-";
  }
}

/**
 * Formats percentage for display.
 *
 * @param value - The source value to process.
 * @param asDecimal - The as decimal to use.
 * @returns The formatted percentage.
 */
export function formatPercentage(
  value: number | string | null | undefined,
  asDecimal = false,
): string {
  const num = toNumber(value, 0);
  const percentage = asDecimal ? num : num / 100;

  try {
    return Intl.NumberFormat("en-US", {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(percentage);
  } catch {
    const fallback = asDecimal ? num * 100 : num;
    return `${fallback.toFixed(1)}%`;
  }
}

/**
 * Formats rank for display.
 *
 * @param value - The source value to process.
 * @returns The formatted rank.
 */
export function formatRank(value: number | string | null | undefined): string {
  const num = Math.trunc(toNumber(value, 0));
  if (num <= 0) return "0th";
  if (num >= 11 && num <= 13) return `${num}th`;

  const lastDigit = num % 10;
  return `${num}${["th", "st", "nd", "rd"][lastDigit] ?? "th"}`;
}

export function formatCompactMoney(amount: number): string {
  if (!Number.isFinite(amount)) return "$0";
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 999_500) {
    const m = abs / 1_000_000;
    return `${sign}$${m >= 9.995 ? m.toFixed(1) : m.toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs / 1_000)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function extractSurname(name: string): string {
  return name.trim().replace(/^\S+\s+/, "");
}

export function formatRating(value: number | null | undefined) {
  if (value == null) return "\u2014";
  const rating = Number(value);
  return Number.isFinite(rating) ? rating.toFixed(1) : "—";
}

export function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
