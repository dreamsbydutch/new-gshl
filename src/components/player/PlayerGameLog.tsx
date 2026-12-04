"use client";
import { usePlayerGameLog } from "@gshl-hooks/main/usePlayerGameLog";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";
export function PlayerGameLog({
  nhlApiId,
  goalie,
}: {
  nhlApiId?: string | null;
  goalie: boolean;
}) {
  const query = usePlayerGameLog(nhlApiId);
  if (query.isLoading) return <p role="status">Loading NHL game log…</p>;
  if (!query.data)
    return (
      <p role="status" className="text-sm text-slate-500">
        {query.error ?? "No NHL game log is available for this player."}
      </p>
    );
  const { seasonId, gameLog } = query.data;
  const headers = goalie
    ? ["W", "GA", "GAA", "SV", "SA", "SV%", "SO", "TOI"]
    : ["G", "A", "P", "+/−", "PIM", "PPP", "SOG", "HIT", "BLK", "TOI"];
  return (
    <section className="space-y-3">
      <h3 className="text-lg font-semibold">
        Game log{" "}
        <span className="text-sm font-normal text-slate-500">
          {String(seasonId).slice(0, 4)}–{String(seasonId).slice(6)}
        </span>
      </h3>
      {query.error && (
        <p role="status" className="text-xs text-slate-500">
          {query.error}
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right text-xs">
          <caption className="sr-only">NHL games, newest first</caption>
          <thead className="bg-slate-50">
            <tr>
              {["Date", "Team", "Opponent", ...headers].map((label) => (
                <th scope="col" key={label} className="px-2 py-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gameLog.map((game) => {
              const [minutes, seconds] = (game.toi ?? "")
                .split(":")
                .map(Number);
              const duration = (minutes ?? 0) * 60 + (seconds ?? 0);
              const values = goalie
                ? [
                    game.decision === "W" ? 1 : game.decision ? 0 : null,
                    game.goalsAgainst,
                    game.goalsAgainst != null && duration > 0
                      ? (game.goalsAgainst * 3600) / duration
                      : null,
                    game.shotsAgainst != null && game.goalsAgainst != null
                      ? game.shotsAgainst - game.goalsAgainst
                      : null,
                    game.shotsAgainst,
                    game.savePctg,
                    game.shutouts,
                  ]
                : [
                    game.goals,
                    game.assists,
                    game.points,
                    game.plusMinus,
                    game.pim,
                    game.powerPlayPoints,
                    game.shots,
                    game.hits,
                    game.blockedShots,
                  ];
              return (
                <tr
                  key={game.gameId}
                  className={`border-t hover:bg-slate-50 ${game.didNotPlay ? "text-slate-600" : ""}`}
                  title={game.didNotPlay ? "Did not play" : undefined}
                >
                  <th scope="row" className="px-2 py-1.5 font-medium">
                    <time dateTime={game.gameDate}>
                      {new Date(
                        `${game.gameDate}T12:00:00Z`,
                      ).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      })}
                    </time>
                  </th>
                  <td className="px-2 py-1.5">
                    <PlayerTeamLogo
                      size={22}
                      src={`https://assets.nhle.com/logos/nhl/svg/${game.teamAbbrev}_light.svg`}
                      name={game.commonName?.default ?? game.teamAbbrev}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <span className="inline-flex items-center gap-1">
                      <span className="text-slate-400">
                        {game.homeRoadFlag === "R" ? "@" : "vs"}
                      </span>
                      <PlayerTeamLogo
                        size={22}
                        src={`https://assets.nhle.com/logos/nhl/svg/${game.opponentAbbrev}_light.svg`}
                        name={
                          game.opponentCommonName?.default ??
                          game.opponentAbbrev
                        }
                      />
                    </span>
                  </td>
                  {values.map((value, index) => (
                    <td
                      key={headers[index]}
                      className="px-2 py-1.5 tabular-nums"
                    >
                      {formatPlayerProfileStat(
                        game.didNotPlay ? null : value,
                        goalie && index === 5
                          ? 3
                          : goalie && index === 2
                            ? 2
                            : 0,
                      ).replace("—", "-")}
                    </td>
                  ))}
                  <td className="px-2 py-1.5 tabular-nums">
                    {game.didNotPlay ? "-" : (game.toi ?? "-")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!gameLog.length && (
        <p className="text-sm text-slate-500">
          No NHL appearances recorded this season.
        </p>
      )}
      <p className="text-xs text-slate-500">
        NHL regular season and playoffs. Rows of - indicate games not played;
        individual - values indicate unavailable stats.
      </p>
    </section>
  );
}
