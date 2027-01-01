"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  NHLScheduleHomeCardSkeleton,
  NHLStandingsHomeCardSkeleton,
  PowerRankingsHomeCardSkeleton,
} from "@gshl-components/skeletons/HomeSkeleton";
import { ActivityTeamGroup } from "./ActivityTeamGroup";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import { useHomeDashboard } from "@gshl-hooks/features/useHomeDashboard";
import { WeeklyEditionHomeCard } from "@gshl-components/headlines/WeeklyEditionHomeCard";
import { SectionHeading } from "@gshl-components/ui/SectionHeading";
import { MasonryGrid } from "@gshl-components/ui/MasonryGrid";
import { HockeyQuickLinksCard } from "./HockeyQuickLinksCard";
import { NHLScheduleHomeCard } from "./NHLScheduleHomeCard";
import { NHLStandingsHomeCard } from "./NHLStandingsHomeCard";
import { DraftHubCard } from "./DraftHubCard";
import { HomeMobileHeader } from "./HomeMobileHeader";
import { HomeScoreboard, HomeScoreboardSkeleton } from "./HomeScoreboard";
import { StandingsPreview } from "./StandingsPreview";
import { PowerRankingsHomeCard } from "./PowerRankingsHomeCard";
import { FreeAgencyNotice } from "./FreeAgencyNotice";
import { LineupShameCard } from "./LineupShameCard";
import { OwnerBriefing } from "./OwnerBriefing";
import { OpenMarketTradeOffers } from "@gshl-components/team/OpenMarketTradeOffers";

/** Keep a measured slot in the masonry grid until the card is near the viewport. */
function DeferredCard({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!slot.current || typeof IntersectionObserver === "undefined") {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setReady(true);
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(slot.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={slot}>{ready ? children : fallback}</div>;
}

export function HomeContent() {
  const view = useHomeDashboard();
  return (
    <main
      aria-labelledby="home-dashboard-heading"
      className="gshl-page space-y-2"
    >
      <HomeMobileHeader
        season={view.season}
        seasonLoading={view.seasonLoading}
      />
      <div className="min-w-0">
        <h1 id="home-dashboard-heading" className="sr-only">
          GSHL home
        </h1>
        {view.seasonLoading ? (
          <HomeScoreboardSkeleton />
        ) : view.season ? (
          <HomeScoreboard
            seasonId={view.season.id}
            ownerTeamId={view.ownerTeamId}
          />
        ) : (
          <p className="py-4 text-sm text-slate-500">
            The league schedule will appear when a season is available.
          </p>
        )}
      </div>
      <MasonryGrid className="gshl-home-cards">
        <section aria-label="League headlines" className="gshl-section">
          <SectionHeading
            id="home-news-heading"
            title="League news"
            href="/headlines"
            action="All news"
          />
          <div className="w-full">
            <WeeklyEditionHomeCard />
          </div>
        </section>
        {view.season ? (
          <StandingsPreview
            seasonId={view.season.id}
            selectedSeason={view.season}
            groups={view.conferenceStandings}
            isLoading={view.standingsLoading}
          />
        ) : null}
        {view.attention.length ? (
          <section
            aria-label="Needs attention"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3"
          >
            <ul className="divide-y divide-amber-200/60">
              {view.attention.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex min-h-11 items-center gap-2 text-xs font-semibold text-amber-950"
                  >
                    <Bell className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <OwnerBriefing view={view} />
        {!view.ownerLoading &&
        !view.matchup &&
        view.draftSeason?.draftStartAt ? (
          <DraftHubCard season={view.draftSeason} />
        ) : null}
        {view.isUfaOpen ? <FreeAgencyNotice /> : null}

        {view.season ? (
          <DeferredCard fallback={<PowerRankingsHomeCardSkeleton />}>
            <PowerRankingsHomeCard seasonId={view.season.id} />
          </DeferredCard>
        ) : null}
        <section
          aria-labelledby="rundown-updates-heading"
          className="gshl-section"
        >
          <SectionHeading
            id="rundown-updates-heading"
            title="Today's league activity"
            href="/activity"
            action="View all"
          />
          <OpenMarketTradeOffers variant="compact" />
          {view.activityLoading ? (
            <p role="status" className="py-5 text-sm text-slate-500">
              Loading updates…
            </p>
          ) : view.activity.length ? (
            <ul className="w-full divide-y divide-slate-100">
              {view.activity.map((group) => (
                <li key={group.id}>
                  <ActivityTeamGroup
                    group={group}
                    href={view.teamHref(group.teamId)}
                    ownId={view.ownerTeamId}
                    opponentId={view.matchup?.opponent?.id}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-5 text-sm text-slate-500">
              No league activity today.
            </p>
          )}
        </section>
        <HockeyQuickLinksCard />
        <DeferredCard fallback={<NHLScheduleHomeCardSkeleton />}>
          <NHLScheduleHomeCard />
        </DeferredCard>
        {view.season ? (
          <DeferredCard fallback={<NHLStandingsHomeCardSkeleton />}>
            <NHLStandingsHomeCard
              seasonId={view.season.id}
              seasonYear={view.season.year}
            />
          </DeferredCard>
        ) : null}
        {view.season ? (
          <DeferredCard
            fallback={<div aria-hidden="true" className="min-h-48" />}
          >
            <LineupShameCard seasonId={view.season.id} />
          </DeferredCard>
        ) : null}
      </MasonryGrid>
    </main>
  );
}
