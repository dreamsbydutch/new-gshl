import type { ActionCtx } from "../_generated/server";
import type { WeeklyEditionFactPacket } from "../../src/lib/types/weekly-edition";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import type { WeeklyRecordBenchmark } from "../../src/lib/utils/features/weekly-edition-highlights";
import { weeklyPerformanceRecordCandidates } from "../../src/lib/utils/features/weekly-edition-highlights";
import { selectResearchEvidence } from "../../src/lib/utils/features/weekly-edition-research";

/** Historical scans run outside the interactive mutation and transfer only weekly maxima. */
export async function enrichWeeklyEditionRecords(
  ctx: ActionCtx,
  packet: WeeklyEditionFactPacket,
) {
  if (packet.issueType !== "weekly") return packet;
  const weekId = packet.week.id as Id<"weeks">;
  const comparison = await ctx.runQuery(
    internal.weeklyEditionRecords.calendar,
    { weekId },
  );
  if (!comparison?.weekIds.length) return packet;
  const current = await ctx.runQuery(internal.weeklyEditionRecords.readWeek, {
    weekId,
    includeCurrent: true,
  });
  const historical: WeeklyRecordBenchmark[] = [];
  for (let offset = 0; offset < comparison.weekIds.length; offset += 6) {
    const results = await Promise.all(
      comparison.weekIds.slice(offset, offset + 6).map((historicalWeekId) =>
        ctx.runQuery(internal.weeklyEditionRecords.readWeek, {
          weekId: historicalWeekId,
          includeCurrent: false,
        }),
      ),
    );
    for (const result of results) historical.push(...result.benchmarks);
  }
  const records = weeklyPerformanceRecordCandidates({
    weekId: packet.week.id,
    endDate: packet.week.endDate,
    gameDays: comparison.gameDays,
    isPlayoffs: comparison.isPlayoffs,
    current: current.current,
    historical,
    teamNames: new Map(packet.teams.map((team) => [team.teamId, team.name])),
    playerNames: new Map(
      current.playerNames.map((player) => [player.id, player.name]),
    ),
  });
  return {
    ...packet,
    editorialCandidates: selectResearchEvidence([
      ...packet.editorialCandidates,
      ...records,
    ]),
  };
}
