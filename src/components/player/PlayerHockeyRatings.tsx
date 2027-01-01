"use client";

import { Button } from "@gshl-ui";
import { usePlayerHockeyTalent } from "../../hooks/features/usePlayerHockeyTalent";
import type { HockeyPosition } from "../../lib/types/hockey-ratings";
import { formatHockeyRating } from "../../lib/utils/domain/hockey-ratings";

const people: Record<HockeyPosition, string> = {
  F: "forwards",
  D: "defensemen",
  G: "goalies",
};

export function PlayerHockeyRatings({ nhlPlayerId }: { nhlPlayerId: number }) {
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
          <p className="text-xs text-slate-500">
            100 is the usual best player in the league and 50 an average
            regular.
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
