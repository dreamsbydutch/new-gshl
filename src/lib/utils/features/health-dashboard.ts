import { latencyBound } from "./health-usage";
import type { UsageRow } from "@gshl-types";
import type {
  CronHealth,
  HealthIncident,
  HealthIssue,
  HealthOverview,
  HealthState,
  HealthTile,
  ProbeResult,
  RequestReport,
  TrafficDashboard,
  TrafficIssue,
  UsageChartPoint,
  UsageGroup,
  UsageMeasure,
  UsageRange,
  UsageReport,
  UsageSource,
} from "@gshl-types";
import { accuracy, percent, rosterState, shortDate } from "./health-checks";
import { formatBytes, functionIssues, pipelineIssues } from "./health-usage";
import { isApiRoute } from "./request-timings";
import { rankedCounts, vitalRating } from "./traffic-diagnostics";
import { relativeChange, trafficTotals } from "./web-traffic";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const USAGE_GROUPS: Record<
  UsageGroup,
  { label: string; color: string; sources: UsageSource[] }
> = {
  browsers: { label: "Browsers", color: "#257de0", sources: ["browser"] },
  operator: {
    label: "Stat worker, scripts and site server",
    color: "#f47230",
    sources: ["server", "cli"],
  },
  background: {
    label: "Cron jobs and background tasks",
    color: "#00b894",
    sources: ["cron", "scheduled", "action"],
  },
};
export const USAGE_RANGE_LABELS: Record<UsageRange, string> = {
  "24h": "last 24 hours",
  "7d": "last 7 days",
  "30d": "last 30 days",
};
export const USAGE_GROUP_KEYS = Object.keys(USAGE_GROUPS) as UsageGroup[];

export function timeAgo(at: number | null | undefined, now: number) {
  if (!at) return "Never";
  const ms = Math.max(0, now - at);
  if (ms < MINUTE) return "Just now";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} hr ago`;
  const days = Math.floor(ms / DAY);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function formatMs(ms: number | null) {
  if (ms === null) return "-";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

export function formatDuration(seconds: number) {
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} hr`;
  return seconds >= 60
    ? `${Math.floor(seconds / 60)}m ${seconds % 60}s`
    : `${seconds}s`;
}

const totals = (requests: RequestReport | undefined) => {
  const rows =
    requests?.status === "ready"
      ? requests.rows.filter((row) => isApiRoute(row.route))
      : [];
  const count = rows.reduce((sum, row) => sum + row.count, 0);
  return {
    count,
    failed: rows.reduce((sum, row) => sum + row.failed, 0),
    ms: count ? rows.reduce((sum, row) => sum + row.ms, 0) / count : null,
  };
};
const measured = (site: TrafficDashboard | null) =>
  site?.diagnostics.status === "ready" ? site.diagnostics : undefined;
const slowestPaint = (site: TrafficDashboard | null) =>
  measured(site)?.vitals.find((vital) => vital.name === "LCP");
const plural = (count: number, name: string) =>
  `${count.toLocaleString("en-CA")} ${name}${count === 1 ? "" : "s"}`;

/** Why browser measurements are missing or partial, or null when complete. */
export function measurementNotice(site: TrafficDashboard) {
  const { diagnostics } = site;
  if (diagnostics.status === "unconfigured")
    return "PostHog is not set up here, so visitors' browsers are not measured.";
  if (diagnostics.status === "error")
    return "PostHog could not be read. Check now to retry. If it keeps failing, check the project and its Query Read permission.";
  return diagnostics.status === "ready" && diagnostics.limited
    ? "Showing up to the latest 2,000 measurement reports and 500 errors."
    : null;
}

/** Why Cloudflare's visit counts are missing, or null when they loaded. */
export function trafficNotice({ traffic }: TrafficDashboard) {
  if (traffic.status === "ready") return null;
  if (traffic.status === "unconfigured")
    return "Cloudflare Web Analytics is not set up here, so visits are not counted.";
  switch (traffic.reason) {
    case "access":
      return "Cloudflare denied access. Check the production API token and account permissions.";
    case "rate":
      return "Cloudflare rate limit reached. Try again in a few minutes.";
    case "query":
      return "Cloudflare did not return a valid report. Check the account and selected dates.";
    default:
      return "Cloudflare could not be read. Check now to retry.";
  }
}

export const BROWSER_ERRORS = "browser-errors";
const errorPage = (issues: readonly TrafficIssue[]) =>
  rankedCounts(issues.map((issue) => [issue.page, 1]))[0]?.label ?? "-";

