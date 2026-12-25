import { Fragment, useState } from "react";
import { ChevronDown } from "lucide-react";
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
import {
  draftFinish,
  draftScoreFactors,
  priorDrafts,
  minimumRankedDrafts,
} from "@gshl-utils/features/draft-comparison";
import type { useOwnerDraftReport } from "@gshl-hooks/features/useOwnerDraftReport";

export function DraftComparison({
  report,
}: {
  report: ReturnType<typeof useOwnerDraftReport>;
}) {
  const { owner, leaderboard } = report;
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!leaderboard.length)
    return (
      <p className="py-6 text-sm text-slate-500">
        No completed drafts with ranked opponents are available yet.
      </p>
    );
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
        <div>
          <h2 className="text-lg font-bold">Owner standings</h2>
          <p className="text-xs text-slate-600">
            All completed drafts · {report.rankedOwners} ranked owners
          </p>
        </div>
        {owner && (
          <div className="text-right">
            <p className="text-sm font-semibold">{owner.name}</p>
            <p className="text-sm font-bold text-teal-800">
              {owner.rank
                ? draftFinish(owner.rank) + " of " + report.rankedOwners
                : "Provisional"}
            </p>
          </div>
        )}
      </header>
      <div className="space-y-4 p-3 sm:p-4">
        {([true, false] as const).map((qualified) => {
          const rows = leaderboard.filter((row) => row.qualified === qualified);
          if (!rows.length) return null;
          return (
            <section key={String(qualified)}>
              {!qualified && (
                <h3 className="mb-2 border-t pt-3 text-sm font-semibold">
                  Provisional · fewer than {minimumRankedDrafts} drafts
                </h3>
              )}
              <table className="w-full text-right text-xs tabular-nums sm:text-sm">
                <caption className="sr-only">
                  {qualified ? "Ranked" : "Provisional"} owners by adjusted
                  draft score
                </caption>
                <thead className="text-slate-500">
                  <tr>
                    <th scope="col" className="w-[32%] text-left">
                      Owner
                    </th>
                    <th scope="col">Drafts</th>
                    <th scope="col">Top 3</th>
                    <th scope="col">Top half</th>
                    <th scope="col" className="w-[23%]">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <Fragment key={row.id}>
                      <tr
                        onClick={() =>
                          setExpanded(expanded === row.id ? null : row.id)
                        }
                        className={
                          row.id === owner?.id
                            ? "cursor-pointer bg-teal-50 font-semibold text-teal-950"
                            : "cursor-pointer hover:bg-slate-50"
                        }
                      >
                        <th
                          scope="row"
                          className="py-2 pr-1 text-left font-medium"
                        >
                          <button
                            type="button"
                            aria-expanded={expanded === row.id}
                            className="flex min-h-8 items-center gap-1 text-left"
                          >
                            <ChevronDown
                              aria-hidden
                              size={13}
                              className={
                                expanded === row.id
                                  ? "shrink-0 rotate-180"
                                  : "shrink-0"
                              }
                            />
                            {row.rank && (
                              <span className="w-5 shrink-0 text-center text-slate-500">
                                {row.rank}
                              </span>
                            )}
                            <span>{row.name}</span>
                          </button>
                        </th>
                        <td>{row.drafts}</td>
                        <td>{row.podiums}</td>
                        <td>{row.topHalf}</td>
                        <td className="py-2 pl-3 font-bold">
                          {row.score.toFixed(1)}
                          <div
                            aria-hidden
                            className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"
                          >
                            <div
                              className={
                                row.id === owner?.id
                                  ? "h-full bg-teal-600"
                                  : "h-full bg-sky-600"
                              }
                              style={{ width: row.score + "%" }}
                            />
                          </div>
                        </td>
                      </tr>
                      {expanded === row.id && (
                        <tr>
                          <td colSpan={5} className="bg-slate-50 p-3 text-left">
                            <dl className="space-y-2">
                              {draftScoreFactors.map(
                                ({ key, label, weight }) => (
                                  <div
                                    key={key}
                                    className="flex items-center gap-2"
                                  >
                                    <dt className="flex-1">
                                      {label}{" "}
                                      <span className="text-slate-500">
                                        · {weight}%
                                      </span>
                                    </dt>
                                    <dd className="flex w-1/3 items-center gap-2">
                                      <span
                                        aria-hidden
                                        className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"
                                      >
                                        <span
                                          className="block h-full bg-teal-600"
                                          style={{
                                            width: row.components[key] + "%",
                                          }}
                                        />
                                      </span>
                                      <span className="w-9 text-right">
                                        {row.components[key].toFixed(1)}
                                      </span>
                                    </dd>
                                  </div>
                                ),
                              )}
                            </dl>
                            <div className="mt-3 flex flex-wrap justify-between gap-1 border-t pt-2 text-xs">
                              <span>
                                {row.strong} strong · {row.poor} poor
                              </span>
                              <span>
                                Raw {row.rawScore.toFixed(1)} ·{" "}
                                <strong>Adjusted {row.score.toFixed(1)}</strong>
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}
        <details className="border-t pt-3 text-xs leading-5 text-slate-600">
          <summary className="cursor-pointer font-semibold">
            How draft scores work
          </summary>
          <p className="mt-2">
            Expand an owner to see the four scores. Each completed draft counts
            equally.
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            <li>40% opponents beaten by Calder finish. Ties count half.</li>
            <li>
              30% Calder margin. Each draft’s average is worth 50 points. Each
              standard deviation above or below it adds or subtracts 25, capped
              at 0 and 100.
            </li>
            <li>20% top-half finishes. An exact midpoint earns half credit.</li>
            <li>
              10% strong vs. poor finishes. Beating at least 75% of opponents
              earns 100 points, 25% or fewer earns 0, and the rest earn 50.
            </li>
          </ul>
          <p className="mt-1">
            Everyone starts with {priorDrafts} league-average drafts worth 50
            points each. Their weight fades as results accumulate. Owners
            qualify after {minimumRankedDrafts} actual drafts.
          </p>
          {owner && (
            <p className="mt-1">
              {owner.name} averaged {owner.beaten.toFixed(1)}% of opponents
              beaten before adjustment.
            </p>
          )}
        </details>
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
            {owner && !owner.qualified ? (
              <span className="text-xs">Provisional</span>
            ) : (
              draftFinish(owner?.rank ?? null)
            )}
            {owner?.qualified && (
              <span className="ml-1 text-xs font-normal text-slate-600">
                of {report.rankedOwners}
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
                  <th scope="col">
                    Middle rounds <span className="whitespace-nowrap">3–7</span>
                  </th>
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
                  {(
                    [
                      "allPicks",
                      "firstRound",
                      "firstThreeRounds",
                      "middleRounds",
                    ] as const
                  ).map((key) => {
                    if (key !== "allPicks" && !career.draftsWithRounds)
                      return null;
                    const share = row[key];
                    if (share === null) return <td key={key}>—</td>;
                    return (
                      <td key={key} className="px-1 py-2 sm:px-3">
                        <span className="font-semibold">{share}%</span>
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
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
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
