"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AWARD_CATALOG_BY_KEY } from "@gshl-lib/config/awards";
import { AwardsList } from "@gshl-utils/domain/constants";
import { statGroup } from "@gshl-utils/features/stat-sections";
import { formatCompactMoney } from "@gshl-utils/core/format";
import { draftHighlights } from "@gshl-utils/features/draft-history";
import {
  DRAFT_MIN_PROGRESS,
  draftOutcomeScore,
} from "@gshl-utils/domain/draft-merit";
import { draftFinish, draftYear } from "@gshl-utils/features/draft-comparison";
import { DraftComparison, DraftCareer } from "./DraftComparison";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useOwnerDraftReport } from "@gshl-hooks/features/useOwnerDraftReport";
import { DraftPickListSkeleton } from "@gshl-skeletons";
import type { TeamDraftPickHistoryProps } from "@gshl-types";
import { TableViewport } from "@gshl-ui";
import { findCurrentSeason } from "@gshl-utils/domain/season";
import type {
  CalderFinishProps,
  RosterDaysProps,
} from "@gshl-lib/types/team-props";
import {
  formatDraftPoints,
  formatRosterStatus,
} from "@gshl-utils/features/draft-history";

function CalderFinish({ winner, rank }: CalderFinishProps) {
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

function RosterDays({ days, percent }: RosterDaysProps) {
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
  if (view === "draft") {
    return (
      <section className="mx-auto w-full max-w-5xl space-y-6">
        <DraftCareer report={report} />
      </section>
    );
  }

  const { data, season } = report;
  const calder = data?.calderBreakdown;
  const summary = data?.classReview;
  const progress = summary?.progress ?? 1;
  const provisional = progress < 1;
  const pending = progress < DRAFT_MIN_PROGRESS;
  const highlights = draftHighlights(report.selections);
  if (!data?.seasons.length || !season)
    return (
      <p className="py-8 text-sm text-muted-foreground">
        No draft history is available for this team.
      </p>
    );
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
        {(summary != null || highlights.keepers > 0) && (
          <section className="mx-3 mb-3 rounded-lg bg-slate-50 p-3 text-xs">
            <h3 className="font-semibold">Draft class review</h3>
            {provisional && (
              <p className="mt-1 text-slate-600">
                {pending
                  ? `Pick and Calder ratings start once the league has recorded ${DRAFT_MIN_PROGRESS * 100}% of the regular season and drafted players have contributed. GM draft credit is neutral until then.`
                  : `Provisional ratings use ${Math.floor(progress * 100)}% of the regular season. Slot and forecast comparisons reflect play to date. Ratings move away from 50 as results accumulate.`}{" "}
                Steal and bust labels appear after the regular season.
              </p>
            )}
            <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {summary && (
                <>
                  <div>
                    <dt>Capital rating</dt>
                    <dd className="font-semibold">
                      {formatDraftPoints(summary.capitalRating)} / 100
                    </dd>
                    <dd>
                      {formatDraftPoints(summary.capital)} full-season expected
                      impact
                    </dd>
                  </div>
                  <div>
                    <dt>Draft-day grade</dt>
                    <dd className="font-semibold">
                      {summary.day == null
                        ? "Unavailable"
                        : formatDraftPoints(summary.day)}
                    </dd>
                  </div>
                  {!provisional && (
                    <>
                      <div>
                        <dt>Best steal</dt>
                        <dd className="font-semibold">
                          {highlights.steal
                            ? highlights.steal.name +
                              " (" +
                              formatDraftPoints(highlights.steal.steal) +
                              ")"
                            : "None"}
                        </dd>
                      </div>
                      <div>
                        <dt>Biggest bust</dt>
                        <dd className="font-semibold">
                          {highlights.bust
                            ? highlights.bust.name +
                              " (" +
                              formatDraftPoints(highlights.bust.bust) +
                              ")"
                            : "None"}
                        </dd>
                      </div>
                    </>
                  )}
                </>
              )}
            </dl>
            {highlights.keepers > 0 && (
              <p className="mt-2">
                Keeper yield across {highlights.keepers} signings by this owner
                in the following season amounted to {highlights.years} contract
                years and {formatCompactMoney(highlights.committed)} committed.
              </p>
            )}
          </section>
        )}
        {calder && (
          <div className="px-3 pb-3 text-xs">
            <h3 className="font-semibold">Calder rating breakdown</h3>
            <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["Capital efficiency", calder.efficiency],
                  ["Production", calder.production],
                  ["Draft decisions", calder.decisions],
                  ["Depth", calder.depth],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-semibold tabular-nums">
                    {value == null ? "Unavailable" : formatDraftPoints(value)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-slate-600">
              {calder.decisions == null
                ? "No frozen board. Efficiency counts for 50%, production 37.5% and depth 12.5%."
                : "Efficiency counts for 40%, production 30%, draft decisions 20% and depth 10%."}
            </p>
          </div>
        )}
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
                  Production
                </th>
                <th scope="col" data-stat-group="rating" className="px-2 py-2">
                  Surplus
                </th>
                <th scope="col" data-stat-group="rating" className="px-2 py-2">
                  Pick Grade
                </th>
                {summary &&
                  !pending &&
                  [
                    "Redraft",
                    "Above slot",
                    ...(provisional ? [] : ["Steal / bust"]),
                    "vs. forecast",
                  ].map((label) => (
                    <th scope="col" key={label} className="px-2 py-2">
                      {label}
                    </th>
                  ))}
                {highlights.keepers > 0 && (
                  <th scope="col" className="px-2 py-2">
                    Keeper deal
                  </th>
                )}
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
                const insight = pick.insight;
                const outcome =
                  insight && !provisional
                    ? draftOutcomeScore(
                        insight.aboveSlot,
                        insight.surplusPercentile,
                      )
                    : null;
                const values = pick.playerId
                  ? report.stats.byPlayer.get(pick.playerId)
                  : undefined;
                return (
                  <tr key={pick.id} className="group hover:bg-slate-50">
                    <td className="px-2 py-1.5 text-left text-slate-500">
                      {pick.signing ? (
                        "Signing"
                      ) : (
                        <strong>
                          R{pick.round} #{pick.pick ?? "-"}{" "}
                        </strong>
                      )}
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
                      {formatRosterStatus(
                        pick.outcome.label,
                        pick.outcome.date,
                      )}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-2 py-1.5 font-semibold"
                    >
                      {formatDraftPoints(pick.performanceRating)}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-2 py-1.5 font-semibold"
                    >
                      {formatDraftPoints(pick.surplusValue)}
                    </td>
                    <td
                      data-stat-group="rating"
                      className="px-2 py-1.5 font-semibold"
                    >
                      {formatDraftPoints(
                        pick.individualRating ?? pick.pickRating,
                      )}
                      {pick.draftDayRating != null && (
                        <div className="text-xs font-normal text-slate-500">
                          Draft day {formatDraftPoints(pick.draftDayRating)}
                        </div>
                      )}
                      {!calder && pick.individualRating != null && (
                        <div className="text-xs font-normal text-slate-500">
                          Calder {formatDraftPoints(pick.pickRating)}
                        </div>
                      )}
                    </td>
                    {summary && !pending && (
                      <>
                        <td className="px-2">
                          {insight ? (
                            <>
                              #{insight.redraftRank}
                              <div className="text-xs text-slate-500">
                                Open pick #{insight.openSlot}
                              </div>
                            </>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="px-2">
                          {formatDraftPoints(insight?.aboveSlot)}
                          {insight && (
                            <div className="text-xs text-slate-500">
                              Expected {formatDraftPoints(insight.expected)}
                            </div>
                          )}
                        </td>
                        {!provisional && (
                          <td className="px-2">
                            {outcome?.steal ? (
                              <span className="text-teal-800">
                                Steal {formatDraftPoints(outcome.steal)}
                              </span>
                            ) : outcome?.bust ? (
                              <span className="text-rose-800">
                                Bust {formatDraftPoints(outcome.bust)}
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                        )}
                        <td className="px-2">
                          {formatDraftPoints(insight?.forecastDelta)}
                        </td>
                      </>
                    )}
                    {highlights.keepers > 0 && (
                      <td className="px-2">
                        {pick.keeper
                          ? pick.keeper.years +
                            " yr at " +
                            formatCompactMoney(pick.keeper.annualSalary)
                          : "-"}
                      </td>
                    )}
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
                        {values?.[index] ?? "—"}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableViewport>
        {summary && !provisional && (
          <p className="text-xs leading-5 text-slate-600">
            Redraft ranks open selections by regular-season impact. Steal and
            bust scores measure how far above or below the median slot surplus a
            pick finished on a 0 to 100 scale. Forecast differences require a
            frozen projection.
          </p>
        )}
        {report.selections.some((pick) => pick.pickRating != null) && (
          <p className="text-xs leading-5 text-slate-600">
            {report.selections.some((p) => p.individualRating != null)
              ? "Pick ratings weigh draft-day value (20%), production above historical slot expectations (40%), total production (25%) and retained production (15%). Without a frozen draft-day grade, the other weights scale proportionally. "
              : "This draft shows the original Calder pick ratings. "}
            {!calder &&
              "Calder averages the original pick scores using slot surplus (50%), retained production (30%) and total production (20%)."}
          </p>
        )}
        {data.signings?.length && data.signingSummary ? (
          <details className="rounded-lg border border-slate-200 p-3 text-xs">
            <summary className="cursor-pointer font-semibold">
              Signing value &middot; {data.signingSummary.graded} of{" "}
              {data.signingSummary.total} graded
              {data.signingSummary.score != null && (
                <>
                  {" "}
                  &middot; {data.signingSummary.score > 0 ? "+" : ""}
                  {formatDraftPoints(data.signingSummary.score)} points on
                  average
                </>
              )}
            </summary>
            <p className="my-2 text-slate-600">
              Surplus is the regular-season grade minus the historical
              expectation at the opening salary. Signings do not count toward
              Calder.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-right tabular-nums">
                <caption className="sr-only">
                  Performance relative to opening contract salary
                </caption>
                <thead>
                  <tr>
                    {["Signing", "Salary", "Expected", "Grade", "Surplus"].map(
                      (label) => (
                        <th
                          scope="col"
                          className="px-2 py-1 first:text-left"
                          key={label}
                        >
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.signings.map((row) => (
                    <tr
                      key={row.playerId}
                      className="border-t border-slate-100"
                    >
                      <th
                        scope="row"
                        className="px-2 py-2 text-left font-normal"
                      >
                        <PlayerProfileTrigger
                          playerId={row.playerId}
                          name={row.name}
                        />
                      </th>
                      <td className="px-2">
                        {row.salary == null
                          ? "-"
                          : formatCompactMoney(row.salary)}
                      </td>
                      <td className="px-2">
                        {formatDraftPoints(row.expectedRating)}
                      </td>
                      <td className="px-2">{formatDraftPoints(row.rating)}</td>
                      <td className="px-2 font-semibold">
                        {row.value != null && row.value > 0 ? "+" : ""}
                        {formatDraftPoints(row.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ) : null}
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
                      {entry.capitalRating != null && (
                        <span className="block text-[10px] font-normal text-slate-500">
                          Capital {formatDraftPoints(entry.capitalRating)}
                        </span>
                      )}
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
                                formatDraftPoints(report.scale.min) +
                                " to " +
                                formatDraftPoints(report.scale.max)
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
                        {formatDraftPoints(entry.calderRating)}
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
