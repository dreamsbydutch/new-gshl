import { isPendingTradeDraft } from "./contracts";
type DraftSeason = { name?: string; startDate: string; endDate: string };
export function nextProjectedDraft(previous: DraftSeason, today: string) {
  const shift = (date: string, years: number) => {
    const shifted = new Date(date);
    shifted.setUTCFullYear(shifted.getUTCFullYear() + years);
    return shifted.toISOString().slice(0, 10);
  };
  let years = Math.max(
    1,
    Number(today.slice(0, 4)) - Number(previous.startDate.slice(0, 4)),
  );
  if (shift(previous.startDate, years) <= today) years++;
  const startDate = shift(previous.startDate, years),
    endDate = shift(previous.endDate, years);
  return {
    name: startDate.slice(0, 4) + "-" + endDate.slice(2, 4),
    startDate,
    endDate,
  };
}

type CalendarSeason = DraftSeason & {
  id: string;
  nhlOnly?: boolean;
  draftStartAt?: string | null;
};
export function tradeDraftWindow(
  calendar: CalendarSeason[],
  today: string,
  now: number,
) {
  const league = calendar
    .filter((s) => !s.nhlOnly)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const pending = league.filter((s) =>
    isPendingTradeDraft(
      s.startDate,
      s.draftStartAt ? Date.parse(s.draftStartAt) : null,
      today,
      now,
    ),
  );
  const history = league.filter((s) => !pending.includes(s)).reverse();
  function next(
    previous?: DraftSeason,
  ): (DraftSeason & { id?: string }) | undefined {
    if (!previous) return pending[0];
    const projection = nextProjectedDraft(previous, today);
    const issued = pending.find(
      (s) => s.startDate.slice(0, 4) > previous.startDate.slice(0, 4),
    );
    return issued &&
      issued.startDate.slice(0, 4) <= projection.startDate.slice(0, 4)
      ? issued
      : projection;
  }
  const season = next(history[0]);
  return {
    season,
    following: season && next(season),
    history: history
      .filter((s) => s.startDate >= "2021-01-01")
      .map((s) => s.id),
  };
}
