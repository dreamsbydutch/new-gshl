export type TrafficRange = "24h" | "7d" | "30d";
export type TrafficBucket = { date: string; views: number; visits: number };
export type TrafficList = { label: string; count: number }[];
export type TrafficDimension =
  | "requestPath"
  | "refererHost"
  | "countryName"
  | "deviceType"
  | "userAgentBrowser"
  | "userAgentOS";
export type TrafficReport =
  | {
      status: "ready";
      days: TrafficBucket[];
      breakdowns: Partial<Record<TrafficDimension, TrafficList>>;
    }
  | { status: "unconfigured" }
  | { status: "error"; reason?: "access" | "query" | "rate" | "network" };
export type VitalName = "Load" | "LCP" | "INP" | "CLS" | "TTFB" | "FCP";
export type TrafficIssue = {
  page: string;
  category: string;
  operation?: string;
  requestId?: string;
  frames: string[];
  at: number;
};
export type TrafficSample = {
  screen?: string;
  viewport?: string;
  metrics?: Partial<Record<VitalName, number>>;
};
export type Diagnostics =
  | {
      status: "ready";
      screens: TrafficList;
      viewports: TrafficList;
      vitals: { name: VitalName; p75: number; count: number }[];
      issues: TrafficIssue[];
      limited: boolean;
      stream: boolean;
    }
  | { status: "error" | "unconfigured" };
export type TrafficDashboard = {
  traffic: TrafficReport;
  diagnostics: Diagnostics;
};