/** Website problems seen from this browser and from visitors' browsers. */
export function siteIssues(
  site: TrafficDashboard | null,
  probes: readonly ProbeResult[] | null,
): HealthIssue[] {
  const issues: HealthIssue[] = [];
  for (const probe of probes ?? [])
    if (!probe.ok)
      issues.push({
        key: `probe:${probe.route}`,
        area: "website",
        severity: "critical",
        title: `${probe.label} API is not answering`,
        detail: probe.status
          ? `It returned HTTP ${probe.status} just now.`
          : "The request just now did not complete.",
      });
  if (site?.requests.status === "ready")
    for (const row of site.requests.rows)
      if (row.failed >= 5 && row.failed / row.count >= 0.05)
        issues.push({
          key: `requests:${row.route}`,
          area: "website",
          severity: "warning",
          title: `${row.route} is failing for visitors`,
          detail: `${row.failed} of ${row.count} requests failed.`,
        });
  const browser = measured(site);
  const errors = browser?.issues.length ?? 0;
  if (browser && errors >= 5 && errors / Math.max(1, browser.loads) >= 0.05)
    issues.push({
      key: BROWSER_ERRORS,
      area: "website",
      severity: "warning",
      title: "Visitors are hitting browser errors",
      detail: `${errors} errors in ${plural(browser.loads, "page load")}, most on ${errorPage(browser.issues)}.`,
    });
  const paint = slowestPaint(site);
  if (paint && paint.count >= 20 && paint.p75 > 4000)
    issues.push({
      key: "vitals:LCP",
      area: "website",
      severity: "warning",
      title: "Pages are loading slowly",
      detail: `A quarter of visits took over ${formatMs(paint.p75)} to show the main content.`,
    });
  return issues;
}

/** Stored and live problems, most serious and then newest first. */
export function healthIssues(input: {
  overview: HealthOverview;
  usage: UsageReport | undefined;
  crons: readonly CronHealth[];
  /** The last 24 hours, whatever range the reports below use. */
  site: TrafficDashboard | null;
  probes: readonly ProbeResult[] | null;
  now: number;
}): HealthIncident[] {
  const { overview, now } = input;
  const live = [
    ...pipelineIssues(overview, input.crons, now),
    ...functionIssues(input.usage?.rows ?? []),
    ...siteIssues(input.site, input.probes),
  ].map((issue) => ({ ...issue, firstSeenAt: now, lastSeenAt: now }));
  const rank = { critical: 0, warning: 1 };
  return [...overview.open, ...live].sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] || b.firstSeenAt - a.firstSeenAt,
  );
}

export function healthVerdict(
  issues: readonly HealthIssue[],
  tiles: readonly HealthTile[],
): { state: HealthState; title: string } {
  const critical = issues.filter((issue) => issue.severity === "critical");
  if (critical.length)
    return {
      state: "critical",
      title: `${critical.length} ${critical.length === 1 ? "problem needs" : "problems need"} attention`,
    };
  if (issues.length)
    return {
      state: "warning",
      title: `${issues.length} ${issues.length === 1 ? "thing" : "things"} to look at`,
    };
  // Areas without data cannot be called healthy.
  return tiles.some((tile) => tile.state === "unknown")
    ? { state: "unknown", title: "No problems found so far" }
    : { state: "ok", title: "Everything looks healthy" };
}

/** Month to date, scaled to a full month. The first day is too early to tell. */
export function monthlyPace(month: number, now: number) {
  const date = new Date(now);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  return now - start < DAY ? null : (month * (end - start)) / (now - start);
}

