export function formatStatLabel(stat: string): string {
  if (stat === "PM") return "+/−";
  if (stat === "SVP") return "SV%";
  if (stat === "Rating") return "Grade";
  return stat;
}

export function formatPlayerStatValue(
  value: number | null | undefined,
  stat: string,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (stat === "SVP") return value.toFixed(3).replace(/^0/, "");
  if (stat === "GAA") return value.toFixed(2);
  if (stat === "Rating") return value.toFixed(1);
  return Math.round(value).toLocaleString("en-US");
}
