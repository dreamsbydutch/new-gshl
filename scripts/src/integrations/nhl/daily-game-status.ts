import { readNhlWebJson } from "./nhl-web-json";

/** Public NHL states drive live cadence, final lineup lock and overnight gates. */
export async function fetchDailyGameStatus(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error("Invalid NHL schedule date.");
  const body = (await readNhlWebJson(`schedule/${date}`)) as {
    gameWeek?: {
      date: string;
      games: {
        gameState: string;
        gameScheduleState: string;
        gameType: number;
        startTimeUTC?: string;
      }[];
    }[];
  };
  const day = body.gameWeek?.find((row) => row.date === date);
  if (
    !day ||
    !Array.isArray(day.games) ||
    day.games.some(
      (game) =>
        typeof game.gameState !== "string" ||
        typeof game.gameScheduleState !== "string" ||
        !Number.isInteger(game.gameType),
    )
  )
    throw new Error(
      "NHL schedule does not confirm the requested date's game states.",
    );
  // The GSHL playoffs end with the NHL regular season.
  return day.games
    .filter((game) => game.gameType === 2)
    .map(({ gameState, gameScheduleState, startTimeUTC }) => {
      const startsAt = Date.parse(startTimeUTC ?? "");
      return {
        gameState,
        gameScheduleState,
        ...(Number.isFinite(startsAt) ? { startsAt } : {}),
      };
    });
}
