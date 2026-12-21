import { Suspense } from "react";
import { LeagueHubHeader } from "@gshl-components/league-office/LeagueHubHeader";

export default function HeadlinesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="font-varela">
      <Suspense fallback={null}>
        <LeagueHubHeader />
      </Suspense>
      {children}
    </div>
  );
}
