import type { useOwnerDraftReport } from "@gshl-hooks/features/useOwnerDraftReport";

export function DraftComparison({
  report,
}: {
  report: ReturnType<typeof useOwnerDraftReport>;
}) {
  const { owner, leaderboard } = report;
  if (!leaderboard.length) return null;
  return (
    <details className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <summary className="cursor-pointer bg-slate-900 px-4 py-3 text-sm font-semibold text-white">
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
      </summary>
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
    </details>
  );
}

export function DraftPositions({
  report,
}: {
  report: ReturnType<typeof useOwnerDraftReport>;
}) {
  if (!report.selections.length) return null;
  const colors: Record<string, string> = {
    F: "bg-sky-600",
    D: "bg-teal-600",
    G: "bg-amber-500",
  };
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Picks by position</h3>
        <span className="text-xs text-slate-600">
          {report.season?.complete && report.fullSeasonPicks.length > 0
            ? `${report.fullSeasonPicks.length} held all season · `
            : ""}
          {report.averageDays === null
            ? "Roster days unavailable"
            : report.averageDays.toFixed(1) + " avg. roster days"}
        </span>
      </div>
      <div aria-hidden className="flex h-3 overflow-hidden rounded-full">
        {report.positions.map(({ position, count }) => (
          <div
            key={position}
            className={colors[position] ?? "bg-slate-400"}
            style={{ flex: count }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {report.positions.map(({ position, count }) => (
          <li className="flex items-center gap-1.5" key={position}>
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${colors[position] ?? "bg-slate-400"}`}
            />
            {position} <strong>{count}</strong> ·{" "}
            {Math.round((100 * count) / report.selections.length)}%
          </li>
        ))}
      </ul>
    </section>
  );
}
