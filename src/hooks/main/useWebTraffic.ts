"use client";

import { useEffect, useState } from "react";
import type { TrafficReport } from "@gshl-types";

export function useWebTraffic() {
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<TrafficReport | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/admin/traffic", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Traffic unavailable");
        const result = (await response.json()) as TrafficReport;
        if (!controller.signal.aborted) setReport(result);
      } catch {
        if (!controller.signal.aborted) setReport({ status: "error" });
      }
    }
    void read();
    return () => controller.abort();
  }, [revision]);
  function refresh() {
    setReport(null);
    setRevision((value) => value + 1);
  }
  return { report, refresh };
}
