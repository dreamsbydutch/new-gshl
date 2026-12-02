/** Keep the matchup strip anchored when either end of the schedule is visible. */
export function matchupWindow<T>(
  previous: readonly T[],
  current: T | null | undefined,
  next: readonly T[],
  size: number,
) {
  const available = size - Number(current != null);
  const before = Math.min(
    previous.length,
    Math.max(Math.floor(size / 2), available - next.length),
  );
  return {
    recent: previous.slice(previous.length - before),
    upcoming: next.slice(0, available - before),
  };
}
