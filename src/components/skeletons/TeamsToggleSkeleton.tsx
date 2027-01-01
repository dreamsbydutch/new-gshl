import { cn } from "@gshl-utils";
import { Skeleton } from "../ui/SkeletonPrimitive";
import type { TeamsToggleSkeletonProps } from "@gshl-lib/types/skeletons-props";

export function TeamsToggleSkeleton({ className }: TeamsToggleSkeletonProps) {
  return (
    <div
      className={cn(
        "no-scrollbar mx-auto flex flex-row gap-1 overflow-x-auto overflow-y-hidden",
        className,
      )}
    >
      {Array.from({ length: 16 }).map((_, index) => (
        <Skeleton key={index} className="h-9 w-9 shrink-0 rounded" />
      ))}
    </div>
  );
}
