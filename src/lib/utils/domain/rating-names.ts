/** The one list of rating names owners see.
 *
 * A Grade scores something that already happened. Overall is a player's fantasy
 * worth today. Hockey Talent is the only rating that ignores fantasy scoring.
 * The salary rating (`overallRating`) only sets prices, so it has no name here
 * and is never shown. */
export const RATING_NAMES = {
  overall: {
    label: "Overall",
    description:
      "What the player gives a GSHL team right now, out of 100. No forecasting. It expects a healthy player and, for goalies, the usual share of starts.",
  },
  seasonGrade: {
    label: "Season Grade",
    description:
      "The full NHL season in GSHL categories, graded against the same position.",
  },
  gshlGrade: {
    label: "GSHL Grade",
    description: "Only what counted in a GSHL lineup that day, week or season.",
  },
  hockeyTalent: {
    label: "Hockey Talent",
    description: "How good the player is at hockey now. No fantasy scoring.",
  },
  offense: {
    label: "Offense",
    description: "Five-on-five offense, against regulars at the same position.",
  },
  defense: {
    label: "Defense",
    description: "Five-on-five defense, against regulars at the same position.",
  },
  powerPlay: {
    label: "Power Play",
    description:
      "Only for players who get at least a fifth of their team's power-play time.",
  },
  penaltyKill: {
    label: "Penalty Kill",
    description:
      "Only for players who get at least a fifth of their team's penalty-kill time.",
  },
  teamGrade: {
    label: "Team Grade",
    description: "How well a GSHL team performed that day, week or season.",
  },
  powerRating: {
    label: "Power Rating",
    description:
      "How strong a GSHL team looks entering the week, from Recent Form and Roster Strength.",
  },
  recentForm: {
    label: "Recent Form",
    description: "The results half of the Power Rating.",
  },
  rosterStrength: {
    label: "Roster Strength",
    description:
      "A three-season forecast of the players across 15 weighted roster slots.",
  },
  gmRating: {
    label: "GM Rating",
    description: "An owner's career results on the GM ladder.",
  },
  draftPercentile: {
    label: "Draft Percentile",
    description:
      "Where the projected season would rank among past GSHL draft seasons.",
  },
  draftValue: {
    label: "Draft Value",
    description:
      "Projected impact above a typical final-round pick at the same position.",
  },
} as const;

/** What the two smaller Hockey Talent ratings mean for a goalie. */
export const GOALIE_SIDE_DESCRIPTIONS = {
  defense: "Saves at five-on-five, against regular goalies.",
  penaltyKill: "Saves when the team is short-handed, against regular goalies.",
} as const;
