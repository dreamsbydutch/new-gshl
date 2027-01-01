import type { RouteLoadingProps } from "@gshl-lib/types/skeletons-props";

export function RouteLoading({
  children,
  label = "Loading",
}: RouteLoadingProps) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="contents">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
