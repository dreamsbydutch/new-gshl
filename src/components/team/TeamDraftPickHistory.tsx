"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AWARD_CATALOG_BY_KEY } from "@gshl-lib/config/awards";
import { AwardsList } from "@gshl-utils/domain/constants";
import { draftFinish } from "@gshl-utils/features/draft-comparison";
import { DraftComparison, DraftCareer } from "./DraftComparison";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type { TeamDraftPickHistoryProps } from "@gshl-types";
import { useOwnerDraftReport } from "../../hooks/features/useOwnerDraftReport";
import { DraftPickListSkeleton } from "@gshl-skeletons";
import { TableViewport } from "@gshl-ui";
import { findCurrentSeason } from "@gshl-utils/domain/season";
import { isCategoryImpactRating } from "../../lib/utils/features/stat-rating";
import { compactGshlPerformanceRating } from "../../lib/utils/domain/gshl-performance-rating";

const number = (value: number | null | undefined) =>
  value == null ? "-" : value.toFixed(1);
const signed = (value: number | null) =>
  value === null ? "-" : `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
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

function ColumnLabel({ label }: { label: string }) {
  return label === "Team usage" || label === "League usage" ? (
    <>
      {label.split(" ")[0]}
      <br />
      usage
    </>
  ) : (
    label
  );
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
      {days ?? "-"}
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
  const [expanded, setExpanded] = useState(false);
  const currentSeasonId = findCurrentSeason(seasons)?.id;
  const report = useOwnerDraftReport(
    currentTeam.ownerId,
    currentSeasonId ?? currentTeam.seasonId,
    teams,
    view,
    seasons,
    currentSeasonId,
  );
  if (report.isLoading && !report.data) return <DraftPickListSkeleton />;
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
        {view === "draft" ? (
          <DraftCareer report={report} />
        ) : (
          <DraftComparison report={report} />
        )}
      </section>
    );
  }
  const contributionRatings = report.selections.some((pick) =>
    isCategoryImpactRating(pick.ratingVersion),
  );

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <section
        ref={review}
        tabIndex={-1}
        aria-label="Season review"
        className="scroll-mt-36 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              aria-label="Previous season"
              disabled={!report.older || report.isLoading}
              onClick={() =>
                report.older && report.selectSeason(report.older.id)
              }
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
                  {entry.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next season"
              disabled={!report.newer || report.isLoading}
              onClick={() =>
                report.newer && report.selectSeason(report.newer.id)
              }
              className="rounded-md border p-2 hover:bg-slate-100 disabled:opacity-30"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            type="button"
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
            className="h-9 shrink-0 rounded-md border px-2 text-xs font-semibold hover:bg-slate-50 sm:px-3"
          >
            {expanded ? "Compact view" : "Full stats"}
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
        {!expanded ? (
          <ul
            aria-label="Draft selections"
            className="grid gap-x-5 text-xs sm:grid-cols-2"
          >
            {report.selections.map((pick) => (
              <li
                key={pick.id}
                className="flex min-w-0 items-center gap-2 border-t border-slate-100 py-1.5"
              >
                <span className="w-20 shrink-0 tabular-nums text-slate-500">
                  R{pick.round} ·{" "}
                  <strong className="text-slate-800">
                    #{pick.pick ?? "—"}
                  </strong>
                </span>
                <PlayerProfileTrigger
                  playerId={pick.playerId}
                  name={pick.name}
                />
                <span className="ml-auto rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                  {pick.position}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <>
            {contributionRatings && (
              <p className="text-xs text-slate-500">
                Slot grades are unavailable on the 0–100 performance scale.
              </p>
            )}
            <TableViewport
              ariaLabel="Draft pick results"
              viewportClassName="rounded-none border-0"
              scrollHint="Scroll for complete draft results"
            >
              <table className="w-full whitespace-nowrap text-right text-xs">
                <caption className="sr-only">
                  Draft outcomes for {season?.name}; ratings cover the regular
                  season. Team usage covers regular-season roster days. League
                  usage and roster status include the playoffs.
                </caption>
                <thead className="[&_th]:align-bottom">
                  <tr className="bg-gray-800 text-gray-200">
                    <th
                      scope="col"
                      className="sticky left-0 z-30 bg-gray-800 px-2 py-1 text-left font-normal"
                    >
                      Player / pick
                    </th>
                    {(
                      [
                        ["Slot value"],
                        [
                          contributionRatings ? "Rating / 100" : "Overall",
                          "rating",
                        ],
                        ["Team usage", "usage"],
                        ["League usage", "usage"],
                        ["Over slot"],
                      ] as const
                    ).map(([label, group]) => (
                      <th
                        data-stat-group={group}
                        key={label}
                        scope="col"
                        className="px-2 py-1 font-normal"
                      >
                        <ColumnLabel label={label} />
                      </th>
                    ))}
                    <th scope="col" className="px-2 py-1 text-left font-normal">
                      Roster status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.selections.map((pick, index) => {
                    const rowBg = index % 2 === 0 ? "bg-white" : "bg-gray-100";
                    return (
                      <tr key={pick.id} className={rowBg}>
                        <th
                          scope="row"
                          className={`sticky left-0 z-20 px-2 py-1 text-left font-normal ${rowBg}`}
                        >
                          <PlayerProfileTrigger
                            playerId={pick.playerId}
                            name={pick.name}
                          />
                          <span className="text-[11px] text-slate-500">
                            {`R${pick.round} / #${pick.pick ?? "-"}`} /{" "}
                            {pick.position}
                          </span>
                        </th>
                        <td className="px-2 py-1 tabular-nums">
                          {number(pick.expectedRating)}
                        </td>
                        <td
                          data-stat-group="rating"
                          className="px-2 py-1 tabular-nums"
                        >
                          {number(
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
                          data-stat-group="usage"
                          className="px-2 py-1 tabular-nums"
                        >
                          <RosterDays
                            days={pick.days}
                            percent={pick.teamDaysPercent}
                          />
                        </td>
                        <td
                          data-stat-group="usage"
                          className="px-2 py-1 tabular-nums"
                        >
                          <RosterDays
                            days={pick.usageDays}
                            percent={pick.usagePercent}
                          />
                        </td>
                        <td
                          className={`px-2 py-1 tabular-nums ${(pick.surplus ?? 0) > 0 ? "text-emerald-700" : (pick.surplus ?? 0) < 0 ? "text-rose-700" : "text-slate-500"}`}
                        >
                          {signed(pick.surplus)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-500">
                          {rosterStatus(pick.outcome.label, pick.outcome.date)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableViewport>
          </>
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
            All season results
          </h2>
          <span className="text-xs text-slate-500">
            {report.results.length}{" "}
            {report.results.length === 1 ? "draft" : "drafts"}
          </span>
        </header>
        <table className="w-full text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            Select a season to review its picks. Ratings and Calder finishes are
            provisional for seasons in progress.
          </caption>
          <thead className="border-y bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="py-2 pl-3 text-left">
                Season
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
                  className={
                    active
                      ? "bg-teal-50 font-semibold text-teal-950"
                      : "hover:bg-slate-50"
                  }
                >
                  <th scope="row" className="text-left">
                    <button
                      type="button"
                      aria-pressed={active}
                      className={`min-h-11 w-full border-l-4 py-1 pl-2 text-left underline underline-offset-2 ${active ? "border-teal-600" : "border-transparent"}`}
                      onClick={() => {
                        report.selectSeason(entry.id);
                        review.current?.focus({ preventScroll: true });
                        review.current?.scrollIntoView({ block: "start" });
                      }}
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
                      {entry.bar && (
                        <span
                          aria-hidden
                          className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-200"
                        >
                          <span
                            className={`absolute inset-y-0 rounded-full ${(entry.calderRating ?? 0) < 0 ? "bg-rose-500" : "bg-sky-600"}`}
                            style={{
                              left: entry.bar.left + "%",
                              width: entry.bar.width + "%",
                            }}
                          />
                          {entry.bar.zero > 0 && entry.bar.zero < 100 && (
                            <span
                              className="absolute inset-y-0 w-px bg-slate-600"
                              style={{ left: entry.bar.zero + "%" }}
                            />
                          )}
                        </span>
                      )}
                      <span className="w-11 shrink-0">
                        {number(entry.calderRating)}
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