export function healthTiles(input: {
  overview: HealthOverview;
  usage: UsageReport | undefined;
  crons: readonly CronHealth[];
  site: TrafficDashboard | null;
  issues: readonly HealthIssue[];
  now: number;
}): HealthTile[] {
  const { overview, crons, site, issues, now } = input;
  const { worker, collector, days, check } = overview;
  const worst = (match: (issue: HealthIssue) => boolean, known: boolean) => {
    const found = issues.filter(match);
    return found.some((issue) => issue.severity === "critical")
      ? "critical"
      : found.length
        ? "warning"
        : known
          ? "ok"
          : "unknown";
  };
  const season = check.report?.season;
  const today = days[0];
  const recent = accuracy(days);
  const share = today ? accuracy([today]).share : null;
  const rosters = check.report?.rosters;
  // Today's rosters arrive with the morning Yahoo capture.
  const column = Math.max(
    -1,
    ...(rosters?.dates ?? []).flatMap((_, index) =>
      rosters!.teams.some((team) => team.counts[index] != null) ? [index] : [],
    ),
  );
  const states = (rosters?.teams ?? []).map((team) =>
    rosterState(team.counts[column], rosters!.capacity),
  );
  const expected = states.filter((state) => state !== "none").length;
  const gaps = (rosters?.teams ?? [])
    .flatMap((team) => team.counts)
    .filter((count) =>
      ["missing", "short"].includes(rosterState(count, rosters!.capacity)),
    ).length;
  const seen = crons.filter((cron) => cron.state !== "unknown");
  const onTime = seen.filter((cron) => cron.state === "ok").length;
  const io = collector?.billed?.metrics.find(
    (metric) => metric.key === "databaseIoGb",
  );
  const dayIo = input.usage?.rows.reduce((sum, row) => sum + row.ioBytes, 0);
  const pace = io ? monthlyPace(io.month, now) : null;
  const api = totals(site?.requests);
  const paint = slowestPaint(site);
  const browser = measured(site);
  const unmeasured = site ? "No browser measurements" : "Loading...";
  const uncounted = site ? "No Cloudflare report" : "Loading...";
  const seconds = browser?.pages.reduce((sum, page) => sum + page.seconds, 0);
  const traffic =
    site?.traffic.status === "ready" ? trafficTotals(site.traffic.days) : null;
  const change = relativeChange(
    traffic?.visits ?? null,
    site?.previous ? trafficTotals(site.previous).visits : null,
  );
  return [
    {
      key: "accuracy",
      group: "Data",
      label: "Today's stats against the NHL",
      value:
        share !== null
          ? percent(share)
          : today?.inPlay.players
            ? `${today.inPlay.stored} of ${today.inPlay.players}`
            : season
              ? "No finals yet"
              : "-",
      detail: recent.checked
        ? `${share === null && today?.inPlay.players ? "Live players updated, " : ""}${percent(recent.share, 2)} match over ${days.length} days`
        : season === null
          ? "No season in progress"
          : "Not checked yet",
      state: worst((issue) => issue.area === "stats", recent.checked > 0),
      tab: "data",
    },
    {
      key: "fresh",
      group: "Data",
      label: "Last stat saved",
      value: timeAgo(overview.lastStatWriteAt, now),
      detail: today?.live
        ? `${today.live} of ${today.games} games live at last check`
        : today
          ? `${today.games} NHL ${today.games === 1 ? "game" : "games"} today`
          : "No games checked",
      state: worst(
        (issue) => /^(live:|source:)/.test(issue.key),
        overview.lastStatWriteAt !== null,
      ),
      tab: "data",
    },
    {
      key: "rosters",
      group: "Data",
      label: "Team rosters",
      value: expected
        ? `${states.filter((state) => state === "ok").length} of ${expected}`
        : "-",
      detail: rosters?.dates[column]
        ? `Complete ${shortDate(rosters.dates[column])}, ${gaps || "no"} ${gaps === 1 ? "gap" : "gaps"} in ${rosters.dates.length} days`
        : "No rosters checked",
      state: worst((issue) => issue.area === "rosters", expected > 0),
      tab: "rosters",
    },
    {
      key: "worker",
      group: "Data",
      label: "Stat worker",
      value: !worker
        ? "Not reporting"
        : worker.status === "running"
          ? "Running now"
          : timeAgo(worker.at, now),
      detail: !worker
        ? "Waiting for the first report"
        : worker.status === "failed"
          ? `Last success ${timeAgo(worker.okAt, now).toLowerCase()}`
          : worker.status === "running"
            ? `Started ${timeAgo(worker.startedAt, now).toLowerCase()}`
            : "Last refresh succeeded",
      state: worst((issue) => issue.key.startsWith("worker:"), Boolean(worker)),
      tab: "functions",
    },
    {
      key: "functions",
      group: "App",
      label: "Cron jobs on time",
      value: seen.length ? `${onTime} of ${seen.length}` : "-",
      detail: seen.length
        ? seen.length < crons.length
          ? `${crons.length - seen.length} not seen yet`
          : onTime < seen.length
            ? "Late or failed jobs"
            : "None failing"
        : collector?.configured === false
          ? "Needs a metrics key"
          : "Waiting for the first report",
      state: worst((issue) => issue.area === "functions", seen.length > 0),
      tab: "functions",
    },
    {
      key: "convex",
      group: "App",
      label: "Convex data this month",
      value: io ? formatBytes(io.month * 1e9) : "-",
      detail: pace
        ? `On pace for ${formatBytes(pace * 1e9)}`
        : dayIo
          ? `${formatBytes(dayIo)} in the last 24 hours`
          : "Needs a metrics key",
      state: io || dayIo ? "ok" : "unknown",
      tab: "egress",
    },
    {
      key: "api",
      group: "App",
      label: "Site API, last 24 hours",
      value: formatMs(api.ms),
      detail: api.count
        ? `${api.failed.toLocaleString("en-CA")} of ${api.count.toLocaleString("en-CA")} failed`
        : browser
          ? "No visitor requests recorded"
          : unmeasured,
      state: worst(
        (issue) => /^(probe|requests):/.test(issue.key),
        api.count > 0,
      ),
      tab: "speed",
    },
    {
      key: "speed",
      group: "App",
      label: "Page load (P75)",
      value: formatMs(paint?.p75 ?? null),
      detail: paint
        ? `${vitalRating("LCP", paint.p75)}, ${paint.count.toLocaleString("en-CA")} visits`
        : browser
          ? "No visits recorded"
          : unmeasured,
      state: !paint
        ? "unknown"
        : paint.p75 > 4000
          ? "critical"
          : paint.p75 > 2500
            ? "warning"
            : "ok",
      tab: "speed",
    },
    {
      key: "visits",
      group: "Visitors",
      label: "Visits",
      value: traffic ? traffic.visits.toLocaleString("en-CA") : "-",
      detail: !traffic
        ? uncounted
        : change === null
          ? "No earlier day to compare"
          : change
            ? `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}% from the day before`
            : "Same as the day before",
      state: traffic ? undefined : "unknown",
      tab: "visitors",
    },
    {
      key: "views",
      group: "Visitors",
      label: "Page views",
      value: traffic ? traffic.views.toLocaleString("en-CA") : "-",
      detail: !traffic
        ? uncounted
        : traffic.depth === null
          ? "No visits yet"
          : `${traffic.depth.toFixed(1)} per visit`,
      state: traffic ? undefined : "unknown",
      tab: "visitors",
    },
    {
      key: "time",
      group: "Visitors",
      label: "Time on the site",
      value: seconds === undefined ? "-" : formatDuration(seconds),
      detail: browser?.pages[0]
        ? `Most on ${browser.pages[0].label}`
        : browser
          ? "No finished visits yet"
          : unmeasured,
      state: browser ? undefined : "unknown",
      tab: "visitors",
    },
    {
      key: "errors",
      group: "Visitors",
      label: "Browser errors",
      value: browser ? browser.issues.length.toLocaleString("en-CA") : "-",
      detail: browser ? `In ${plural(browser.loads, "page load")}` : unmeasured,
      state: worst((issue) => issue.key === BROWSER_ERRORS, Boolean(browser)),
      tab: "errors",
    },
  ];
}

