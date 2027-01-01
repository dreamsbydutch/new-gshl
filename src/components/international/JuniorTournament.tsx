"use client";
import { useJuniorTournament } from "@gshl-hooks/features/useJuniorTournament";
import { TeamFlag } from "./TeamFlag";

import type {
  InternationalSideProps,
  LogProps,
  StandingsProps,
  RoundProps,
} from "@gshl-lib/types/international-props";
import {
  tournamentDateFormat,
  tournamentTimeFormat,
} from "@gshl-utils/features/international";
const modernTable =
  "w-full border-collapse text-center text-xs tabular-nums sm:text-sm";
const thClass =
  "border-b border-slate-200 bg-slate-50/90 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const tdClass = "border-b border-slate-100 px-2 py-1.5";
const sectionHeading =
  "mb-3 flex items-baseline justify-between border-b border-slate-200 pb-1.5 text-lg font-bold tracking-tight text-slate-900";

function Side({ game, index }: InternationalSideProps) {
  const team = index ? game.away : game.home;
  return team ? (
    <span
      className={
        game.result && game.scores![index]! > game.scores![1 - index]!
          ? "font-semibold text-slate-950"
          : "text-slate-700"
      }
    >
      <TeamFlag team={team} />
    </span>
  ) : (
    <span className="text-slate-400">TBD</span>
  );
}

