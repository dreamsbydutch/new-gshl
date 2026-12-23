"use client";

import { useEffect, useState } from "react";
import type { TrafficDashboard, TrafficRange } from "@gshl-types";

export function useWebTraffic() {
  const [range, setRange] = useState<TrafficRange>("7d");
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<TrafficDashboard | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch("/api/admin/traffic?range=" + range, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Traffic unavailable");
        const result = (await response.json()) as TrafficDashboard;
        if (!controller.signal.aborted) setReport(result);
      } catch {
        if (!controller.signal.aborted)
          setReport({
            traffic: { status: "error" },
            diagnostics: { status: "error" },
          });
      }
    }
    void read();
    return () => controller.abort();
  }, [range, revision]);
  function refresh() {
    setReport(null);
    setRevision((value) => value + 1);
  }
  function selectRange(next: TrafficRange) {
    if (next !== range) {
      setReport(null);
      setRange(next);
    }
  }
  return { report, refresh, range, selectRange };
}
