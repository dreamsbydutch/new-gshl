"use client";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useInternationalRosters } from "@gshl-hooks/features/useInternationalRosters";
import type { Candidate } from "@gshl-utils/features/international-rosters";
import { formatNhlWar } from "@gshl-utils/domain/nhl-war";

function Player({
  player: p,
}: {
  player?: Candidate & { adjusted?: boolean };
}) {
  if (!p)
    return (
      <div className="grid min-h-16 place-items-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500">
        Open
      </div>
    );
  return (
    <PlayerProfileTrigger
      playerId={p.id}
      name={p.playerName}
      className="flex h-full min-h-16 w-full flex-col justify-between gap-1 rounded-lg border border-slate-200 bg-white p-1.5 text-left hover:border-sky-500 hover:bg-sky-50 sm:p-2"
    >
      <span className="text-xs font-semibold text-slate-950 [overflow-wrap:anywhere] sm:text-sm">
        {p.playerName}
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
      <span className="flex w-full flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
        <span>
          {p.nhlTeam.join("/")} ·{" "}
          {p.position === "D"
            ? (p.hand ?? "D")
            : p.positions.join("/") || p.position}
        </span>
        <span className="font-bold tabular-nums text-sky-800">
          {formatNhlWar(p.rating, 2)}
        </span>
      </span>
    </PlayerProfileTrigger>
  );
}
export function ProjectedRosters() {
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
  } = useInternationalRosters();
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
    return <p role="status">Loading active NHL players and talent ratings…</p>;
  if (stale)
    return (
      <p role="alert">Projected NHL WAR is unavailable for this season.</p>
    );
  if (!country)
    return <p>No rated NHL players with country data are available.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="max-w-2xl">
          <h2 className="text-xl font-bold">{country} projected rosters</h2>
          <p className="mt-1 text-sm text-slate-600">
            GSHL projected NHL WAR leads selection for each roster of 13
            forwards, 7 defenders and 3 goalies. Pure centres get priority down
            the middle. Players eligible at both centre and wing stay on the
            wing unless a centre is needed. Extra centres play wing based on
            shooting hand.
          </p>
          <p className="mt-2 text-xs text-slate-600">
            Confirmed Best-on-Best appearances add up to 0.08 WAR for selection,
            and men’s Worlds add up to 0.02. Junior events don’t count.
            Newcomers under 21 in their country’s last Best-on-Best year keep
            their place against lower-rated veterans. Cards show unadjusted WAR.
          </p>
          <p className="mt-2 text-xs text-slate-600">
            Teams use international appearances and hockey nationality records.
            † marks a dual national whose team is provisional. Shooting hand
            estimates defence side when unlisted. * marks a fill-in or off-side
            assignment.
          </p>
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
        <label className="text-xs font-semibold text-slate-600">
          Country
          <select
            value={country}
            onChange={(e) => select(e.target.value)}
            className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950"
          >
            {countries.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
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
              <h3 className="font-bold">Projected roster {r.name}</h3>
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
    </section>
  );
}
