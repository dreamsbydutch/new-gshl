"use client";

import {
  useCallback,
  useEffect,
  useState,
  type RefObject,
} from "react";
import type { HorizontalScrollAffordanceState } from "@gshl-types";

const EDGE_TOLERANCE_PX = 2;

/**
 * Tracks horizontal scroll overflow on a container and provides a reduced-motion-
 * aware helper for stepping left or right with mouse/keyboard buttons.
 */
export function useHorizontalScrollAffordance(
  containerRef: RefObject<HTMLElement | null>,
  contentKey?: string | number,
): HorizontalScrollAffordanceState {
  const [edges, setEdges] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });

  const update = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    const nextLeft = el.scrollLeft > EDGE_TOLERANCE_PX;
    const nextRight = el.scrollLeft < maxScrollLeft - EDGE_TOLERANCE_PX;
    setEdges((current) =>
      current.canScrollLeft === nextLeft && current.canScrollRight === nextRight
        ? current
        : { canScrollLeft: nextLeft, canScrollRight: nextRight },
    );
  }, [containerRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    update();
    const rafId = window.requestAnimationFrame(update);
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);

    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(update);
    resizeObserver?.observe(el);

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      resizeObserver?.disconnect();
    };
  }, [containerRef, contentKey, update]);

  const scrollByDirection = useCallback(
    (direction: "left" | "right") => {
      const el = containerRef.current;
      if (!el) return;
      const step = Math.max(180, Math.round(el.clientWidth * 0.72));
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollBy({
        left: direction === "left" ? -step : step,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    },
    [containerRef],
  );

  return {
    canScrollLeft: edges.canScrollLeft,
    canScrollRight: edges.canScrollRight,
    scrollByDirection,
  };
}
