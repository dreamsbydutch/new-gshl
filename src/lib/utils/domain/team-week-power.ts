/** Legacy weekly inputs used different units. New ratings are display-ready. */
function numberOrNull(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function weeklyForm(row?: {
  formRating?: unknown;
  powerStatEwma?: unknown;
}) {
  if (row?.formRating !== undefined) return numberOrNull(row.formRating);
  const form = numberOrNull(row?.powerStatEwma);
  return form === null ? null : clamp(50 + 40 * form);
}

export function weeklyTalent(row?: {
  talentRating?: unknown;
  powerTalent?: unknown;
  powerTalentModel?: unknown;
}) {
  if (row?.talentRating !== undefined) return numberOrNull(row.talentRating);
  const talent = numberOrNull(row?.powerTalent);
  if (talent === null) return null;
  return row?.powerTalentModel === "weekly-roster-category-v1" ||
    row?.powerTalentModel === "weekly-roster-overall-v1"
    ? clamp(talent)
    : clamp(50 + (talent - 67.5) * 4);
}
