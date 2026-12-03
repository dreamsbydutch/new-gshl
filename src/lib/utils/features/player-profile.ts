/** Missing records must remain distinct from a recorded zero. */
export function formatPlayerProfileStat(value: unknown, precision = 0): string {
  if (typeof value !== "number" && typeof value !== "string") return "—";
  if (typeof value === "string" && !value.trim()) return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toFixed(precision) : "—";
}