function Log({ games, title }: LogProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className={modernTable}>
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            <th className={thClass}>ET</th>
            <th className={`${thClass} text-right`}>Home</th>
            <th className={thClass}>Score</th>
            <th className={`${thClass} text-left`}>Away</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {games.map((g) => (
            <tr
              key={g.row}
              className={
                g.clock
                  ? "bg-emerald-50/70"
                  : "transition-colors even:bg-slate-50/50 hover:bg-sky-50/40"
              }
            >
              <td
                className={`${tdClass} whitespace-nowrap text-xs text-slate-500`}
              >
                {tournamentDateFormat.format(g.start)} ·{" "}
                {tournamentTimeFormat.format(g.start)}
              </td>
              <td className={`${tdClass} whitespace-nowrap text-right`}>
                <Side game={g} index={0} />
              </td>
              <td className={`${tdClass} whitespace-nowrap`}>
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-900">
                  {g.scores?.join("–") ?? "vs"}
                  {g.result?.ot && (
                    <span className="rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-800">
                      {g.result.ot}
                    </span>
                  )}
                </span>
                {g.clock && (
                  <small className="mt-0.5 flex items-center justify-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    {g.clock}
                  </small>
                )}
              </td>
              <td className={`${tdClass} whitespace-nowrap text-left`}>
                <Side game={g} index={1} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Standings({ pool }: StandingsProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className={modernTable}>
        <caption className="sr-only">Group {pool.name} standings</caption>
        <thead>
          <tr>
            {[
              "#",
              "Team",
              "GP",
              "W",
              "OTW",
              "OTL",
              "L",
              "GF",
              "GA",
              "GD",
              "Pts",
              "Outlook",
            ].map((h) => (
              <th
                key={h}
                className={`${thClass} ${h === "Team" ? "text-left" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {pool.rows.map((r, i) => {
            const lockedSeed = r.minRank === r.maxRank;
            const outlookLabel =
              r.status === "relegation"
                ? "Relegation"
                : r.status === "clinched"
                  ? lockedSeed
                    ? `Locked ${r.minRank}${pool.name}`
                    : `QF (${r.minRank}–${r.maxRank})`
                  : `${r.minRank}–${r.maxRank}`;
            const outlookBadge =
              r.status === "relegation"
                ? "bg-rose-100 text-rose-800 font-semibold"
                : r.status === "clinched"
                  ? lockedSeed
                    ? "bg-emerald-100 text-emerald-900 font-semibold"
                    : "bg-emerald-50 text-emerald-800 font-medium"
                  : "bg-slate-100 text-slate-600";
            return (
              <tr
                key={r.team}
                className="transition-colors even:bg-slate-50/50 hover:bg-sky-50/40"
              >
                <td
                  className={`${tdClass} border-l-4 font-semibold text-slate-600 ${
                    i === 4 ? "border-l-rose-400" : "border-l-emerald-400"
                  }`}
                >
                  {i + 1}
                </td>
                <td className={`${tdClass} whitespace-nowrap text-left`}>
                  <TeamFlag team={r.team} />
                </td>
                <td className={tdClass}>{r.gp}</td>
                <td className={tdClass}>{r.w}</td>
                <td className={tdClass}>{r.ow}</td>
                <td className={tdClass}>{r.ol}</td>
                <td className={tdClass}>{r.l}</td>
                <td className={tdClass}>{r.gf}</td>
                <td className={tdClass}>{r.ga}</td>
                <td
                  className={`${tdClass} font-medium ${
                    r.diff > 0
                      ? "text-emerald-700"
                      : r.diff < 0
                        ? "text-rose-700"
                        : "text-slate-500"
                  }`}
                >
                  {r.diff > 0 ? "+" : ""}
                  {r.diff}
                </td>
                <td
                  className={`${tdClass} bg-slate-50/80 font-bold text-slate-950`}
                >
                  {r.points}
                </td>
                <td
                  className={`${tdClass} whitespace-nowrap`}
                  title={`Max ${r.maxPoints} pts`}
                >
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[11px] ${outlookBadge}`}
                  >
                    {outlookLabel}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Round({ game, label, accent = "slate" }: RoundProps) {
  const headCls =
    accent === "gold"
      ? "bg-amber-50 text-amber-950 border-amber-200"
      : accent === "bronze"
        ? "bg-orange-50 text-orange-950 border-orange-200"
        : "bg-slate-50 text-slate-700 border-slate-200";
  return (
    <div className="shadow-xs overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
      <div
        className={`flex items-center justify-between border-b px-2.5 py-1 text-xs font-semibold ${headCls}`}
      >
        <span>
          {label} · {tournamentDateFormat.format(game.start)},{" "}
          {tournamentTimeFormat.format(game.start)}
        </span>
        {game.result?.ot && (
          <span className="rounded bg-white/80 px-1.5 text-[10px] font-bold text-sky-800">
            {game.result.ot}
          </span>
        )}
      </div>
      {[0, 1].map((i) => {
        const won =
          Boolean(game.result) && game.scores![i]! > game.scores![1 - i]!;
        return (
          <div
            key={i}
            className={`flex items-center justify-between border-t border-slate-100 px-2.5 py-1.5 first:border-t-0 ${
              won ? "bg-emerald-50/40" : ""
            }`}
          >
            <Side game={game} index={i} />
            <b
              className={`tabular-nums ${won ? "text-slate-950" : "text-slate-500"}`}
            >
              {game.scores?.[i]}
            </b>
          </div>
        );
      })}
      {game.clock && (
        <div className="flex items-center gap-1.5 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          Live · {game.clock}
        </div>
      )}
    </div>
  );
}

export function JuniorTournament() {
  const { tournament, failed, at } = useJuniorTournament();
  if (!tournament) return <p role="status">Loading tournament…</p>;
  const { pools, games, finished } = tournament;
  const live = games.filter((g) => g.clock);
  const next = games.find((g) => !g.result && !g.clock);
  return (
    <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-sm sm:p-6">
      <header className="space-y-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">
              2027 World Junior Championship
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Edmonton &amp; Red Deer, Canada · Dec 26, 2026 – Jan 5, 2027 · All
              times Eastern
            </p>
          </div>
          <span
            className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
            role="status"
          >
            {finished} / 29 final
            {at ? " · Updated " + tournamentTimeFormat.format(at) : ""}
          </span>
        </div>
        {failed && (
          <p
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            Score updates unavailable. Results may be incomplete.
          </p>
        )}
        <nav
          aria-label="Tournament contents"
          className="flex flex-wrap gap-1.5"
        >
          {["Group A", "Group B", "Relegation", "Playoffs"].map((label) => (
            <a
              key={label}
              href={"#" + label.replace(" ", "-")}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
            >
              {label}
            </a>
          ))}
        </nav>
        {(live.length > 0 || next) && (
          <div className="max-w-xl pt-1">
            <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {live.length > 0 && (
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              )}
              {live.length ? "In progress" : "Next game"}
            </h3>
            <Log games={live.length ? live : [next!]} title="Scoreboard" />
          </div>
        )}
      </header>
      <div className="grid gap-6 xl:grid-cols-2">
        {pools.map((pool) => (
          <section
            key={pool.name}
            id={"Group-" + pool.name}
            className="min-w-0"
          >
            <h2 className={sectionHeading}>
              <span>Group {pool.name}</span>
              <span className="text-xs font-normal text-slate-500">
                {pool.city}
              </span>
            </h2>
            <Standings pool={pool} />
            <p className="my-2 text-xs text-slate-500">
              1–4 Quarterfinals · 5 Relegation · Outlooks reflect all remaining
              3-point outcomes.
            </p>
            <details open>
              <summary className="mb-2 cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-sky-800 hover:text-sky-950">
                Game log ({pool.games.length})
              </summary>
              <Log title={"Group " + pool.name} games={pool.games} />
            </details>
          </section>
        ))}
      </div>
      <section id="Relegation">
        <h2 className={sectionHeading}>
          <span>Relegation</span>
        </h2>
        <div className="max-w-xl">
          <Log title="Relegation" games={[games[20]!]} />
        </div>
      </section>
      <section id="Playoffs">
        <h2 className={sectionHeading}>
          <span>Playoff bracket</span>
        </h2>
        <p className="mb-3 text-xs text-slate-600">
          Quarterfinals · 1A vs 4B, 2A vs 3B, 1B vs 4A, 2B vs 3A. Semifinals ·
          highest remaining seed vs lowest, then the two middle seeds.
        </p>
        {games.slice(21, 25).some((g) => !g.home) && finished > 0 && (
          <div className="mb-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Quarterfinal matchups (locked &amp; projected)
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {tournament.crossover.map((m) => (
                <div
                  key={m.seedA}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                    m.locked
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-slate-200 bg-slate-50/40"
                  }`}
                >
                  <span>
                    <span className="mr-1 text-xs font-medium text-slate-400">
                      {m.seedA}
                    </span>
                    <span className={m.lockedA ? "font-semibold" : ""}>
                      <TeamFlag team={m.teamA} />
                    </span>{" "}
                    <span className="text-slate-400">vs</span>{" "}
                    <span className="mr-1 text-xs font-medium text-slate-400">
                      {m.seedB}
                    </span>
                    <span className={m.lockedB ? "font-semibold" : ""}>
                      <TeamFlag team={m.teamB} />
                    </span>
                  </span>
                  {m.locked && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Locked
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          {[
            games.slice(21, 25),
            games.slice(25, 27),
            [games[28]!, games[27]!],
          ].map((round, i) => (
            <div key={i} className="flex flex-col">
              <h3 className="rounded-t-lg bg-slate-800 px-3 py-1.5 text-center text-xs font-semibold uppercase tracking-wide text-white">
                {["Quarterfinals", "Semifinals", "Medal games"][i]}
              </h3>
              <div className="flex grow flex-col justify-around gap-2.5 rounded-b-lg border border-t-0 border-slate-200 bg-slate-50/50 p-2.5">
                {round.map((game, j) => (
                  <Round
                    key={game.row}
                    game={game}
                    accent={i === 2 ? (j ? "bronze" : "gold") : "slate"}
                    label={
                      i === 2
                        ? j
                          ? "Bronze"
                          : "Gold"
                        : (i ? "SF" : "QF") + (j + 1)
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <footer className="border-t border-slate-200 pt-2 text-xs text-slate-500">
        Scores via theScore ·{" "}
        <a
          className="text-sky-800 underline"
          href="https://www.iihf.com/tournaments/2027/iihf-world-junior-championship-2027/games"
        >
          Official IIHF schedule
        </a>
      </footer>
    </article>
  );
}
