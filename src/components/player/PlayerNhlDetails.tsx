import type { NhlPlayerProfile } from "@gshl-lib/types/nhl-player-profile";
import { formatPlayerProfileStat } from "@gshl-utils/features/player-profile";
import { PlayerTeamLogo } from "./PlayerTeamLogo";

export function PlayerNhlDetails({
  data,
  loading,
  error,
}: {
  data?: NhlPlayerProfile;
  loading: boolean;
  error?: string;
}) {
  if (loading) return <p role="status">Loading NHL information…</p>;
  if (!data)
    return (
      <p role="status" className="text-sm text-slate-500">
        {error ?? "No NHL player ID is available for this player."}
      </p>
    );
  const goalie = data.position === "G";
  const columns = goalie
    ? ([
        "gamesPlayed",
        "gamesStarted",
        "wins",
        "losses",
        "goalsAgainst",
        "goalsAgainstAvg",
        "shotsAgainst",
        "savePctg",
        "shutouts",
      ] as const)
    : ([
        "gamesPlayed",
        "goals",
        "assists",
        "points",
        "plusMinus",
        "pim",
        "powerPlayPoints",
        "shots",
        "shootingPctg",
      ] as const);
  const labels: Record<string, string> = {
    gamesPlayed: "GP",
    gamesStarted: "GS",
    goals: "G",
    assists: "A",
    points: "P",
    plusMinus: "+/−",
    pim: "PIM",
    powerPlayPoints: "PPP",
    shots: "SOG",
    shootingPctg: "SH%",
    wins: "W",
    losses: "L",
    goalsAgainst: "GA",
    goalsAgainstAvg: "GAA",
    shotsAgainst: "SA",
    savePctg: "SV%",
    shutouts: "SO",
  };
  return (
    <section className="space-y-4">
      <h3 className="text-lg font-semibold">NHL season history</h3>
      <p className="text-xs text-slate-500">
        Official NHL totals, independent of GSHL lineup counting. Regular season
        and playoff rows stay separate.
      </p>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right text-xs">
          <caption className="sr-only">NHL season statistics</caption>
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="p-3 text-left">
                Season / team
              </th>
              <th scope="col" className="p-3">
                Phase
              </th>
              {columns.map((c) => (
                <th scope="col" key={c} className="p-3">
                  {labels[c]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.seasonTotals.map((row, index) => (
              <tr
                className="border-t"
                key={`${row.season}:${row.gameTypeId}:${row.sequence ?? index}:${index}`}
              >
                <th scope="row" className="p-3 text-left">
                  <div className="flex items-center gap-2">
                    <PlayerTeamLogo
                      src={row.teamLogo}
                      name={row.teamName?.default ?? "NHL team"}
                    />
                    <span>
                      {String(row.season).slice(0, 4)}–
                      {String(row.season).slice(6)}
                    </span>
                  </div>
                </th>
                <td className="p-3">
                  {row.gameTypeId === 3 ? "Playoffs" : "Regular season"}
                </td>
                {columns.map((c) => (
                  <td key={c} className="p-3 tabular-nums">
                    {formatPlayerProfileStat(
                      c === "shootingPctg" && row[c] != null
                        ? row[c] * 100
                        : row[c],
                      c === "savePctg"
                        ? 3
                        : c === "shootingPctg"
                          ? 1
                          : c === "goalsAgainstAvg"
                            ? 2
                            : 0,
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data.seasonTotals.length && (
        <p className="text-sm text-slate-500">
          No NHL season totals available.
        </p>
      )}
      <p className="text-xs text-slate-500">
        Source: NHL API · Cached for up to one hour.
      </p>
    </section>
  );
}
