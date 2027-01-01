import assert from "node:assert/strict";
import test from "node:test";
import {
  createScrollCollapseState,
  stepScrollCollapseState,
} from "./scroll-collapse";

void test("stays expanded near the top of the page", () => {
  let state = createScrollCollapseState(0);
  state = stepScrollCollapseState(state, 20);
  assert.equal(state.collapsed, false);
  state = stepScrollCollapseState(state, 48);
  assert.equal(state.collapsed, false);
});

void test("collapses after scrolling down past threshold below top zone", () => {
  let state = createScrollCollapseState(48);
  state = stepScrollCollapseState(state, 60);
  assert.equal(state.collapsed, false);
  state = stepScrollCollapseState(state, 72);
  assert.equal(state.collapsed, true);
});

void test("reveals promptly when scrolling back up past reveal threshold", () => {
  let state = createScrollCollapseState(0);
  state = stepScrollCollapseState(state, 120);
  assert.equal(state.collapsed, true);

  // Small upward jitter below revealThreshold keeps it collapsed.
  state = stepScrollCollapseState(state, 114);
  assert.equal(state.collapsed, true);

  // Crossing revealThreshold (12px) expands it.
  state = stepScrollCollapseState(state, 108);
  assert.equal(state.collapsed, false);
});

void test("always expands when returning to top zone or negative iOS overscroll", () => {
  let state = createScrollCollapseState(0);
  state = stepScrollCollapseState(state, 150);
  assert.equal(state.collapsed, true);

  state = stepScrollCollapseState(state, 30);
  assert.equal(state.collapsed, false);

  state = stepScrollCollapseState(state, -15);
  assert.equal(state.collapsed, false);
  assert.equal(state.lastY, 0);
});

void test("reversing direction resets anchor so tiny oscillations do not flicker", () => {
  let state = createScrollCollapseState(100);
  state = stepScrollCollapseState(state, 115); // +15 down (not yet 24)
  assert.equal(state.collapsed, false);

  state = stepScrollCollapseState(state, 110); // -5 up (reverses anchor to 115)
  assert.equal(state.collapsed, false);

  state = stepScrollCollapseState(state, 125); // +15 down from 110 (still < 24)
  assert.equal(state.collapsed, false);

  state = stepScrollCollapseState(state, 134); // +24 down from 110 -> collapses
  assert.equal(state.collapsed, true);
});
