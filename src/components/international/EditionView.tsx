"use client";
import { TeamFlag } from "./TeamFlag";
import { phaseName } from "@gshl-utils/features/international";
import type {
  EditionLayout,
  EditionPool,
  PoolStandingRow,
} from "@gshl-utils/features/international";
import type { InternationalGame } from "@gshl-lib/types/international";

const modernTable =
  "w-full border-collapse text-center text-xs tabular-nums sm:text-sm";
const thClass =
  "border-b border-slate-200 bg-slate-50/90 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const tdClass = "border-b border-slate-100 px-2 py-1.5";
const sectionHeading =
  "mb-3 flex items-baseline justify-between border-b border-slate-200 pb-1.5 text-lg font-bold tracking-tight text-slate-900";

function Side({
  side,
  onSelect,
}: {
  side: InternationalGame["teamA"];
  onSelect?: (team: string) => void;
}) {
  const cls =
    side.result === "W" ? "font-semibold text-slate-950" : "text-slate-600";
  if (!onSelect) {
    return (
      <span className={cls}>
        <TeamFlag team={side.team} />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onSelect(side.team)}
      className={`${cls} transition-colors hover:text-sky-800 hover:underline`}
    >
      <TeamFlag team={side.team} />
    </button>
  );
}

function GameLogTable({
  games,
  title,
  showPhase = false,
  selectTeam,
}: {
  games: InternationalGame[];
  title: string;
  showPhase?: boolean;
  selectTeam?: (team: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className={modernTable}>
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            {showPhase && <th className={thClass}>Round</th>}
            <th className={`${thClass} text-right`}>Team</th>
            <th className={thClass}>Score</th>
            <th className={`${thClass} text-left`}>Team</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {games.map((g) => (
            <tr
              key={g.id}
              className="transition-colors even:bg-slate-50/50 hover:bg-sky-50/40"
            >
              {showPhase && (
                <td className={`${tdClass} whitespace-nowrap text-xs text-slate-500`}>
                  {phaseName(g.phase)}
                </td>
              )}
              <td className={`${tdClass} whitespace-nowrap text-right`}>
                <Side side={g.teamA} onSelect={selectTeam} />
              </td>
              <td className={`${tdClass} whitespace-nowrap`}>
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-900">
                  {g.teamA.score}–{g.teamB.score}
                  {g.ot && (
                    <span className="rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-800">
                      {g.ot}
                    </span>
                  )}
                </span>
                {g.note && (
                  <small className="mt-0.5 block text-[11px] font-normal text-slate-500">
                    {g.note}
                  </small>
                )}
              </td>
              <td className={`${tdClass} whitespace-nowrap text-left`}>
                <Side side={g.teamB} onSelect={selectTeam} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StandingsTable({
  rows,
  hasTies,
  caption,
  selectTeam,
}: {
  rows: PoolStandingRow[];
  hasTies: boolean;
  caption: string;
  selectTeam?: (team: string) => void;
}) {
  const headers = hasTies
    ? ["#", "Team", "GP", "W", "OTW", "T", "OTL", "L", "GF", "GA", "GD", "Pts"]
    : ["#", "Team", "GP", "W", "OTW", "OTL", "L", "GF", "GA", "GD", "Pts"];
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className={modernTable}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {headers.map((h) => (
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
          {rows.map((r, i) => (
            <tr
              key={r.team}
              className="transition-colors even:bg-slate-50/50 hover:bg-sky-50/40"
            >
              <td className={`${tdClass} font-semibold text-slate-500`}>
                {i + 1}
              </td>
              <td className={`${tdClass} whitespace-nowrap text-left`}>
                {selectTeam ? (
                  <button
                    type="button"
                    onClick={() => selectTeam(r.team)}
                    className="font-medium text-slate-900 transition-colors hover:text-sky-800 hover:underline"
                  >
                    <TeamFlag team={r.team} />
                  </button>
                ) : (
                  <TeamFlag team={r.team} />
                )}
              </td>
              <td className={tdClass}>{r.gp}</td>
              <td className={tdClass}>{r.w}</td>
              <td className={tdClass}>{r.ow}</td>
              {hasTies && <td className={tdClass}>{r.t}</td>}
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
              <td className={`${tdClass} bg-slate-50/80 font-bold text-slate-950`}>
                {r.points}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PoolSection({
  pool,
  selectTeam,
}: {
  pool: EditionPool;
  selectTeam?: (team: string) => void;
}) {
  const id = pool.name.replace(/\s+/g, "-");
  return (
    <section id={id} className="min-w-0">
      <h2 className={sectionHeading}>
        <span>{pool.name}</span>
        <span className="text-xs font-normal text-slate-500">
          {pool.rows.length} teams · {pool.games.length} games
        </span>
      </h2>
      <StandingsTable
        rows={pool.rows}
        hasTies={pool.hasTies}
        caption={`${pool.name} standings`}
        selectTeam={selectTeam}
      />
      <details open className="mt-3">
        <summary className="mb-2 cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-sky-800 hover:text-sky-950">
          Game log ({pool.games.length})
        </summary>
        <GameLogTable
          games={pool.games}
          title={`${pool.name} game log`}
          selectTeam={selectTeam}
        />
      </details>
    </section>
  );
}

function BracketBox({
  game,
  label,
  accent = "slate",
  selectTeam,
}: {
  game: InternationalGame;
  label: string;
  accent?: "slate" | "gold" | "bronze";
  selectTeam?: (team: string) => void;
}) {
  const headCls =
    accent === "gold"
      ? "bg-amber-50 text-amber-950 border-amber-200"
      : accent === "bronze"
        ? "bg-orange-50 text-orange-950 border-orange-200"
        : "bg-slate-50 text-slate-700 border-slate-200";
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-xs">
      <div
        className={`flex items-center justify-between border-b px-2.5 py-1 text-xs font-semibold ${headCls}`}
      >
        <span>{label}</span>
        {game.ot && (
          <span className="rounded bg-white/80 px-1.5 py-0.2 text-[10px] font-bold text-sky-800">
            {game.ot}
          </span>
        )}
      </div>
      {[game.teamA, game.teamB].map((side) => (
        <div
          key={side.team}
          className={`flex items-center justify-between gap-2 border-t border-slate-100 px-2.5 py-1.5 first:border-t-0 ${
            side.result === "W" ? "bg-emerald-50/40" : ""
          }`}
        >
          <Side side={side} onSelect={selectTeam} />
          <span
            className={`tabular-nums ${
              side.result === "W"
                ? "font-bold text-slate-950"
                : "text-slate-500"
            }`}
          >
            {side.score}
          </span>
        </div>
      ))}
    </div>
  );
}

export function EditionView({
  title,
  layout,
  selectTeam,
}: {
  title: string;
  layout: EditionLayout;
  selectTeam: (team: string) => void;
}) {
  const navItems = [
    ...layout.prelim.map((p) => p.name),
    ...layout.groups.map((p) => p.name),
    ...(layout.championship ? [layout.championship.name] : []),
    ...(layout.consolation.length ? ["Consolation"] : []),
    ...(layout.summit.length ? ["Series games"] : []),
    ...(layout.relegation ? ["Relegation"] : []),
    ...(layout.playoffs ? ["Playoffs"] : []),
  ];

  const goldGame = layout.playoffs?.medals.find((g) => g.phase === "gold");
  const bronzeGame = layout.playoffs?.medals.find((g) => g.phase === "bronze");
  const goldWinner =
    goldGame &&
    (goldGame.teamA.result === "W" ? goldGame.teamA.team : goldGame.teamB.team);
  const silverWinner =
    goldGame &&
    (goldGame.teamA.result === "W" ? goldGame.teamB.team : goldGame.teamA.team);
  const bronzeWinner =
    bronzeGame &&
    (bronzeGame.teamA.result === "W"
      ? bronzeGame.teamA.team
      : bronzeGame.teamB.team);
  const podiumCards = [
    goldWinner
      ? {
          medal: "Gold",
          team: goldWinner,
          cls: "border-amber-200 bg-amber-50/70 text-amber-950",
        }
      : null,
    silverWinner
      ? {
          medal: "Silver",
          team: silverWinner,
          cls: "border-slate-200 bg-slate-50 text-slate-900",
        }
      : null,
    bronzeWinner
      ? {
          medal: "Bronze",
          team: bronzeWinner,
          cls: "border-orange-200 bg-orange-50/70 text-orange-950",
        }
      : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);

  const bracketCols = layout.playoffs
    ? [
        ...(layout.playoffs.firstRound.length
          ? [
              {
                title: "First round",
                games: layout.playoffs.firstRound,
                label: (_g: InternationalGame, i: number) => `R1-${i + 1}`,
              },
            ]
          : []),
        ...(layout.playoffs.quarters.length
          ? [
              {
                title: "Quarterfinals",
                games: layout.playoffs.quarters,
                label: (_g: InternationalGame, i: number) => `QF${i + 1}`,
              },
            ]
          : []),
        ...(layout.playoffs.semis.length
          ? [
              {
                title: "Semifinals",
                games: layout.playoffs.semis,
                label: (_g: InternationalGame, i: number) => `SF${i + 1}`,
              },
            ]
          : []),
        ...(layout.playoffs.medals.length
          ? [
              {
                title: "Medal games",
                games: layout.playoffs.medals,
                label: (g: InternationalGame, i: number) =>
                  g.phase === "gold"
                    ? layout.playoffs!.medals.filter((m) => m.phase === "gold")
                        .length > 1
                      ? `Final G${i + 1}`
                      : "Gold Medal"
                    : "Bronze Medal",
              },
            ]
          : []),
      ]
    : [];

  return (
    <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-sm sm:p-6">
      <header className="space-y-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            {title}
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            {layout.total} {layout.total === 1 ? "game" : "games"}
          </span>
        </div>
        {podiumCards.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-3">
            {podiumCards.map((p) => (
              <button
                key={p.medal}
                type="button"
                onClick={() => selectTeam(p.team)}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors hover:brightness-95 ${p.cls}`}
              >
                <span className="text-xs font-semibold uppercase tracking-wide opacity-75">
                  {p.medal}
                </span>
                <span className="font-bold">
                  <TeamFlag team={p.team} />
                </span>
              </button>
            ))}
          </div>
        )}
        {navItems.length > 1 && (
          <nav
            aria-label="Tournament sections"
            className="flex flex-wrap gap-1.5"
          >
            {navItems.map((label) => (
              <a
                key={label}
                href={`#${label.replace(/\s+/g, "-")}`}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
              >
                {label}
              </a>
            ))}
          </nav>
        )}
      </header>

      {layout.prelim.length > 0 && (
        <div
          className={
            layout.prelim.length > 1 ? "grid gap-6 xl:grid-cols-2" : ""
          }
        >
          {layout.prelim.map((pool) => (
            <PoolSection key={pool.name} pool={pool} selectTeam={selectTeam} />
          ))}
        </div>
      )}

      {layout.groups.length > 0 && (
        <div
          className={
            layout.groups.length > 1 ? "grid gap-6 xl:grid-cols-2" : ""
          }
        >
          {layout.groups.map((pool) => (
            <PoolSection key={pool.name} pool={pool} selectTeam={selectTeam} />
          ))}
        </div>
      )}

      {layout.championship && (
        <PoolSection pool={layout.championship} selectTeam={selectTeam} />
      )}

      {layout.consolation.length > 0 && (
        <section id="Consolation" className="max-w-xl">
          <h2 className={sectionHeading}>
            <span>Consolation</span>
          </h2>
          <GameLogTable
            games={layout.consolation}
            title="Consolation games"
            selectTeam={selectTeam}
          />
        </section>
      )}

      {layout.summit.length > 0 && (
        <section id="Series-games" className="max-w-xl">
          <h2 className={sectionHeading}>
            <span>Series games</span>
          </h2>
          <GameLogTable
            games={layout.summit}
            title="Series games"
            selectTeam={selectTeam}
          />
        </section>
      )}

      {layout.relegation && (
        <section id="Relegation" className="max-w-2xl">
          <h2 className={sectionHeading}>
            <span>Relegation</span>
            <span className="text-xs font-normal text-slate-500">
              {layout.relegation.games.length}{" "}
              {layout.relegation.games.length === 1 ? "game" : "games"}
            </span>
          </h2>
          {layout.relegation.rows.length > 0 && (
            <div className="mb-3">
              <StandingsTable
                rows={layout.relegation.rows}
                hasTies={layout.relegation.hasTies}
                caption="Relegation standings"
                selectTeam={selectTeam}
              />
            </div>
          )}
          <GameLogTable
            games={layout.relegation.games}
            title="Relegation games"
            selectTeam={selectTeam}
          />
        </section>
      )}

      {layout.playoffs && (
        <section id="Playoffs">
          <h2 className={sectionHeading}>
            <span>Playoff bracket</span>
          </h2>
          {bracketCols.length > 0 && (
            <div
              className={`grid gap-4 ${
                bracketCols.length >= 4
                  ? "md:grid-cols-2 xl:grid-cols-4"
                  : bracketCols.length === 3
                    ? "md:grid-cols-3"
                    : bracketCols.length === 2
                      ? "md:grid-cols-2"
                      : "max-w-sm"
              }`}
            >
              {bracketCols.map((col) => (
                <div key={col.title} className="flex flex-col">
                  <h3 className="rounded-t-lg bg-slate-800 px-3 py-1.5 text-center text-xs font-semibold uppercase tracking-wide text-white">
                    {col.title}
                  </h3>
                  <div className="flex grow flex-col justify-around gap-2.5 rounded-b-lg border border-t-0 border-slate-200 bg-slate-50/50 p-2.5">
                    {col.games.map((game, j) => (
                      <BracketBox
                        key={game.id}
                        game={game}
                        label={col.label(game, j)}
                        accent={
                          game.phase === "gold"
                            ? "gold"
                            : game.phase === "bronze"
                              ? "bronze"
                              : "slate"
                        }
                        selectTeam={selectTeam}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {layout.playoffs.placement.length > 0 && (
            <div className="mt-4 max-w-xl">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Placement games
              </h3>
              <GameLogTable
                games={layout.playoffs.placement}
                title="Placement games"
                showPhase
                selectTeam={selectTeam}
              />
            </div>
          )}
        </section>
      )}
    </article>
  );
}
