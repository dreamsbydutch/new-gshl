import type { Season } from "@gshl-types";
import type { PlayerHistorySplit } from "@gshl-lib/types/player-history";
import {
  ALL_STAR_AWARD_LABELS,
  PLAYER_TROPHY_LABELS,
  getAwardLabel,
} from "@gshl-lib/config/awards";
import { usePlayerAwardHistory } from "@gshl-hooks/main/usePlayerAwardHistory";
import { playerTeamTrophies } from "@gshl-utils/features/player-team-trophies";

export function PlayerAwardHistory({
  playerId,
  seasons,
  splits,
}: {
  playerId: string;
  seasons: readonly Pick<Season, "id" | "name" | "year">[];
  splits: readonly PlayerHistorySplit[];
}) {
  const history = usePlayerAwardHistory(playerId, [
    ...new Set(splits.map((row) => row.seasonId)),
  ]);
  const bySeason = new Map(seasons.map((s) => [s.id, s]));
  const newest = (a: { seasonId: string }, b: { seasonId: string }) =>
    Number(bySeason.get(b.seasonId)?.year ?? 0) -
    Number(bySeason.get(a.seasonId)?.year ?? 0);
  const wins = [
    ...new Map(
      history.personal.map((row) => [`${row.seasonId}:${row.award}`, row]),
    ).values(),
  ].sort(newest);
  const trophies = playerTeamTrophies(
    history.trophies,
    history.teams,
    splits,
  ).sort(newest);
  return (
    <section aria-label="Awards history" className="space-y-3">
      <h3 className="text-lg font-semibold">Awards history</h3>
      {history.personalLoading ? (
        <p role="status">Loading player honours…</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {[false, true].map((allStar) => {
            const rows = wins.filter((row) =>
              allStar
                ? ALL_STAR_AWARD_LABELS.has(row.award)
                : PLAYER_TROPHY_LABELS.has(row.award),
            );
            return (
              <section
                key={String(allStar)}
                className="rounded-xl border bg-slate-50 p-3"
              >
                <h4 className="font-semibold">
                  {allStar ? "All-Star teams" : "Player awards"}
                </h4>
                {rows.length ? (
                  <ul className="mt-2 space-y-1">
                    {rows.map((row) => (
                      <li
                        key={row.id}
                        className="flex items-baseline justify-between gap-3 text-sm"
                      >
                        <strong className="font-medium">
                          {getAwardLabel(row.award)}
                        </strong>
                        <span className="shrink-0 text-slate-600">
                          {bySeason.get(row.seasonId)?.name ??
                            "Season unavailable"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-slate-500">
                    {allStar ? "No recorded selections." : "No recorded wins."}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
      <h4 className="text-sm font-semibold">Team trophies</h4>
      {history.teamError ? (
        <p role="alert">Team trophies could not be loaded.</p>
      ) : history.teamLoading ? (
        <p role="status">Loading team trophies…</p>
      ) : trophies.length ? (
        <ul className="space-y-1 text-sm">
          {trophies.map((win) => (
            <li key={`${win.seasonId}:${win.team.id}:${win.label}`}>
              <strong className="font-medium">{win.label}</strong> ·{" "}
              {win.team.name ?? "Team unavailable"} ·{" "}
              {bySeason.get(win.seasonId)?.name ?? "Season unavailable"}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">
          No recorded team trophies for these roster stints.
        </p>
      )}
    </section>
  );
}
