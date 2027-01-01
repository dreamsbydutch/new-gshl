import { Skeleton } from "../ui/SkeletonPrimitive";
import type { ScheduleColumnHeaderSkeletonProps } from "@gshl-lib/types/skeletons-props";

function ScheduleColumnHeaderSkeleton({
  variant,
}: ScheduleColumnHeaderSkeletonProps) {
  return variant === "team" ? (
    <div className="mx-auto mb-2 grid grid-cols-9 gap-2 px-2">
      <Skeleton className="h-3 w-8 justify-self-center" />
      <Skeleton className="col-span-6 h-3 w-20 justify-self-center" />
      <Skeleton className="col-span-2 h-3 w-10 justify-self-center" />
    </div>
  ) : (
    <div className="mx-auto mb-2 grid grid-cols-10 gap-2 px-2">
      <Skeleton className="col-span-4 h-3 w-20 justify-self-center" />
      <Skeleton className="col-span-2 h-3 w-10 justify-self-center" />
      <Skeleton className="col-span-4 h-3 w-20 justify-self-center" />
    </div>
  );
}

function TeamScheduleRowSkeleton() {
  return (
    <div className="grid min-h-10 grid-cols-9 items-center border-b py-2">
      <Skeleton className="h-4 w-8 justify-self-center" />
      <div className="col-span-6 flex items-center justify-center gap-2">
        <Skeleton className="h-6 w-6 rounded-md" />
        <Skeleton className="h-4 w-32 max-w-[70%]" />
      </div>
      <Skeleton className="col-span-2 h-4 w-12 justify-self-center" />
    </div>
  );
}

export function WeeklyMatchupRowSkeleton() {
  return (
    <div className="mx-1 mb-3 grid min-h-[5.25rem] grid-cols-10 items-center rounded-xl bg-slate-50 py-1 shadow-md">
      <div className="col-span-4 flex flex-col items-center gap-2 p-2">
        <Skeleton className="h-9 w-9 rounded-md sm:h-12 sm:w-12" />
        <Skeleton className="h-4 w-24 max-w-full" />
      </div>
      <Skeleton className="col-span-2 h-6 w-14 justify-self-center" />
      <div className="col-span-4 flex flex-col items-center gap-2 p-2">
        <Skeleton className="h-9 w-9 rounded-md sm:h-12 sm:w-12" />
        <Skeleton className="h-4 w-24 max-w-full" />
      </div>
    </div>
  );
}

export function TeamScheduleSkeleton() {
  return (
    <div className="mx-2 mb-8 mt-4">
      <ScheduleColumnHeaderSkeleton variant="team" />
      <div>
        {Array.from({ length: 10 }).map((_, index) => (
          <TeamScheduleRowSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}

export function WeeklyScheduleSkeleton() {
  return (
    <div className="mx-auto mb-8 mt-4 w-[calc(100%-1rem)] max-w-2xl">
      <ScheduleColumnHeaderSkeleton variant="week" />
      <div>
        {Array.from({ length: 6 }).map((_, index) => (
          <WeeklyMatchupRowSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}

export function ScheduleSkeleton() {
  return <WeeklyScheduleSkeleton />;
}
