import "server-only";
import { unstable_cache } from "next/cache";
import {
  INJURY_REFRESH_MS,
  fetchEspnInjuries,
} from "@gshl-utils/features/injuries";

export const getInjuryReport = unstable_cache(
  fetchEspnInjuries,
  ["espn-nhl-injuries-v2"],
  { revalidate: INJURY_REFRESH_MS / 1000 },
);
