"use client";
import { TeamFlag } from "./TeamFlag";
import { teamLabel } from "@gshl-utils/features/international";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useInternationalRosters } from "@gshl-hooks/features/useInternationalRosters";
import {
  formatHockeyRating,
  formatTeamHockeyRating,
} from "@gshl-utils/domain/hockey-ratings";
import { RATING_NAMES } from "@gshl-utils/domain/rating-names";
import type { PlayerProps } from "@gshl-lib/types/international-props";

const cardSides = [
  ["offense", "OFF"],
  ["defense", "DEF"],
  ["powerPlay", "PP"],
  ["penaltyKill", "PK"],
] as const;

function Player({ player: p }: PlayerProps) {
  if (!p)
    return (
      <div className="grid min-h-16 place-items-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500">
        Open
      </div>
    );
  const breakdowns = p.sides
    ? cardSides.flatMap(([key, short]) => {
        const value = p.sides?.[key];
        return value == null ? [] : [{ key, short, value }];
      })
    : [];
  return (
    <PlayerProfileTrigger
      playerId={p.id}
      name={p.playerName}
      className="flex h-full min-h-16 w-full flex-col justify-between gap-1 rounded-lg border border-slate-200 bg-white p-1.5 text-left hover:border-sky-500 hover:bg-sky-50 sm:p-2"
    >
      <span className="flex w-full items-start justify-between gap-1.5">
        <span className="text-xs font-semibold text-slate-950 [overflow-wrap:anywhere] sm:text-sm">
          {p.playerName}
          {p.country && (
            <span className="ml-1 text-[10px] font-normal text-slate-500">
              <TeamFlag team={p.country} compact />
            </span>
          )}
          {p.estimatedCountry && (
            <sup
              className="ml-0.5 text-slate-600"
              title="Provisional team for a dual national"
              aria-label="Provisional team for a dual national"
            >
              †
            </sup>
          )}
          {p.adjusted && (
            <span className="text-amber-700" aria-label="Adjusted position">
              {" "}
              *
            </span>
          )}
        </span>
        <span
          className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 text-xs font-bold tabular-nums text-sky-900"
          title={RATING_NAMES.hockeyTalent.description}
        >
          <span className="sr-only">{RATING_NAMES.hockeyTalent.label} </span>
          {formatHockeyRating(p.rating)}
        </span>
      </span>
      <span className="text-[11px] text-slate-500">
        {p.nhlTeam.join("/")} ·{" "}
        {p.position === "D"
          ? (p.hand ?? "D")
          : p.positions.join("/") || p.position}
      </span>
      {breakdowns.length > 0 && (
        <span className="flex flex-wrap gap-1 pt-0.5">
          {breakdowns.map(({ key, short, value }) => (
            <span
              key={key}
              title={RATING_NAMES[key].description}
              className="inline-flex items-baseline gap-0.5 rounded bg-slate-100 px-1 py-0.5 text-[10px] tabular-nums text-slate-700"
            >
              <span className="font-medium text-slate-500">{short}</span>
              <span className="font-semibold text-slate-900">
                {formatHockeyRating(value)}
              </span>
            </span>
          ))}
        </span>
      )}
    </PlayerProfileTrigger>
  );
}
const columns = [
  ["count", "Players"],
  ["forward", "Forwards"],
  ["defence", "Defence"],
  ["goalie", "Goalies"],
  ["total", "Team"],
  ["veterans", "Veterans"],
] as const;

