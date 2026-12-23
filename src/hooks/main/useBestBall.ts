"use client";
import { useMemo, useState } from "react";
import {
  useMutation,
  usePaginatedQuery,
  useQueries,
  useQuery,
} from "convex/react";
import type { LineupTier, PlayerPositionGroup } from "@gshl-types";
import type { FunctionReturnType } from "convex/server";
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
      tier: LineupTier,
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

export function useWaivers(
  search: string,
  group: PlayerPositionGroup | undefined,
  remaining?: Record<string, number>,
) {
  const [limit, setLimit] = useState(15);
  const page = usePaginatedQuery(
    api.bestBall.available,
    remaining ? "skip" : { search, group },
    { initialNumItems: 15 },
  );
  const order = useQuery(
    api.bestBall.activeWaiverOrder,
    remaining ? { search, group, remaining } : "skip",
  );
  const requests = useMemo(() => {
    const chunks = [];
    for (let i = 0; order && i < Math.min(limit, order.length); i += 15) {
      chunks.push([
        String(i),
        {
          query: api.bestBall.waiverCards,
          args: { ids: order.slice(i, i + 15) },
        },
      ] as const);
    }
    return Object.fromEntries(chunks);
  }, [order, limit]);
  const results = useQueries(requests);
  if (remaining) {
    const players: FunctionReturnType<typeof api.bestBall.waiverCards> = [];
    let loading = !order;
    for (const key of Object.keys(requests)) {
      const result = results[key] as
        | FunctionReturnType<typeof api.bestBall.waiverCards>
        | Error
        | undefined;
      if (result instanceof Error) throw result;
      if (!result) {
        loading = true;
        break;
      }
      players.push(...result);
    }
    return {
      players,
      status: loading
        ? "Loading"
        : limit < (order?.length ?? 0)
          ? "CanLoadMore"
          : "Exhausted",
      more: () => setLimit((value) => value + 15),
    };
  }
  return {
    players: page.results,
    status: page.status,
    more: () => page.loadMore(15),
  };
}
