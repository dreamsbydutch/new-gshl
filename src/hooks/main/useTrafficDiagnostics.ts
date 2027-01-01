"use client";

import { useEffect, useRef } from "react";
import { useReportWebVitals } from "next/web-vitals";
import {
  browserIssue,
  trafficPage,
  widthGroup,
  metricNames,
} from "@gshl-utils/features/traffic-diagnostics";
import { trafficHost } from "@gshl-utils/features/web-traffic";
import {
  mergeRequests,
  requestReportBody,
  requestTiming,
} from "@gshl-utils/features/request-timings";
import type { VitalName, PageStay, RequestSample } from "@gshl-types";
import type { MetricOptions } from "@gshl-lib/types/hook-main-options";

let errors = 0;
const seen = new WeakSet<Error>();
const pending: Partial<Record<VitalName, number>> = {};
let timer: ReturnType<typeof setTimeout> | undefined;

function active() {
  return (
    typeof window !== "undefined" &&
    window.location.hostname === trafficHost &&
    process.env.NODE_ENV === "production"
  );
}
function send(event: unknown) {
  if (!active()) return;
  void fetch("/api/traffic", {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "origin",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event),
  }).catch(() => undefined);
}
export function reportBrowserError(reason: unknown, fallback = "JavaScript") {
  if (!active() || errors >= 10) return;
  if (reason instanceof Error) {
    if (seen.has(reason)) return;
    seen.add(reason);
  }
  errors++;
  send({
    ...browserIssue(reason, window.location.pathname, fallback),
    width: widthGroup(window.innerWidth),
  });
}

function flush() {
  clearTimeout(timer);
  if (!Object.keys(pending).length) return;
  send({
    metrics: pending,
    page: trafficPage(
      new URL(
        performance.getEntriesByType("navigation")[0]?.name ?? location.href,
      ).pathname,
    ),
    width: widthGroup(window.innerWidth),
  });
  for (const key of metricNames) delete pending[key];
}

let requests: RequestSample[] = [];
function measureRequest(entry: PerformanceResourceTiming) {
  const sample = requestTiming(entry, location.origin);
  if (sample) requests = mergeRequests([...requests, sample]);
}
function sendRequests() {
  const body = requestReportBody(requests);
  requests = [];
  if (body) send(body);
}

function metric({ name, value }: MetricOptions) {
  if (process.env.NODE_ENV === "development") {
    console.info("[Web Vital]", {
      name,
      value,
      path: window.location.pathname,
    });
    return;
  }
  if (!active()) return;
  const key = metricNames.find((k) => k === name);
  if (!key || !Number.isFinite(value)) return;
  pending[key] = value;
  clearTimeout(timer);
  if (document.visibilityState === "hidden") flush();
  else timer = setTimeout(flush, 1500);
}

export function useTrafficDiagnostics(pathname: string) {
  const path = useRef(trafficPage(pathname));
  const started = useRef<number | null>(null);
  const batch = useRef<PageStay[]>([]);
  useEffect(() => {
    if (!active()) return;
    // Send only allowlisted route names. Hidden time is never counted.
    function finish(next?: string) {
      const now = performance.now();
      if (started.current !== null) {
        const seconds = Math.min(
          1800,
          Math.round((now - started.current) / 1000),
        );
        batch.current.push({ page: path.current, seconds, next });
      }
      started.current = null;
      if (batch.current.length && (!next || batch.current.length >= 10)) {
        send({ stays: batch.current });
        batch.current = [];
      }
    }
    function start() {
      if (!document.hidden && started.current === null)
        started.current = performance.now();
    }
    const hide = () => finish();
    const visibility = () => (document.hidden ? hide() : start());
    const next = trafficPage(pathname);
    if (next !== path.current) {
      finish(next);
      path.current = next;
    }
    start();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", start);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", start);
    };
  }, [pathname]);

  useEffect(() => {
    if (!active() || typeof PerformanceObserver === "undefined") return;
    const [page] = performance.getEntriesByType("navigation");
    const read = (list: PerformanceEntryList) =>
      list.forEach((entry) =>
        measureRequest(entry as PerformanceResourceTiming),
      );
    const observer = new PerformanceObserver((list) => read(list.getEntries()));
    observer.observe({ type: "resource", buffered: true });
    let sentPage = false;
    // One report each time the visitor leaves the tab.
    const finish = () => {
      if (document.visibilityState !== "hidden") return;
      if (page && !sentPage) measureRequest(page as PerformanceResourceTiming);
      sentPage = true;
      read(observer.takeRecords());
      sendRequests();
    };
    document.addEventListener("visibilitychange", finish);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", finish);
    };
  }, []);

  useReportWebVitals(metric);
  useEffect(() => {
    if (!active()) return;
    send({
      screen: screen.width + "x" + screen.height,
      viewport: window.innerWidth + "x" + window.innerHeight,
    });
    const load = () => {
      const [navigation] = performance.getEntriesByType("navigation");
      if (navigation?.duration)
        metric({ name: "Load", value: navigation.duration });
    };
    const onLoad = () => setTimeout(load, 0);
    const onError = (event: ErrorEvent) =>
      reportBrowserError(event.error ?? event.message);
    const rejection = (event: PromiseRejectionEvent) =>
      reportBrowserError(event.reason, "Unhandled rejection");
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", rejection);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("load", onLoad);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", rejection);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, []);
}
