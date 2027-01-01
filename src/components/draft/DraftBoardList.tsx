"use client";

import { displayPositions } from "@gshl-utils/domain/player-positions";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import Image from "next/image";
import {
  type MockDraftDisplayNhlTeam,
  type MockDraftDisplayPick,
  type MockDraftProps,
} from "@gshl-types";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { MockDraftSkeleton } from "@gshl-skeletons";
import {
  findNhlTeamByAbbreviation,
  formatNumber,
  groupProjectedDraftPicksByRound,
} from "@gshl-utils";
import { useDraftBoardData, useTeamColor } from "@gshl-hooks";

/**
 * Displays a single draft pick card with team branding, projected player,
 * and stats. Uses team colors for background with readable text contrast.
 */
function MockDraftPickCard({
  projectedPick,
  nhlTeams,
}: {
  projectedPick: MockDraftDisplayPick;
  nhlTeams: MockDraftDisplayNhlTeam[];
}) {
  const { pick, projectedPlayer, gshlTeam } = projectedPick;
  const { teamColor } = useTeamColor(gshlTeam?.logoUrl);
  const accent = teamColor ?? "#cbd5e1";
  const projectedPlayerNhlTeam = projectedPlayer
    ? findNhlTeamByAbbreviation(nhlTeams, projectedPlayer.nhlTeam)
    : undefined;

  return (
    <div
      className="w-full min-w-0 overflow-hidden border-b border-l-2 bg-white py-2 text-slate-950"
      style={{ borderLeftColor: accent }}
    >
      <div className="ml-2 flex flex-row items-center gap-2 font-semibold">
        {gshlTeam?.logoUrl ? (
          <Image
            className="shrink-0 rounded-sm ring-1 ring-white/40"
            src={gshlTeam.logoUrl}
            alt={gshlTeam?.name ?? ""}
            width={28}
            height={28}
          />
        ) : (
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-gray-200 ring-1 ring-white/40 sm:h-8 sm:w-8">
            <span className="text-xs text-gray-400">?</span>
          </div>
        )}
        <span className="truncate text-sm font-semibold sm:text-lg">
          {gshlTeam?.name}
        </span>
        <span className="ml-auto shrink-0 whitespace-nowrap pr-1 text-xs font-normal opacity-70">
          Rd {pick.round}, Pk {pick.pick}
        </span>
      </div>
      <div className="rounded p-0.5 text-[11px] leading-tight">
        {projectedPlayer ? (
          <div className="mx-auto flex w-full min-w-0 flex-row items-center gap-2 px-3 py-1">
            <NHLLogo size={24} team={projectedPlayerNhlTeam} />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[13px] font-semibold md:text-sm">
                <PlayerProfileTrigger
                  playerId={projectedPlayer.id}
                  name={projectedPlayer.fullName}
                />
              </span>
              <span className="whitespace-nowrap text-[10px] opacity-75">
                {displayPositions(projectedPlayer).join(",")} • Age{" "}
                {(+formatNumber(projectedPlayer.age, 1)).toFixed(1)}
              </span>
            </div>
            <div className="ml-auto flex shrink-0 flex-col items-end gap-0.5 text-[10px]">
              <span className="whitespace-nowrap">
                Season Grade{" "}
                {projectedPlayer.seasonRating == null
                  ? "\u2014"
                  : formatNumber(projectedPlayer.seasonRating, 2)}
                {projectedPlayer.seasonRk != null &&
                  ` (#${projectedPlayer.seasonRk})`}
              </span>
              <span className="whitespace-nowrap">
                Contract Value{" "}
                {projectedPlayer.overallRating == null
                  ? "\u2014"
                  : formatNumber(projectedPlayer.overallRating, 2)}
                {projectedPlayer.overallRk != null &&
                  ` (#${projectedPlayer.overallRk})`}
              </span>
            </div>
          </div>
        ) : (
          <div className="text-[10px] italic opacity-70">
            No projected player for this pick.
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Displays a mock draft with all picks organized by round,
 * showing projected players for each pick with team branding.
 */
function MockDraftList({
  projectedDraftPicks,
  nhlTeams,
}: {
  projectedDraftPicks: MockDraftDisplayPick[];
  nhlTeams: MockDraftDisplayNhlTeam[];
}) {
  const rounds = groupProjectedDraftPicksByRound(projectedDraftPicks);

  return (
    <div>
      <h2 className="gshl-section-title">GSHL Mock Draft</h2>
      <div className="mt-2 flex flex-col gap-3">
        {rounds.map(({ round, picks }) => (
          <section
            key={round}
            className="flex min-w-0 flex-col border-b border-slate-200 bg-white text-left"
          >
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-300" />
              <span className="text-xs font-semibold text-slate-600">
                Round {round}
              </span>
              <div className="h-px flex-1 bg-slate-300" />
            </div>
            <div className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
              {picks.map((projectedPick) => (
                <MockDraftPickCard
                  key={projectedPick.pick.id}
                  projectedPick={projectedPick}
                  nhlTeams={nhlTeams}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/**
 * Full mock draft view for the League Office.
 */
export function MockDraft({ seasonId }: MockDraftProps) {
  const { isLoading, nhlTeams, projectedDraftPicks } = useDraftBoardData({
    seasonId,
    selectedType: "mockdraft",
  });

  if (isLoading) {
    return <MockDraftSkeleton />;
  }

  return (
    <div className="gshl-page">
      <MockDraftList
        projectedDraftPicks={projectedDraftPicks}
        nhlTeams={nhlTeams}
      />
    </div>
  );
}
