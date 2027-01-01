/** NHL season report rows, checked before any fantasy forecast reads them. */
export type NhlPosition = "F" | "D" | "G";
export type NhlRatingProfile = "core" | "edge";
export type NhlRatingPlayer = {
  playerId: number;
  name: string;
  team: string;
  position: NhlPosition;
  games: number;
  minutes: number;
  fiveMinutes?: number;
  fiveGoals?: number;
  fivePrimaryAssists?: number;
  fiveSecondaryAssists?: number;
  relativeShotShare?: number;
  netMinorPenaltiesPer60?: number;
  evMinutes?: number;
  evGoalsAgainst?: number;
  ppMinutes?: number;
  ppGoals?: number;
  ppPrimaryAssists?: number;
  ppSecondaryAssists?: number;
  pkMinutes?: number;
  pkGoalsAgainstPer60?: number;
  shotsAgainst?: number;
  saves?: number;
  highDangerShots?: number;
  /** Mutually exclusive EDGE locations, including shots outside named danger areas. */
  saveBuckets?: { shots: number; saves: number }[];
};
export type NhlRatingInput = {
  season: number;
  gameType: 2 | 3;
  profile: NhlRatingProfile;
  players: NhlRatingPlayer[];
};

const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

export function validateNhlRatingInput(input: NhlRatingInput): void {
  if (
    !Number.isInteger(input.season) ||
    !/^\d{8}$/.test(String(input.season)) ||
    Math.floor(input.season / 10000) + 1 !== input.season % 10000 ||
    ![2, 3].includes(input.gameType) ||
    !["core", "edge"].includes(input.profile) ||
    !Array.isArray(input.players)
  ) {
    throw new Error(
      "Expected an NHL season (e.g. 20242025), game type 2/3 and core/edge profile",
    );
  }
  const ids = new Set<number>();
  for (const p of input.players) {
    if (!Number.isInteger(p.playerId) || p.playerId <= 0 || ids.has(p.playerId))
      throw new Error("Invalid or duplicate NHL player identity");
    ids.add(p.playerId);
    if (
      !["F", "D", "G"].includes(p.position) ||
      typeof p.name !== "string" ||
      typeof p.team !== "string" ||
      !finite(p.games) ||
      p.games < 0 ||
      !finite(p.minutes) ||
      p.minutes < 0
    )
      throw new Error(`Invalid player ${p.playerId}`);
    for (const [key, value] of Object.entries(p)) {
      if (
        value === undefined ||
        ["name", "team", "position", "saveBuckets"].includes(key)
      )
        continue;
      if (
        !finite(value) ||
        (value < 0 &&
          !["relativeShotShare", "netMinorPenaltiesPer60"].includes(key))
      )
        throw new Error(`Invalid ${key} for ${p.playerId}`);
    }
    if (finite(p.relativeShotShare) && Math.abs(p.relativeShotShare) > 1)
      throw new Error("Shot share must be a fraction");
    if (finite(p.saves) && finite(p.shotsAgainst) && p.saves > p.shotsAgainst)
      throw new Error("Saves exceed shots");
    if (
      p.saveBuckets &&
      (p.saveBuckets.length !== 4 ||
        p.saveBuckets.some(
          (x) =>
            !finite(x.shots) ||
            !finite(x.saves) ||
            x.shots < 0 ||
            x.saves < 0 ||
            x.saves > x.shots,
        ))
    )
      throw new Error("Invalid EDGE save buckets");
  }
}
