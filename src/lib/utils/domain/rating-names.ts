/** The one list of rating names owners see.
 *
 * A Grade scores something that already happened. Overall is a player's fantasy
 * worth today and Contract Value is a forecast. "Hockey" marks the two
 * ratings that ignore fantasy scoring. */
export const RATING_NAMES = {
  overall: {
    label: "Overall",
    description:
      "What the player gives a GSHL team right now, out of 100. No forecasting. It expects a healthy player and, for goalies, the usual share of starts.",
  },
  contractValue: {
    label: "Contract Value",
    description:
      "A forecast of the next three seasons, out of 100. It sets base salaries and guides the draft.",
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
  hockeySeason: {
    label: "Hockey Season",
    description: "How good one NHL season was. No fantasy scoring.",
  },
  goalsAdded: {
    label: "Goals Added",
    description:
      "Goals above a fringe NHL player at the same position over 82 games. Used to add up a lineup.",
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
      "The players' Contract Values across 15 weighted roster slots.",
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
