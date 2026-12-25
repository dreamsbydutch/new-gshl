import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { draftFinish } from "@gshl-utils/features/draft-comparison";
import type { useOwnerDraftReport } from "@gshl-hooks/features/useOwnerDraftReport";

export function DraftComparison({
  report,
}: {
  report: ReturnType<typeof useOwnerDraftReport>;
}) {
  const { owner, leaderboard } = report;
  if (!leaderboard.length)
    return (
      <p className="py-6 text-sm text-slate-500">
        No completed drafts with ranked opponents are available yet.
      </p>
    );
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <h2 className="bg-slate-900 px-4 py-3 text-sm font-semibold text-white">
        Owner standings
        {owner && (
          <span className="ml-2 text-teal-200">
            #{owner.rank} of {leaderboard.length}
          </span>
        )}
        <span className="mt-1 block text-xs font-normal text-slate-200">
          {owner
            ? `${owner.name} · ${owner.score.toFixed(1)}% of opponents beaten · ${owner.podiums} top-three finishes in ${owner.drafts} ranked drafts`
            : "No completed ranked drafts for this owner"}
        </span>
      </h2>
      <div className="space-y-3 p-4">
        <p className="text-xs leading-5 text-slate-600">
          Each completed season in this owner’s history counts equally. A higher
          Calder finish beats an opponent, and ties count half. Only ranked
          teams count. Owners with fewer drafts may have more variable results.
        </p>
        <table className="w-full text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            Average share of opponents beaten by Calder finish
          </caption>
          <thead className="text-slate-500">
            <tr>
              <th className="text-left">Owner</th>
              <th>Drafts</th>
              <th>Top 3</th>
              <th className="w-1/3">Beaten</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leaderboard.map((row) => (
              <tr
                key={row.id}
                className={
                  row.id === owner?.id
                    ? "bg-teal-50 font-bold text-teal-900"
                    : ""
                }
              >
                <th scope="row" className="py-2 text-left font-medium">
                  #{row.rank} {row.name}
                </th>
                <td>{row.drafts}</td>
                <td>{row.podiums}</td>
                <td className="pl-3">
                  <div className="flex items-center gap-2">
                    <div
                      aria-hidden
                      className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
                    >
                      <div
                        className={
                          row.id === owner?.id
                            ? "h-full bg-teal-600"
                            : "h-full bg-slate-400"
                        }
                        style={{ width: row.score + "%" }}
                      />
                    </div>
                    <span className="w-12">{row.score.toFixed(1)}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function DraftCareer({
  report,
}: {
  report: ReturnType<typeof useOwnerDraftReport>;
}) {
  const { career, data, owner } = report;
  if (!career)
    return (
      <p role="status" className="py-3 text-sm text-slate-500">
        Loading career picks…
      </p>
    );
  if (!career.total || !data)
    return (
      <p className="py-6 text-sm text-slate-500">
        No draft selections recorded for this owner yet.
      </p>
    );
  const colors: Record<string, string> = {
    F: "bg-sky-600",
    D: "bg-teal-600",
    G: "bg-amber-500",
  };
  const positions: Record<string, string> = {
    F: "Forwards",
    D: "Defencemen",
    G: "Goalies",
  };
  const shift = career.openingShift;
  const { trend, averageRating } = career;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight">Draft career</h2>
        <span className="text-xs font-semibold text-slate-500">
          All seasons · {career.drafts} drafts
        </span>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white py-4 text-center tabular-nums text-slate-900">
        <div>
          <dt className="text-xs text-slate-600">Owner rank</dt>
          <dd className="mt-1 text-xl font-bold sm:text-2xl">
            {draftFinish(owner?.rank ?? null)}
            {owner && (
              <span className="ml-1 text-xs font-normal text-slate-600">
                of {report.leaderboard.length}
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">Calder wins</dt>
          <dd className="mt-1 text-xl font-bold text-teal-700 sm:text-2xl">
            {data.seasons.filter((entry) => entry.winner).length}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-600">Top 3 finishes</dt>
          <dd className="mt-1 text-xl font-bold sm:text-2xl">
            {owner?.podiums ?? "—"}
          </dd>
        </div>
      </dl>
      {averageRating !== null && (
        <figure className="rounded-xl border bg-white p-3 sm:p-4">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-1">
            <h3 className="font-semibold">Calder rating by draft year</h3>
            <span className="text-sm font-semibold text-teal-800">
              {averageRating.toFixed(1)} career average
            </span>
          </figcaption>
          <p className="mt-1 text-xs text-slate-600">
            The dashed line shows the average across completed seasons with a
            Calder rating.
          </p>
          <div className="mt-3 h-44 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={trend}
                accessibilityLayer
                margin={{ top: 10, right: 18, bottom: 0, left: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis
                  width={46}
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  domain={["auto", "auto"]}
                />
                <ReferenceLine
                  y={averageRating}
                  stroke="#64748b"
                  strokeDasharray="5 4"
                />
                <Tooltip formatter={(value) => Number(value).toFixed(1)} />
                <Line
                  dataKey="calderRating"
                  name="Calder rating"
                  type="linear"
                  stroke="#0f766e"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: "#fff", strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="sr-only">
            {trend
              .map(
                (point) => point.year + " · " + point.calderRating.toFixed(1),
              )
              .join(", ")}
          </p>
          {career.form && (
            <p className="mt-2 text-xs leading-5 text-slate-600">
              Last three Calder ratings averaged{" "}
              <strong>{career.form.recent.toFixed(1)}</strong>, compared with{" "}
              <strong>{career.form.earlier.toFixed(1)}</strong> across the
              previous {career.form.earlierCount}.
            </p>
          )}
        </figure>
      )}
      <section className="rounded-xl border bg-white p-3 sm:p-4">
        <h3 className="font-semibold">Opening picks and results</h3>
        {shift && shift.change > 0 && (
          <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-950">
            <strong>{positions[shift.position]} in the first 3</strong>
            <span className="tabular-nums">
              Last 3 drafts <strong>{shift.recent}%</strong> · Previous{" "}
              {shift.earlierCount} <strong>{shift.earlier}%</strong>
            </span>
          </p>
        )}
        <div className="mt-3 grid grid-cols-3 items-center gap-x-1 text-center text-[11px] font-semibold text-slate-500 sm:text-xs">
          <span className="text-left">Draft year</span>
          <span>First 3 picks</span>
          <span className="text-right">Calder finish</span>
        </div>
        <div className="mt-1 divide-y divide-slate-100 text-xs tabular-nums sm:text-sm">
          {career.timeline.map((row) => (
            <details key={row.id} className="group">
              <summary className="grid min-h-11 cursor-pointer list-none grid-cols-3 items-center gap-x-1 rounded text-center hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                <span className="text-left font-medium">
                  <span
                    aria-hidden
                    className="mr-1 inline-block text-slate-500 group-open:rotate-90"
                  >
                    ▸
                  </span>
                  {row.year}
                </span>
                <span className="flex justify-center gap-0.5 sm:gap-1">
                  {row.firstThree.map((pick) => (
                    <span
                      key={pick.slot}
                      className={`grid size-5 place-items-center rounded text-[11px] font-bold ${colors[pick.position] ?? "bg-slate-500"} ${pick.position === "G" ? "text-slate-950" : "text-white"}`}
                    >
                      {pick.position === "Unknown" ? "?" : pick.position}
                    </span>
                  ))}
                </span>
                <span
                  className={
                    row.finish && row.finish <= 3
                      ? "text-right font-bold text-teal-800"
                      : "text-right"
                  }
                >
                  {draftFinish(row.finish)}
                </span>
              </summary>
              <div className="rounded-lg bg-slate-50 p-3">
                {row.firstThree.length ? (
                  <ol
                    aria-label={row.name + " opening picks"}
                    className="space-y-1"
                  >
                    {row.firstThree.map((pick) => (
                      <li key={pick.slot}>
                        <span className="inline-block w-12 text-slate-500">
                          #{pick.slot}
                        </span>
                        {pick.name} · {pick.position}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>Pick order unavailable.</p>
                )}
              </div>
            </details>
          ))}
        </div>
      </section>
      <section className="rounded-xl border bg-white p-3 sm:p-4">
        <h3 className="font-semibold">Drafts by position</h3>
        <table className="mt-3 w-full table-fixed text-center text-[11px] tabular-nums sm:text-sm">
          <caption className="sr-only">
            Position mix and timing across {career.total} picks and{" "}
            {career.draftsWithRounds} drafts with recorded rounds
          </caption>
          <thead className="text-slate-500">
            <tr>
              <th scope="col" className="w-[12%] text-left sm:w-[20%]">
                <span className="sm:hidden">Pos</span>
                <span className="hidden sm:inline">Position</span>
              </th>
              <th scope="col">All picks</th>
              {career.draftsWithRounds > 0 && (
                <>
                  <th scope="col">First round</th>
                  <th scope="col">First 3 rounds</th>
                  <th scope="col">Median round</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {career.positions.map((row) => {
              const label = positions[row.position] ?? "Unknown";
              const color = colors[row.position] ?? "bg-slate-400";
              return (
                <tr key={row.position}>
                  <th scope="row" className="py-3 text-left" aria-label={label}>
                    <span
                      aria-hidden
                      className={`mr-1 inline-block size-2 rounded-full ${color}`}
                    />
                    <span className="sm:hidden">
                      {row.position === "Unknown" ? "?" : row.position}
                    </span>
                    <span className="hidden sm:inline">{label}</span>
                  </th>
                  {(["count", "firstRound", "firstThreeRounds"] as const).map(
                    (key) => {
                      const total =
                        key === "count"
                          ? career.total
                          : career.draftsWithRounds;
                      if (!total) return null;
                      const share = (100 * row[key]) / total;
                      return (
                        <td key={key} className="px-1 py-2 sm:px-3">
                          <span className="font-semibold">
                            {Math.round(share)}%
                          </span>{" "}
                          {key !== "firstThreeRounds" && (
                            <span className="block text-slate-500 sm:inline">
                              ({row[key]})
                            </span>
                          )}
                          <span
                            aria-hidden
                            className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100"
                          >
                            <span
                              className={`block h-full rounded-full ${color}`}
                              style={{ width: share + "%" }}
                            />
                          </span>
                        </td>
                      );
                    },
                  )}
                  {career.draftsWithRounds > 0 && (
                    <td className="font-semibold">
                      {row.medianRound === null
                        ? "—"
                        : Number.isInteger(row.medianRound)
                          ? draftFinish(row.medianRound) + " round"
                          : "Round " + row.medianRound}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">
          Round percentages count each draft once per position. Median round
          uses the first selection at that position.
        </p>
      </section>
      <section className="rounded-xl border bg-white p-3 sm:p-4">
        <h3 className="font-semibold">
          Repeat selections · {career.repeat.length}{" "}
          {career.repeat.length === 1 ? "player" : "players"}
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          {career.unique} different players · {career.total} picks ·{" "}
          {Math.round((100 * career.redrafts) / career.total)}% repeat picks
        </p>
        {career.repeat.length ? (
          <ol className="mt-2 divide-y divide-slate-100 text-sm">
            {career.repeat.map((player) => (
              <li
                key={player.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]"
              >
                <div className="min-w-0">
                  <PlayerProfileTrigger
                    playerId={player.id}
                    name={player.name}
                  />
                </div>
                <span className="col-start-1 row-start-2 text-xs tabular-nums text-slate-600 sm:col-start-2 sm:row-start-1">
                  <span className="sr-only">Draft years </span>
                  {player.years
                    .map((year) => year ?? "Unknown year")
                    .join(", ")}
                </span>
                <span className="col-start-2 row-span-2 row-start-1 rounded-md bg-teal-50 px-2 py-1 text-xs font-semibold tabular-nums text-teal-800 sm:col-start-3 sm:row-span-1">
                  {player.drafts} drafts
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-xs text-slate-500">
            No player selected in multiple drafts.
          </p>
        )}
      </section>
    </section>
  );
}
