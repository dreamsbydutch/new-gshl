import { TeamFlag } from "@gshl-components/international/TeamFlag";
import type { usePlayerProfile } from "@gshl-hooks/features/usePlayerProfile";

export function PlayerInternationalHistory({
  groups,
  error,
  retry,
}: ReturnType<typeof usePlayerProfile>["international"]) {
  if (error)
    return (
      <div role="alert" className="text-sm text-slate-600">
        {error === "auth"
          ? "Sign in with an active account to see international history."
          : "International history is temporarily unavailable."}
        <button
          type="button"
          onClick={retry}
          className="ml-2 font-semibold underline"
        >
          Try again
        </button>
      </div>
    );
  if (!groups) return <p role="status">Loading international history…</p>;
  if (!groups.length)
    return (
      <p className="text-sm text-slate-600">
        No international tournament records are linked to this player yet.
      </p>
    );
  return (
    <>
      {groups.map(({ label, played, rows }) => (
        <section
          key={label}
          aria-label={label}
          className="overflow-x-auto rounded-xl border border-slate-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-1 bg-slate-900 px-3 py-2 text-white">
            <h3 className="text-sm font-semibold">{label}</h3>
            <span className="text-xs text-slate-200">
              {played} {played === 1 ? "tournament" : "tournaments"} played
            </span>
          </div>
          <table className="w-full text-left text-xs tabular-nums sm:text-sm [&_td]:px-2 [&_td]:py-2 [&_th]:px-2 [&_th]:py-2">
            <caption className="sr-only">{label} tournament history</caption>
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Tournament</th>
                <th scope="col">Team</th>
                <th scope="col" className="text-right">
                  GP
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr
                  key={[row.year, row.tournament, row.team].join("/")}
                  className="even:bg-slate-50"
                >
                  <th scope="row">{row.year}</th>
                  <td>{row.tournament}</td>
                  <td>
                    <TeamFlag team={row.team} compact />
                  </td>
                  <td
                    className={
                      row.played
                        ? "text-right font-semibold text-emerald-800"
                        : "text-right text-slate-500"
                    }
                  >
                    {row.games}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p className="text-xs leading-5 text-slate-600">
        GP = games played. “Played” means participation is confirmed but the
        exact count is unavailable. Roster-only and did-not-play entries are
        excluded from totals.
      </p>
    </>
  );
}
