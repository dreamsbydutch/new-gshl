"use client";

import {
  Component,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { PlayerProfileContext } from "@gshl-lib/types/player-profile";
import { usePlayerIdByNhlId } from "@gshl-hooks/main/usePlayerIdByNhlId";
import dynamic from "next/dynamic";
import { CompactPlayerName } from "./CompactPlayerName";

const PlayerProfileContent = dynamic(
  () =>
    import("./PlayerProfileContent").then(
      (module) => module.PlayerProfileContent,
    ),
  {
    loading: () => (
      <p role="status" className="p-6">
        Loading player profile...
      </p>
    ),
  },
);

class ProfileErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert" className="p-6 pt-16 text-sm text-slate-600">
        Player details could not be loaded. Close this profile and try again.
      </p>
    ) : (
      this.props.children
    );
  }
}

function NhlProfileContent({
  nhlId,
  context,
}: {
  nhlId: number;
  context: PlayerProfileContext;
}) {
  const playerId = usePlayerIdByNhlId(nhlId);
  if (!playerId)
    return (
      <p role="status" className="p-6">
        {playerId === undefined
          ? "Loading player profile..."
          : "No matching GSHL player profile."}
      </p>
    );
  return <PlayerProfileContent playerId={playerId} context={context} />;
}

export function PlayerProfileTrigger({
  playerId,
  nhlId,
  name,
  context = {},
  children,
  className,
}: {
  playerId?: string | null;
  nhlId?: number | null;
  name: string;
  context?: PlayerProfileContext;
  children?: ReactNode;
  className?: string;
}) {
  const [visited, setVisited] = useState(false);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!visited) return;
    const synchronizeHistory = () => {
      const state = window.history.state as {
        gshlPlayerProfile?: string;
      } | null;
      if (state?.gshlPlayerProfile === titleId) setOpen(true);
      else if (dialog.current?.open) dialog.current.close();
    };
    window.addEventListener("popstate", synchronizeHistory);
    return () => window.removeEventListener("popstate", synchronizeHistory);
  }, [titleId, visited]);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    if (!element) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);
  if (!playerId && !nhlId) return <>{children ?? name}</>;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.stopPropagation();
          setVisited(true);
          window.history.pushState(
            { ...window.history.state, gshlPlayerProfile: titleId },
            "",
          );
          setOpen(true);
        }}
        className={
          className ??
          "max-w-full truncate rounded text-inherit hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-600"
        }
        aria-label={`View ${name}'s player profile`}
      >
        {children ??
          (className && !className.includes("truncate") ? (
            name
          ) : (
            <CompactPlayerName name={name} className="max-w-full" />
          ))}
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            aria-labelledby={titleId}
            onClose={() => {
              const historyState = window.history.state as {
                gshlPlayerProfile?: string;
              } | null;
              if (historyState?.gshlPlayerProfile === titleId)
                window.history.back();
              setOpen(false);
            }}
            onClick={(event) => {
              event.stopPropagation();
              if (event.target === event.currentTarget) dialog.current?.close();
            }}
            className="fixed inset-0 m-auto h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 sm:h-[85dvh] sm:max-h-[85dvh] [@media(max-height:500px)]:h-[calc(100dvh-1rem)] [@media(max-height:500px)]:max-h-[calc(100dvh-1rem)]"
          >
            <div className="flex h-full flex-col">
              <h2 id={titleId} className="sr-only">
                {name}
              </h2>
              <button
                autoFocus
                type="button"
                onClick={() => dialog.current?.close()}
                className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                aria-label="Close player profile"
              >
                <svg
                  aria-hidden="true"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
              <ProfileErrorBoundary>
                {playerId ? (
                  <PlayerProfileContent playerId={playerId} context={context} />
                ) : nhlId ? (
                  <NhlProfileContent nhlId={nhlId} context={context} />
                ) : null}
              </ProfileErrorBoundary>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
