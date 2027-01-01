"use client";

import { Button } from "@gshl-ui";
import { formatNhlSeasonSpan } from "@gshl-utils";
import { usePlayerRatingHistory } from "../../hooks/features/usePlayerRatingHistory";
import type { HockeyPosition } from "../../lib/types/hockey-ratings";
import { formatHockeyRating as rating } from "../../lib/utils/domain/hockey-ratings";

const people: Record<HockeyPosition, string> = {
  F: "forwards",
  D: "defensemen",
  G: "goalies",
};

export function PlayerHockeyRatings({ nhlPlayerId }: { nhlPlayerId: number }) {
  const { row, seasons, counts, ...view } = usePlayerRatingHistory(nhlPlayerId);
  const place = (value: NonNullable<typeof row>["talent"] | undefined) =>
    value?.rank != null && row && counts
      ? `#${value.rank} overall, #${value.positionRank} of ${counts[row.position]} ${people[row.position]}`
      : null;
  const now = [
    {
      label: "Hockey Talent",
      value: row?.talent,
      note: place(row?.talent) ?? "Unranked until the first game this season",
    },
    {
      label: view.season
        ? `Hockey Season ${formatNhlSeasonSpan(view.season - 1)}`
        : "Hockey Season",
      value: row?.season,
      note: place(row?.season) ?? "No games yet",
    },
  ];
  return (
    <section aria-label="Hockey ratings" className="space-y-3">
      <h3 className="text-lg font-semibold">Hockey ratings</h3>
      {view.isLoading && !row && !seasons.length ? (
        <p role="status" className="text-sm text-slate-500">
          Loading hockey ratings…
        </p>
      ) : (
        <>
          {row && (
            <dl className="grid gap-3 sm:grid-cols-2">
              {now.map(({ label, value, note }) => (
                <div key={label} className="rounded-xl border p-3">
                  <dt className="text-sm text-slate-600">{label}</dt>
                  <dd className="text-3xl font-bold tabular-nums">
                    {rating(value?.rating)}
                  </dd>
                  <dd className="text-xs text-slate-500">{note}</dd>
                </div>
              ))}
            </dl>
          )}
          {seasons.length > 0 && (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full whitespace-nowrap text-center text-xs">
                <caption className="sr-only">
                  Hockey Season ratings in finished seasons
                </caption>
                <thead className="bg-slate-50">
                  <tr>
                    <th scope="col" className="px-2 py-1.5 text-left">
                      Season
                    </th>
                    {seasons.map(({ season }) => (
                      <th key={season} scope="col" className="px-2 py-1.5">
                        {formatNhlSeasonSpan(season - 1)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  <tr className="border-t font-semibold">
                    <th scope="row" className="px-2 py-1.5 text-left">
                      Hockey Season
                    </th>
                    {seasons.map((s) => (
                      <td key={s.season} className="px-2 py-1.5">
                        {rating(s.rating)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-t text-slate-600">
                    <th scope="row" className="px-2 py-1.5 text-left">
                      Overall rank
                    </th>
                    {seasons.map((s) => (
                      <td key={s.season} className="px-2 py-1.5">
                        #{s.rank}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {view.failed ? (
            <div role="alert" className="text-sm">
              <p>Some hockey ratings could not load.</p>
              <Button className="mt-2" variant="outline" onClick={view.retry}>
                Try again
              </Button>
            </div>
          ) : !row && !seasons.length ? (
            <p className="text-sm text-slate-500">
              No hockey rating. Ratings cover NHL regular-season games since
              2016–17.
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              100 is the usual best player in the league and 50 an average
              regular.
              {view.through && ` Games through ${view.through}.`}
            </p>
          )}
        </>
      )}
    </section>
  );
}
