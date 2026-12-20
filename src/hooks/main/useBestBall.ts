"use client";
import { useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function useBestBall(id: string, day: string) {
  const teamId = id as Id<"teams">;
  const data = useQuery(api.bestBall.roster, { teamId, day });
  const exchange = useMutation(api.bestBall.exchange);
  const drop = useMutation(api.bestBall.drop);
  const claim = useMutation(api.bestBall.claim);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const expected =
    data?.weekId && data.canEdit
      ? {
          teamId,
          weekId: data.weekId,
          main: data.main,
          revision: data.revision,
        }
      : null;
  async function submit(
    write: (args: NonNullable<typeof expected>) => Promise<unknown>,
  ) {
    if (!expected || pending) return false;
    setPending(true);
    setError("");
    try {
      await write(expected);
      return true;
    } catch (e) {
      setError(
        e instanceof ConvexError
          ? String(e.data)
          : "Could not save this move. Check your roster and try again.",
      );
      return false;
    } finally {
      setPending(false);
    }
  }
  return {
    data,
    pending,
    error,
    clearError: () => setError(""),
    exchange: (up: string[], down: string[]) =>
      submit((args) =>
        exchange({
          ...args,
          promote: up as Id<"players">[],
          demote: down as Id<"players">[],
        }),
      ),
    drop: (playerId: string) =>
      submit((args) => drop({ ...args, playerId: playerId as Id<"players"> })),
    claim: (
      playerId: string,
      windowId: string | null,
      tier: "main" | "reserve",
      dropId: string,
    ) =>
      submit((args) =>
        claim({
          ...args,
          playerId: playerId as Id<"players">,
          windowId: windowId as Id<"waiverWindows"> | null,
          tier,
          dropId: dropId ? (dropId as Id<"players">) : undefined,
        }),
      ),
  };
}

export function useWaivers(search: string) {
  const windows = useQuery(api.bestBall.openWaivers, {});
  const page = usePaginatedQuery(
    api.bestBall.available,
    { search },
    { initialNumItems: 20 },
  );
  return {
    windows,
    players: page.results,
    status: page.status,
    more: () => page.loadMore(20),
  };
}
