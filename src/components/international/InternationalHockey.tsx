"use client";
import { TeamFlag, teamLabel } from "./TeamFlag";
import { EditionView } from "./EditionView";
import dynamic from "next/dynamic";
import { Globe2, Medal, Minus, Plus, Shield, Trophy } from "lucide-react";
import { Fragment, useState } from "react";
import { PageContextNavigation } from "@gshl-nav";
import { cn } from "@gshl-utils";
import { useInternationalHockey } from "@gshl-hooks/features/useInternationalHockey";
import {
  competitionNames,
  edition,
  historyFinishes,
  phaseName,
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
    <section
      className={
        grid
          ? card
          : "space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-sm sm:p-6"
      }
    >
      <div
        className={
          grid
            ? "flex flex-wrap items-center justify-between gap-3 p-4"
            : "flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3"
        }
      >
        <div className="max-w-2xl">
          <h2
            className={
              grid
                ? "text-lg font-bold text-slate-950"
                : "text-2xl font-bold tracking-tight text-slate-950"
            }
          >
            {title}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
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
          <p className="mt-1 text-xs text-slate-600">
            {grid ? (
              <>
                The first block shows {teamLabel(focus)}’s record against each
                row. All other columns show the row team’s results. Group totals
                count each team’s games.
              </>
            ) : (
              <>
                Select any year to open its tournament page. Numbers in
                parentheses show series wins.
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
        className={
          grid
            ? "max-h-[75vh] overflow-auto focus-visible:outline-sky-600"
            : "max-h-[75vh] overflow-auto rounded-lg border border-slate-200 focus-visible:outline-sky-600"
        }
      >
        <table
          className={
            grid
              ? "w-full border-separate border-spacing-0 whitespace-nowrap text-center text-xs tabular-nums text-slate-800"
              : "w-full border-collapse whitespace-nowrap text-center text-xs tabular-nums text-slate-900 sm:text-sm"
          }
        >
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
                  <thead className="sticky top-0 z-20 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
                    <tr>
                      {["Year", "Tournament", "Teams", ...finishes].map(
                        (label) => (
                          <th
                            key={label}
                            scope="col"
                            className={
                              label === "Year"
                                ? "sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                                : "border-b border-l border-slate-200 bg-slate-50 p-0 font-semibold"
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
                  <tbody className="divide-y divide-slate-100">
                    {m.history.map((row) => (
                      <tr
                        key={row.year}
                        className="transition-colors even:bg-slate-50/50 hover:bg-sky-50/40"
                      >
                        <th
                          scope="row"
                          className="sticky left-0 border-r border-slate-200 bg-white px-3 py-1.5"
                        >
                          <button
                            className="font-bold text-sky-800 hover:underline"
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
                          <td className="border-l border-slate-100 px-3 py-1.5 text-left text-slate-700">
                            {row.title}
                          </td>
                        )}
                        {collapsed.has("Teams") ? (
                          foldedCell("Teams")
                        ) : (
                          <td className="border-l border-slate-100 px-2 py-1.5 text-slate-600">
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
                                "border-l border-slate-100 px-2 py-1.5 " +
                                (i === 0
                                  ? "bg-amber-50/70 font-semibold text-amber-950"
                                  : finishes[i] === "Relegated"
                                    ? "bg-rose-50/60"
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
                                            ? "rounded-full bg-rose-100 px-1.5 py-0.5 font-bold text-rose-900"
                                            : "px-1"
                                        }
                                      >
                                        <TeamFlag team={t.team} compact />
                                        {t.label.slice(t.team.length)}
                                      </span>
                                    ))
                                  : (
                                      <span className="text-slate-300">–</span>
                                    )}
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
const wikiTable =
  "w-full border-collapse text-center text-xs tabular-nums sm:text-sm [&_td]:border-b [&_td]:border-slate-100 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border-b [&_th]:border-slate-200 [&_th]:bg-slate-50/90 [&_th]:px-2 [&_th]:py-2 [&_th]:text-[11px] [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-slate-500";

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
      <table className={wikiTable}>
        <caption className="sr-only">
          Team records for the selected games
        </caption>
        <thead>
          <tr>
            {["#", "Team", "GP", "W-L-T", goalsLabel, "Pts", "Win %"].map(
              (label) => (
                <th key={label} scope="col">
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
              className={r.team === team ? "bg-sky-50" : "even:bg-slate-50"}
            >
              <td className="bg-slate-100 font-semibold">{i + 1}</td>
              <td className="whitespace-nowrap text-left">
                <button
                  className="text-sky-900 hover:underline"
                  aria-pressed={team === r.team}
                  onClick={() => select(team === r.team ? "" : r.team)}
                >
                  <TeamFlag team={r.team} />
                </button>
              </td>
              <td>{r.gp}</td>
              <td className="whitespace-nowrap">
                {[r.wins, r.losses, r.ties].join("-")}
              </td>
              <td className="whitespace-nowrap">
                <Goals gf={r.gf} ga={r.ga} />
              </td>
              <td className="bg-slate-50 font-bold">{r.points}</td>
              <td>{r.winPct.toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultsTable({
  games,
  select,
}: {
  games: InternationalGame[];
  select: (team: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className={wikiTable}>
        <caption className="sr-only">Game results</caption>
        <thead>
          <tr>
            <th>Year</th>
            <th>Round</th>
            <th>Team</th>
            <th>Score</th>
            <th>Team</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g) => (
            <tr key={g.id} className="even:bg-slate-50">
              <td className="whitespace-nowrap">{g.year}</td>
              <td className="whitespace-nowrap text-xs text-slate-600">
                {phaseName(g.phase)}
              </td>
              <td className="whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => select(g.teamA.team)}
                  className={
                    (g.teamA.result === "W" ? "font-bold " : "") +
                    "hover:underline"
                  }
                >
                  <TeamFlag team={g.teamA.team} />
                </button>
              </td>
              <td className="whitespace-nowrap font-bold">
                {g.teamA.score}–{g.teamB.score}
                {g.ot ? ` ${g.ot}` : ""}
                {g.note && (
                  <small className="block font-normal text-slate-500">
                    {g.note}
                  </small>
                )}
              </td>
              <td className="whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => select(g.teamB.team)}
                  className={
                    (g.teamB.result === "W" ? "font-bold " : "") +
                    "hover:underline"
                  }
                >
                  <TeamFlag team={g.teamB.team} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MedalTable({
  medals,
  competition,
}: Pick<ReturnType<typeof useInternationalHockey>, "medals" | "competition">) {
  const [expanded, setExpanded] = useState("");
  const juniors = competition === "world-juniors";
  const maxTotal = Math.max(
    1,
    ...medals.map((r) => r.gold.length + r.silver.length + r.bronze.length),
  );
  return (
    <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-sm sm:p-6">
      <header className="border-b border-slate-200 pb-3">
        <h2 className="text-2xl font-bold tracking-tight text-slate-950">
          {competitionNames[competition]} · All-time medals
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Ranked by gold, then silver, then bronze. Select any country to view
          its medal years.
        </p>
      </header>
      {!medals.length ? (
        <p className="py-2 text-slate-600">No medal results yet.</p>
      ) : (
        <div className="max-w-3xl overflow-x-auto rounded-lg border border-slate-200">
          <table className={wikiTable}>
            <caption className="sr-only">All-time medals by team</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th className="text-left" scope="col">
                  Team
                </th>
                <th className="!bg-amber-50 !text-amber-900" scope="col">
                  Gold
                </th>
                <th className="!bg-slate-100 !text-slate-700" scope="col">
                  Silver
                </th>
                <th className="!bg-orange-50 !text-orange-900" scope="col">
                  Bronze
                </th>
                <th scope="col">Total</th>
                <th className="hidden w-36 text-left sm:table-cell" scope="col">
                  Share
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {medals.map((r, i) => {
                const total =
                  r.gold.length + r.silver.length + r.bronze.length;
                return (
                  <Fragment key={r.team}>
                    <tr className="transition-colors even:bg-slate-50/50 hover:bg-sky-50/40">
                      <td className="font-semibold text-slate-500">{i + 1}</td>
                      <td className="whitespace-nowrap text-left">
                        <button
                          aria-expanded={expanded === r.team}
                          className="text-left font-semibold text-slate-900 transition-colors hover:text-sky-800 hover:underline"
                          onClick={() =>
                            setExpanded(expanded === r.team ? "" : r.team)
                          }
                        >
                          <span
                            aria-hidden="true"
                            className="mr-1.5 inline-block w-3 text-slate-400"
                          >
                            {expanded === r.team ? "−" : "+"}
                          </span>
                          <TeamFlag team={r.team} />
                        </button>
                      </td>
                      <td className="bg-amber-50/50 font-semibold text-amber-950">
                        {r.gold.length}
                      </td>
                      <td className="bg-slate-50/70 text-slate-800">
                        {r.silver.length}
                      </td>
                      <td className="bg-orange-50/50 text-orange-950">
                        {r.bronze.length}
                      </td>
                      <td className="font-bold text-slate-950">{total}</td>
                      <td className="hidden sm:table-cell">
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          {r.gold.length > 0 && (
                            <span
                              className="bg-amber-400"
                              style={{
                                width: `${(r.gold.length / maxTotal) * 100}%`,
                              }}
                            />
                          )}
                          {r.silver.length > 0 && (
                            <span
                              className="bg-slate-400"
                              style={{
                                width: `${(r.silver.length / maxTotal) * 100}%`,
                              }}
                            />
                          )}
                          {r.bronze.length > 0 && (
                            <span
                              className="bg-orange-400"
                              style={{
                                width: `${(r.bronze.length / maxTotal) * 100}%`,
                              }}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                    {expanded === r.team && (
                      <tr>
                        <td
                          colSpan={7}
                          className="bg-slate-50/80 px-4 py-2.5 text-left text-xs leading-6"
                        >
                          {(["gold", "silver", "bronze"] as const).map(
                            (color) =>
                              r[color].length > 0 && (
                                <p key={color}>
                                  <strong className="mr-2 capitalize">
                                    {color}:
                                  </strong>
                                  {r[color].join(", ")}
                                </p>
                              ),
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <footer className="space-y-1 border-t border-slate-200 pt-3 text-xs leading-5 text-slate-500">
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
      </footer>
    </article>
  );
}

const INTERNATIONAL_CATEGORIES = [
  { key: "best-on-best", label: "Best-on-Best", icon: Globe2 },
  { key: "world-championship", label: "World Championships", icon: Trophy },
  { key: "world-juniors", label: "World Juniors", icon: Medal },
  { key: "u18", label: "U18", icon: Shield },
] as const;

export function InternationalHockey() {
  const m = useInternationalHockey();
  const { change, competition } = m;
  const activeCategory = [
    "world-championship",
    "world-juniors",
    "u18",
  ].includes(competition)
    ? competition
    : "best-on-best";

  return (
    <div className="font-varela">
      <PageContextNavigation
        ariaLabel="International hockey navigation"
        mobileRows={2}
        className="border-b border-slate-200/90 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-center px-2 py-1 sm:px-3">
          <div className="grid min-w-0 flex-1 grid-cols-4 gap-0.5 rounded-lg bg-slate-100/90 p-0.5 lg:max-w-2xl">
            {INTERNATIONAL_CATEGORIES.map(({ key, label, icon: Icon }) => {
              const active = activeCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => change("competition", key)}
                  className={cn(
                    "flex min-h-8 items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none",
                    active
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:bg-white/70 hover:text-slate-950",
                  )}
                >
                  <Icon
                    className={cn(
                      "hidden h-3.5 w-3.5 shrink-0 sm:block",
                      active ? "text-white" : "text-slate-500",
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div
          role="group"
          aria-label="International views"
          className="border-t border-slate-100 bg-slate-50/60"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 sm:px-3">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center justify-start gap-0.5 overflow-x-auto sm:gap-1.5 lg:justify-center">
              {m.views.map(([key, label]) => {
                const active = m.view === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => change("view", key)}
                    className={cn(
                      "relative flex min-h-8 shrink-0 items-center justify-center border-b-2 px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 sm:px-3.5 motion-reduce:transition-none",
                      active
                        ? "border-slate-900 font-semibold text-slate-950"
                        : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PageContextNavigation>
      <main
        aria-labelledby="international-page-heading"
        className="mx-auto max-w-7xl space-y-4 px-3 py-5 text-slate-950 sm:px-6"
      >
        <h1 id="international-page-heading" className="sr-only">
          International hockey · {competitionNames[competition]}
        </h1>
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
            <p className="border border-slate-300 bg-white p-6" role="status">
              No games match these filters. Try another year or opponent.
            </p>
          ) : m.editionLayout ? (
            <EditionView
              title={edition(competition, Number(m.year))}
              layout={m.editionLayout}
              selectTeam={(t) => change("team", t)}
            />
          ) : (
            <article className="grid items-start gap-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-sm sm:p-6 xl:grid-cols-[1.2fr_1.4fr]">
              <section className="min-w-0">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 pb-2">
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    Team records
                  </h2>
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
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <Records
                    records={m.records}
                    select={(t) => change("team", t)}
                    team={m.team}
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Select a team to filter games. 3 pts regulation win, 2 pts
                  OT/SO win, 1 pt OT/SO loss, 2 pts tie.
                </p>
              </section>
              <section className="min-w-0">
                <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">
                    Game log
                  </h2>
                  <span
                    role="status"
                    className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600"
                  >
                    {m.total.toLocaleString("en-US")}{" "}
                    {m.total === 1 ? "game" : "games"}
                  </span>
                </div>
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <ResultsTable
                    games={m.results}
                    select={(t) => change("team", t)}
                  />
                </div>
                {m.results.length < m.total && (
                  <button
                    className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50"
                    onClick={() =>
                      change("limit", String(m.results.length + 30))
                    }
                  >
                    Show more games ({m.results.length} of {m.total})
                  </button>
                )}
              </section>
            </article>
          )}
        </>
      )}
      </main>
    </div>
  );
}
