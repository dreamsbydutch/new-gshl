import type { z } from "zod";
import type { nhlPlayerProfileSchema } from "../utils/features/nhl-player-profile";
export type NhlPlayerProfile = z.infer<typeof nhlPlayerProfileSchema>;
