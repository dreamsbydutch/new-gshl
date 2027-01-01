import { MatchupDetailsContent } from "./MatchupDetailsContent";
import type { MatchupPageContentProps } from "@gshl-lib/types/matchup-props";

export function MatchupPageContent({ matchupId }: MatchupPageContentProps) {
  return <MatchupDetailsContent matchupId={matchupId} />;
}
