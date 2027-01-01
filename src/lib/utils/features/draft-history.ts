import { formatPlayerProfileStat } from "./player-profile";
import { gradeExpectations, surplusValue } from "../domain/performance-value";
import { GSHL_PERFORMANCE_RATING_VERSION } from "../domain/gshl-performance-rating";
import { draftOutcomeScore } from "../domain/draft-merit";
import type {
  DraftHistoryPick,
  DraftPublishedGrade,
  DraftPerformance,
  DraftResultInput,
  SigningValue,
} from "../../types/draft-history";
import { expectedDraftRating } from "./draft-slot-curve";
import { isVersionedRating } from "../domain/rating-versions";

type DraftCalendar = {
  start: string | null;
  end: string | null;
  weeks: { start: string | null; end: string | null; type: string }[];
};

export function draftSeasonWindow(
  input: DraftCalendar,
  scope: "full" | "regular" = "full",
) {
  const types = scope === "regular" ? ["RS"] : ["RS", "PO", "LT"];
  const weeks = input.weeks.filter(
    (week) =>
      types.includes(week.type) &&
      week.start &&
      week.end &&
      week.end >= week.start,
  );
  const starts = weeks.map((week) => week.start!).sort();
  const ends = weeks.map((week) => week.end!).sort();
  // Season metadata can extend to Sunday after the last NHL playing day.
  // Use the scheduled competition window, never the longest individual tenure.
  const start = starts[0] ?? (scope === "full" ? input.start : null);
  const end = ends.at(-1) ?? (scope === "full" ? input.end : null);
  const days =
    start && end && end >= start
      ? Math.round(
          (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
            86_400_000,
        ) + 1
      : null;
  return { start, end, days };
}

export function draftNumber(value: unknown): number | null {
  if (
    value === null ||
    value === undefined ||
    (typeof value === "string" && !value.trim())
  )
    return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Only the first drafted contract starting in the following season counts.
 * Conflicting records provide no reliable term or salary. */
export function draftKeepers(
  year: number,
  contracts: readonly {
    playerId: string;
    start: string | null;
    drafted: boolean;
    years: number;
    annualSalary: number;
  }[],
) {
  const keepers = new Map<string, NonNullable<DraftHistoryPick["keeper"]>>();
  const seen = new Set<string>();
  for (const c of contracts) {
    if (!c.drafted || Number(c.start?.slice(0, 4)) !== year) continue;
    if (seen.has(c.playerId)) {
      keepers.delete(c.playerId);
      continue;
    }
    seen.add(c.playerId);
    if (
      Number.isInteger(c.years) &&
      c.years >= 1 &&
      c.years <= 3 &&
      Number.isFinite(c.annualSalary) &&
      c.annualSalary > 0
    )
      keepers.set(c.playerId, { years: c.years, annualSalary: c.annualSalary });
  }
  return keepers;
}

export function draftHighlights(picks: readonly DraftHistoryPick[]) {
  const graded = picks.flatMap((p) =>
    p.insight && !p.insight.provisional
      ? [
          {
            name: p.name,
            ...draftOutcomeScore(
              p.insight.aboveSlot,
              p.insight.surplusPercentile,
            ),
          },
        ]
      : [],
  );
  const keepers = picks.flatMap((p) => p.keeper ?? []);
  const top = (key: "steal" | "bust") =>
    graded.reduce<(typeof graded)[number] | null>(
      (best, p) => (p[key] > (best?.[key] ?? 0) ? p : best),
      null,
    );
  return {
    steal: top("steal"),
    bust: top("bust"),
    keepers: keepers.length,
    years: keepers.reduce((n, k) => n + k.years, 0),
    committed: keepers.reduce((n, k) => n + k.annualSalary * k.years, 0),
  };
}

/** A retrospective slot benchmark, separate from the official Calder formula. */
export function buildDraftHistoryPicks(input: {
  picks: DraftResultInput[];
  teamIds: string[];
  totals: DraftPerformance[];
  splits: DraftPerformance[];
  postseasonTotals?: DraftPerformance[];
  regularSeasonDays?: number | null;
  players: { id: string; name: string; position: string }[];
  outcomes?: Map<string, DraftHistoryPick["outcome"]>;
  seasonDays?: number | null;
  individual?: ReadonlyMap<string, DraftPublishedGrade>;
  keepers?: ReturnType<typeof draftKeepers>;
  expectedGrades?: ReadonlyMap<string, number>;
  pickRatings?: ReadonlyMap<string, number>;
  signingValues?: Map<string, SigningValue>;
}): (DraftHistoryPick & { expectedRating: number | null })[] {
  const percentage = (days: number | null, denominator?: number | null) =>
    days !== null && denominator && denominator > 0
      ? (days / denominator) * 100
      : null;
  const totals = new Map(input.totals.map((row) => [row.playerId, row]));
  const splits = new Map(
    input.splits.map((row) => [`${row.teamId}:${row.playerId}`, row]),
  );
  const players = new Map(input.players.map((row) => [row.id, row]));
  const postseasonTotals = new Map(
    (input.postseasonTotals ?? []).map((row) => [row.playerId, row]),
  );
  const rosterDays = (...rows: (DraftPerformance | undefined)[]) => {
    const counts = rows
      .map((row) => draftNumber(row?.days))
      .filter((days): days is number => days !== null);
    return counts.length ? counts.reduce((sum, days) => sum + days, 0) : null;
  };
  const pool = input.picks.filter(
    (pick) =>
      !pick.isSigning &&
      Number.isInteger(draftNumber(pick.pick)) &&
      (draftNumber(pick.pick) ?? 0) > 0,
  );
  const maxPick = Math.max(0, ...pool.map((pick) => Number(pick.pick)));
  const expectations = gradeExpectations(
    pool.map((pick) => {
      const total = totals.get(pick.playerId ?? "");
      return {
        order: Number(pick.pick),
        grade: draftNumber(total?.rating),
        version: total?.ratingVersion,
      };
    }),
    new Set(input.picks.map((p) => p.teamId).filter(Boolean)).size,
  );
  return input.picks
    .filter((pick) => input.teamIds.includes(pick.teamId ?? ""))
    .map((pick) => {
      const total = totals.get(pick.playerId ?? "");
      const split = splits.get(`${pick.teamId}:${pick.playerId}`);
      const player = players.get(pick.playerId ?? "");
      const slot = draftNumber(pick.pick);
      const actual = draftNumber(total?.rating);
      const ratingVersion = total?.ratingVersion ?? split?.ratingVersion;
      const categoryImpact =
        isVersionedRating(total?.ratingVersion) ||
        isVersionedRating(split?.ratingVersion);
      const signingValue = pick.isSigning
        ? input.signingValues?.get(pick.id)
        : undefined;
      const days = draftNumber(split?.days);
      const usageDays = rosterDays(
        total,
        postseasonTotals.get(pick.playerId ?? ""),
      );
      const projected =
        total?.ratingVersion === GSHL_PERFORMANCE_RATING_VERSION;
      const performanceRating = categoryImpact && !projected ? null : actual;
      const expectedRating = pick.isSigning
        ? categoryImpact && !projected
          ? null
          : (signingValue?.expectedRating ?? null)
        : slot === null || slot <= 0
          ? null
          : projected
            ? (input.expectedGrades?.get(pick.id) ??
              expectations.get(slot) ??
              null)
            : categoryImpact
              ? null
              : expectedDraftRating(slot, maxPick);
      return {
        id: pick.id,
        playerId: pick.playerId ?? null,
        name: pick.playerId
          ? (player?.name ?? "Unknown player")
          : "Unselected pick",
        position: split?.position ?? total?.position ?? player?.position ?? "—",
        pick: slot,
        round: pick.round,
        signing: pick.isSigning,
        salary: signingValue?.salary ?? null,
        // buildSigningValues already withholds incompatible rating units.
        salaryExpectedRating: signingValue?.expectedRating ?? null,
        signingValue: signingValue?.value ?? null,
        ...(!pick.isSigning &&
        pick.playerId &&
        input.keepers?.has(pick.playerId)
          ? { keeper: input.keepers.get(pick.playerId) }
          : {}),
        ...(input.individual?.has(pick.id)
          ? {
              individualRating: input.individual.get(pick.id)!.score,
              ...(input.individual.get(pick.id)!.insight
                ? { insight: input.individual.get(pick.id)!.insight }
                : {}),
              draftDayRating: input.individual.get(pick.id)!.day,
            }
          : {}),
        pickRating:
          pick.isSigning || !pick.playerId
            ? null
            : (input.pickRatings?.get(pick.id) ?? null),
        teamRating: draftNumber(split?.rating),
        performanceRating,
        ...(ratingVersion ? { ratingVersion } : {}),
        days,
        usageDays,
        teamDaysPercent: percentage(days, input.regularSeasonDays),
        usagePercent: percentage(usageDays, input.seasonDays),
        outcome: input.outcomes?.get(pick.id) ?? {
          label: "Roster history unavailable",
          date: null,
        },
        expectedRating,
        surplusValue: surplusValue(performanceRating, expectedRating),
      };
    })
    .sort(
      (a, b) =>
        Number(a.signing) - Number(b.signing) ||
        (a.pick ?? Infinity) - (b.pick ?? Infinity),
    );
}

export const formatRosterStatus = (label: string, date: string | null) =>
  label === "Roster history incomplete"
    ? "-"
    : `${label}${date && label !== "Full season" ? ` · ${date}` : ""}`;

export function formatDraftPoints(value: number | null | undefined) {
  return formatPlayerProfileStat(value, 1);
}
