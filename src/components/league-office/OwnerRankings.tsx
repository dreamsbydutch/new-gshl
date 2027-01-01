"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Minus,
  Users,
  X,
  ChevronRight,
} from "lucide-react";

import { useOwnerRankingsData } from "@gshl-hooks";
import { OwnerRankingsSkeleton } from "@gshl-skeletons";
import { AWARD_CATALOG_BY_KEY } from "@gshl-lib/config/awards";
import type {
  AwardsList as AwardsListType,
  OwnerRankingBrowserEntry,
  OwnerRankingRecord,
} from "@gshl-types";
import {
  AwardsList,
  cn,
  ownerLadderGames,
  ownerRatingBreakdown,
  OWNER_LADDER_PROVISIONAL_GAMES,
} from "@gshl-utils";

const formatRating = (value: number) =>
  Math.round(value).toLocaleString("en-CA");
const formatPercentage = (value: number) => `${(value * 100).toFixed(1)}%`;
const recordLabel = (record: OwnerRankingRecord) =>
  `${record.wins}-${record.losses}${record.ties ? `-${record.ties}` : ""}`;

function OwnerMark({ entry }: { entry: OwnerRankingBrowserEntry }) {
  if (entry.primaryTeam?.logoUrl) {
    return (
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white p-0.5 sm:h-8 sm:w-8 sm:p-1">
        <Image
          src={entry.primaryTeam.logoUrl}
          alt=""
          width={20}
          height={20}
          className="max-h-5 max-w-5 object-contain sm:max-h-6 sm:max-w-6"
        />
      </div>
    );
  }

  return (
    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 font-oswald text-[10px] text-slate-500 sm:h-8 sm:w-8 sm:text-xs">
      {entry.displayName.slice(0, 2).toUpperCase()}
    </div>
  );
}

function Movement({ entry }: { entry: OwnerRankingBrowserEntry }) {
  const direction = entry.rankChange > 0 ? "Up" : "Down";
  const label = entry.rankChange
    ? `${direction} ${Math.abs(entry.rankChange)} since season start`
    : "No change since season start";
  if (entry.rankChange > 0) {
    return (
      <span
        title={label}
        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600"
      >
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
        <span className="sr-only">{label}</span>
        <span aria-hidden="true">{entry.rankChange}</span>
      </span>
    );
  }
  if (entry.rankChange < 0) {
    return (
      <span
        title={label}
        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-600"
      >
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
        <span className="sr-only">{label}</span>
        <span aria-hidden="true">{Math.abs(entry.rankChange)}</span>
      </span>
    );
  }
  return <Minus className="h-3 w-3 text-slate-300" aria-label={label} />;
}

function RecordCell({ record }: { record: OwnerRankingRecord }) {
  return (
    <div className="whitespace-nowrap tabular-nums">
      <div className="text-[11px] font-medium text-slate-700 sm:text-xs">
        {recordLabel(record)}
      </div>
      <div className="text-[10px] text-slate-400">
        {formatPercentage(record.winPercentage)}
      </div>
    </div>
  );
}

function AwardMark({
  award,
  label,
  size = 18,
}: {
  award: AwardsListType;
  label: string;
  size?: number;
}) {
  const imageUrl = AWARD_CATALOG_BY_KEY.get(award)?.imageUrl;
  return imageUrl ? (
    <Image
      src={imageUrl}
      alt=""
      width={size}
      height={size}
      className="h-3.5 w-3.5 shrink-0 object-contain sm:h-[18px] sm:w-[18px]"
      title={label}
    />
  ) : null;
}

function AwardMarks({
  award,
  count,
  label,
  negative = false,
}: {
  award: AwardsListType;
  count: number;
  label: string;
  negative?: boolean;
}) {
  if (!count) return <span className="text-slate-300">—</span>;

  return (
    <div
      className={cn(
        "flex min-w-8 flex-wrap justify-center gap-0.5 sm:min-w-10",
        negative && "rounded bg-red-50 px-1 py-0.5",
      )}
      aria-label={`${count} ${label}${count === 1 ? "" : "s"}`}
      title={`${count} ${label}${count === 1 ? "" : "s"}`}
    >
      {Array.from({ length: count }, (_, index) => (
        <AwardMark
          key={`${award}-${index}`}
          award={award}
          label={label}
          size={18}
        />
      ))}
    </div>
  );
}

