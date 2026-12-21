import { Suspense } from "react";
import { SeasonHubLayout } from "@gshl-components/season/SeasonHubLayout";
import { ScheduleSkeleton } from "@gshl-skeletons";

export default function SeasonRouteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<ScheduleSkeleton />}>
      <SeasonHubLayout>{children}</SeasonHubLayout>
    </Suspense>
  );
}
