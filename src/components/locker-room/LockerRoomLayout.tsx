"use client";

import { marketPolicy } from "@gshl-lib/config/market";
import Link from "next/link";
import { ArrowLeftRight, History, ListOrdered, Shirt } from "lucide-react";
import {
  useLockerRoomContextNavigation,
  useIncomingTradeCount,
} from "@gshl-hooks";
import { PageContextNavigation, PageContextSubRow } from "@gshl-nav";
import { LockerRoomSkeleton } from "@gshl-skeletons";
import { cn } from "@gshl-utils";
import {
  isTeamDraftView,
  TEAM_DRAFT_TABS,
} from "@gshl-utils/features/contextual-navigation";

const SECTIONS = [
  { key: "roster", label: "Roster", icon: Shirt },
  { key: "tradeBlock", label: "Market", icon: ArrowLeftRight },
  { key: "draft", label: "Draft", icon: ListOrdered },
  { key: "seasons", label: "History", icon: History },
] as const;

const ROSTER_TABS = [
  { key: "roster", label: "Lineup" },
  { key: "salary", label: "Contracts" },
  { key: "capHistory", label: "Cap history" },
] as const;

const OPEN_MARKET_TABS = [
  { key: "tradeBlock", label: "Trade Block" },
  { key: "waivers", label: "Waivers" },
  { key: "freeAgency", label: "Free Agency" },
  { key: "myBlock", label: "My Block" },
  { key: "makeTrade", label: "Trade Builder" },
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
}: {
  children: React.ReactNode;
  showPreviewLink: boolean;
}) {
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

  return (
    <div className="font-varela">
      <PageContextNavigation
        ariaLabel="Team sections"
        mobileRows={subTabs ? 2 : 1}
        className="border-b border-slate-200/90 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 py-1 sm:px-3">
          <div
            className={cn(
              "grid min-w-0 flex-1 gap-0.5 rounded-lg bg-slate-100/90 p-0.5 lg:max-w-lg",
              navigation.canAccessMarket ? "grid-cols-4" : "grid-cols-3",
            )}
          >
            {SECTIONS.map(({ key, label, icon: Icon }) => {
              if (key === "tradeBlock" && !navigation.canAccessMarket)
                return null;
              const active =
                key === "roster"
                  ? isRoster
                  : key === "tradeBlock"
                    ? isOpenMarket
                    : key === "seasons"
                      ? isHistory
                      : isDraft;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => navigation.selectView(key)}
                  className={cn(
                    "flex min-h-8 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none sm:px-2",
                    active
                      ? "shadow-xs bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-white/70 hover:text-slate-950",
                  )}
                >
                  <Icon
                    className={cn(
                      "hidden h-3.5 w-3.5 shrink-0 sm:block",
                      active ? "text-white" : "text-slate-500",
                    )}
                    aria-hidden="true"
                  />
                  <span className="whitespace-nowrap">{label}</span>
                  {key === "tradeBlock" && incomingTradeCount > 0 && (
                    <span
                      aria-label={`${incomingTradeCount} incoming trade offers`}
                      className="py-0.25 shrink-0 rounded-full bg-emerald-600 px-1.5 text-[10px] font-bold leading-none text-white"
                    >
                      {incomingTradeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {subTabs ? (
          <PageContextSubRow
            ariaLabel={
              isRoster
                ? "Roster views"
                : isOpenMarket
                  ? "Market views"
                  : isDraft
                    ? "Draft views"
                    : "Team history views"
            }
            resetKey={
              isRoster
                ? "roster"
                : isOpenMarket
                  ? "market"
                  : isDraft
                    ? "draft"
                    : "history"
            }
            className="bg-slate-50/60"
          >
            <div className="no-scrollbar mx-auto flex max-w-6xl items-center justify-start gap-0.5 overflow-x-auto px-2 sm:justify-center sm:gap-1.5 sm:px-3">
              {subTabs.map(({ key, label }) => {
                const active = normalizedView === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => navigation.selectView(key)}
                    className={cn(
                      "relative flex min-h-8 shrink-0 items-center justify-center border-b-2 px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 motion-reduce:transition-none sm:px-3.5",
                      active
                        ? "border-slate-900 font-semibold text-slate-950"
                        : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
                    )}
                  >
                    {label}
                    {key === "makeTrade" && incomingTradeCount > 0 && (
                      <span
                        aria-label={`${incomingTradeCount} incoming trade offers`}
                        className="py-0.25 ml-1 rounded-full bg-emerald-600 px-1.5 text-[10px] font-bold leading-none text-white"
                      >
                        {incomingTradeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </PageContextSubRow>
        ) : null}
      </PageContextNavigation>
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
