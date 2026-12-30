"use client";
import { Globe2 } from "lucide-react";
import { useInternationalHockey } from "@gshl-hooks/features/useInternationalHockey";
import { edition, phaseName } from "@gshl-utils/features/international";
import type {
  InternationalGame,
  InternationalRecord,
} from "@gshl-lib/types/international";

const sortLabels = {
  points: "Points",
  wins: "Wins",
  gp: "Games",
  diff: "Goal difference",
  gf: "Goals scored",
  winPct: "Win percentage",
};
const selectStyle =
  "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-950";
const card =
  "min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm";
function Records({
  records,
  select,
  team,
}: {
  records: InternationalRecord[];
  select: (value: string) => void;
  team: string;
}) {
  return (
    <div
      className="overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label="Scrollable team records"
    >
      <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <caption className="sr-only">
          Team records for the selected games
        </caption>
        <thead className="bg-slate-100 text-xs text-slate-600">
          <tr>
            {[
              "Team",
              "GP",
              "W",
              "L",
              "T",
              "GF",
              "GA",
              "+/-",
              "Pts",
              "Win %",
            ].map((label) => (
              <th
                key={label}
                scope="col"
                className="bg-slate-100 px-2 py-3 first:sticky first:left-0 first:pl-4 first:text-left last:pr-4"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((r, i) => (
            <tr
              key={r.team}
              className={
                r.team === team ? "bg-cyan-50" : "odd:bg-white even:bg-slate-50"
              }
            >
              <th
                scope="row"
                className="sticky left-0 bg-inherit pl-4 pr-2 text-left"
              >
                <button
                  className="min-h-11 text-sky-800 hover:underline"
                  aria-pressed={team === r.team}
                  onClick={() => select(team === r.team ? "" : r.team)}
                >
                  <span className="mr-2 inline-block w-5 font-normal text-slate-500">
                    {i + 1}
                  </span>
                  {r.team}
                </button>
              </th>
              {[
                r.gp,
                r.wins,
                r.losses,
                r.ties,
                r.gf,
                r.ga,
                r.diff > 0 ? "+" + r.diff : r.diff,
                r.points,
                r.winPct.toFixed(1) + "%",
              ].map((v, j) => (
                <td
                  key={j}
                  className="px-2 last:pr-4 data-[points=true]:font-bold"
                  data-points={j === 7}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Score({ game: g }: { game: InternationalGame }) {
  return (
    <li className="px-4 py-3">
      <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500">
        <span>
          {g.year} · {phaseName(g.phase)}
        </span>
        {g.ot && (
          <span className="rounded bg-cyan-50 px-2 py-0.5 font-bold text-cyan-800">
            {g.ot}
          </span>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
        <span
          className={g.teamA.result === "W" ? "font-bold" : "text-slate-600"}
        >
          {g.teamA.team}
        </span>
        <span className="rounded-md bg-slate-100 px-3 py-1 text-base font-bold tabular-nums">
          {g.teamA.score} – {g.teamB.score}
        </span>
        <span
          className={
            "text-right " +
            (g.teamB.result === "W" ? "font-bold" : "text-slate-600")
          }
        >
          {g.teamB.team}
        </span>
      </div>
      {g.note && <p className="mt-1 text-xs text-slate-500">{g.note}</p>}
    </li>
  );
}

export function InternationalHockey() {
  const m = useInternationalHockey();
  const { change, competition } = m;
  return (
    <main className="mx-auto max-w-7xl space-y-4 px-3 py-5 text-slate-950 sm:px-6">
      <header className="relative isolate overflow-hidden rounded-2xl bg-slate-950 p-5 text-white sm:p-8">
        <Globe2
          aria-hidden="true"
          strokeWidth={0.65}
          className="absolute -right-8 -top-16 -z-10 size-80 rotate-12 text-cyan-300/15"
        />
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">
          Game archive
        </p>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
          International hockey
        </h1>
        <div className="mt-5 inline-flex rounded-xl bg-white/10 p-1">
          {(["best-on-best", "world-juniors"] as const).map((c) => (
            <button
              key={c}
              aria-pressed={c === competition}
              onClick={() => {
                if (c !== competition) change("competition", c);
              }}
              className="min-h-11 rounded-lg px-3 text-sm font-semibold aria-pressed:bg-white aria-pressed:text-slate-950 sm:px-5"
            >
              {c === "best-on-best" ? "Best-on-Best" : "World Juniors"}
            </button>
          ))}
        </div>
      </header>
      {m.signedOut ? (
        <p role="alert">Sign in again to access the archive.</p>
      ) : m.loading ? (
        <p role="status">Loading games…</p>
      ) : !m.years.length ? (
        <p>No games have been added yet.</p>
      ) : (
        <>
          <section
            aria-label="Game filters"
            className={
              card +
              " grid grid-cols-2 items-end gap-3 p-4 text-xs font-semibold text-slate-600 md:grid-cols-[1.6fr_1fr_1fr_1fr_auto]"
            }
          >
            <label className="col-span-2 md:col-span-1">
              Tournament
              <select
                className={selectStyle}
                value={m.year || "all"}
                onChange={(e) => change("year", e.target.value)}
              >
                <option value="all">All years</option>
                {m.years.map((y) => (
                  <option key={y} value={y}>
                    {edition(competition, Number(y))}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Team
              <select
                className={selectStyle}
                value={m.team}
                onChange={(e) => change("team", e.target.value)}
              >
                <option value="">All teams</option>
                {m.teams.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Opponent
              <select
                disabled={!m.team}
                className={selectStyle + " disabled:bg-slate-100"}
                value={m.opponent}
                onChange={(e) => change("opponent", e.target.value)}
              >
                <option value="">Any opponent</option>
                {m.teams
                  .filter((t) => t !== m.team)
                  .map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
            </label>
            <label>
              Round
              <select
                className={selectStyle}
                value={m.phase}
                onChange={(e) => change("phase", e.target.value)}
              >
                <option value="">All rounds</option>
                {m.phases.map((p) => (
                  <option key={p} value={p}>
                    {phaseName(p)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="min-h-11 px-2 text-sm text-sky-800 hover:underline"
              onClick={() => change("reset", "")}
            >
              Reset filters
            </button>
          </section>
          {!m.total ? (
            <p className={card + " p-6"} role="status">
              No games match these filters. Try another year or opponent.
            </p>
          ) : (
            <div className="grid items-start gap-4 xl:grid-cols-[1.65fr_1fr]">
              <section className={card}>
                <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <h2 className="text-lg font-bold">Team records</h2>
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    Sort by
                    <select
                      className={selectStyle}
                      value={m.sort}
                      onChange={(e) => change("sort", e.target.value)}
                    >
                      {m.sorts.map((s) => (
                        <option key={s} value={s}>
                          {sortLabels[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <Records
                  records={m.records}
                  select={(t) => change("team", t)}
                  team={m.team}
                />
                <p className="border-t p-4 text-xs leading-5 text-slate-600">
                  Select a team to filter games. Records include every selected
                  round. Regulation wins earn 3 points, overtime and shootout
                  wins earn 2, and overtime and shootout losses earn 1. Ties
                  earn 2 per team.
                </p>
              </section>
              <section className={card}>
                <div className="flex items-center justify-between border-b p-4">
                  <h2 className="text-lg font-bold">Results</h2>
                  <span role="status" className="text-sm text-slate-600">
                    {m.total.toLocaleString("en-US")}{" "}
                    {m.total === 1 ? "game" : "games"}
                  </span>
                </div>
                <ol className="divide-y divide-slate-100">
                  {m.results.map((g) => (
                    <Score game={g} key={g.id} />
                  ))}
                </ol>
                {m.results.length < m.total && (
                  <button
                    className="min-h-12 w-full border-t text-sm font-bold text-sky-800 hover:bg-sky-50"
                    onClick={() =>
                      change("limit", String(m.results.length + 30))
                    }
                  >
                    Show more games ({m.results.length} of {m.total})
                  </button>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </main>
  );
}
