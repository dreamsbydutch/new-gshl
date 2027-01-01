"use client";

import { marketPolicy } from "@gshl-lib/config/market";
import Link from "next/link";
import { ArrowLeftRight, History, ListOrdered, Shirt } from "lucide-react";
import {
  useLockerRoomContextNavigation,
  useIncomingTradeCount,
} from "@gshl-hooks";
import { HubNavigation } from "@gshl-nav";
import { LockerRoomSkeleton } from "@gshl-skeletons";
import {
  isLockerRoomNavigationView,
  isTeamDraftView,
  TEAM_DRAFT_TABS,
} from "@gshl-utils/features/contextual-navigation";
import type { LockerRoomLayoutProps } from "@gshl-lib/types/locker-room-props";

const SECTIONS = [
  { key: "roster", label: "Roster", icon: Shirt },
  { key: "tradeBlock", label: "Market", icon: ArrowLeftRight },
  { key: "draft", label: "Draft", icon: ListOrdered },
  { key: "seasons", label: "History", icon: History },
] as const;

const SUB_TAB_LABELS = {
  roster: "Roster views",
  tradeBlock: "Market views",
  draft: "Draft views",
  seasons: "Team history views",
} as const;

const ROSTER_TABS = [
  { key: "roster", label: "Lineup" },
  { key: "salary", label: "Contracts" },
  { key: "capHistory", label: "Cap history" },
] as const;

const OPEN_MARKET_TABS = [
  { key: "tradeBlock", label: "Trade block" },
  { key: "waivers", label: "Waivers" },
  { key: "freeAgency", label: "Free agency" },
  { key: "myBlock", label: "My block" },
  { key: "makeTrade", label: "Trade builder" },
] as const;

const HISTORY_TABS = [
  { key: "seasons", label: "Seasons" },
  { key: "history", label: "Matchups" },
  { key: "trophy", label: "Trophies" },
  { key: "recordbook", label: "Records" },
] as const;

export function LockerRoomLayout({
  children,
  showPreviewLink,
}: LockerRoomLayoutProps) {
  const navigation = useLockerRoomContextNavigation();
  const { incomingTradeCount } = useIncomingTradeCount(
    navigation.canAccessMarket && !marketPolicy.usesYahoo(),
  );
  const normalizedView =
    navigation.selectedView === "overview" ? "roster" : navigation.selectedView;
  const isRoster = ROSTER_TABS.some(({ key }) => key === normalizedView);
  const isOpenMarket = OPEN_MARKET_TABS.some(
    ({ key }) => key === normalizedView,
  );
  const isHistory = HISTORY_TABS.some(({ key }) => key === normalizedView);
  const isDraft = isTeamDraftView(normalizedView);
  const subTabs = isRoster
    ? ROSTER_TABS
    : isOpenMarket
      ? OPEN_MARKET_TABS.filter(
          ({ key }) =>
            (key !== "waivers" && key !== "freeAgency") ||
            key === navigation.marketView,
        )
      : isHistory
        ? HISTORY_TABS
        : isDraft
          ? TEAM_DRAFT_TABS
          : null;

  const activeSection = isOpenMarket
    ? "tradeBlock"
    : isHistory
      ? "seasons"
      : isDraft
        ? "draft"
        : "roster";
  const offers = {
    badge: incomingTradeCount,
    badgeLabel: `${incomingTradeCount} incoming trade offers`,
  };
  const selectView = (key: string) => {
    if (isLockerRoomNavigationView(key)) navigation.selectView(key);
  };

  return (
    <div className="font-varela">
      <HubNavigation
        ariaLabel="Team sections"
        sections={SECTIONS.filter(
          ({ key }) => key !== "tradeBlock" || navigation.canAccessMarket,
        ).map((section) =>
          section.key === "tradeBlock" ? { ...section, ...offers } : section,
        )}
        activeSection={activeSection}
        onSelectSection={selectView}
        subTabs={subTabs?.map((tab) =>
          tab.key === "makeTrade" ? { ...tab, ...offers } : tab,
        )}
        activeSubTab={normalizedView}
        subTabsLabel={SUB_TAB_LABELS[activeSection]}
        onSelectSubTab={selectView}
      />
      <main aria-labelledby="locker-room-page-heading" className="gshl-page">
        <h1 id="locker-room-page-heading" className="sr-only">
          Team
        </h1>
        {navigation.isReady &&
          navigation.canAccessMarket &&
          (normalizedView === "waivers" || normalizedView === "freeAgency") &&
          (navigation.previewOffseason ? (
            <div className="mb-2 flex items-center justify-between gap-2 border-b py-2 text-xs">
              <span>
                <strong>Offseason preview</strong> &middot; Projected UFAs.
                Offers cannot be submitted.
              </span>
              <Link
                className="shrink-0 underline"
                href="/lockerroom?view=waivers"
              >
                Exit preview
              </Link>
            </div>
          ) : (
            showPreviewLink && (
              <Link
                className="inline-block py-2 text-xs underline"
                href="/lockerroom?view=freeAgency&preview=offseason"
              >
                Preview offseason
              </Link>
            )
          ))}
        {navigation.isReady ? children : <LockerRoomSkeleton />}
      </main>
    </div>
  );
}
