"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AWARD_CATALOG_BY_KEY } from "@gshl-lib/config/awards";
import { AwardsList } from "@gshl-utils/domain/constants";
import { statGroup } from "@gshl-utils/features/stat-sections";
import { draftFinish, draftYear } from "@gshl-utils/features/draft-comparison";
import { DraftComparison, DraftCareer } from "./DraftComparison";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useOwnerDraftReport } from "@gshl-hooks/features/useOwnerDraftReport";
import { DraftPickListSkeleton } from "@gshl-skeletons";
import type { TeamDraftPickHistoryProps } from "@gshl-types";
import { TableViewport } from "@gshl-ui";
import { compactGshlPerformanceRating } from "@gshl-utils/domain/gshl-performance-rating";
import { findCurrentSeason } from "@gshl-utils/domain/season";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { isCategoryImpactRating } from "@gshl-utils/features/stat-rating";

const formatRating = (value: number | null | undefined) =>
  formatPlayerProfileStat(value, 1);
const rosterStatus = (label: string, date: string | null) =>
  label === "Roster history incomplete"
    ? "-"
    : `${label}${date && label !== "Full season" ? ` · ${date}` : ""}`;

function CalderFinish({
  winner,
  rank,
}: {
  winner: boolean;
  rank: number | null;
}) {
  const [failed, setFailed] = useState(false);
  if (winner) {
    const trophy = AWARD_CATALOG_BY_KEY.get(AwardsList.CALDER)?.imageUrl;
    return (
      <span className="inline-flex flex-col items-center py-1 font-semibold">
        {trophy && !failed && (
          <Image
            src={trophy}
            alt="Calder Trophy winner"
            title="Calder Trophy winner"
            width={40}
            height={40}
            className="mx-auto h-10 w-10 object-contain"
            onError={() => setFailed(true)}
          />
        )}
        1st
      </span>
    );
  }
  if (rank === 2 || rank === 3) {
    const label = rank === 2 ? "Silver medal" : "Bronze medal";
    return (
      <span className="inline-flex flex-col items-center gap-0.5 py-1">
        <span
          role="img"
          aria-label={label}
          title={label}
          className="text-base leading-none"
        >
          {rank === 2 ? "🥈" : "🥉"}
        </span>
        {draftFinish(rank)}
      </span>
    );
  }
  return draftFinish(rank);
}

function RosterDays({
  days,
  percent,
}: {
  days: number | null;
  percent: number | null;
}) {
  return (
    <>
      {days == null ? "-" : `${days} ${days === 1 ? "day" : "days"}`}
      {percent != null && (
        <span className="ml-1 text-[10px] text-slate-500">
          ({Math.round(percent)}%)
        </span>
      )}
    </>
  );
}
const selectClassName =
  "h-9 min-w-0 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1";