function AwardHeading({
  award,
  label,
}: {
  award: AwardsListType;
  label: string;
}) {
  return (
    <div
      className="flex items-center justify-center gap-1 sm:gap-1.5"
      title={label}
    >
      <AwardMark award={award} label={label} size={20} />
      <span>{label}</span>
    </div>
  );
}

const signedPoints = new Intl.NumberFormat("en-CA", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

function RatingDetails({ entry }: { entry: OwnerRankingBrowserEntry }) {
  const { base, record, achievements, power, elo, form } =
    ownerRatingBreakdown(entry);
  const games = ownerLadderGames(entry);
  const rows: [string, string, number][] = [
    ["Starting rating", "Every GM starts here.", base],
    ["Regular season", recordLabel(entry.overallRecord), record.regular],
    [
      "Conference",
      recordLabel(entry.conferenceRecord) + " · additional weight",
      record.conference,
    ],
    ["Playoff record", recordLabel(entry.playoffRecord), record.playoffs],
    [
      "Playoff achievements",
      `${entry.playoffAppearances} berths · ${entry.finalsAppearances} finals · ${entry.cups} Cups`,
      achievements.postseason,
    ],
    [
      "Awards",
      `${entry.gmAwards + entry.coachAwards} leadership · ${entry.otherAwards} other · ${entry.brophyAwards} Brophy`,
      achievements.awards,
    ],
  ];
  if (power === null || elo === null)
    rows.push([
      "Elo and power",
      "Opponent strength and weekly placements",
      form,
    ]);
  else
    rows.push(
      ["Elo", "Results adjusted for opponent strength", elo],
      ["Weekly power", `${entry.powerWeeksRanked} ranked weeks`, power],
    );
  return (
    <>
      <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-slate-300">
            Career GM Rating · Rank {entry.rank}
          </p>
          <h2 id="gm-rating-title" className="text-lg font-semibold">
            {entry.displayName}
          </h2>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="Close GM Rating breakdown"
            className="rounded-md p-2 hover:bg-slate-700 focus-visible:ring-2"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </form>
      </div>
      <div className="px-5 py-3">
        {games < OWNER_LADDER_PROVISIONAL_GAMES && (
          <p className="mb-2 text-xs font-medium text-amber-800">
            Provisional · {games} of {OWNER_LADDER_PROVISIONAL_GAMES} games
            played
          </p>
        )}
        <dl className="divide-y divide-slate-100">
          {rows.map(([name, detail, points]) => (
            <div
              key={name}
              className="flex items-center justify-between gap-3 py-2"
            >
              <dt className="text-sm font-medium text-slate-900">
                {name}
                <span className="block text-xs font-normal text-slate-500">
                  {detail}
                </span>
              </dt>
              <dd
                className={cn(
                  "text-sm font-semibold tabular-nums",
                  points < 0
                    ? "text-red-700"
                    : points > 0 && name !== "Starting rating"
                      ? "text-emerald-700"
                      : "text-slate-700",
                )}
              >
                {name === "Starting rating"
                  ? points
                  : signedPoints.format(points)}
              </dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between py-3 font-semibold text-slate-950">
            <dt>GM Rating</dt>
            <dd className="font-oswald text-2xl tabular-nums">
              {formatRating(entry.gmLadderRating)}
            </dd>
          </div>
        </dl>
        <p className="pb-2 text-xs leading-relaxed text-slate-500">
          Short records are weighted toward .500. The total uses unrounded
          points, so displayed values may differ slightly.
        </p>
      </div>
    </>
  );
}

export function OwnerRankings() {
  const { data, isLoading, publishedAt } = useOwnerRankingsData();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const detail = data.rankings.find((row) => row.owner.id === selected);
  useEffect(() => {
    if (detail) dialog.current?.showModal();
    else dialog.current?.close();
  }, [detail]);

  if (isLoading) return <OwnerRankingsSkeleton />;

  if (!data.rankings.length) {
    return (
      <div className="mx-auto max-w-2xl border-b border-slate-200 bg-white py-3">
        <Users className="mx-auto h-6 w-6 text-slate-400" />
        <h2 className="mt-2 text-sm font-semibold text-slate-900">
          No GMs are on the ladder yet
        </h2>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[100rem] py-2">
      <dialog
        ref={dialog}
        aria-labelledby="gm-rating-title"
        onClose={() => setSelected(null)}
        className="m-auto max-h-[90dvh] w-[min(26rem,94vw)] overflow-y-auto rounded-xl bg-white p-0 shadow-xl backdrop:bg-slate-950/50"
      >
        {detail && <RatingDetails entry={detail} />}
      </dialog>
      <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-2 text-xs text-slate-600">
        <p>
          Select a GM Rating for the breakdown. Arrows show rank changes since the
          season started.
        </p>
        {publishedAt && (
          <p className="text-xs text-slate-500">
            Rankings as of {new Date(publishedAt).toLocaleString()}
          </p>
        )}
      </div>
      <div className="overflow-hidden border-b border-slate-200 bg-white">
        <div className="overflow-x-auto overscroll-x-contain">
          <table className="w-full min-w-[1280px] border-separate border-spacing-0 text-left text-[11px] sm:min-w-[1480px] sm:text-xs">
            <caption className="sr-only">
              All-time GM ladder with records, playoff results, and awards
            </caption>
            <thead className="border-b border-slate-200 bg-slate-50 text-[9px] uppercase tracking-[0.11em] text-slate-500 sm:text-[10px]">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-30 w-12 min-w-12 bg-slate-50 px-1.5 py-2 text-center shadow-[1px_0_0_0_rgb(226_232_240)] sm:static sm:z-auto sm:w-16 sm:px-3 sm:py-3 sm:shadow-none"
                >
                  Rank
                </th>
                <th
                  scope="col"
                  className="sticky left-12 z-30 w-10 min-w-10 bg-slate-50 px-1 py-2 shadow-[1px_0_0_0_rgb(226_232_240)] sm:static sm:z-auto sm:w-12 sm:min-w-12 sm:px-2 sm:py-3 sm:shadow-none"
                >
                  <span className="sr-only">Franchise logo</span>
                </th>
                <th
                  scope="col"
                  className="min-w-32 px-2 py-2 sm:min-w-56 sm:px-3 sm:py-3"
                >
                  GM
                </th>
                <th
                  data-stat-group="rating"
                  scope="col"
                  className="px-2 py-2 text-right sm:px-3 sm:py-3"
                >
                  GM Rating
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                  title="Weeks ranked number one"
                >
                  #1 Wks
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                  title="Weeks ranked in the top three"
                >
                  Top 3
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                  title="Weeks ranked in the bottom three"
                >
                  Bottom 3
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                  title="Weeks ranked in last place"
                >
                  Last Place
                </th>
                <th
                  data-stat-group="record"
                  scope="col"
                  className="px-2 py-2 sm:px-3 sm:py-3"
                >
                  Overall
                </th>
                <th
                  data-stat-group="record"
                  scope="col"
                  className="px-2 py-2 sm:px-3 sm:py-3"
                >
                  Conference
                </th>
                <th
                  data-stat-group="record"
                  scope="col"
                  className="px-2 py-2 sm:px-3 sm:py-3"
                >
                  Playoffs
                </th>
                <th
                  data-stat-group="usage"
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  Berths
                </th>
                <th
                  data-stat-group="usage"
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  Finals
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  <AwardHeading award={AwardsList.GSHL_CUP} label="Cups" />
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  <AwardHeading
                    award={AwardsList.GM_OF_THE_YEAR}
                    label="GMOTY"
                  />
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  <AwardHeading award={AwardsList.JACK_ADAMS} label="COTY" />
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  Other
                </th>
                <th
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  <AwardHeading award={AwardsList.BROPHY} label="Brophy" />
                </th>
                <th
                  data-stat-group="usage"
                  scope="col"
                  className="px-2 py-2 text-center sm:px-3 sm:py-3"
                >
                  Seasons
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rankings.map((entry) => (
                <tr
                  key={entry.owner.id}
                  className="group transition-colors hover:bg-slate-50"
                >
                  <td className="sticky left-0 z-20 w-12 min-w-12 bg-white px-1.5 py-2 text-center shadow-[1px_0_0_0_rgb(241_245_249)] group-hover:bg-slate-50 sm:static sm:z-auto sm:w-16 sm:min-w-0 sm:bg-transparent sm:px-3 sm:py-3 sm:shadow-none">
                    <div className="font-oswald text-base tabular-nums text-slate-900 sm:text-lg">
                      {entry.rank}
                    </div>
                    <div className="flex justify-center">
                      <Movement entry={entry} />
                    </div>
                  </td>
                  <td className="sticky left-12 z-20 w-10 min-w-10 bg-white px-1 py-2 shadow-[1px_0_0_0_rgb(226_232_240)] group-hover:bg-slate-50 sm:static sm:z-auto sm:w-12 sm:min-w-12 sm:bg-transparent sm:px-2 sm:py-3 sm:shadow-none">
                    <div className="flex justify-center">
                      <OwnerMark entry={entry} />
                    </div>
                  </td>
                  <th
                    scope="row"
                    className="min-w-32 px-2 py-2 font-normal sm:min-w-56 sm:px-3 sm:py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-slate-900 sm:text-xs">
                        {entry.displayName}
                        {ownerLadderGames(entry) <
                          OWNER_LADDER_PROVISIONAL_GAMES && (
                          <span
                            className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-medium text-amber-800"
                            title={`Fewer than ${OWNER_LADDER_PROVISIONAL_GAMES} games played`}
                          >
                            Provisional
                          </span>
                        )}
                      </div>
                      <div className="max-w-28 truncate text-[9px] sm:max-w-48 text-slate-400 sm:text-[10px]">
                        {entry.primaryTeam?.name ?? "GSHL GM"}
                      </div>
                    </div>
                  </th>
                  <td
                    data-stat-group="rating"
                    className="px-2 py-2 text-right font-oswald text-lg font-semibold tabular-nums text-slate-950 sm:px-3 sm:py-3 sm:text-xl"
                  >
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`${entry.displayName}, rating ${formatRating(entry.gmLadderRating)}. Show breakdown`}
                      onClick={() => setSelected(entry.owner.id)}
                      className="inline-flex min-h-10 items-center gap-1 rounded px-1 text-sky-800 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-700"
                    >
                      {formatRating(entry.gmLadderRating)}
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </td>
                  <td className="px-2 py-2 text-center font-medium tabular-nums text-emerald-700 sm:px-3 sm:py-3">
                    {entry.weeksAtNumberOne}
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums text-emerald-700 sm:px-3 sm:py-3">
                    {entry.weeksInTopThree}
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums text-red-600 sm:px-3 sm:py-3">
                    {entry.weeksInBottomThree}
                  </td>
                  <td className="px-2 py-2 text-center font-medium tabular-nums text-red-600 sm:px-3 sm:py-3">
                    {entry.weeksInLastPlace}
                  </td>
                  <td
                    data-stat-group="record"
                    className="px-2 py-2 sm:px-3 sm:py-3"
                  >
                    <RecordCell record={entry.overallRecord} />
                  </td>
                  <td
                    data-stat-group="record"
                    className="px-2 py-2 sm:px-3 sm:py-3"
                  >
                    <RecordCell record={entry.conferenceRecord} />
                  </td>
                  <td
                    data-stat-group="record"
                    className="px-2 py-2 sm:px-3 sm:py-3"
                  >
                    <RecordCell record={entry.playoffRecord} />
                  </td>
                  <td
                    data-stat-group="usage"
                    className="px-2 py-2 text-center tabular-nums sm:px-3 sm:py-3"
                  >
                    {entry.playoffAppearances}
                  </td>
                  <td
                    data-stat-group="usage"
                    className="px-2 py-2 text-center tabular-nums sm:px-3 sm:py-3"
                  >
                    {entry.finalsAppearances}
                  </td>
                  <td className="px-2 py-2 text-center sm:px-3 sm:py-3">
                    <AwardMarks
                      award={AwardsList.GSHL_CUP}
                      count={entry.cups}
                      label="GSHL Cup"
                    />
                  </td>
                  <td className="px-2 py-2 text-center sm:px-3 sm:py-3">
                    <AwardMarks
                      award={AwardsList.GM_OF_THE_YEAR}
                      count={entry.gmAwards}
                      label="GM of the Year"
                    />
                  </td>
                  <td className="px-2 py-2 text-center sm:px-3 sm:py-3">
                    <AwardMarks
                      award={AwardsList.JACK_ADAMS}
                      count={entry.coachAwards}
                      label="Coach of the Year"
                    />
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums sm:px-3 sm:py-3">
                    {entry.otherAwards}
                  </td>
                  <td className="px-2 py-2 text-center sm:px-3 sm:py-3">
                    <AwardMarks
                      award={AwardsList.BROPHY}
                      count={entry.brophyAwards}
                      label="Brophy Trophy"
                      negative
                    />
                  </td>
                  <td
                    data-stat-group="usage"
                    className="px-2 py-2 text-center tabular-nums sm:px-3 sm:py-3"
                  >
                    {entry.seasonsPlayed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
