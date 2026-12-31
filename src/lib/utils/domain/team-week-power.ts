function numberOrNull(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function weeklyForm(row?: { formRating?: unknown }) {
  return numberOrNull(row?.formRating);
}

export function weeklyTalent(row?: { talentRating?: unknown }) {
  return numberOrNull(row?.talentRating);
}
