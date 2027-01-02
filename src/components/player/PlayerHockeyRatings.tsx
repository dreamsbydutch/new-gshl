"use client";

import { Button } from "@gshl-ui";
import { usePlayerHockeyTalent } from "../../hooks/features/usePlayerHockeyTalent";
import type { HockeyPosition } from "../../lib/types/hockey-ratings";
import { formatHockeyRating } from "../../lib/utils/domain/hockey-ratings";
import {
  GOALIE_SIDE_DESCRIPTIONS,
  RATING_NAMES,
} from "../../lib/utils/domain/rating-names";
import type {
  HockeySidesProps,
  PlayerHockeyRatingsProps,
} from "@gshl-lib/types/player-props";

const people: Record<HockeyPosition, string> = {
  F: "forwards",
  D: "defensemen",
  G: "goalies",
};

const sides = ["offense", "defense", "powerPlay", "penaltyKill"] as const;
const goalieSides = ["defense", "penaltyKill"] as const;

function Sides({ ratings, goalie }: HockeySidesProps) {
  return (
    <dl
      className={`grid grid-cols-2 gap-2 ${goalie ? "" : "sm:grid-cols-4"}`}
    >
      {(goalie ? goalieSides : sides).map((side) => (
        <div
          key={side}
          className="rounded-xl border p-3"
          title={
            goalie
              ? GOALIE_SIDE_DESCRIPTIONS[side as "defense" | "penaltyKill"]
              : RATING_NAMES[side].description
          }
        >
          <dt className="text-xs text-slate-500">{RATING_NAMES[side].label}</dt>
          <dd className="text-xl font-bold tabular-nums">
            {ratings[side] == null ? (
              <>
                <span aria-hidden="true">—</span>
                <span className="sr-only">Not rated</span>
              </>
            ) : (
              formatHockeyRating(ratings[side])
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function PlayerHockeyRatings({ nhlPlayerId }: PlayerHockeyRatingsProps) {
  const { row, counts, ...view } = usePlayerHockeyTalent(nhlPlayerId);
  return (
    <section aria-label="Hockey Talent" className="space-y-2">
      <h3 className="text-lg font-semibold">Hockey Talent</h3>
      {row ? (
        <>
          <div className="rounded-xl border p-3">
            <p className="text-3xl font-bold tabular-nums">
              {formatHockeyRating(row.talent.rating)}
            </p>
            <p className="text-xs text-slate-500">
              {row.talent.rank != null && counts
                ? `#${row.talent.rank} overall, #${row.talent.positionRank} of ${counts[row.position]} ${people[row.position]}`
                : "Unranked until the first game this season"}
            </p>
          </div>
          {row.sides && (
            <Sides ratings={row.sides} goalie={row.position === "G"} />
          )}
          <p className="text-xs text-slate-500">
            About 73 is an average NHL regular, 92 a top star, and 114 the usual
            best player in the league. The scale is uncapped.
            {row.sides &&
              (row.position === "G"
                ? " The two smaller ratings compare goalies: defense is five-on-five, and penalty kill is when the team is short-handed."
                : " The four smaller ratings compare players at the same position. Power play and penalty kill need a fifth of the team's time there.")}
            {view.through && ` Games through ${view.through}.`}
          </p>
        </>
      ) : view.isLoading ? (
        <p role="status" className="text-sm text-slate-500">
          Loading Hockey Talent…
        </p>
      ) : view.failed ? (
        <div role="alert" className="text-sm">
          <p>Hockey Talent could not load.</p>
          <Button className="mt-2" variant="outline" onClick={view.retry}>
            Try again
          </Button>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          No Hockey Talent rating. It covers players with recent NHL games.
        </p>
      )}
    </section>
  );
}
