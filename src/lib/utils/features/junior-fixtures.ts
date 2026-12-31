export const names: Record<string, string> = {
  CZE: "Czechia",
  NOR: "Norway",
  SWE: "Sweden",
  FIN: "Finland",
  CAN: "Canada",
  SUI: "Switzerland",
  USA: "USA",
  GER: "Germany",
  LAT: "Latvia",
  SVK: "Slovakia",
};
// IIHF order, independent of the provider's ordering and publication times.
export const groups =
  "CZE-NOR SWE-FIN CAN-SUI USA-GER LAT-CZE SVK-SWE SUI-NOR GER-FIN SVK-USA CAN-LAT SUI-CZE FIN-USA NOR-CAN SWE-GER NOR-LAT GER-SVK LAT-SUI FIN-SVK CZE-CAN USA-SWE".split(
    " ",
  );

export type EventRow = {
  id: number;
  league: { slug: string };
  game_date: string;
  game_description?: string;
  status: string;
  event_status?: string;
  home_team: { abbreviation: string; api_uri: string };
  away_team: { abbreviation: string; api_uri: string };
  box_score?: {
    under_review: boolean;
    progress: {
      status: string;
      overtime: boolean;
      shootout: boolean;
      clock_label?: string;
      event_status?: string;
    };
    score: {
      home: { score: number };
      away: { score: number };
      winning_team: string;
    };
  };
};
