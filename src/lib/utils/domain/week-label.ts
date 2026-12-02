type CalendarWeek = {
  weekNum: number | string;
  weekType?: string | null;
  isPlayoffs?: boolean;
};

const rounds = ["QF", "SF", "F"];
export function formatWeekLabel(
  week: CalendarWeek,
  seasonWeeks: readonly CalendarWeek[],
  prefix = "Week ",
  gameType?: string | null,
): string {
  if (gameType && rounds.includes(gameType)) return gameType;
  if (week.weekType === "PO" || week.isPlayoffs) {
    const previous = seasonWeeks.filter(
      (other) =>
        (other.weekType === "PO" || other.isPlayoffs) &&
        Number(other.weekNum) < Number(week.weekNum),
    );
    const round = rounds[previous.length];
    if (round) return round;
  }
  return prefix + week.weekNum;
}
