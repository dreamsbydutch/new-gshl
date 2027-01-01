"use client";

import { DesktopPageSeasonSelect } from "@gshl-components/nav/SeasonNavigation";
import { useSeasonState } from "@gshl-hooks";
import { LeagueActivityCard } from "@gshl-components/home/LeagueActivityCard";
import { PowerRankingsHomeCard } from "@gshl-components/home/PowerRankingsHomeCard";
import {
  HomeScoreboard,
  HomeScoreboardSkeleton,
} from "@gshl-components/home/HomeScoreboard";
import { WeeklyEditionHomeCard } from "@gshl-components/headlines/WeeklyEditionHomeCard";
import { SectionBoundary } from "@gshl-components/ui/SectionBoundary";
import { SectionHeading } from "@gshl-components/ui/SectionHeading";
import { LeaguePlayoffPreview } from "./LeaguePlayoffPreview";

export function LeagueOverview() {
  const { selectedSeason, currentSeason, defaultSeason, isLoading } =
    useSeasonState();
  const season = selectedSeason ?? currentSeason ?? defaultSeason;
  return (
    <main className="gshl-page" aria-labelledby="league-heading">
      <h1 id="league-heading" className="sr-only">
        League overview
      </h1>
      <section aria-labelledby="league-matchups-heading">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SectionHeading
              id="league-matchups-heading"
              title="Weekly matchups"
              href={
                season
                  ? `/schedule?view=week&season=${encodeURIComponent(season.id)}`
                  : "/schedule?view=week"
              }
              action="Full schedule"
            />
          </div>
          <DesktopPageSeasonSelect />
        </div>
        {isLoading ? (
          <HomeScoreboardSkeleton />
        ) : season ? (
          <SectionBoundary label="Matchups">
            <HomeScoreboard seasonId={season.id} />
          </SectionBoundary>
        ) : (
          <p className="py-3 text-sm text-slate-500">
            Matchups will appear when a season is available.
          </p>
        )}
      </section>
      <div className="grid items-start gap-x-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {season ? (
          <div className="min-w-0">
            <SectionBoundary label="Playoff picture">
              <LeaguePlayoffPreview season={season} />
            </SectionBoundary>
            <SectionBoundary label="Power rankings">
              <PowerRankingsHomeCard seasonId={season.id} />
            </SectionBoundary>
          </div>
        ) : null}
        <div className="min-w-0">
          <section
            aria-labelledby="league-news-heading"
            className="gshl-section"
          >
            <SectionHeading
              id="league-news-heading"
              title="League news"
              href="/headlines"
              action="All news"
            />
            <SectionBoundary label="League news">
              <WeeklyEditionHomeCard />
            </SectionBoundary>
          </section>
          <SectionBoundary label="League activity">
            <LeagueActivityCard
              seasonId={season?.id}
              seasonLoading={isLoading}
            />
          </SectionBoundary>
        </div>
      </div>
    </main>
  );
}