function RosterOverview({
  model: m,
}: {
  model: ReturnType<typeof useInternationalRosters>;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <fieldset className="flex flex-wrap items-center gap-1 p-3">
        <legend className="sr-only">Filter by roster level</legend>
        <span
          aria-hidden="true"
          className="mr-2 text-sm font-semibold text-slate-700"
        >
          Roster level
        </span>
        {["All", ...m.rosterLevels].map((level) => (
          <button
            key={level}
            type="button"
            aria-pressed={
              level === "All" ? !m.levels.length : m.levels.includes(level)
            }
            onClick={() => m.toggleLevel(level === "All" ? undefined : level)}
            className="min-h-10 min-w-10 rounded-lg bg-slate-100 px-3 text-sm font-semibold text-slate-700 aria-pressed:bg-sky-900 aria-pressed:text-white"
          >
            {level}
          </button>
        ))}
      </fieldset>
      <div className="overflow-x-auto rounded-xl">
        <table className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm [&_td]:px-3 [&_td]:py-2">
          <caption className="sr-only">
            Projected team strength by position
          </caption>
          <thead className="bg-slate-900 text-white">
            <tr>
              <th
                scope="col"
                className="sticky left-0 bg-slate-900 px-3 text-left"
              >
                Team
              </th>
              {columns.map(([key, label]) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={
                    m.sort === key
                      ? m.ascending
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    className="min-h-11 px-3"
                    onClick={() => m.sortBy(key)}
                  >
                    {label}
                    {m.sort === key ? (m.ascending ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {m.overview.map((row) => (
              <tr
                key={row.country + row.name}
                className={
                  row.country === "Europe" || row.country === "North America"
                    ? "bg-sky-50"
                    : "bg-white hover:bg-slate-50"
                }
              >
                <th scope="row" className="sticky left-0 bg-inherit text-left">
                  {row.hasLineup ? (
                    <button
                      className="px-3 py-3 font-semibold text-sky-900 hover:underline"
                      onClick={() => m.openTeam(row.country)}
                    >
                      <TeamFlag team={row.country} /> {row.name}
                    </button>
                  ) : (
                    <span className="block px-3 py-3 font-semibold text-slate-700">
                      <TeamFlag team={row.country} /> {row.name}
                    </span>
                  )}
                </th>
                {columns.map(([key]) => (
                  <td
                    key={key}
                    className={
                      key === "total"
                        ? "bg-sky-100/60 font-bold text-sky-950"
                        : ""
                    }
                  >
                    {key === "count"
                      ? row.count + "/23"
                      : key === "veterans"
                        ? row.veterans
                        : formatTeamHockeyRating(row[key])}
                  </td>
                ))}
              </tr>
            ))}
            {!m.overview.length && (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  className="text-center text-slate-500"
                >
                  No teams qualify at the selected levels.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="p-3 text-xs text-slate-600">
        Ratings are the average Hockey Talent of all 23 spots, or of each
        position&apos;s spots. Open spots count as 30 (a non-NHL baseline).
        Veterans have played at least one Best-on-Best tournament. Select an A
        or B team to see its lineup. Canada, USA, Sweden, Finland and Russia
        also show C and D teams here when they have at least 10 players each.
      </p>
    </div>
  );
}

function RosterPlayers({
  model: m,
}: {
  model: ReturnType<typeof useInternationalRosters>;
}) {
  const filterInput =
    "w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-normal text-slate-900";
  const sortColumns = [
    { key: "player", label: "Player", align: "left" },
    { key: "pos", label: "Pos", align: "left" },
    { key: "country", label: "Country", align: "left" },
    { key: "roster", label: "Roster", align: "left" },
    { key: "combined", label: "Combined", align: "left" },
    {
      key: "rating",
      label: RATING_NAMES.hockeyTalent.label,
      align: "right",
      title: RATING_NAMES.hockeyTalent.description,
    },
    ...cardSides.map(([key, short]) => ({
      key,
      label: short,
      align: "right" as const,
      title: RATING_NAMES[key].description,
    })),
  ] as const;

  const minFilters = [
    {
      key: "rating",
      label: "Min Hockey Talent",
      value: m.minRating,
      set: m.setMinRating,
    },
    {
      key: "offense",
      label: "Min Offense",
      value: m.minOffense,
      set: m.setMinOffense,
    },
    {
      key: "defense",
      label: "Min Defense",
      value: m.minDefense,
      set: m.setMinDefense,
    },
    {
      key: "powerPlay",
      label: "Min Power Play (0 for any rated)",
      value: m.minPowerPlay,
      set: m.setMinPowerPlay,
    },
    {
      key: "penaltyKill",
      label: "Min Penalty Kill (0 for any rated)",
      value: m.minPenaltyKill,
      set: m.setMinPenaltyKill,
    },
  ] as const;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span role="status" className="font-medium text-slate-700">
          {m.playerCount} players
        </span>
        {m.hasPlayerFilters && (
          <button
            type="button"
            onClick={m.resetPlayerFilters}
            className="text-xs font-semibold text-sky-800 hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-xs sm:text-sm [&_td]:p-2 [&_th]:p-2">
          <caption className="sr-only">
            National and combined projected roster assignments
          </caption>
          <thead className="bg-slate-100">
            <tr>
              {sortColumns.map((col) => {
                const active = m.playerSort === col.key;
                return (
                  <th
                    scope="col"
                    key={col.key}
                    className={col.align === "right" ? "text-right" : ""}
                    title={"title" in col ? col.title : undefined}
                    aria-sort={
                      active
                        ? m.playerAsc
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => m.sortPlayersBy(col.key)}
                      className="inline-flex items-center gap-1 font-semibold hover:text-sky-900"
                    >
                      {col.label}
                      {active ? (m.playerAsc ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
            <tr className="border-t border-slate-200 bg-slate-50">
              <th>
                <input
                  type="search"
                  aria-label="Filter by player"
                  placeholder="Player…"
                  className={filterInput + " min-w-32"}
                  value={m.search}
                  onChange={(e) => m.setSearch(e.target.value)}
                />
              </th>
              <th>
                <select
                  aria-label="Filter by position"
                  className={filterInput}
                  value={m.position}
                  onChange={(e) => m.setPosition(e.target.value)}
                >
                  <option value="">All</option>
                  <option value="F">F</option>
                  <option value="C">C</option>
                  <option value="LW">LW</option>
                  <option value="RW">RW</option>
                  <option value="D">D</option>
                  <option value="G">G</option>
                </select>
              </th>
              <th>
                <select
                  aria-label="Filter by country"
                  className={filterInput}
                  value={m.filter}
                  onChange={(e) => m.setFilter(e.target.value)}
                >
                  <option value="">All</option>
                  {m.countries.map((c) => (
                    <option key={c} value={c}>
                      {teamLabel(c)}
                    </option>
                  ))}
                </select>
              </th>
              <th>
                <select
                  aria-label="Filter by roster"
                  className={filterInput}
                  value={m.rosterFilter}
                  onChange={(e) => m.setRosterFilter(e.target.value)}
                >
                  <option value="">All</option>
                  <option value="any">A or B</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="none">None</option>
                </select>
              </th>
              <th>
                <select
                  aria-label="Filter by combined team"
                  className={filterInput}
                  value={m.combinedFilter}
                  onChange={(e) => m.setCombinedFilter(e.target.value)}
                >
                  <option value="">All</option>
                  <option value="any">Any</option>
                  <option value="Europe A">Europe A</option>
                  <option value="Europe B">Europe B</option>
                  <option value="North America A">North America A</option>
                  <option value="North America B">North America B</option>
                  <option value="none">None</option>
                </select>
              </th>
              {minFilters.map((f) => (
                <th key={f.key} className="text-right">
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label={f.label}
                    title={f.label}
                    placeholder="Min"
                    className={filterInput + " w-16 text-right tabular-nums"}
                    value={f.value}
                    onChange={(e) => f.set(e.target.value)}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {m.players.map(({ player: p, country, national, combined }) => (
              <tr key={p.id}>
                <th scope="row">
                  <PlayerProfileTrigger
                    playerId={p.id}
                    name={p.playerName}
                    className="text-left text-sky-900 hover:underline"
                  >
                    {p.playerName}
                  </PlayerProfileTrigger>
                </th>
                <td>
                  {p.position === "F" && p.positions.length
                    ? p.positions.join("/")
                    : p.position}
                </td>
                <td>
                  <button
                    className="hover:underline"
                    onClick={() => m.openTeam(country)}
                  >
                    <TeamFlag team={country} compact />
                    {p.estimatedCountry ? " †" : ""}
                  </button>
                </td>
                <td>{national ?? "—"}</td>
                <td>
                  {combined ? (
                    <button
                      className="text-sky-900 hover:underline"
                      onClick={() => m.openTeam(combined.team)}
                    >
                      <TeamFlag team={combined.team} /> {combined.tier}
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-right font-semibold tabular-nums">
                  {formatHockeyRating(p.rating)}
                </td>
                {cardSides.map(([key]) => (
                  <td key={key} className="text-right tabular-nums">
                    {formatHockeyRating(p.sides?.[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m.playerCount === 0 && <p>No players match these filters.</p>}
      {m.players.length < m.playerCount && (
        <button
          className="w-full rounded-lg bg-slate-100 p-3 text-sm font-semibold"
          onClick={m.showMore}
        >
          Show more players
        </button>
      )}
    </div>
  );
}

export function ProjectedRosters() {
  const model = useInternationalRosters();
  const {
    isLoading,
    stale,
    error,
    retry,
    rosters,
    country,
    countries,
    select,
    includeEstimates,
    setIncludeEstimates,
  } = model;
  if (error)
    return (
      <div role="alert">
        {error}{" "}
        <button className="underline" onClick={retry}>
          Retry NHL projections
        </button>
      </div>
    );
  if (isLoading)
    return <p role="status">Loading active NHL players and hockey ratings…</p>;
  if (stale)
    return (
      <p role="alert">
        Projected rosters are waiting for this season&apos;s hockey ratings.
      </p>
    );
  if (!country)
    return <p>No rated NHL players with country data are available.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="max-w-2xl">
          <h2 className="text-xl font-bold">
            {model.view === "Lineups" && (
              <>
                <TeamFlag team={country} /> ·{" "}
              </>
            )}
            Projected rosters
          </h2>
          <div className="my-3 flex flex-wrap gap-1">
            {["Overview", "Lineups", "Players"].map((view) => (
              <button
                key={view}
                aria-pressed={model.view === view}
                onClick={() => model.setView(view)}
                className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold aria-pressed:bg-slate-900 aria-pressed:text-white"
              >
                {view}
              </button>
            ))}
          </div>
          <p className="text-sm text-slate-600">
            Europe draws from European countries other than Sweden, Finland,
            Czechia and Russia. North America draws from Canada and USA outside
            their A rosters. The number beside each player is their Hockey
            Talent.
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer text-sm font-semibold">
              Selection rules
            </summary>
            <p className="mt-1 text-sm text-slate-600">
              Each roster takes the next 13 forwards, 7 defenders and 3 goalies
              by Hockey Talent, ensuring at least four forwards with Penalty Kill
              ratings when available (still led by overall rating). Tournament
              experience and age do not affect selection. With enough centres,
              the lineup favours strong centres on each line, moves surplus
              centres to wing to keep top forwards in the top six, and pairs one
              bottom-six line (Line 3 or Line 4, based on centre profile) as a
              defensive shutdown unit. Shooting hand guides wing assignments.
            </p>
            <p className="mt-2 text-xs text-slate-600">
              Teams use international appearances and hockey nationality
              records. † marks a dual national whose team is provisional.
              Shooting hand estimates defence side when unlisted. * marks a
              fill-in or off-side assignment.
            </p>
          </details>
          <label className="mt-3 flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4"
              checked={includeEstimates}
              onChange={(e) => setIncludeEstimates(e.target.checked)}
            />
            Include provisional dual nationals
          </label>
        </div>
        {model.view === "Lineups" && (
          <label className="text-xs font-semibold text-slate-600">
            Team
            <select
              value={country}
              onChange={(e) => select(e.target.value)}
              className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950"
            >
              {countries.map((c) => (
                <option key={c} value={c}>
                  {teamLabel(c)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {model.view === "Overview" ? (
        <RosterOverview model={model} />
      ) : model.view === "Players" ? (
        <RosterPlayers model={model} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rosters.map((r) => (
            <article
              key={r.name}
              className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
            >
              <header
                className={
                  "flex items-center justify-between px-4 py-3 text-white " +
                  (r.name === "A" ? "bg-slate-950" : "bg-sky-900")
                }
              >
                <h3 className="font-bold">
                  <TeamFlag team={country} /> {r.name}
                </h3>
                <span className="text-xs font-semibold">
                  {formatTeamHockeyRating(r.totals.total)} team talent
                </span>
                <span className="text-xs font-semibold">
                  {r.count} / 23 players
                </span>
              </header>
              <div className="space-y-4 p-2 sm:p-4">
                {[
                  {
                    title: "Forwards",
                    cols: r.forwards,
                    depth: 4,
                    extra: r.extraForward,
                    openSlot: "C",
                  },
                  {
                    title: "Defence",
                    cols: r.defence,
                    depth: 3,
                    extra: r.extraDefender,
                    openSlot: "LD",
                  },
                  {
                    title: "Goalies",
                    cols: ["G1", "G2", "G3"].map((slot, i) => ({
                      slot,
                      players: [r.goalies[i]],
                    })),
                    depth: 1,
                  },
                ].map(({ title, cols, depth, extra, openSlot }) => {
                  const labels = cols.map((c) => c.slot);
                  return (
                    <div key={title}>
                      <h4 className="mb-1 text-sm font-bold">{title}</h4>
                      <div
                        className={
                          "grid gap-1.5 sm:gap-2 " +
                          (labels.length === 2 ? "grid-cols-2" : "grid-cols-3")
                        }
                      >
                        {labels.map((label) => (
                          <div
                            key={label}
                            className="text-center text-xs font-bold tracking-wider text-slate-500"
                          >
                            {label}
                          </div>
                        ))}
                        {Array.from({ length: depth }, (_, i) =>
                          labels.map((label, j) => (
                            <Player
                              key={label + i}
                              player={cols[j]?.players[i]}
                            />
                          )),
                        )}
                        {openSlot && (
                          <div
                            style={{
                              gridColumnStart:
                                labels.indexOf(extra?.slot ?? openSlot) + 1,
                            }}
                          >
                            <span className="sr-only">
                              {openSlot === "C"
                                ? "13th forward"
                                : "7th defenceman"}
                            </span>
                            <Player player={extra} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