export function usageChart(
  usage: UsageReport,
  measure: UsageMeasure,
): UsageChartPoint[] {
  return usage.points.map((point) => {
    const group = (key: UsageGroup) =>
      USAGE_GROUPS[key].sources.reduce(
        (sum, source) => sum + point[measure][source],
        0,
      );
    return {
      start: point.start,
      browsers: group("browsers"),
      operator: group("operator"),
      background: group("background"),
    };
  });
}

/** Say what used the most and why, in one or two sentences. */
export function usageReason(usage: UsageReport, measure: UsageMeasure) {
  const rows = [...usage.rows].sort((a, b) => b[measure] - a[measure]);
  const total = rows.reduce((sum, row) => sum + row[measure], 0);
  const top = rows[0];
  if (!total || !top) return null;
  const share = (bytes: number) => `${Math.round((bytes / total) * 100)}%`;
  const groups = USAGE_GROUP_KEYS.map((key) => ({
    label: USAGE_GROUPS[key].label,
    bytes: rows
      .filter((row) => USAGE_GROUPS[key].sources.includes(row.source))
      .reduce((sum, row) => sum + row[measure], 0),
  })).sort((a, b) => b.bytes - a.bytes);
  const each = top[measure] / top.calls;
  // Many small calls and a few large ones have different fixes.
  const cause =
    each >= 1e6
      ? "Each call is large, so reading less per call would help most."
      : top.calls >= 1000
        ? "Each call is small, so calling it less often would help most."
        : "";
  return (
    `${groups[0]!.label} used ${share(groups[0]!.bytes)} of ${formatBytes(total)}. ` +
    `The largest function, ${top.fn}, used ${share(top[measure])}: ` +
    `${top.calls.toLocaleString("en-CA")} ${top.calls === 1 ? "call" : "calls"} at about ${formatBytes(each)} each. ${cause}`
  ).trim();
}

export const formatHealthCount = (value: number | null) => value ?? "Blank";

export const formatUsageAmount = (value: number, unit: string) =>
  unit === "GB"
    ? formatBytes(value * 1e9)
    : value.toLocaleString("en-CA", {
        maximumFractionDigits: value < 100 ? 2 : 0,
      });

export const formatLatencyBound = (row: UsageRow) => {
  const value = latencyBound(row);
  return value === null
    ? "-"
    : value === Infinity
      ? "Over 5 s"
      : `Under ${formatMs(value)}`;
};
