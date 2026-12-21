"use client";

/**
 * Main Navigation Bar Component
 *
 * Primary application navigation with route-based active states and responsive design.
 */

import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, House, Shirt, Trophy, BookOpenText } from "lucide-react";
import { useAppPathname } from "@gshl-hooks";
import { cn, getAppShellRouteContext } from "@gshl-utils";
import { NavContainer, LinkNavItem } from "./BaseComponents";
import type { LinkNavItem as LinkNavItemType, NavbarProps } from "@gshl-types";
import { useOwnerTeam } from "@gshl-hooks/features/useOwnerTeam";
import { AuthNavControl } from "@gshl-components/auth";
import { MoreNavigationMenu } from "./MoreNavigationMenu";

/**
 * Main navigation bar component with responsive design and active state detection
 * @param props - Component props
 * @returns Primary navigation bar with route-based active states
 */
export function MainNavbar({ className, search = "" }: NavbarProps) {
  const owner = useOwnerTeam();
  const { pathname } = useAppPathname();
  const routeContext = getAppShellRouteContext(pathname, search);

  const navItems: LinkNavItemType[] = [
    {
      id: "home",
      label: "Home",
      href: "/",
      icon: <House className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: "lockerroom",
      label: owner.team ? "My Team" : "Teams",
      href: owner.team
        ? `/lockerroom?view=roster&owner=${owner.ownerId}&season=${owner.team.seasonId}`
        : "/teams",
      icon: <Shirt className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: "season",
      label: "Season",
      href: "/schedule?view=week",
      icon: <Trophy className="h-5 w-5" aria-hidden="true" />,
    },
  ];

  return (
    <NavContainer ariaLabel="Primary">
        <div
          className={cn(
            className,
            "mx-auto flex h-[var(--app-primary-nav-height)] w-full max-w-7xl items-stretch px-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] lg:items-center lg:gap-2 lg:px-3 xl:gap-4 xl:px-5",
          )}
        >
          <Link
            href="/"
            className="hidden min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-base font-black tracking-[0.08em] text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 lg:flex"
            aria-label="GSHL home"
          >
            <Image
              src="/favicon.ico"
              alt=""
              aria-hidden="true"
              width={32}
              height={32}
              className="h-8 w-8 rounded-full object-contain"
              priority
            />
            <span className="hidden xl:inline">GSHL</span>
          </Link>
          <div className="flex min-w-0 flex-1 items-stretch justify-around lg:hidden">
            {navItems.map((item) => (
              <LinkNavItem
                key={item.id}
                {...item}
                isActive={routeContext.activeNavId === item.id}
                className="h-full min-w-0 flex-1 flex-col gap-0.5 rounded-xl px-1 py-1 text-[11px]"
              />
            ))}
            <MoreNavigationMenu
              pathname={pathname}
              isActive={
                routeContext.activeNavId === "more" ||
                routeContext.activeNavId === "rulebook"
              }
              placement="mobile"
            />
            <AuthNavControl compact />
          </div>
          <div className="hidden min-w-0 flex-1 items-stretch justify-center gap-1 lg:flex">
            {navItems.map((item) => (
              <LinkNavItem
                key={item.id}
                {...item}
                isActive={routeContext.activeNavId === item.id}
                className="h-11 flex-none flex-row gap-1.5 px-2 py-2 text-sm xl:gap-2 xl:px-3"
              />
            ))}
            <LinkNavItem
              id="rulebook"
              label="Rulebook"
              href="/rulebook"
              icon={<BookOpenText className="h-5 w-5" aria-hidden="true" />}
              isActive={routeContext.activeNavId === "rulebook"}
              className="h-11 flex-none flex-row gap-1.5 px-2 py-2 text-sm xl:gap-2 xl:px-3"
            />
            <MoreNavigationMenu
              pathname={pathname}
              isActive={routeContext.activeNavId === "more"}
              placement="desktop"
            />
          </div>
          <div className="hidden shrink-0 lg:block">
            {routeContext.backHref ? (
              <Link href={routeContext.backHref} className="gshl-text-action">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {routeContext.backLabel}
              </Link>
            ) : null}
          </div>
          <div className="hidden shrink-0 lg:block">
            <AuthNavControl />
          </div>
      </div>
    </NavContainer>
  );
}
