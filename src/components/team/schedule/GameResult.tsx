"use client";

import type { GameResultProps } from "@gshl-types";
import {
  formatMatchupScore,
  getTeamScheduleResultClass,
  getTeamMatchupResult,
  isScheduleItemComplete,
} from "@gshl-utils";

export function GameResult({ matchup, selectedTeamId }: GameResultProps) {
  const result = getTeamMatchupResult(matchup, selectedTeamId);
  const styleClass = getTeamScheduleResultClass({
    matchup,
    selectedTeamId,
  });
  const scoreText = isScheduleItemComplete({ mode: "scores", matchup })
    ? formatMatchupScore({
        matchup,
        perspectiveTeamId: selectedTeamId,
      })
    : "—";

  return (
    <div className={`my-auto text-center font-varela text-sm ${styleClass}`}>
      {result && <span className="pr-1">{result}</span>}
      <span>{scoreText}</span>
    </div>
  );
}
