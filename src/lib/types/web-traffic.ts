export type TrafficReport =
  | { status: "ready"; days: { date: string; views: number; visits: number }[] }
  | { status: "unconfigured" | "error" };
