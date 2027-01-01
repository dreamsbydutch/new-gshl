"use client";

import Link from "next/link";
import { Bell, Globe2, LogIn, LogOut, ShieldCheck, User } from "lucide-react";
import {
  useAppPathname,
  useAppSearchParams,
  useAuthActions,
  useAuthSession,
} from "@gshl-hooks";
import { buildSignInHref } from "@gshl-utils";
import { useNotificationCount } from "@gshl-hooks/main/useNotifications";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
} from "@gshl-ui";
import type { AuthNavControlProps } from "@gshl-types";
import { NotificationBell } from "@gshl-components/notifications/NotificationBell";

export function AuthNavControl({ compact = false }: AuthNavControlProps) {
  const { session, status } = useAuthSession();
  const { signOut } = useAuthActions();
  const { count: unreadCount } = useNotificationCount();
  const { pathname } = useAppPathname();
  const { search } = useAppSearchParams();
  const signInHref = buildSignInHref(pathname, search);

  if (status === "loading") {
    if (compact) {
      return (
        <div className="flex h-full min-w-0 flex-1 items-center justify-center">
          <Skeleton className="h-6 w-6 rounded-full bg-slate-200" />
        </div>
      );
    }
    return <Skeleton className="h-11 w-11 rounded-full bg-gray-300" />;
  }

  if (!session?.user) {
    if (compact) {
      return (
        <Link
          href={signInHref}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 motion-reduce:transition-none"
        >
          <LogIn className="h-5 w-5" aria-hidden="true" />
          <span className="truncate">Sign in</span>
        </Link>
      );
    }

    return (
      <Link
        href={signInHref}
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 motion-reduce:transition-none"
      >
        <LogIn className="h-4 w-4" aria-hidden="true" />
        <span>Sign in</span>
      </Link>
    );
  }

  if (compact) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Open account menu"
            className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 motion-reduce:transition-none"
          >
            <span className="relative inline-flex h-5 w-5 items-center justify-center">
              <span
                role="img"
                aria-label={`${session.user.name ?? "User"} avatar`}
                className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 bg-cover bg-center text-slate-700"
                style={
                  session.user.image
                    ? { backgroundImage: `url(${session.user.image})` }
                    : undefined
                }
              >
                {!session.user.image ? (
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                ) : null}
              </span>
              {unreadCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-rose-600 ring-2 ring-white"
                />
              ) : null}
            </span>
            <span className="max-w-full truncate">Account</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="end"
          sideOffset={8}
          className="z-[70] w-56 p-1"
        >
          <div className="px-3 py-2">
            <div className="truncate text-xs font-semibold text-slate-900">
              {session.user.name ?? session.user.email}
            </div>
            {session.user.role ? (
              <div className="text-[11px] capitalize text-slate-500">
                {session.user.role}
              </div>
            ) : null}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            asChild
            className="min-h-11 cursor-pointer rounded px-3 py-2"
          >
            <Link href="/international">
              <Globe2 className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span className="font-semibold text-slate-900">
                International hockey
              </span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            className="min-h-11 cursor-pointer rounded px-3 py-2"
          >
            <Link href="/notifications">
              <Bell className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span className="flex-1 font-semibold text-slate-900">
                Notifications
              </span>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {unreadCount >= 100 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Link>
          </DropdownMenuItem>
          {session.user.role === "commissioner" ? (
            <DropdownMenuItem
              asChild
              className="min-h-11 cursor-pointer rounded px-3 py-2"
            >
              <Link href="/admin">
                <ShieldCheck
                  className="h-4 w-4 text-slate-600"
                  aria-hidden="true"
                />
                <span className="font-semibold text-slate-900">Admin</span>
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() => void signOut()}
            className="min-h-11 cursor-pointer rounded px-3 py-2 text-rose-700 focus:text-rose-700"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="font-semibold">Sign out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="flex min-h-11 items-center gap-1 rounded-lg border bg-white px-1.5 shadow-sm">
      <div
        role="img"
        aria-label={`${session.user.name ?? "User"} avatar`}
        className="h-8 w-8 rounded-full bg-gray-200 bg-cover bg-center"
        style={
          session.user.image
            ? { backgroundImage: `url(${session.user.image})` }
            : undefined
        }
      />
      <div className="hidden min-w-0 text-left xl:block">
        <div className="max-w-28 truncate text-xs font-semibold">
          {session.user.name ?? session.user.email}
        </div>
        <div className="text-[10px] capitalize text-muted-foreground">
          {session.user.role}
        </div>
      </div>
      <Link
        href="/international"
        title="International hockey"
        aria-label="International hockey"
        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-gray-600 hover:bg-gray-100"
      >
        <Globe2 className="h-5 w-5" aria-hidden="true" />
      </Link>
      <NotificationBell />
      {session.user.role === "commissioner" ? (
        <Link
          href="/admin"
          aria-label="Admin"
          title="Admin"
          className="grid min-h-11 min-w-11 place-items-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : null}
      <button
        type="button"
        aria-label="Sign out"
        title="Sign out"
        onClick={() => void signOut()}
        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 motion-reduce:transition-none"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
