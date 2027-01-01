"use client";
import { useState } from "react";

import { nhlSeasonHistory } from "@gshl-utils/features/nhl-player-profile";
import { PlayerSeasonHistory } from "./PlayerSeasonHistory";
import type { PlayerNhlDetailsProps } from "@gshl-lib/types/player-props";

export function PlayerNhlDetails({
  data,
  loading,
  ratings,
  error,
  inProgressSeasonId,
}: PlayerNhlDetailsProps) {
  const [phase, setPhase] = useState("RS");
  if (loading) return <p role="status">Loading NHL information…</p>;
  if (!data)
    return (
      <p role="status" className="text-sm text-slate-500">
        {error ?? "No NHL player ID is available for this player."}
      </p>
    );
  const history = nhlSeasonHistory(
    data.seasonTotals,
    phase === "RS" ? 2 : 3,
    ratings,
  );
  return (
    <section className="space-y-5">
      <PlayerSeasonHistory
        league="NHL"
        goalie={data.position === "G"}
        phase={phase}
        setPhase={setPhase}
        inProgressSeasonId={phase === "RS" ? inProgressSeasonId : undefined}
        {...history}
      />
      <p className="text-xs text-slate-500">
        Source: NHL API · Cached for up to one hour.
      </p>
    </section>
  );
}
