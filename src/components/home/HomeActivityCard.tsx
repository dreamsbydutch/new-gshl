"use client";

import { SectionHeading } from "@gshl-components/ui/SectionHeading";
import { useHomeActivity } from "@gshl-hooks/features/useHomeActivity";
import { LeagueActivityRowsSkeleton } from "@gshl-skeletons";
import type { HomeActivityCardProps } from "@gshl-lib/types/home-props";
import { showDate } from "@gshl-utils";
import { ActivityTeamGroup } from "./ActivityTeamGroup";

export function HomeActivityCard({
  teamHref,
  ...options
}: HomeActivityCardProps) {
  const { groups, isLoading, isToday } = useHomeActivity(options);
  return (
    <section aria-labelledby="home-activity-heading" className="gshl-section">
      <SectionHeading
        id="home-activity-heading"
        title={isToday ? "Today's league activity" : "Latest league activity"}
        href="/activity"
        action="View all"
      />
      {isLoading ? (
        <LeagueActivityRowsSkeleton />
      ) : groups.length ? (
        <ul className="w-full divide-y divide-slate-100">
          {groups.map((group) => (
            <li key={group.id}>
              {isToday ? null : (
                <time
                  dateTime={group.date}
                  className="block pt-2 text-[11px] font-medium text-slate-500"
                >
                  {showDate(group.date)}
                </time>
              )}
              <ActivityTeamGroup
                group={group}
                href={teamHref(group.teamId)}
                ownId={options.ownerTeamId}
                opponentId={options.opponentId}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-5 text-sm text-slate-500">
          No league activity in the past week.
        </p>
      )}
    </section>
  );
}
