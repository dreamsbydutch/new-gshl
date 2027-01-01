"use client";

import {
  useAppPathname,
  useAppSearchParams,
  useLeagueOfficeContextNavigation,
} from "@gshl-hooks";
import { LeagueOfficeSkeleton } from "@gshl-skeletons";
import { getAppShellRouteContext } from "@gshl-utils";
import { LeagueHubHeader } from "./LeagueHubHeader";
import type { LeagueOfficeLayoutProps } from "@gshl-lib/types/league-office-props";

export function LeagueOfficeLayout({ children }: LeagueOfficeLayoutProps) {
  const navigation = useLeagueOfficeContextNavigation();
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const { title } = getAppShellRouteContext(pathname, search);

  return (
    <div className="font-varela">
      <LeagueHubHeader showMockDraft={navigation.showMockDraft} />
      <main aria-labelledby="league-office-page-heading">
        <h1 id="league-office-page-heading" className="sr-only">
          {title}
        </h1>
        {navigation.isReady ? children : <LeagueOfficeSkeleton />}
      </main>
    </div>
  );
}
