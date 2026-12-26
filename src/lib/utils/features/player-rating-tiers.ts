export const RATING_RANGES = [
  {
    range: "Superstar",
    class: "bg-emerald-400",
    subtle: "bg-emerald-400/25",
    accent: "border-emerald-500",
  },
  {
    range: "Star",
    class: "bg-emerald-200",
    subtle: "bg-emerald-200/25",
    accent: "border-emerald-400",
  },
  {
    range: "Starter",
    class: "bg-yellow-200",
    subtle: "bg-yellow-200/25",
    accent: "border-yellow-400",
  },
  {
    range: "Bench",
    class: "bg-orange-200",
    subtle: "bg-orange-200/25",
    accent: "border-orange-400",
  },
  {
    range: "Waivers",
    class: "bg-rose-200",
    subtle: "bg-rose-200/25",
    accent: "border-rose-400",
  },
] as const;

const perTeam = {
  F: [0.6, 2.1, 4.4, 2.8],
  D: [0.25, 0.75, 2.4, 1.3],
  G: [0.15, 0.4, 0.45, 0.65],
} as const;
type Pool = keyof typeof perTeam | "overall";

export function playerRatingTier(
  rank: number | null | undefined,
  pool: Pool = "overall",
  teams = 14,
) {
  if (
    rank == null ||
    !Number.isInteger(rank) ||
    rank < 1 ||
    !Number.isFinite(teams) ||
    teams <= 0
  ) {
    return undefined;
  }
  let cumulative = 0;
  for (let i = 0; i < perTeam.F.length; i++) {
    cumulative +=
      pool === "overall"
        ? perTeam.F[i]! + perTeam.D[i]! + perTeam.G[i]!
        : perTeam[pool][i]!;
    if (rank <= Math.round(teams * cumulative + 1e-9)) return RATING_RANGES[i];
  }
  return RATING_RANGES[4];
}
