"use client";

import Image from "next/image";
import { ArrowDown, ArrowUp, Minus, Users } from "lucide-react";

import { useOwnerRankingsData } from "@gshl-hooks";
import { OwnerRankingsSkeleton } from "@gshl-skeletons";
import { AWARD_CATALOG_BY_KEY } from "@gshl-lib/config/awards";
import type {
  AwardsList as AwardsListType,
  OwnerRankingBrowserEntry,
  OwnerRankingRecord,
} from "@gshl-types";
import { AwardsList, cn } from "@gshl-utils";

const formatRating = (value: number) => Math.round(value).toLocaleString();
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
  if (entry.rankChange > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600">
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
        {entry.rankChange}
      </span>
    );
  }
  if (entry.rankChange < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-600">
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
        {Math.abs(entry.rankChange)}
      </span>
    );
  }
  return <Minus className="h-3 w-3 text-slate-300" aria-label="No movement" />;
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

export function OwnerRankings() {
  const { data, isLoading, publishedAt } = useOwnerRankingsData();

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
      {publishedAt && (
        <p className="text-xs text-slate-500">
          Rankings as of {new Date(publishedAt).toLocaleString()}
        </p>
      )}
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
                  className="min-w-40 px-2 py-2 sm:min-w-56 sm:px-3 sm:py-3"
                >
                  GM
                </th>
                <th
                  data-stat-group="rating"
                  scope="col"
                  className="px-2 py-2 text-right sm:px-3 sm:py-3"
                >
                  GM rating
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
                    className="min-w-40 px-2 py-2 font-normal sm:min-w-56 sm:px-3 sm:py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-slate-900 sm:text-xs">
                        {entry.displayName}
                      </div>
                      <div className="max-w-48 truncate text-[9px] text-slate-400 sm:text-[10px]">
                        {entry.primaryTeam?.name ?? "GSHL GM"}
                      </div>
                    </div>
                  </th>
                  <td
                    data-stat-group="rating"
                    className="px-2 py-2 text-right font-oswald text-lg font-semibold tabular-nums text-slate-950 sm:px-3 sm:py-3 sm:text-xl"
                  >
                    {formatRating(entry.gmLadderRating)}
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
