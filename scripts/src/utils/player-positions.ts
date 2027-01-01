import { toText } from "./data";

const POSITION_NAMES: Record<string, string> = {
  L: "LW",
  LEFTWING: "LW",
  R: "RW",
  RIGHTWING: "RW",
  CENTER: "C",
  DEFENSE: "D",
  DEFENCE: "D",
  GOALIE: "G",
  GOALTENDER: "G",
};

export function normalizePosToken(value: unknown): string {
  const raw = toText(value)
    .toUpperCase()
    .replace(/[^A-Z+]/g, "");
  return POSITION_NAMES[raw] ?? raw;
}

export function splitPosTokens(value: unknown): string[] {
  const tokens: unknown[] = Array.isArray(value)
    ? value
    : toText(value).split(/[ ,/|]+/);
  return tokens.map(normalizePosToken).filter(Boolean);
}

export function inferPosGroup(posTokens: unknown, fallback?: unknown): string {
  const tokens = [...splitPosTokens(posTokens), normalizePosToken(fallback)];
  return tokens.includes("G") ? "G" : tokens.includes("D") ? "D" : "F";
}
