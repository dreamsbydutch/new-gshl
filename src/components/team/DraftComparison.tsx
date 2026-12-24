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
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight">Draft career</h2>
        <span className="text-xs font-semibold text-slate-500">
          All seasons · {career.drafts} drafts
        </span>
      </div>
      {owner && (
        <section className="rounded-xl bg-slate-900 p-4 text-white">
          <dl className="flex flex-wrap justify-between gap-4 tabular-nums">
            <div>
              <dt className="text-xs text-slate-300">Owner rank</dt>
              <dd className="text-2xl font-bold">
                {draftFinish(owner.rank)}{" "}
                <span className="text-sm font-normal text-slate-300">
                  of {report.leaderboard.length}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-300">Opponents beaten</dt>
              <dd className="text-2xl font-bold text-teal-200">
                {owner.score.toFixed(1)}%
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-300">Above league average</dt>
              <dd className="text-2xl font-bold">
                {career.aboveAverage}{" "}
                <span className="text-sm font-normal text-slate-300">
                  of {career.ranked} ranked drafts
                </span>
              </dd>
            </div>
          </dl>
          {career.form && (
            <p className="mt-3 border-t border-slate-700 pt-3 text-sm text-slate-200">
              This owner beat{" "}
              <strong className="text-white">
                {career.form.recent.toFixed(1)}%
              </strong>{" "}
              of opponents in their last three ranked drafts, compared with{" "}
              <strong className="text-white">
                {career.form.earlier.toFixed(1)}%
              </strong>{" "}
              across the previous {career.form.earlierCount}.
            </p>
          )}
        </section>
      )}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-slate-200 sm:grid-cols-4">
        {[
          ["Picks", career.total],
          ["Different players", career.unique],
          ["Calder wins", data.seasons.filter((entry) => entry.winner).length],
          ["Top 3 finishes", owner?.podiums ?? "—"],
        ].map(([label, value]) => (
          <div className="bg-slate-50 px-3 py-2" key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="rounded-xl border bg-white p-3 sm:p-4">
        <h3 className="font-semibold">Opening picks and results</h3>
        {shift && shift.change > 0 && (
          <p className="my-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-950">
            <strong>{positions[shift.position]}</strong> accounted for{" "}
            <strong>{shift.recent}%</strong> of this owner’s first three picks
            in the last three drafts with complete opening data, compared with{" "}
            <strong>{shift.earlier}%</strong> in the previous{" "}
            {shift.earlierCount}.
          </p>
        )}
        <p className="mt-1 text-xs leading-5 text-slate-600">
          Expand a season to see the first three players taken. The marker shows
          the league average of 50%. Ties count half. Only completed drafts with
          ranked opponents have results.
        </p>
        <div className="mt-3 grid grid-cols-[4fr_5fr_3fr_7fr] items-center gap-x-1 text-center text-[11px] font-semibold text-slate-500 sm:text-xs">
          <span className="text-left">Year</span>
          <span>First 3</span>
          <span>Finish</span>
          <span className="text-right">Opponents beaten</span>
        </div>
        <div className="mt-1 divide-y divide-slate-100 text-xs tabular-nums sm:text-sm">
          {career.timeline.map((row) => (
            <details key={row.id} className="group">
              <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[4fr_5fr_3fr_7fr] items-center gap-x-1 rounded text-center hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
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
                      ? "font-bold text-teal-800"
                      : ""
                  }
                >
                  {draftFinish(row.finish)}
                </span>
                {row.score === null ? (
                  <span className="text-right text-slate-400">—</span>
                ) : (
                  <span className="flex items-center gap-1">
                    <span
                      aria-hidden
                      className="relative h-2 flex-1 rounded-full bg-slate-100"
                    >
                      <span
                        className={`block h-full rounded-full ${row.score > 50 ? "bg-teal-600" : "bg-slate-400"}`}
                        style={{ width: row.score + "%" }}
                      />
                      <span className="absolute -inset-y-0.5 left-1/2 w-px bg-slate-700" />
                    </span>
                    <span className="w-9 text-right sm:w-12">
                      {Math.round(row.score)}%
                    </span>
                  </span>
                )}
              </summary>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-semibold">{row.name} · Opening selections</p>
                {row.firstThree.length ? (
                  <ol className="mt-1 space-y-1">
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
      {career.openings > 0 && (
        <section className="rounded-xl border bg-white p-3 sm:p-4">
          <h3 className="font-semibold">Position timing</h3>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            Pick numbers here count only this owner’s selections. The median
            uses drafts where the owner took that position.
          </p>
          <table className="mt-2 w-full text-right text-xs tabular-nums sm:text-sm">
            <thead className="text-slate-500">
              <tr>
                <th className="text-left">Position</th>
                <th>Median first pick</th>
                <th>In first 3</th>
                <th>Drafted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {career.positions
                .filter((row) => row.drafts && row.position !== "Unknown")
                .map((row) => (
                  <tr key={row.position}>
                    <th scope="row" className="py-2 text-left">
                      <span
                        aria-hidden
                        className={`mr-2 inline-block size-2 rounded-full ${colors[row.position]}`}
                      />
                      {row.position === "F"
                        ? "Forward"
                        : row.position === "D"
                          ? "Defence"
                          : "Goalie"}
                    </th>
                    <td className="font-semibold">#{row.median}</td>
                    <td>
                      {row.early} of {career.openings}
                    </td>
                    <td>
                      {row.drafts} of {career.openings}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <section className="space-y-3 rounded-xl border p-3">
          <h3 className="text-sm font-semibold">Position mix</h3>
          {(["count", "first"] as const).map((key) => {
            const total = key === "count" ? career.total : career.openings;
            if (!total) return null;
            return (
              <div key={key} className="space-y-1.5">
                <p className="text-xs font-medium">
                  {key === "count"
                    ? "All selections"
                    : "First selection each draft"}{" "}
                  · {total}
                </p>
                <div
                  aria-hidden
                  className="flex h-2.5 overflow-hidden rounded-full"
                >
                  {career.positions.map((row) => (
                    <span
                      key={row.position}
                      className={colors[row.position] ?? "bg-slate-400"}
                      style={{ flex: row[key] }}
                    />
                  ))}
                </div>
                <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                  {career.positions.map((row) => (
                    <li key={row.position} className="flex items-center gap-1">
                      <span
                        aria-hidden
                        className={`h-2 w-2 rounded-full ${colors[row.position] ?? "bg-slate-400"}`}
                      />
                      {row.position} {row[key]} (
                      {Math.round((100 * row[key]) / total)}%)
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="text-[11px] text-slate-500">
            Current player positions. First selections use the earliest numbered
            pick in each draft.
          </p>
        </section>
        <section className="rounded-xl border p-3">
          <h3 className="text-sm font-semibold">
            Repeat selections · {career.repeat.length} players
          </h3>
          <p className="mt-2 text-xs leading-5 text-slate-600">
            {career.redrafts} of {career.total} picks (
            {Math.round((100 * career.redrafts) / career.total)}%) went to
            players this owner had drafted before.
          </p>
          {career.repeat.length ? (
            <ol className="mt-2 divide-y divide-slate-100 text-xs">
              {career.repeat.slice(0, 5).map((player) => (
                <li
                  key={player.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <PlayerProfileTrigger
                    playerId={player.id}
                    name={player.name}
                  />
                  <span className="flex shrink-0 items-center gap-2 tabular-nums">
                    <span
                      aria-hidden
                      className="h-1.5 w-16 rounded-full bg-slate-100"
                    >
                      <span
                        className="block h-full rounded-full bg-teal-600"
                        style={{
                          width: (100 * player.drafts) / career.drafts + "%",
                        }}
                      />
                    </span>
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
      </div>
    </section>
  );
}
