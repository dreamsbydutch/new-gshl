"use client";

import { useEffect } from "react";
import { canTrack } from "@gshl-utils/features/web-traffic";
import type { TrafficBeaconProps } from "@gshl-lib/types/performance-props";

export function TrafficBeacon({ token }: TrafficBeaconProps) {
  useEffect(() => {
    if (
      !canTrack(window.location.hostname, token) ||
      document.querySelector(
        'script[data-cf-beacon],script[src^="https://static.cloudflareinsights.com/"]',
      )
    )
      return;
    // One instance for the document lifetime. Cloudflare observes SPA navigation.
    const script = document.createElement("script");
    script.type = "module";
    script.src = "https://static.cloudflareinsights.com/beacon.min.js";
    script.dataset.cfBeacon = JSON.stringify({ token, spa: true });
    document.head.append(script);
  }, [token]);
  return null;
}
