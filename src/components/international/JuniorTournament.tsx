"use client";
import { useJuniorTournament } from "@gshl-hooks/features/useJuniorTournament";
import { TeamFlag } from "./TeamFlag";

import type { Tournament, Game } from "@gshl-utils/features/junior-tournament";
const date = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "America/Toronto",
});
const time = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Toronto",
});
const table =
  "w-full border-collapse text-center text-xs tabular-nums sm:text-sm [&_td]:border [&_td]:border-slate-300 [&_td]:p-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-1.5";
function Side({ game, index }: { game: Game; index: number }) {
  const team = index ? game.away : game.home;
  return team ? (
    <span
      className={
        game.result && game.scores![index]! > game.scores![1 - index]!
          ? "font-bold"
          : ""
      }
    >
      <TeamFlag team={team} />
    </span>
  ) : (
    <span className="text-slate-500">TBD</span>
  );
}
function Log({ games, title }: { games: Game[]; title: string }) {
  return (
    <table className={table}>
      <caption className="sr-only">{title}</caption>
      <thead>
        <tr>
          <th>ET</th>
          <th>Home</th>
          <th>Score</th>
          <th>Away</th>
        </tr>
      </thead>
      <tbody>
        {games.map((g) => (
          <tr
            key={g.row}
            className={g.clock ? "bg-emerald-50" : "even:bg-slate-50"}
          >
            <td className="whitespace-nowrap text-xs">
              {date.format(g.start)}
              <br />
              {time.format(g.start)}
            </td>
            <td>
              <Side game={g} index={0} />
            </td>
            <td className="whitespace-nowrap font-bold">
              {g.scores?.join("–") ?? "vs"} {g.result?.ot}
              {g.clock && (
                <small className="block text-emerald-800">
                  Live · {g.clock}
                </small>
              )}
            </td>
            <td>
              <Side game={g} index={1} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Standings({ pool }: { pool: Tournament["pools"][number] }) {
  return (
    <div className="overflow-x-auto">
      <table className={table}>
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
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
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
            const outlookClass =
              r.status === "relegation"
                ? "font-semibold text-rose-800"
                : r.status === "clinched"
                  ? lockedSeed
                    ? "font-semibold text-emerald-800"
                    : "text-emerald-800"
                  : "text-slate-600";
            return (
              <tr key={r.team}>
                <td className={i === 4 ? "bg-rose-100" : "bg-emerald-100"}>
                  {i + 1}
                </td>
                <td className="whitespace-nowrap text-left">
                  <TeamFlag team={r.team} />
                </td>
                <td>{r.gp}</td>
                <td>{r.w}</td>
                <td>{r.ow}</td>
                <td>{r.ol}</td>
                <td>{r.l}</td>
                <td>{r.gf}</td>
                <td>{r.ga}</td>
                <td
                  className={
                    r.diff > 0
                      ? "text-emerald-800"
                      : r.diff < 0
                        ? "text-rose-800"
                        : ""
                  }
                >
                  {r.diff > 0 ? "+" : ""}
                  {r.diff}
                </td>
                <td className="bg-slate-50 font-bold">{r.points}</td>
                <td
                  className={`whitespace-nowrap text-xs ${outlookClass}`}
                  title={`Max ${r.maxPoints} pts`}
                >
                  {outlookLabel}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function Round({ game, label }: { game: Game; label: string }) {
  return (
    <div className="border border-slate-300 bg-white text-sm">
      <div className="bg-slate-100 px-2 py-1 text-xs font-semibold">
        {label} · {date.format(game.start)}, {time.format(game.start)}{" "}
        {game.result?.ot}
      </div>
      {[0, 1].map((i) => (
        <div
          key={i}
          className="flex justify-between border-t border-slate-200 px-2 py-1"
        >
          <Side game={game} index={i} />
          <b>{game.scores?.[i]}</b>
        </div>
      ))}
      {game.clock && (
        <div className="bg-emerald-50 px-2 text-xs text-emerald-800">
          Live · {game.clock}
        </div>
      )}
    </div>
  );
}
const heading = "mb-3 border-b border-slate-400 pb-1 font-serif text-2xl";
export function JuniorTournament() {
  const { tournament, failed, at } = useJuniorTournament();
  if (!tournament) return <p role="status">Loading tournament…</p>;
  const { pools, games, finished } = tournament;
  const live = games.filter((g) => g.clock);
  const next = games.find((g) => !g.result && !g.clock);
  return (
    <article className="space-y-6 bg-white p-2 text-sm text-slate-900 sm:p-4">
      <header>
        <h2 className={heading}>2027 World Junior Championship</h2>
        <p>
          Edmonton &amp; Red Deer, Canada · Dec 26, 2026 – Jan 5, 2027 · All
          times Eastern
        </p>
        <p className="mt-1 text-xs text-slate-600" role="status">
          {finished} of 29 games final ·{" "}
          {finished === 29
            ? "Tournament complete"
            : "Scores refresh every five minutes during games"}
          {at ? " · Checked " + time.format(at) : ""}
        </p>
        {failed && (
          <p role="alert" className="mt-1 text-amber-800">
            Score updates unavailable. Results may be incomplete.
          </p>
        )}
        <nav
          aria-label="Tournament contents"
          className="my-3 flex flex-wrap gap-x-4 gap-y-1 text-sky-800 underline"
        >
          {["Group A", "Group B", "Relegation", "Playoffs"].map((label) => (
            <a key={label} href={"#" + label.replace(" ", "-")}>
              {label}
            </a>
          ))}
        </nav>
        {(live.length > 0 || next) && (
          <div className="max-w-xl">
            <h3 className="mb-1 font-semibold">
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
            <h2 className={heading}>
              Group {pool.name}{" "}
              <span className="font-sans text-sm text-slate-600">
                · {pool.city}
              </span>
            </h2>
            <Standings pool={pool} />
            <p className="my-2 text-xs text-slate-600">
              1–4 Quarterfinals · 5 Relegation · Outlooks reflect all remaining
              3-point outcomes.
            </p>
            <details open>
              <summary className="mb-2 cursor-pointer font-semibold text-sky-900">
                Game log
              </summary>
              <Log title={"Group " + pool.name} games={pool.games} />
            </details>
          </section>
        ))}
      </div>
      <section id="Relegation">
        <h2 className={heading}>Relegation</h2>
        <div className="max-w-xl">
          <Log title="Relegation" games={[games[20]!]} />
        </div>
      </section>
      <section id="Playoffs">
        <h2 className={heading}>Playoff bracket</h2>
        <p className="mb-3">
          Quarterfinals · 1A vs 4B, 2A vs 3B, 1B vs 4A, 2B vs 3A. Semifinals ·
          highest remaining seed vs lowest, then the two middle seeds.
        </p>
        {games.slice(21, 25).some((g) => !g.home) && finished > 0 && (
          <div className="mb-4">
            <h3 className="mb-1 font-semibold">
              Quarterfinal matchups (locked &amp; projected)
            </h3>
            <div className="grid gap-1 sm:grid-cols-2">
              {tournament.crossover.map((m) => (
                <div
                  key={m.seedA}
                  className={`flex items-center justify-between gap-2 border px-2 py-1 ${
                    m.locked
                      ? "border-emerald-300 bg-emerald-50/50"
                      : "border-slate-200"
                  }`}
                >
                  <span>
                    <span className="mr-1 text-xs text-slate-500">
                      {m.seedA}
                    </span>
                    <span className={m.lockedA ? "font-semibold" : ""}>
                      <TeamFlag team={m.teamA} />
                    </span>{" "}
                    vs{" "}
                    <span className="mr-1 text-xs text-slate-500">
                      {m.seedB}
                    </span>
                    <span className={m.lockedB ? "font-semibold" : ""}>
                      <TeamFlag team={m.teamB} />
                    </span>
                  </span>
                  {m.locked && (
                    <span className="text-xs font-semibold text-emerald-800">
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
              <h3 className="bg-slate-800 py-1 text-center font-semibold text-white">
                {["Quarterfinals", "Semifinals", "Medal games"][i]}
              </h3>
              <div className="flex grow flex-col justify-around gap-2 pt-2">
                {round.map((game, j) => (
                  <Round
                    key={game.row}
                    game={game}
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
      <footer className="border-t border-slate-200 pt-2 text-xs text-slate-600">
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
