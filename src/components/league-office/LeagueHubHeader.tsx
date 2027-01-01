"use client";

import Link from "next/link";
import { Award, BookOpenText, ClipboardList, ListOrdered } from "lucide-react";
import { useAppPathname, useAppSearchParams } from "@gshl-hooks";
import { PageContextNavigation, PageContextSubRow } from "@gshl-nav";
import { cn } from "@gshl-utils";

const PRIMARY_SECTIONS = [
  {
    key: "rulebook",
    label: "Rulebook",
    href: "/rulebook",
    icon: BookOpenText,
  },
  {
    key: "freeAgency",
    label: "Free agency",
    href: "/leagueoffice?view=freeAgents",
    icon: ClipboardList,
  },
  {
    key: "draft",
    label: "Draft",
    href: "/leagueoffice?view=draft",
    icon: ListOrdered,
  },
  {
    key: "history",
    label: "History",
    href: "/leagueoffice?view=ownerRankings",
    icon: Award,
  },
] as const;

const HISTORY_SUB_TABS = [
  {
    key: "ownerRankings",
    label: "Owner ladder",
    href: "/leagueoffice?view=ownerRankings",
  },
  {
    key: "confBattle",
    label: "Conf battle",
    href: "/leagueoffice?view=confBattle",
  },
  {
    key: "records",
    label: "Records",
    href: "/records",
  },
  {
    key: "performances",
    label: "Performances",
    href: "/leagueoffice?view=performances",
  },
  {
    key: "news",
    label: "News",
    href: "/headlines",
  },
] as const;

function resolveLeaguePrimarySection(
  pathname: string,
  view: string | null,
): (typeof PRIMARY_SECTIONS)[number]["key"] {
  if (
    pathname === "/rulebook" ||
    pathname.startsWith("/rulebook/") ||
    pathname === "/rules" ||
    pathname.startsWith("/rules/")
  ) {
    return "rulebook";
  }
  if (pathname === "/leagueoffice" && view === "freeAgents") {
    return "freeAgency";
  }
  if (
    pathname === "/leagueoffice/mock-draft" ||
    pathname === "/draft" ||
    pathname.startsWith("/draft/") ||
    pathname === "/draftboard" ||
    (pathname === "/leagueoffice" && (!view || view === "draft"))
  ) {
    return "draft";
  }
  return "history";
}

function resolveLeagueSubTabKey(
  pathname: string,
  view: string | null,
): string {
  if (pathname === "/leagueoffice/mock-draft") return "mockDraft";
  if (
    pathname === "/draft" ||
    pathname.startsWith("/draft/") ||
    pathname === "/draftboard"
  ) {
    return "liveDraft";
  }
  if (pathname === "/records") return "records";
  if (pathname === "/headlines" || pathname.startsWith("/headlines/")) {
    return "news";
  }
  if (pathname === "/leagueoffice") {
    if (view === "confBattle") return "confBattle";
    if (view === "performances") return "performances";
    if (view === "ownerRankings") return "ownerRankings";
    return "draftClasses";
  }
  return "ownerRankings";
}

export function LeagueHubHeader({
  showMockDraft = false,
}: {
  showMockDraft?: boolean;
}) {
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const view = new URLSearchParams(search).get("view");
  const activeSection = resolveLeaguePrimarySection(pathname, view);
  const activeSubTabKey = resolveLeagueSubTabKey(pathname, view);

  const draftSubTabs = [
    {
      key: "draftClasses",
      label: "Draft classes",
      href: "/leagueoffice?view=draft",
    },
    {
      key: "liveDraft",
      label: "Live draft",
      href: "/draft",
    },
    ...(showMockDraft
      ? [
          {
            key: "mockDraft",
            label: "Mock draft",
            href: "/leagueoffice/mock-draft",
          },
        ]
      : []),
  ];

  const subTabs =
    activeSection === "draft"
      ? draftSubTabs
      : activeSection === "history"
        ? HISTORY_SUB_TABS
        : null;

  return (
    <PageContextNavigation
      ariaLabel="League navigation"
      mobileRows={subTabs ? 2 : 1}
      className="border-b border-slate-200/90 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 py-1 sm:px-3">
        <div className="grid min-w-0 flex-1 grid-cols-4 gap-0.5 rounded-lg bg-slate-100/90 p-0.5 lg:max-w-lg">
          {PRIMARY_SECTIONS.map(({ key, label, href, icon: Icon }) => {
            const active = activeSection === key;
            return (
              <Link
                key={key}
                href={href}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-8 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 sm:px-2 motion-reduce:transition-none",
                  active
                    ? "bg-slate-900 text-white shadow-xs"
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
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
      {subTabs ? (
        <PageContextSubRow
          ariaLabel={
            activeSection === "draft" ? "Draft views" : "League history views"
          }
          resetKey={activeSection}
          className="bg-slate-50/60"
        >
          <div className="no-scrollbar mx-auto flex max-w-6xl items-center justify-start gap-0.5 overflow-x-auto px-2 sm:justify-center sm:gap-1.5 sm:px-3">
            {subTabs.map((tab) => {
              const active = activeSubTabKey === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={tab.href}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-8 shrink-0 items-center justify-center border-b-2 px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 sm:px-3.5 motion-reduce:transition-none",
                    active
                      ? "border-slate-900 font-semibold text-slate-950"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </PageContextSubRow>
      ) : null}
    </PageContextNavigation>
  );
}
