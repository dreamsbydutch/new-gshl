export interface ScrollCollapseState {
  collapsed: boolean;
  anchorY: number;
  lastY: number;
}

export interface ScrollCollapseOptions {
  /** Always stay expanded at or above this scroll offset (px). */
  topRevealThreshold?: number;
  /** Downward distance (px) required before collapsing. */
  collapseThreshold?: number;
  /** Upward distance (px) required before expanding. */
  revealThreshold?: number;
}

export const DEFAULT_SCROLL_COLLAPSE_OPTIONS: Required<ScrollCollapseOptions> =
  {
    topRevealThreshold: 48,
    collapseThreshold: 24,
    revealThreshold: 12,
  };

export function createScrollCollapseState(
  initialY = 0,
): ScrollCollapseState {
  const y = Math.max(0, initialY);
  return {
    collapsed: false,
    anchorY: y,
    lastY: y,
  };
}

/**
 * Pure scroll-direction state machine for collapsible mobile sticky sub-rows.
 * Uses directional thresholds so small touch jitter or rubber-band overscroll
 * does not cause rapid flicker.
 */
export function stepScrollCollapseState(
  state: ScrollCollapseState,
  rawScrollY: number,
  options: ScrollCollapseOptions = {},
): ScrollCollapseState {
  const {
    topRevealThreshold,
    collapseThreshold,
    revealThreshold,
  } = {
    ...DEFAULT_SCROLL_COLLAPSE_OPTIONS,
    ...options,
  };

  const scrollY = Math.max(0, rawScrollY);

  if (scrollY <= topRevealThreshold) {
    return {
      collapsed: false,
      anchorY: scrollY,
      lastY: scrollY,
    };
  }

  const delta = scrollY - state.lastY;
  if (delta === 0) return state;

  // Direction changed: reset the accumulation anchor at the previous position.
  const prevDirection = state.lastY - state.anchorY;
  const isReversing =
    (delta > 0 && prevDirection < 0) || (delta < 0 && prevDirection > 0);
  const anchorY = isReversing ? state.lastY : state.anchorY;
  const distanceFromAnchor = scrollY - anchorY;

  if (!state.collapsed && distanceFromAnchor >= collapseThreshold) {
    return {
      collapsed: true,
      anchorY: scrollY,
      lastY: scrollY,
    };
  }

  if (state.collapsed && distanceFromAnchor <= -revealThreshold) {
    return {
      collapsed: false,
      anchorY: scrollY,
      lastY: scrollY,
    };
  }

  return {
    collapsed: state.collapsed,
    anchorY,
    lastY: scrollY,
  };
}