export function TeamDraftPickHistory({
  view,
  currentTeam,
  teams,
  seasons,
}: TeamDraftPickHistoryProps) {
  const review = useRef<HTMLElement>(null);
  const currentSeasonId = findCurrentSeason(seasons)?.id;
  const report = useOwnerDraftReport(
    currentTeam.ownerId,
    currentSeasonId ?? currentTeam.seasonId,
    teams,
    view,
    seasons,
    currentSeasonId,
  );
  if (report.isLoading && (!report.data || view !== "draftSeasons"))
    return <DraftPickListSkeleton />;
  if (view === "draftOwners")
    return (
      <section className="mx-auto w-full max-w-5xl">
        <DraftComparison report={report} />
      </section>
    );
  const { data, season } = report;
  if (!data?.seasons.length || !season)
    return (
      <p className="py-8 text-sm text-muted-foreground">
        No draft history is available for this team.
      </p>
    );
  if (view !== "draftSeasons") {
    return (
      <section className="mx-auto w-full max-w-5xl space-y-6">
        <DraftCareer report={report} />
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <section
        ref={review}
        tabIndex={-1}
        aria-label="Season review"
        className="scroll-mt-36 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"
      >
        <div className="flex min-w-0 items-center justify-center gap-1">
          <button
            type="button"
            aria-label="Previous season"
            disabled={!report.older || report.isLoading}
            onClick={() => report.older && report.selectSeason(report.older.id)}
            className="rounded-md border p-2 hover:bg-slate-100 disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>
          <select
            aria-label="Draft season"
            className={selectClassName}
            value={report.pendingSeasonId ?? season.id}
            onChange={(event) => report.selectSeason(event.target.value)}
          >
            {report.reviewSeasons.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {draftYear(entry)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next season"
            disabled={!report.newer || report.isLoading}
            onClick={() => report.newer && report.selectSeason(report.newer.id)}
            className="rounded-md border p-2 hover:bg-slate-100 disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div
          role="status"
          className={report.isLoading ? "text-xs text-slate-500" : "sr-only"}
        >
          {report.isLoading
            ? "Loading selected draft..."
            : season.name + " draft"}
        </div>
        <TableViewport
          ariaLabel="Draft selections"
          className="w-full [&_table]:!min-w-full"
          viewportClassName="rounded-none border-0"
          scrollHint="Scroll for all draft stats"
        >
          <table className="whitespace-nowrap text-right text-xs tabular-nums">
            <caption className="sr-only">
              {season.name} draft selections. Ratings and category totals cover
              the regular season. Team usage shows days on the drafting team and
              the percentage of the regular season.
            </caption>
            <thead className="border-y border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="w-20 px-2 py-2 text-left">
                  Pick
                </th>
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-slate-50 px-2 py-2 text-left"
                >
                  Player
                </th>
                <th scope="col" className="w-12 px-2 py-2 text-center">
                  Pos
                </th>

                <th scope="col" className="px-2 py-2 text-left">
                  Roster status
                </th>
                <th scope="col" data-stat-group="rating" className="px-2 py-2">
                  Player rating
                </th>
                <th scope="col" data-stat-group="rating" className="px-2 py-2">
                  Pick rating
                </th>
                <th scope="col" data-stat-group="usage" className="px-2 py-2">
                  Team usage
                </th>
                {report.stats.columns.map((column) => (
                  <th
                    scope="col"
                    key={column.field}
                    data-stat-group={statGroup(column.field)}
                    className="px-2 py-2"
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.selections.map((pick) => {
                const values = pick.playerId
                  ? report.stats.byPlayer.get(pick.playerId)
                  : undefined;
                return (
                  <tr key={pick.id} className="group hover:bg-slate-50">
                    <td className="px-2 py-1.5 text-left text-slate-500">
                      R{pick.round} ·{" "}
                      <strong className="text-slate-800">
                        #{pick.pick ?? "—"}
                      </strong>
                    </td>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 bg-white px-2 py-1.5 text-left font-normal group-hover:bg-slate-50"
                    >
                      <PlayerProfileTrigger
                        playerId={pick.playerId}
                        name={pick.name}
                      />
                    </th>
                    <td className="px-2 py-1.5 text-center">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                        {pick.position}
                      </span>
                    </td>

                    <td className="px-2 py-1.5 text-left text-slate-600">
                      {rosterStatus(pick.outcome.label, pick.outcome.date)}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-2 py-1.5 font-semibold"
                    >
                      {formatRating(
                        isCategoryImpactRating(pick.ratingVersion)
                          ? compactGshlPerformanceRating(
                              pick.overallRating,
                              pick.ratingVersion,
                              "playerTotalStatLines",
                            )
                          : pick.overallRating,
                      )}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-2 py-1.5 font-semibold"
                    >
                      {formatRating(pick.pickRating)}
                    </td>
                    <td data-stat-group="usage" className="px-2 py-1.5">
                      <RosterDays
                        days={pick.days}
                        percent={pick.teamDaysPercent}
                      />
                    </td>
                    {report.stats.columns.map((column, index) => (
                      <td
                        key={column.field}
                        data-stat-group={statGroup(column.field)}
                        className="px-2 py-1.5"
                      >
                        {report.statsLoading ? "…" : (values?.[index] ?? "—")}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableViewport>
        {report.selections.some((pick) => pick.pickRating != null) && (
          <p className="text-xs leading-5 text-slate-600">
            Pick ratings weigh value above the draft slot (50%), production for
            the drafting team (30%) and total regular-season production (20%).
            Their average is the team&apos;s Calder rating.
          </p>
        )}
        {report.statsLoading && (
          <p role="status" className="text-xs text-slate-500">
            Loading season stats…
          </p>
        )}
        {!report.selections.length && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No players selected in this draft.
          </p>
        )}
      </section>
      <section
        aria-labelledby="draft-results-heading"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <header className="flex items-baseline justify-between gap-2 px-3 py-3 sm:px-4">
          <h2 id="draft-results-heading" className="text-base font-semibold">
            Past draft results
          </h2>
          <span className="text-xs text-slate-500">
            {report.results.length}{" "}
            {report.results.length === 1 ? "draft" : "drafts"}
          </span>
        </header>
        <table className="w-full text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            Select a season to review its picks. Ratings and Calder finishes are
            provisional for seasons in progress. Bars span the all-time league
            low to high.
          </caption>
          <thead className="border-y bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="py-2 pl-3 text-left">
                Draft year
              </th>
              <th scope="col" className="w-16 text-center">
                Finish
              </th>
              <th scope="col" className="w-2/5 px-2">
                Calder rating
              </th>
              <th scope="col" className="pl-1 pr-3">
                Picks
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!report.results.length && (
              <tr>
                <td colSpan={4} className="py-5 text-center text-slate-500">
                  No past drafts to show yet.
                </td>
              </tr>
            )}
            {report.results.map((entry) => {
              const active = entry.id === season.id;
              return (
                <tr
                  key={entry.id}
                  className={`cursor-pointer ${active ? "bg-teal-50 font-semibold text-teal-950" : "hover:bg-slate-50"}`}
                  onClick={() => {
                    report.selectSeason(entry.id);
                    review.current?.focus({ preventScroll: true });
                    review.current?.scrollIntoView({ block: "start" });
                  }}
                >
                  <th scope="row" className="text-left">
                    <button
                      type="button"
                      aria-pressed={active}
                      className={`min-h-11 w-full border-l-4 py-1 pl-2 text-left underline underline-offset-2 ${active ? "border-teal-600" : "border-transparent"}`}
                    >
                      {entry.name}
                      {!entry.complete && (
                        <span className="block text-[10px] font-normal text-slate-500">
                          In progress
                        </span>
                      )}
                    </button>
                  </th>
                  <td className="text-center">
                    <CalderFinish
                      winner={entry.winner}
                      rank={entry.calderRank}
                    />
                  </td>
                  <td className="px-2">
                    <div className="flex items-center justify-end gap-1.5 sm:gap-3">
                      {entry.barWidth !== null && (
                        <span
                          aria-hidden
                          className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"
                          title={
                            report.scale
                              ? "All-time league range: " +
                                formatRating(report.scale.min) +
                                " to " +
                                formatRating(report.scale.max)
                              : undefined
                          }
                        >
                          <span
                            className="block h-full rounded-full bg-sky-600"
                            style={{ width: entry.barWidth + "%" }}
                          />
                        </span>
                      )}
                      <span className="w-11 shrink-0">
                        {formatRating(entry.calderRating)}
                      </span>
                    </div>
                  </td>
                  <td className="pl-1 pr-3">
                    <div className="flex items-center justify-end gap-2">
                      <span
                        aria-hidden
                        className="hidden h-1.5 w-16 rounded-full bg-slate-200 sm:block"
                      >
                        <span
                          className="block h-full rounded-full bg-teal-600"
                          style={{
                            width:
                              (100 * entry.pickCount) / report.maxPicks + "%",
                          }}
                        />
                      </span>
                      <span className="w-5">{entry.pickCount}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </section>
  );
}
