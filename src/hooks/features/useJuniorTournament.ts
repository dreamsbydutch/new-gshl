import { useJuniorScores } from "../main/useJuniorScores";
import { juniorTournament } from "@gshl-utils/features/junior-tournament";
export function useJuniorTournament() {
  const { data, failed } = useJuniorScores();
  return {
    failed,
    at: data?.at,
    tournament: data ? juniorTournament(data.finals, data.updates) : null,
  };
}
