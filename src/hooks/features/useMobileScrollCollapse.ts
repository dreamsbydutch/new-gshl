"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createScrollCollapseState,
  stepScrollCollapseState,
} from "@gshl-utils/features/scroll-collapse";

const TRANSITION_COOLDOWN_MS = 240;
const DESKTOP_BREAKPOINT_QUERY = "(min-width: 1024px)";

/**
 * Tracks mobile vertical scroll direction to collapse secondary sticky rows
 * on scroll-down and reveal them on scroll-up. Always stays expanded on
 * desktop (`lg:` and above), near the top of the page, or when resetKey changes.
 */
export function useMobileScrollCollapse(resetKey?: string) {
  const [collapsed, setCollapsed] = useState(false);
  const stateRef = useRef(createScrollCollapseState(0));
  const cooldownUntilRef = useRef(0);

  const expand = useCallback(() => {
    const y = typeof window === "undefined" ? 0 : Math.max(0, window.scrollY);
    stateRef.current = { collapsed: false, anchorY: y, lastY: y };
    cooldownUntilRef.current = performance.now() + TRANSITION_COOLDOWN_MS;
    setCollapsed(false);
  }, []);

  useEffect(() => {
    expand();
  }, [resetKey, expand]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mediaQuery = window.matchMedia(DESKTOP_BREAKPOINT_QUERY);
    let rafId: number | null = null;

    const syncFromScroll = () => {
      rafId = null;
      const y = Math.max(0, window.scrollY);

      if (mediaQuery.matches) {
        if (stateRef.current.collapsed) {
          stateRef.current = { collapsed: false, anchorY: y, lastY: y };
          setCollapsed(false);
        }
        return;
      }

      const now = performance.now();
      if (now < cooldownUntilRef.current) {
        stateRef.current = {
          ...stateRef.current,
          anchorY: y,
          lastY: y,
        };
        return;
      }

      // Ignore bottom rubber-band overscroll so bouncing at the bottom
      // doesn't unexpectedly reveal the sub-row.
      const maxScrollY = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      if (maxScrollY > 0 && y >= maxScrollY - 4 && stateRef.current.collapsed) {
        stateRef.current = {
          ...stateRef.current,
          anchorY: y,
          lastY: y,
        };
        return;
      }

      const next = stepScrollCollapseState(stateRef.current, y);
      const changed = next.collapsed !== stateRef.current.collapsed;
      stateRef.current = next;

      if (changed) {
        cooldownUntilRef.current = now + TRANSITION_COOLDOWN_MS;
        setCollapsed(next.collapsed);
      }
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncFromScroll);
    };

    const handleMediaChange = () => {
      if (mediaQuery.matches) {
        expand();
      }
    };

    stateRef.current = createScrollCollapseState(window.scrollY);
    window.addEventListener("scroll", handleScroll, { passive: true });
    mediaQuery.addEventListener("change", handleMediaChange);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleScroll);
      mediaQuery.removeEventListener("change", handleMediaChange);
    };
  }, [expand]);

  return { collapsed, expand };
}
