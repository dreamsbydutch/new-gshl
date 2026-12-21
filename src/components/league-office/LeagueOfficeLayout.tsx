"use client";

import { useLeagueOfficeContextNavigation } from "@gshl-hooks";
import { LeagueOfficeSkeleton } from "@gshl-skeletons";
import { LeagueHubHeader } from "./LeagueHubHeader";

export function LeagueOfficeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const navigation = useLeagueOfficeContextNavigation();
  const leagueView =
    navigation.selectedView === "ownerRankings" ||
    navigation.selectedView === "confBattle";

  return (
    <div className="font-varela">
      <LeagueHubHeader showMockDraft={navigation.showMockDraft} />
      <main
        aria-label={leagueView ? "League comparisons" : "Player acquisition"}
      >
        {navigation.isReady ? children : <LeagueOfficeSkeleton />}
      </main>
    </div>
  );
}
