"use client";

import { useEffect } from "react";
import { useReportWebVitals } from "next/web-vitals";
import {
  browserIssue,
  metricNames,
} from "@gshl-utils/features/traffic-diagnostics";
import { trafficHost } from "@gshl-utils/features/web-traffic";
import type { VitalName } from "@gshl-types";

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
  send(browserIssue(reason, window.location.pathname, fallback));
}

function flush() {
  clearTimeout(timer);
  if (!Object.keys(pending).length) return;
  send({ metrics: pending });
  for (const key of metricNames) delete pending[key];
}

function metric({ name, value }: { name: string; value: number }) {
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

export function useTrafficDiagnostics() {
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
