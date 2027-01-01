"use client";

import { useMemo } from "react";
import Image from "next/image";
import { ArrowDown, ArrowRight, ArrowUp, Minus } from "lucide-react";

import {
  useAppRouter,
  useDistinctTeamColors,
  usePowerRankingsPreview,
} from "@gshl-hooks";
import { PowerRankingsHomeCardSkeleton } from "@gshl-skeletons";
import type { PowerRankingsHomeCardProps } from "@gshl-types";
import {
  buildStandingsNavigationHref,
  selectHomePowerRankingPreview,
} from "@gshl-utils";
import type {
  MovementProps,
  ScoreMovementProps,
  HomeTeamMarkProps,
} from "@gshl-lib/types/home-props";

function Movement({ entry }: MovementProps) {
  if (entry.rankChange === null) {
    return <span className="text-xs text-slate-400">New</span>;
  }
  if (entry.rankChange > 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600"
        aria-label={`Up ${entry.rankChange}`}
      >
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
        {entry.rankChange}
      </span>
    );
  }
  if (entry.rankChange < 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 text-xs font-semibold text-red-600"
        aria-label={`Down ${Math.abs(entry.rankChange)}`}
      >
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
        {Math.abs(entry.rankChange)}
      </span>
    );
  }
  return <Minus className="h-3 w-3 text-slate-300" aria-label="No movement" />;
}

function ScoreMovement({ entry }: ScoreMovementProps) {
  const change =
    entry.ratingChange == null ? null : Number(entry.ratingChange.toFixed(1));
  return (
    <span
      className={`w-10 text-right text-xs font-semibold ${change === null || change === 0 ? "text-slate-300" : change > 0 ? "text-emerald-600" : "text-red-600"}`}
      aria-label={
        change === null
          ? "Score change unavailable"
          : change === 0
            ? "No score change"
            : `Score ${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}`
      }
    >
      {change === null || change === 0
        ? "—"
        : `${change > 0 ? "+" : ""}${change.toFixed(1)}`}
    </span>
  );
}

function TeamMark({ entry }: HomeTeamMarkProps) {
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-100 bg-slate-50">
      {entry.team.logoUrl ? (
        <Image
          src={entry.team.logoUrl}
          alt=""
          width={24}
          height={24}
          className="h-6 w-6 object-contain"
        />
      ) : (
        <span className="text-[8px] font-semibold text-slate-400">
          {(entry.team.abbr ?? entry.team.name ?? "TM")
            .slice(0, 2)
            .toUpperCase()}
        </span>
      )}
    </div>
  );
}

export function PowerRankingsHomeCard({
  seasonId,
}: PowerRankingsHomeCardProps) {
  const { router } = useAppRouter();
  const { data, isLoading, error } = usePowerRankingsPreview(seasonId);
  const selectedSeason = data?.season ?? null;
  const entries = useMemo(() => data?.entries ?? [], [data?.entries]);
  const colorSources = useMemo(
    () =>
      entries.map((entry) => ({
        teamId: entry.team.id,
        logoUrl: entry.team.logoUrl,
        fallbackColor: entry.color,
      })),
    [entries],
  );
  const teamColors = useDistinctTeamColors(colorSources);

  if (isLoading) return <PowerRankingsHomeCardSkeleton />;

  const openFullRankings = () => {
    router.push(
      buildStandingsNavigationHref("", {
        view: "power",
        season: selectedSeason?.id ? String(selectedSeason.id) : null,
      }),
    );
  };

  const latestLabel = data?.latestWeek
    ? (data.latestWeek.label ?? `Week ${data.latestWeek.weekNum}`)
    : data?.isPreseason
      ? "Preseason"
      : selectedSeason?.isActive
        ? "Current"
        : "Final";
  const previewEntries = selectHomePowerRankingPreview(entries);

  return (
    <section
      aria-labelledby="power-rankings-home-heading"
      className="gshl-section"
    >
      <header className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-200">
        <h2 id="power-rankings-home-heading" className="gshl-section-title">
          Power rankings{" "}
          <span className="text-xs font-normal text-slate-500">
            {latestLabel}
          </span>
        </h2>
        <button
          type="button"
          onClick={openFullRankings}
          className="gshl-text-action"
        >
          Full rankings
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </header>

      {error ? (
        <p className="py-3 text-sm text-slate-500">
          Power rankings are unavailable right now.
        </p>
      ) : !entries.length ? (
        <p className="py-3 text-sm text-slate-500">
          No power rankings have been published for this season.
        </p>
      ) : (
        <ol
          aria-label={`Top ${previewEntries.length} power rankings`}
          className="mx-auto w-full max-w-sm divide-y divide-slate-100"
        >
          {previewEntries.map((entry) => (
            <li
              key={entry.team.id}
              className="grid min-w-0 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-1.5 py-2 sm:gap-2"
            >
              <div className="flex items-center justify-center gap-1 tabular-nums">
                <span className="text-sm font-semibold text-slate-950">
                  {entry.rank}
                </span>
                <Movement entry={entry} />
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-4 w-1 shrink-0 rounded-full"
                  style={{
                    backgroundColor: teamColors[entry.team.id] ?? entry.color,
                  }}
                  aria-hidden="true"
                />
                <TeamMark entry={entry} />
                <span className="min-w-0 truncate text-sm font-semibold text-slate-800">
                  {entry.team.name ?? entry.team.abbr ?? "Team"}
                </span>
              </div>
              <div className="flex items-baseline justify-end gap-1.5 whitespace-nowrap tabular-nums">
                <span
                  aria-label={
                    entry.rating === null
                      ? "Power Rating unavailable"
                      : `Rating ${entry.rating.toFixed(1)}`
                  }
                  className="text-right text-sm font-semibold tabular-nums text-slate-500"
                >
                  {entry.rating === null ? "—" : entry.rating.toFixed(1)}
                </span>
                <ScoreMovement entry={entry} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
