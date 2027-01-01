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
export type ViewportGroup = "Small" | "Medium" | "Large";
export type PageStay = { page: string; next?: string; seconds: number };
export type VitalSummary = {
  history?: { date: string; p75: number | null; count: number }[];
  name: VitalName;
  p50: number;
  p75: number;
  p95: number;
  count: number;
};
export type TrafficIssue = {
  page: string;
  category: string;
  width?: ViewportGroup;
  operation?: string;
  requestId?: string;
  frames: string[];
  at: number;
};
export type TrafficSample = {
  at?: number;
  page?: string;
  width?: ViewportGroup;
  stays?: PageStay[];
  screen?: string;
  viewport?: string;
  metrics?: Partial<Record<VitalName, number>>;
};
export type Diagnostics =
  | {
      status: "ready";
      screens: TrafficList;
      viewports: TrafficList;
      vitals: VitalSummary[];
      segments: { label: string; vitals: VitalSummary[] }[];
      pages: { label: string; seconds: number; views: number }[];
      transitions: TrafficList;
      loads: number;
      dates: string[];
      activity: {
        day: number;
        hour: number;
        width: ViewportGroup;
        count: number;
      }[];
      issues: TrafficIssue[];
      limited: boolean;
    }
  | { status: "error" | "unconfigured" };
/** Browser-measured transfers for one group of same-origin requests. */
export type RequestSample = {
  route: string;
  count: number;
  bytes: number;
  ms: number;
  slowest: number;
  failed: number;
};
export type RequestReport =
  | { status: "ready"; rows: RequestSample[]; limited: boolean }
  | { status: "error" | "unconfigured" };
/** Everything measured about the website in one period. */
export type TrafficDashboard = {
  traffic: TrafficReport;
  previous?: TrafficBucket[];
  updatedAt?: number;
  diagnostics: Diagnostics;
  requests: RequestReport;
};
