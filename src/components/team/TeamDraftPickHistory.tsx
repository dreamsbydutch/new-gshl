"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DraftComparison, DraftCareer } from "./DraftComparison";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import type { TeamDraftPickHistoryProps } from "@gshl-types";
import { useOwnerDraftReport } from "../../hooks/features/useOwnerDraftReport";
import { DraftPickListSkeleton } from "@gshl-skeletons";
import { TableViewport } from "@gshl-ui";
import { findCurrentSeason } from "@gshl-utils/domain/season";
import { formatMoney } from "../../lib/utils/core/format";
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
  "h-9 rounded-md border border-slate-300 bg-white px-2.5 pr-7 text-xs font-semibold text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1";

export function TeamDraftPickHistory({
  view,
  currentTeam,
  teams,
  seasons,
}: TeamDraftPickHistoryProps) {
  const [expanded, setExpanded] = useState(false);
  const currentSeasonId =
    findCurrentSeason(seasons)?.id ?? currentTeam.seasonId;
  const report = useOwnerDraftReport(
    currentTeam.ownerId,
    currentSeasonId,
    teams,
    view === "draft",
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
        <DraftMethodology />
      </section>
    );
  }
  const contributionRatings = data.picks.some((pick) =>
    isCategoryImpactRating(pick.ratingVersion),
  );

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <section
        aria-label="Season review"
        className="space-y-3 rounded-xl border border-slate-200 p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Season review</h2>
          <div className="flex items-center gap-1">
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
              {data.seasons.map((entry) => (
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
        </div>
        <p role="status" className="text-xs text-slate-600">
          {report.isLoading ? (
            "Loading selected draft…"
          ) : (
            <>
              {season.name} · {report.selections.length} picks
              {season.winner
                ? " · Calder winner"
                : season.calderRank
                  ? " · Calder #" + season.calderRank
                  : ""}
              {!season.complete && " · Provisional"}
              {report.graded.length > 0 && (
                <>
                  {" "}
                  · {report.hits.length}/{report.graded.length} above slot ·{" "}
                  {signed(report.averageSurplus)} avg.
                </>
              )}
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            className={selectClassName + " min-w-0 flex-1 sm:max-w-xs"}
            aria-label="Find a player, overall pick or round"
            placeholder="Player, #21 or R2"
            value={report.search}
            onChange={(event) => report.setSearch(event.target.value)}
          />
          {report.graded.length > 0 && (
            <label>
              <span className="sr-only">Filter draft picks</span>
              <select
                className={selectClassName}
                value={report.filter}
                onChange={(event) => report.setFilter(event.target.value)}
              >
                <option value="all">All picks</option>
                {report.graded.length > 0 && (
                  <option value="hits">Above slot</option>
                )}
                {report.graded.length > 0 && (
                  <option value="misses">Below slot</option>
                )}
              </select>
            </label>
          )}
          <button
            type="button"
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
            className="rounded-md border px-3 py-2 text-xs font-semibold hover:bg-slate-50"
          >
            {expanded ? "Compact view" : "Full stats"}
          </button>
        </div>
        {!expanded ? (
          <ul
            aria-label="Draft selections"
            className="grid gap-x-5 text-xs sm:grid-cols-2"
          >
            {report.visiblePicks.map((pick) => (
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
                <span className="ml-auto text-slate-500">{pick.position}</span>
              </li>
            ))}
          </ul>
        ) : (
          <>
            {contributionRatings && (
              <p className="text-xs text-slate-500">
                Ratings use the 0–100 performance scale. Slot and salary grades
                are unavailable on this scale.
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
                  {report.visiblePicks.map((pick, index) => {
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
        {!report.visiblePicks.length && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {report.selections.length
              ? "No picks match this view."
              : "No players selected in this draft."}
          </p>
        )}
      </section>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          All season results
        </summary>
        <table className="w-full text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            Team performance and Calder draft results by season
          </caption>
          <thead className="border-y bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="px-2 py-2 text-left">
                Season
              </th>
              <th data-stat-group="rating" scope="col" className="px-2">
                Team rating
              </th>
              <th scope="col" className="px-2">
                Calder rating
              </th>
              <th scope="col" className="px-2">
                Calder rank
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.seasons.map((entry) => (
              <tr
                key={entry.id}
                className={entry.id === season.id ? "bg-slate-100" : ""}
              >
                <th scope="row" className="px-2 py-1 text-left">
                  <button
                    className="min-h-8 underline underline-offset-2"
                    aria-pressed={entry.id === season.id}
                    onClick={() => report.selectSeason(entry.id)}
                  >
                    {entry.name}
                  </button>
                </th>
                <td data-stat-group="rating" className="px-2">
                  {number(entry.teamRating)}
                </td>
                <td className="px-2">{number(entry.calderRating)}</td>
                <td className="px-2">
                  {entry.winner
                    ? "Winner"
                    : entry.calderRank
                      ? `#${entry.calderRank}`
                      : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          {season.name} signings · {report.signings.length}
        </summary>
        <p className="mb-2 text-[11px] text-slate-500">
          Salary value is for display only and does not affect Calder.
        </p>
        {data.signingSummary && (
          <dl className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            <div className="flex gap-2">
              <dt className="text-slate-500">Avg. above expected</dt>
              <dd className="font-semibold tabular-nums">
                {signed(data.signingSummary.score)}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500">Signing rank</dt>
              <dd className="font-semibold tabular-nums">
                {data.signingSummary.rank === null
                  ? "Not rated"
                  : `#${data.signingSummary.rank} / ${data.signingSummary.rankedTeams}`}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500">Graded</dt>
              <dd className="tabular-nums">
                {data.signingSummary.graded} / {data.signingSummary.total}
              </dd>
            </div>
          </dl>
        )}
        {report.signings.length ? (
          <TableViewport
            ariaLabel="Signing results"
            viewportClassName="rounded-none border-0"
            scrollHint="Scroll for complete signing results"
          >
            <table className="w-full whitespace-nowrap text-right text-xs">
              <caption className="sr-only">
                Signed players for {season?.name}, excluded from draft grading.
              </caption>
              <thead className="[&_th]:align-bottom">
                <tr className="bg-gray-800 text-gray-200">
                  <th
                    scope="col"
                    className="sticky left-0 z-30 bg-gray-800 px-2 py-1 text-left font-normal"
                  >
                    Player
                  </th>
                  <th
                    data-stat-group="usage"
                    scope="col"
                    className="px-2 py-1 font-normal"
                  >
                    Salary
                  </th>
                  <th scope="col" className="px-2 py-1 font-normal">
                    Expected
                  </th>
                  <th
                    data-stat-group="rating"
                    scope="col"
                    className="px-2 py-1 font-normal"
                  >
                    {contributionRatings ? "Rating / 100" : "Overall"}
                  </th>
                  <th scope="col" className="px-2 py-1 font-normal">
                    Above
                    <br />
                    expected
                  </th>
                  <th scope="col" className="px-2 py-1 text-left font-normal">
                    Roster status
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.signings.map((pick, index) => (
                  <tr
                    key={pick.id}
                    className={index % 2 === 0 ? "bg-white" : "bg-gray-100"}
                  >
                    <th
                      scope="row"
                      className={`sticky left-0 z-20 px-2 py-1 text-left font-normal ${index % 2 === 0 ? "bg-white" : "bg-gray-100"}`}
                    >
                      <span className="block">
                        {pick.name}{" "}
                        <span className="text-slate-500">
                          / {pick.position}
                        </span>
                      </span>
                    </th>
                    <td
                      data-stat-group="usage"
                      className="px-2 py-1 tabular-nums"
                    >
                      {formatMoney(pick.salary)}
                    </td>
                    <td className="px-2 py-1 tabular-nums">
                      {number(pick.salaryExpectedRating)}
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
                      className={`px-2 py-1 tabular-nums ${(pick.signingValue ?? 0) > 0 ? "text-emerald-700" : (pick.signingValue ?? 0) < 0 ? "text-rose-700" : "text-slate-500"}`}
                    >
                      {signed(pick.signingValue)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-500">
                      {rosterStatus(pick.outcome.label, pick.outcome.date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableViewport>
        ) : (
          <p className="py-2 text-xs text-slate-500">
            No signings recorded for this season.
          </p>
        )}
      </details>

      <DraftMethodology />
    </section>
  );
}

function DraftMethodology() {
  return (
    <details className="border-t border-slate-200 pt-3 text-xs text-slate-500">
      <summary className="cursor-pointer font-medium text-slate-700">
        How draft results are measured
      </summary>
      <div className="mt-2 space-y-2 leading-relaxed">
        <p>
          Calder is the official best-draft measure. It combines value above
          slot expectation, NHL performance, overall GSHL performance, and
          production for the drafting team. Winners reflect recorded awards.
        </p>
        <p>
          Over slot is a separate retrospective benchmark: overall
          regular-season rating minus the expectation for the pick. The
          expectation comes from 1,590 rated selections across eight historical
          drafts, adjusted for draft length: about 87 at the first slot,
          declining to about 42 at the last. Calder uses the same over-slot
          measure as one component of its team score.
        </p>
        <p>
          Team usage shows days on this team as a percentage of scheduled
          regular-season days. League usage shows days across all teams as a
          percentage of the full season, including playoffs.
        </p>
        <p>
          A drop is the first absent day after consecutive roster days from
          season opening, even if the player later returns. Dated contract
          endings identify buyouts and trades. Roster status covers the regular
          season and playoffs. Buyouts show the recorded transaction date only
          when they occur between season opening and playoff end. Later buyouts
          do not change full-season status. Ratings cover the regular season.
          Incomplete daily history displays a dash rather than assuming a drop.
        </p>
        <p>
          Signings are excluded from Calder and draft-slot grading. Their
          separate salary expectation uses 258 historical signing results: 34.48
          + 17.76 × the square root of salary in millions. Salary is the
          contract price at season opening. Above expected is the overall
          regular-season rating minus that expectation. The team signing score
          averages its graded players, and ranks teams in the selected season;
          equal scores at one decimal share a rank. Results remain provisional
          while the season is in progress.
        </p>
        <p>
          Salary expectations cover the observed $1M–$12.5M range. Missing or
          ambiguous salaries and missing ratings are ungraded and excluded from
          the team average; coverage is shown beside the rank. Missing ratings
          or roster records display a dash, never an assumed zero. Historical
          position groups are used when available. Owner history follows the
          franchise-to-owner links stored by the league.
        </p>
      </div>
    </details>
  );
}
