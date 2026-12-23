import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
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
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight">Draft career</h2>
        <span className="text-xs font-semibold text-slate-500">
          All seasons · {career.drafts} drafts
        </span>
      </div>
      {owner && (
        <p className="text-sm text-slate-600">
          Ranked{" "}
          <strong>
            #{owner.rank} of {report.leaderboard.length}
          </strong>{" "}
          · {owner.score.toFixed(1)}% of opponents beaten across {owner.drafts}{" "}
          ranked drafts
        </p>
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
