"use client";
import { TeamFlag, teamLabel } from "./TeamFlag";
import dynamic from "next/dynamic";
import { Globe2, Minus, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { useInternationalHockey } from "@gshl-hooks/features/useInternationalHockey";
import {
  competitionNames,
  edition,
  historyFinishes,
  nhlOlympicYears,
  phaseName,
  tournamentGroups,
} from "@gshl-utils/features/international";
import type {
  InternationalGame,
  InternationalRecord,
} from "@gshl-lib/types/international";

const JuniorTournament = dynamic(() =>
  import("./JuniorTournament").then((m) => m.JuniorTournament),
);
const ProjectedRosters = dynamic(
  () => import("./ProjectedRosters").then((m) => m.ProjectedRosters),
  {
    loading: () => <p role="status">Loading roster projections…</p>,
  },
);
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
const groupColors = {
  "Big Six": "bg-orange-50",
  Cinderellas: "bg-emerald-50",
  "Division 2": "bg-pink-50",
  "Combined teams": "bg-indigo-50",
};
const goalsLabel = "GF / GA (±)";
function Goals({
  gf,
  ga,
}: {
  gf: number | null | undefined;
  ga: number | null | undefined;
}) {
  if (gf == null || ga == null)
    return <span className="text-slate-400">–</span>;
  const diff = gf - ga;
  return (
    <>
      {gf} / {ga}{" "}
      <span
        className={
          "font-bold " +
          (diff > 0
            ? "text-emerald-800"
            : diff < 0
              ? "text-red-700"
              : "text-slate-600")
        }
      >
        ({diff > 0 ? "+" : ""}
        {diff})
      </span>
    </>
  );
}
function ArchiveTables({
  model: m,
}: {
  model: ReturnType<typeof useInternationalHockey>;
}) {
  const { grid, focus } = m;
  const sections =
    grid?.sections.map(({ key, title, fields }) => {
      const size = fields[2] === "T" ? 3 : 2;
      return {
        key,
        title,
        size,
        fields: [
          fields.slice(0, size).join("-"),
          ...fields
            .slice(size)
            .filter((f) => f !== "GA")
            .map((f) => (f === "GF" ? goalsLabel : f)),
        ],
      };
    }) ?? [];
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  function sectionButton(key: string, label: string) {
    const closed = collapsed.has(key);
    const Icon = closed ? Plus : Minus;
    const action = (closed ? "Expand " : "Collapse ") + label;
    return (
      <button
        type="button"
        aria-expanded={!closed}
        aria-label={action}
        title={action}
        className={
          "flex w-full items-center justify-center gap-1 hover:bg-sky-700 focus-visible:outline-2 focus-visible:-outline-offset-2 " +
          (closed
            ? "min-h-14 flex-col bg-slate-700 px-1 text-[10px] text-sky-100"
            : "min-h-10 px-2")
        }
        onClick={() =>
          setCollapsed((previous) => {
            const next = new Set(previous);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          })
        }
      >
        <Icon size={14} aria-hidden="true" />
        {closed
          ? label
              .split(" ")
              .map((word) => word.slice(0, 3))
              .join(" ")
          : label}
      </button>
    );
  }
  const foldedCell = (key: string) => (
    <td
      key={key}
      className="border-b border-l border-slate-200 bg-slate-100/80"
    />
  );
  const title = grid
    ? m.view === "groups"
      ? "All-time records by opponent group"
      : "All-time records by round"
    : "Tournament history";
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-bold text-slate-950">{title}</h2>
          <p className="mt-1 text-xs text-slate-600">
            Select a column heading to collapse or expand it.
            {collapsed.size > 0 && (
              <button
                type="button"
                className="ml-2 font-semibold text-sky-800 underline"
                onClick={() => setCollapsed(new Set())}
              >
                Expand all
              </button>
            )}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {grid ? (
              <>
                The first block shows {teamLabel(focus)}’s record against each
                row. All other columns show the row team’s results. Group totals
                count each team’s games.
              </>
            ) : (
              <>
                Select a year to see its games. Numbers in parentheses show
                series wins. Teams without a recorded finish or knockout exit
                appear under Other teams.
              </>
            )}
          </p>
        </div>
        <label className="text-xs font-semibold text-slate-600">
          {grid ? "Compare against" : "Highlight team"}
          <select
            className={selectStyle}
            value={focus}
            onChange={(e) => m.change("focus", e.target.value)}
          >
            {m.teams.map((t) => (
              <option key={t} value={t}>
                {teamLabel(t)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        role="region"
        aria-label={title}
        tabIndex={0}
        className="max-h-[70vh] overflow-auto focus-visible:outline-sky-600"
      >
        <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-center text-xs tabular-nums text-slate-800">
          <caption className="sr-only">{title}</caption>
          {grid ? (
            <>
              <thead className="sticky top-0 z-20 bg-slate-900 text-white">
                <tr>
                  <th
                    scope="col"
                    rowSpan={2}
                    className="sticky left-0 z-10 bg-slate-900 px-3 text-left"
                  >
                    Team
                  </th>
                  {sections.map((s) => (
                    <th
                      key={s.key}
                      scope={collapsed.has(s.key) ? "col" : "colgroup"}
                      rowSpan={collapsed.has(s.key) ? 2 : 1}
                      colSpan={collapsed.has(s.key) ? 1 : s.fields.length}
                      className={
                        "border-l border-white/20 p-0 " +
                        (s.key === "vs" ? "bg-sky-800" : "")
                      }
                    >
                      {sectionButton(s.key, s.title)}
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-700">
                  {sections
                    .filter((s) => !collapsed.has(s.key))
                    .map((s) => (
                      <Fragment key={s.key}>
                        {s.fields.map((field) => (
                          <th
                            key={field}
                            scope="col"
                            className={
                              "px-2 py-1.5 " +
                              (field.startsWith("W-")
                                ? "border-l border-white/20"
                                : "")
                            }
                          >
                            {field}
                          </th>
                        ))}
                      </Fragment>
                    ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((r) => (
                  <tr
                    key={r.team}
                    className={
                      groupColors[r.group] +
                      (r.summary ? " font-bold" : "") +
                      " hover:brightness-95"
                    }
                  >
                    <th
                      scope="row"
                      className={
                        "sticky left-0 z-10 border-b border-slate-200 px-3 py-2 text-left " +
                        groupColors[r.group] +
                        (r.team === focus ? " text-rose-800" : "")
                      }
                    >
                      <TeamFlag team={r.team} />
                      <span className="block text-[10px] font-medium text-slate-600 sm:ml-2 sm:inline">
                        {r.summary ? "Total" : r.group}
                      </span>
                    </th>
                    {sections.map(({ key, size, fields }, i) => {
                      if (collapsed.has(key)) return foldedCell(key);
                      const values = r.cells[i]!;
                      const record =
                        values[0] === null
                          ? null
                          : values.slice(0, size).join("-");
                      return (
                        <Fragment key={key}>
                          {fields.map((field, j) => (
                            <td
                              key={field}
                              className={
                                "border-b border-slate-200 px-2 " +
                                (j === 0 ? "border-l border-l-slate-300" : "") +
                                (field === "Pts" ? "font-semibold" : "") +
                                (record === null ? "text-slate-400" : "")
                              }
                            >
                              {record === null ? (
                                "–"
                              ) : field === goalsLabel ? (
                                <Goals gf={values.at(-2)} ga={values.at(-1)} />
                              ) : field === "Pts" ? (
                                values[size]
                              ) : (
                                record
                              )}
                            </td>
                          ))}
                        </Fragment>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </>
          ) : (
            (() => {
              const finishes = historyFinishes(m.competition);
              return (
                <>
                  <thead className="sticky top-0 z-20 bg-slate-900 text-white">
                    <tr>
                      {["Year", "Tournament", "Teams", ...finishes].map(
                        (label) => (
                          <th
                            key={label}
                            scope="col"
                            className={
                              label === "Year"
                                ? "sticky left-0 bg-slate-900 px-3 py-3"
                                : "border-l border-white/20 p-0"
                            }
                          >
                            {label === "Year"
                              ? label
                              : sectionButton(label, label)}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {m.history.map((row) => (
                      <tr
                        key={row.year}
                        className="even:bg-slate-50 hover:bg-sky-50"
                      >
                        <th
                          scope="row"
                          className="sticky left-0 border-b border-slate-200 bg-white"
                        >
                          <button
                            className="min-h-11 px-3 font-bold text-sky-800 underline underline-offset-2"
                            onClick={() =>
                              m.change("edition", String(row.year))
                            }
                          >
                            {row.year}
                          </button>
                        </th>
                        {collapsed.has("Tournament") ? (
                          foldedCell("Tournament")
                        ) : (
                          <td className="border-b border-slate-200 px-3 text-left">
                            {row.title}
                          </td>
                        )}
                        {collapsed.has("Teams") ? (
                          foldedCell("Teams")
                        ) : (
                          <td className="border-b border-slate-200">
                            {row.count}
                          </td>
                        )}
                        {row.cells.map((teams, i) =>
                          collapsed.has(finishes[i]!) ? (
                            foldedCell(finishes[i]!)
                          ) : (
                            <td
                              key={finishes[i]}
                              className={
                                "border-b border-l border-slate-200 px-2 py-2 " +
                                (i === 0
                                  ? "bg-amber-50 font-bold"
                                  : finishes[i] === "Relegated"
                                    ? "bg-rose-50"
                                    : "")
                              }
                            >
                              <div className="mx-auto flex w-max max-w-64 flex-wrap justify-center gap-1">
                                {teams.length
                                  ? teams.map((t) => (
                                      <span
                                        key={t.team}
                                        className={
                                          t.team === focus
                                            ? "rounded bg-rose-100 px-1 font-bold text-rose-900"
                                            : "px-1"
                                        }
                                      >
                                        <TeamFlag team={t.team} compact />
                                        {t.label.slice(t.team.length)}
                                      </span>
                                    ))
                                  : "–"}
                              </div>
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </>
              );
            })()
          )}
        </table>
      </div>
      {grid && (
        <p className="p-3 text-xs text-slate-600">
          W / L / T = wins, losses and ties · Pts = archive points · GF / GA =
          goals for and against · – = no games
        </p>
      )}
    </section>
  );
}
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
            {["Team", "GP", "W-L-T", goalsLabel, "Pts", "Win %"].map(
              (label) => (
                <th
                  key={label}
                  scope="col"
                  className="bg-slate-100 px-2 py-3 first:sticky first:left-0 first:pl-4 first:text-left last:pr-4"
                >
                  {label}
                </th>
              ),
            )}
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
                  <TeamFlag team={r.team} />
                </button>
              </th>
              <td className="px-2">{r.gp}</td>
              <td className="px-2">{[r.wins, r.losses, r.ties].join("-")}</td>
              <td className="px-2">
                <Goals gf={r.gf} ga={r.ga} />
              </td>
              <td className="px-2 font-semibold">{r.points}</td>
              <td className="px-2 pr-4">{r.winPct.toFixed(1)}%</td>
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
          <TeamFlag team={g.teamA.team} />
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
          <TeamFlag team={g.teamB.team} />
        </span>
      </div>
      {g.note && <p className="mt-1 text-xs text-slate-500">{g.note}</p>}
    </li>
  );
}

function MedalTable({
  medals,
  competition,
}: Pick<ReturnType<typeof useInternationalHockey>, "medals" | "competition">) {
  const [expanded, setExpanded] = useState("");
  const juniors = competition === "world-juniors";
  return (
    <section className={card}>
      <div className="p-4 sm:p-6">
        <h2 className="text-xl font-bold">
          {competitionNames[competition]} · All-time medals
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Ranked by gold, then silver, then bronze. Select a team to see its
          medal years.
        </p>
      </div>
      {!medals.length ? (
        <p className="p-4">No medal results yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs tabular-nums sm:text-sm">
            <caption className="sr-only">All-time medals by team</caption>
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="pl-3 text-left sm:pl-6" scope="col">
                  Team
                </th>
                <th
                  className="bg-amber-100 px-1 py-3 text-amber-950"
                  scope="col"
                >
                  Gold
                </th>
                <th className="bg-slate-200 px-1 text-slate-900" scope="col">
                  Silver
                </th>
                <th className="bg-orange-100 px-1 text-orange-950" scope="col">
                  Bronze
                </th>
                <th className="px-2" scope="col">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {medals.map((r) => (
                <Fragment key={r.team}>
                  <tr className="border-t border-slate-100">
                    <th scope="row" className="pl-3 text-left sm:pl-6">
                      <button
                        aria-expanded={expanded === r.team}
                        className="min-h-11 text-left font-semibold text-sky-800 hover:underline"
                        onClick={() =>
                          setExpanded(expanded === r.team ? "" : r.team)
                        }
                      >
                        <span aria-hidden="true">
                          {expanded === r.team ? "−" : "+"}{" "}
                        </span>
                        <TeamFlag team={r.team} />
                      </button>
                    </th>
                    <td className="bg-amber-50">{r.gold.length}</td>
                    <td className="bg-slate-50">{r.silver.length}</td>
                    <td className="bg-orange-50">{r.bronze.length}</td>
                    <td className="font-bold">
                      {r.gold.length + r.silver.length + r.bronze.length}
                    </td>
                  </tr>
                  {expanded === r.team && (
                    <tr>
                      <td
                        colSpan={5}
                        className="bg-slate-50 px-4 py-3 text-left leading-6"
                      >
                        {(["gold", "silver", "bronze"] as const).map(
                          (color) =>
                            r[color].length > 0 && (
                              <p key={color}>
                                <strong className="mr-2 capitalize">
                                  {color}
                                </strong>
                                {r[color].join(", ")}
                              </p>
                            ),
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="space-y-1 border-t p-4 text-xs leading-5 text-slate-600">
        <p>
          {juniors ? (
            <>
              The 1977–1995 podiums come from the{" "}
              <a
                className="underline"
                href="https://content-delivery-api.iihf.com/media/upzdr0kh/2027-iihf-gr-5-nov.pdf"
              >
                IIHF record book
              </a>
              . Later medals come from the final and bronze games.
            </>
          ) : competition === "summit-series" ? (
            "Summit Series winners appear in History. No medals were awarded."
          ) : competition === "olympics" ? (
            "Only Olympic tournaments with NHL participation count toward these medals."
          ) : ["u18", "world-championship"].includes(competition) ? (
            "Medals cover archived editions only. Historical podiums follow the IIHF record book."
          ) : (
            "Champions and runners-up count as gold and silver, once per tournament. Bronze requires a third-place game. Summit Series results are excluded."
          )}
        </p>
        <p>
          Russia includes Soviet results. Czechia includes Czechoslovak results.
        </p>
      </div>
    </section>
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
        <label className="mt-5 block text-sm font-semibold">
          Competition
          <select
            className="mt-1 block min-h-11 w-full rounded-lg bg-white px-3 text-base text-slate-950 sm:max-w-sm"
            value={competition}
            onChange={(e) => change("competition", e.target.value)}
          >
            {tournamentGroups.map(({ label, events, combined }) => (
              <optgroup key={label} label={label}>
                {combined && (
                  <option value="best-on-best">All Best-on-Best events</option>
                )}
                {events.map((key) => (
                  <option key={key} value={key}>
                    {competitionNames[key]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {["world-championship", "olympics", "u18"].includes(competition) && (
          <p className="mt-2 text-sm text-slate-200">
            {competition === "u18"
              ? "Top division since 1999"
              : competition === "olympics"
                ? "NHL participation only · " + nhlOlympicYears.join(", ")
                : "Top division since 1972"}
          </p>
        )}
      </header>
      <div className="flex flex-wrap gap-x-2 border-b border-slate-200">
        {m.views.map(([key, label]) => (
          <button
            key={label}
            className="min-h-11 border-b-2 border-transparent px-3 text-sm font-semibold text-slate-600 aria-pressed:border-sky-700 aria-pressed:text-sky-800"
            aria-pressed={m.view === key}
            onClick={() => change("view", key)}
          >
            {label}
          </button>
        ))}
      </div>
      {m.signedOut ? (
        <p role="alert">Sign in again to access the archive.</p>
      ) : m.loading ? (
        <p role="status">Loading games…</p>
      ) : m.view === "tournament" ? (
        <JuniorTournament />
      ) : m.view === "rosters" ? (
        <ProjectedRosters />
      ) : !m.years.length ? (
        <p>No games have been added yet.</p>
      ) : m.grid || m.view === "history" ? (
        <ArchiveTables key={competition + m.view} model={m} />
      ) : m.view === "medals" ? (
        <MedalTable
          key={competition}
          competition={competition}
          medals={m.medals}
        />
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
                  <option key={t} value={t}>
                    {teamLabel(t)}
                  </option>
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
                    <option key={t} value={t}>
                      {teamLabel(t)}
                    </option>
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
