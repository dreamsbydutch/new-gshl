import { Suspense } from "react";
import { LeagueHubHeader } from "@gshl-components/league-office/LeagueHubHeader";

/** Every public league page shares one header, so moving between them keeps it in place. */
export default function LeagueRouteLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="font-varela">
      <Suspense fallback={null}>
        <LeagueHubHeader />
      </Suspense>
      {children}
    </div>
  );
}
