import { calibrate, metrics, type Week } from "./evaluate-form-models";
import {
  POWER_TRANSITION_END,
  projectAdaptivePower,
} from "../../../../src/lib/utils/domain/early-power";
import {
  POWER_PROFILE,
  projectTeamPower,
} from "../../../../src/lib/utils/domain/team-power";

export type Policy = {
  end: number;
  curve?: "switch" | "blend" | "two-stage";
  clock: "calendar" | "matchups" | "starts";
  continuous: boolean;
  playoffs: boolean;
};
export const current: Policy = {
  end: POWER_TRANSITION_END,
  clock: "calendar",
  continuous: false,
  playoffs: false,
};

// Keep the Week 16 weights through Week 5. All hybrids finish by Week 12.
function taper(clock: number, p: Policy) {
  const linear = (end: number) =>
    Math.max(0, Math.min(1, (end - clock) / (end - 2)));
  if (!p.curve) return linear(p.end);
  if (clock <= 5) return linear(16);
  if (p.curve === "switch" || clock >= 12) return linear(12);
  if (p.curve === "two-stage") return (11 / 14) * ((12 - clock) / 7);
  // Smoothly blend into the Week 12 weights by Week 9.
  const t = Math.min(1, (clock - 5) / 4);
  const mix = t * t * (3 - 2 * t);
  return (1 - mix) * linear(16) + mix * linear(12);
}

// Project each distinct prior over the full cohort, even when byes give
// different teams different transition clocks.
export function grades(w: Week, p: Policy) {
  const cache = new Map<number, ReturnType<typeof projectTeamPower>>();
  return w.teams.map((t, i) => {
    const n = t.impact.filter((v) => v !== null).length;
    // Median positive starts per seven-day team week in 2015-2018.
    const exposure = p.clock === "starts" ? w.enteringStarts![i]! / 45 : n;
    const clock = p.clock === "calendar" ? w.week : exposure + 1;
    const fade = w.playoff || !n ? 0 : taper(clock, p);
    if (!cache.has(fade))
      cache.set(
        fade,
        projectTeamPower(w.teams, {
          ...POWER_PROFILE,
          priorWeeks: POWER_PROFILE.priorWeeks + 0.5 * fade,
        }),
      );
    const grade = cache.get(fade)![i]!.grade;
    const weight = w.playoff ? Number(p.playoffs) : p.continuous ? 1 : fade;
    return !n || !weight
      ? grade
      : 50 +
          (grade - 50) *
            (1 + weight * (Math.sqrt(exposure / (exposure + 4)) - 1));
  });
}
function predictions(weeks: Week[], p: Policy) {
  return weeks.flatMap((w) => {
    const values = grades(w, p);
    if (
      p.end === current.end &&
      p.clock === current.clock &&
      !p.curve &&
      !p.continuous &&
      !p.playoffs
    ) {
      const live = w.playoff
        ? projectTeamPower(w.teams)
        : projectAdaptivePower(w.teams, w.week);
      if (live.some((r, i) => Math.abs(r.grade - values[i]!) > 1e-10))
        throw Error("Week 16 replay differs from publisher");
    }
    const byId = new Map(w.teams.map((t, i) => [t.id, values[i]!]));
    return w.games.map((g) => ({
      year: w.year,
      week: w.week,
      win: g.win,
      gap: byId.get(g.home)! - byId.get(g.away)!,
      stage: g.consolation ? "LT" : w.playoff ? "PO" : "RS",
    }));
  });
}
export function transitionStudy(weeks: Week[]) {
  // Freeze calibration and change counts to the original comparison model.
  const base = predictions(weeks, { ...current, end: 6 });
  const years = [...new Set(weeks.map((w) => w.year))].filter((y) => y >= 2019);
  const slopes = new Map(
    years.map((y) => [
      y,
      calibrate(base.filter((g) => g.year < y && g.stage === "RS")),
    ]),
  );
  const flags = [false, true];
  const policies: Policy[] = [];
  for (const end of [4, 6, 8, 10, 12, 14, 16, 18, 20])
    for (const clock of ["calendar", "matchups", "starts"] as const)
      for (const continuous of flags)
        for (const playoffs of flags)
          policies.push({ end, clock, continuous, playoffs });
  for (const curve of ["switch", "blend", "two-stage"] as const)
    policies.push({ ...current, end: 12, curve });
  const grid = [];
  for (const policy of policies) {
    const games = predictions(weeks, policy).flatMap((g, i) => {
      if (!slopes.has(g.year)) return [];
      const m = metrics([g], slopes.get(g.year)!);
      return [{ ...g, ...m, changed: Math.abs(g.gap - base[i]!.gap) > 1e-10 }];
    });
    function summary(rows: typeof games) {
      if (!rows.length) return null;
      return {
        n: rows.length,
        correct: rows.reduce((s, g) => s + g.accuracy, 0),
        brier: rows.reduce((s, g) => s + g.brier, 0) / rows.length,
        changed: rows.filter((g) => g.changed).length,
      };
    }
    function split(later: boolean) {
      const pool = games.filter((g) => g.year >= 2024 === later);
      const rs = pool.filter((g) => g.stage === "RS" && g.week >= 2);
      const po = pool.filter((g) => g.stage === "PO");
      return {
        overall: summary([...rs, ...po]),
        regular: summary(rs),
        early: summary(rs.filter((g) => g.week <= 5)),
        middle: summary(rs.filter((g) => g.week >= 6 && g.week <= 11)),
        late: summary(rs.filter((g) => g.week >= 12)),
        playoffs: summary(po),
        consolation: summary(pool.filter((g) => g.stage === "LT")),
      };
    }
    grid.push({
      ...policy,
      validation: split(false),
      later: split(true),
      annual: years.map((year) => ({
        year,
        ...summary(
          games.filter(
            (g) => g.year === year && g.stage !== "LT" && g.week >= 2,
          ),
        ),
      })),
    });
  }
  return grid.sort(
    (a, b) => a.validation.overall!.brier - b.validation.overall!.brier,
  );
}
