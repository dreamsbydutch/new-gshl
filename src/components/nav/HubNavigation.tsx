"use client";

import Link from "next/link";
import type { HubNavigationProps, HubTabItemProps } from "@gshl-types";
import { cn } from "@gshl-utils";
import {
  PageContextNavigation,
  PageContextSubRow,
} from "./PageContextNavigation";

const TAB_CLASS = {
  primary: {
    base: "flex min-h-10 flex-auto items-center justify-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 motion-reduce:transition-none sm:px-2.5 lg:min-h-8",
    active: "bg-slate-900 text-white shadow-xs",
    idle: "text-slate-600 hover:bg-white/70 hover:text-slate-950",
  },
  secondary: {
    base: "relative flex min-h-10 shrink-0 items-center justify-center border-b-2 px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 motion-reduce:transition-none sm:px-3.5 lg:min-h-8",
    active: "border-slate-900 font-semibold text-slate-950",
    idle: "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
  },
} as const;

function HubTabItem({ tab, active, level, onSelect }: HubTabItemProps) {
  const style = TAB_CLASS[level];
  const className = cn(style.base, active ? style.active : style.idle);
  const Icon = tab.icon;
  const content = (
    <>
      {Icon ? (
        <Icon
          className={cn(
            "hidden h-3.5 w-3.5 shrink-0 sm:block",
            active ? "text-white" : "text-slate-500",
          )}
          aria-hidden="true"
        />
      ) : null}
      <span className="whitespace-nowrap">{tab.label}</span>
      {tab.badge ? (
        <span
          aria-label={tab.badgeLabel}
          className="ml-1 shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
        >
          {tab.badge}
        </span>
      ) : null}
    </>
  );
  return tab.href ? (
    <Link
      href={tab.href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {content}
    </Link>
  ) : (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect?.(tab.key)}
      className={className}
    >
      {content}
    </button>
  );
}

/** The two-level section header shared by Season, League and My Team. */
export function HubNavigation({
  ariaLabel,
  sections,
  activeSection,
  onSelectSection,
  subTabs,
  activeSubTab,
  subTabsLabel = `${ariaLabel} views`,
  onSelectSubTab,
  control,
}: HubNavigationProps) {
  return (
    <PageContextNavigation
      ariaLabel={ariaLabel}
      mobileRows={subTabs ? 2 : 1}
      className="border-b border-slate-200/90 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 py-1 sm:px-3">
        <div className="no-scrollbar flex min-w-0 flex-1 gap-0.5 overflow-x-auto rounded-lg bg-slate-100/90 p-0.5 lg:max-w-2xl">
          {sections.map((tab) => (
            <HubTabItem
              key={tab.key}
              tab={tab}
              active={tab.key === activeSection}
              level="primary"
              onSelect={onSelectSection}
            />
          ))}
        </div>
        {control ? (
          <div className="hidden shrink-0 lg:block">{control}</div>
        ) : null}
      </div>
      {subTabs ? (
        <PageContextSubRow
          ariaLabel={subTabsLabel}
          resetKey={activeSection}
          className="bg-slate-50/60"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-2 sm:px-3">
            <div className="no-scrollbar flex min-w-0 flex-1 items-center justify-start gap-0.5 overflow-x-auto sm:justify-center sm:gap-1.5">
              {subTabs.map((tab) => (
                <HubTabItem
                  key={tab.key}
                  tab={tab}
                  active={tab.key === activeSubTab}
                  level="secondary"
                  onSelect={onSelectSubTab}
                />
              ))}
            </div>
            {control ? (
              <div className="shrink-0 border-l border-slate-200/80 py-0.5 pl-2 lg:hidden">
                {control}
              </div>
            ) : null}
          </div>
        </PageContextSubRow>
      ) : null}
    </PageContextNavigation>
  );
}
