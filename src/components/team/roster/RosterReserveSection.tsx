"use client";

import { RosterPlayerCard } from "./RosterPlayerCard";
import { cn } from "@gshl-utils";
import type { RosterReserveSectionProps } from "@gshl-lib/types/team-props";

export function RosterReserveSection({
  players,
  title,
  contractByPlayerId,
  contractedPlayerIds,
  showSalaries,
  nhlTeamByAbbr,
  seasonId,
}: RosterReserveSectionProps) {
  if (players.length === 0) return null;

  return (
    <section
      aria-label={title}
      className={cn(
        "mx-auto mt-2 flex max-w-md flex-col rounded-xl border",
        title === "IR" ? "border-red-200 bg-red-50" : "bg-brown-50",
      )}
    >
      <div className="mx-2 my-1 grid grid-cols-2 items-center">
        {players.map((player) => (
          <RosterPlayerCard
            key={player.id}
            player={player}
            isUnderContract={contractedPlayerIds.has(player.id)}
            contract={contractByPlayerId.get(player.id)}
            showSalaries={showSalaries}
            nhlTeamByAbbr={nhlTeamByAbbr}
            seasonId={seasonId}
            className="my-2"
          />
        ))}
      </div>
    </section>
  );
}
