"use client";

import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useState } from "react";
import type { GSHLTeam, Season } from "@gshl-types";
import { useTeamPicks } from "@gshl-hooks/features/useTeamPicks";
import { DraftPickListSkeleton } from "@gshl-skeletons";
import { TeamDraftPickHistory } from "./TeamDraftPickHistory";

function PickTable({
  title,
  rows,
  playerById,
  outgoing = false,
}: {
  title: string;
  rows: ReturnType<typeof useTeamPicks>["inventory"]["owned"];
  playerById: ReturnType<typeof useTeamPicks>["playerById"];
  outgoing?: boolean;
}) {
  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-base font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-2 text-sm text-slate-500">
          No picks held for this draft.
        </p>
      ) : (
        <table className="w-full table-fixed text-left text-xs sm:text-sm">
          <caption className="sr-only">
            {title} by round and overall pick
          </caption>
          <thead className="border-y border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="w-12 px-1 py-2 sm:w-16">
                Round
              </th>
              <th scope="col" className="w-14 px-1 py-2 sm:w-16">
                Overall
              </th>
              <th scope="col" className="px-2 py-2">
                Selection
              </th>
              <th scope="col" className="w-[32%] px-2 py-2">
                {outgoing ? "Held by" : "Origin"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ pick, original, holder, acquired }) => {
              const player = pick.playerId
                ? playerById.get(pick.playerId)
                : undefined;
              const source = outgoing ? holder : original;
              const sourceLabel =
                source?.name ?? source?.abbr ?? "Unknown team";
              return (
                <tr key={pick.id}>
                  <th
                    scope="row"
                    className="px-1 py-2 font-medium tabular-nums"
                  >
                    {pick.round || "—"}
                  </th>
                  <td className="px-1 py-2 tabular-nums">
                    {Number(pick.pick) > 0 ? pick.pick : "TBD"}
                  </td>
                  <td className="break-words px-2 py-2">
                    {player ? (
                      <PlayerProfileTrigger
                        playerId={player.id}
                        name={player.fullName}
                      />
                    ) : pick.playerId ? (
                      "Player unavailable"
                    ) : (
                      "Available"
                    )}
                    {player?.nhlPos?.length ? (
                      <span className="block text-xs text-slate-500">
                        {player.nhlPos.join(" / ")}
                      </span>
                    ) : null}
                  </td>
                  <td className="break-words px-2 py-2 text-slate-600">
                    {outgoing || acquired
                      ? sourceLabel
                      : pick.isTraded && !original
                        ? "Origin unknown"
                        : "Own pick"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function PickInventory({
  team,
  teams,
  seasons,
}: {
  team: GSHLTeam;
  teams: GSHLTeam[];
  seasons: Season[];
}) {
  const view = useTeamPicks(team, teams, seasons);
  const { owned, available, outgoing, signings } = view.inventory;
  const next = available[0]?.pick;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="space-y-5" aria-labelledby="team-picks-heading">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="team-picks-heading" className="text-xl font-semibold">
            Draft picks
          </h2>
          <label className="flex items-center gap-2 text-sm">
            Draft season
            <select
              className="min-h-10 rounded-md border border-slate-300 bg-white px-2 font-semibold"
              value={view.season?.id ?? ""}
              onChange={(event) => view.selectSeason(event.target.value)}
              disabled={!view.seasonOptions.length}
            >
              {view.seasonOptions.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.name}
                </option>
              ))}
            </select>
          </label>
        </header>
        {view.isLoading ? (
          <DraftPickListSkeleton showHeader={false} />
        ) : (
          <>
            <dl className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 py-3">
              {[
                ["Available", available.length],
                ["Selected", owned.length - available.length],
                [
                  "Next pick",
                  next
                    ? Number(next.pick) > 0
                      ? "#" + next.pick
                      : "Round " + next.round
                    : "—",
                ],
              ].map(([label, value]) => (
                <div key={label} className="px-3 sm:px-4">
                  <dt className="text-xs text-slate-600">{label}</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <PickTable
              title="Team picks"
              rows={owned}
              playerById={view.playerById}
            />
            {outgoing.length > 0 && (
              <PickTable
                title="Traded away"
                rows={outgoing}
                playerById={view.playerById}
                outgoing
              />
            )}
            {signings.length > 0 && (
              <section>
                <h3 className="text-base font-semibold">Signings</h3>
                <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-200 text-sm">
                  {signings.map(({ pick }) => (
                    <li key={pick.id} className="py-2">
                      {pick.playerId ? (
                        <PlayerProfileTrigger
                          playerId={pick.playerId}
                          name={
                            view.playerById.get(pick.playerId)?.fullName ??
                            "Player unavailable"
                          }
                        />
                      ) : (
                        "Unfilled signing slot"
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export function TeamPicks(props: {
  team: GSHLTeam;
  teams: GSHLTeam[];
  seasons: Season[];
}) {
  const [inventoryOpen, setInventoryOpen] = useState(false);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <TeamDraftPickHistory
        currentTeam={props.team}
        teams={props.teams}
        seasons={props.seasons}
      />
      <details
        className="border-t border-slate-200"
        onToggle={(event) => setInventoryOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer py-4 text-base font-semibold">
          Pick inventory and trades
        </summary>
        {inventoryOpen && <PickInventory {...props} />}
      </details>
    </div>
  );
}
