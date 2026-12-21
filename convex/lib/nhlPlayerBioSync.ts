import { toUtcTimestamp, utcTimestampToDateKey } from "./timestamps";

export type NhlApiBioRecord = {
  nhlApiId: string;
  teamAbbr: string | null;
  jerseyNum: number | null;
  height: string | null;
  weight: number | null;
  handedness: "L" | "R" | null;
  country: string | null;
  birthDate: string | null;
  onActiveRoster: boolean;
};

export type ExistingPlayerBio = {
  _id: string;
  nhlApiId?: string | null;
  nhlTeam?: string[] | null;
  jerseyNum?: number | string | null;
  height?: string | null;
  weight?: number | string | null;
  handedness?: string | null;
  country?: string | null;
  birthday?: number | string | null;
  age?: number | string | null;
  isActive?: boolean | null;
};

export type NhlRosterApiPlayer = {
  id?: unknown;
  sweaterNumber?: unknown;
  shootsCatches?: unknown;
  heightInInches?: unknown;
  weightInPounds?: unknown;
  birthDate?: unknown;
  birthCountry?: unknown;
};

export type NhlRosterApiResponse = {
  forwards?: NhlRosterApiPlayer[];
  defensemen?: NhlRosterApiPlayer[];
  goalies?: NhlRosterApiPlayer[];
};

export type NhlLandingApiResponse = {
  playerId?: unknown;
  isActive?: unknown;
  currentTeamAbbrev?: unknown;
  sweaterNumber?: unknown;
  shootsCatches?: unknown;
  heightInInches?: unknown;
  weightInPounds?: unknown;
  birthDate?: unknown;
  birthCountry?: unknown;
};

function normalizeTeamAbbr(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toUpperCase();
  return /^[A-Z]{2,4}$/.test(trimmed) ? trimmed : null;
}

function normalizeJerseyNum(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isInteger(numeric) && numeric >= 0 && numeric <= 99
    ? numeric
    : null;
}

export function formatNhlHeightInches(value: unknown): string | null {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < 48 || numeric > 96) return null;
  const inches = Math.round(numeric);
  return `${Math.floor(inches / 12)}' ${inches % 12}`;
}

function normalizeWeight(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < 100 || numeric > 350) return null;
  return Math.round(numeric);
}

function normalizeHandedness(value: unknown): "L" | "R" | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  if (upper === "L" || upper === "LEFT") return "L";
  if (upper === "R" || upper === "RIGHT") return "R";
  return null;
}

function normalizeCountry(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  return /^[A-Z]{2,3}$/.test(upper) ? upper : null;
}

function normalizeBirthDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const ms = Date.parse(`${trimmed}T00:00:00.000Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === trimmed
    ? trimmed
    : null;
}

export function calculateAgeFromBirthDate(
  birthDate: string,
  nowMs: number,
): number | null {
  const normalized = normalizeBirthDate(birthDate);
  if (!normalized) return null;
  const birth = new Date(`${normalized}T00:00:00.000Z`);
  const now = new Date(nowMs);
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const hasHadBirthday =
    now.getUTCMonth() > birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() &&
      now.getUTCDate() >= birth.getUTCDate());
  if (!hasHadBirthday) age -= 1;
  return age >= 15 && age <= 100 ? age : null;
}

function normalizeNhlApiId(value: unknown): string | null {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(numeric) && numeric > 0 ? String(numeric) : null;
}

export function parseStandingsTeamAbbrs(payload: unknown): string[] {
  const standings =
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as { standings?: unknown }).standings)
      ? ((payload as { standings: unknown[] }).standings as Array<{
          teamAbbrev?: { default?: unknown };
        }>)
      : [];
  const abbrs = new Set<string>();
  for (const entry of standings) {
    const abbr = normalizeTeamAbbr(entry?.teamAbbrev?.default);
    if (abbr) abbrs.add(abbr);
  }
  return [...abbrs].sort();
}

export function parseNhlRosterPlayers(
  teamAbbr: string,
  payload: NhlRosterApiResponse,
): NhlApiBioRecord[] {
  const abbr = normalizeTeamAbbr(teamAbbr);
  if (!abbr) return [];
  const groups = [
    ...(Array.isArray(payload.forwards) ? payload.forwards : []),
    ...(Array.isArray(payload.defensemen) ? payload.defensemen : []),
    ...(Array.isArray(payload.goalies) ? payload.goalies : []),
  ];
  const byId = new Map<string, NhlApiBioRecord>();
  for (const player of groups) {
    const nhlApiId = normalizeNhlApiId(player?.id);
    if (!nhlApiId) continue;
    byId.set(nhlApiId, {
      nhlApiId,
      teamAbbr: abbr,
      jerseyNum: normalizeJerseyNum(player.sweaterNumber),
      height: formatNhlHeightInches(player.heightInInches),
      weight: normalizeWeight(player.weightInPounds),
      handedness: normalizeHandedness(player.shootsCatches),
      country: normalizeCountry(player.birthCountry),
      birthDate: normalizeBirthDate(player.birthDate),
      onActiveRoster: true,
    });
  }
  return [...byId.values()];
}

export function parseNhlLandingBio(
  payload: NhlLandingApiResponse,
  fallbackTeamAbbr?: string | null,
): NhlApiBioRecord | null {
  const nhlApiId = normalizeNhlApiId(payload?.playerId);
  if (!nhlApiId) return null;
  const teamAbbr =
    normalizeTeamAbbr(payload.currentTeamAbbrev) ??
    normalizeTeamAbbr(fallbackTeamAbbr);
  return {
    nhlApiId,
    teamAbbr,
    jerseyNum: normalizeJerseyNum(payload.sweaterNumber),
    height: formatNhlHeightInches(payload.heightInInches),
    weight: normalizeWeight(payload.weightInPounds),
    handedness: normalizeHandedness(payload.shootsCatches),
    country: normalizeCountry(payload.birthCountry),
    birthDate: normalizeBirthDate(payload.birthDate),
    onActiveRoster: payload.isActive === true,
  };
}

function sameValue(existing: unknown, next: unknown): boolean {
  if (Array.isArray(existing) || Array.isArray(next)) {
    return JSON.stringify(existing ?? null) === JSON.stringify(next ?? null);
  }
  if (existing === null || existing === undefined || existing === "") {
    return next === null || next === undefined || next === "";
  }
  if (
    (typeof existing === "string" ||
      typeof existing === "number" ||
      typeof existing === "boolean") &&
    (typeof next === "string" ||
      typeof next === "number" ||
      typeof next === "boolean")
  ) {
    return String(existing) === String(next);
  }
  return JSON.stringify(existing) === JSON.stringify(next);
}

/**
 * Computes a minimal, non-destructive bio patch for an existing Player row.
 * Preserves GSHL ownership, ratings, multi-position eligibility, and PuckPedia contract fields.
 */
export function planNhlPlayerBioPatch(
  existing: ExistingPlayerBio,
  source: NhlApiBioRecord,
  nowMs: number,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (source.teamAbbr) {
    const nextTeam = [source.teamAbbr];
    if (!sameValue(existing.nhlTeam ?? [], nextTeam)) {
      patch.nhlTeam = nextTeam;
    }
  }

  if (
    source.jerseyNum !== null &&
    !sameValue(existing.jerseyNum, source.jerseyNum)
  ) {
    patch.jerseyNum = source.jerseyNum;
  }

  if (source.height !== null && !sameValue(existing.height, source.height)) {
    patch.height = source.height;
  }

  if (source.weight !== null && !sameValue(existing.weight, source.weight)) {
    patch.weight = source.weight;
  }

  if (
    source.handedness !== null &&
    !sameValue(existing.handedness, source.handedness)
  ) {
    patch.handedness = source.handedness;
  }

  if (source.country !== null && !sameValue(existing.country, source.country)) {
    patch.country = source.country;
  }

  if (source.birthDate !== null) {
    const existingDateKey = utcTimestampToDateKey(existing.birthday);
    if (existingDateKey !== source.birthDate) {
      const birthMs = toUtcTimestamp(source.birthDate);
      if (birthMs !== null) {
        patch.birthday = birthMs;
      }
    }
    const age = calculateAgeFromBirthDate(source.birthDate, nowMs);
    if (age !== null && !sameValue(existing.age, age)) {
      patch.age = age;
    }
  }

  if (source.onActiveRoster && existing.isActive !== true) {
    patch.isActive = true;
  }

  return patch;
}

export function needsLandingBioFallback(
  player: ExistingPlayerBio,
  latestStatTeam: string | null,
): boolean {
  const teams = Array.isArray(player.nhlTeam) ? player.nhlTeam : [];
  if (teams.length === 0) return true;
  if (latestStatTeam && !teams.includes(latestStatTeam)) return true;
  if (player.jerseyNum === null || player.jerseyNum === undefined || player.jerseyNum === "") {
    return true;
  }
  if (!player.height || !player.weight || !player.handedness || !player.country) {
    return true;
  }
  return false;
}
