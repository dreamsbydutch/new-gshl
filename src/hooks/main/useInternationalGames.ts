"use client";
import {
  archiveKeys,
  competitionGames,
  type ArchiveCache,
} from "@gshl-utils/features/international";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import {
  juniorStarts,
  nextJuniorCheck,
} from "../../lib/utils/features/world-junior-schedule";
import { useEffect, useState, useMemo } from "react";
import type {
  Competition,
  InternationalGame,
} from "@gshl-lib/types/international";

export function useInternationalGames(
  competition: Competition,
  enabled = true,
) {
  const [archive, setArchive] = useState<ArchiveCache>({});
  const [signedOut, setSignedOut] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const missing = archiveKeys(competition).filter((key) => !archive[key]);
    if (!missing.length) return;
    const controller = new AbortController();
    async function load() {
      const entries = await Promise.all(
        missing.map(async (key) => {
          const response = await fetch(
            "/api/international?competition=" + key,
            { signal: controller.signal },
          );
          if (response.status === 401) {
            setSignedOut(true);
            return null;
          }
          if (!response.ok) throw new Error("Archive unavailable");
          return [key, (await response.json()) as InternationalGame[]] as const;
        }),
      );
      if (
        !controller.signal.aborted &&
        entries.every((entry) => entry !== null)
      )
        setArchive((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [enabled, competition, archive]);
  const games = useMemo(
    () => competitionGames(competition, archive),
    [competition, archive],
  );

  const [cursor, setCursor] = useState<number | null>(null);
  const results = archive?.["world-juniors"];
  const rows = useMemo(
    () =>
      results?.flatMap((g) =>
        g.year === 2027 && g.sourceRow ? [g.sourceRow] : [],
      ) ?? [],
    [results],
  );
  const active =
    enabled && competition === "world-juniors" && !!results && !signedOut;
  const latest = useQuery(
    api.worldJuniors.latest,
    active && cursor !== null ? { after: cursor } : "skip",
  );
  useEffect(() => {
    if (!active) {
      setCursor(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    function checkSchedule() {
      const now = Date.now();
      const next = nextJuniorCheck(now, rows);
      if (next !== now) {
        setCursor(null);
        if (next !== null && next - now <= 2147483647)
          timer = setTimeout(checkSchedule, next - now);
        return;
      }
      let after = 1468;
      while (rows.includes(after + 1)) after++;
      setCursor(after);
      const current = juniorStarts.find(
        (g) =>
          !rows.includes(g.row) && g.start <= now && g.start + 14400000 > now,
      );
      if (current)
        timer = setTimeout(checkSchedule, current.start + 14400000 - now);
    }
    checkSchedule();
    return () => clearTimeout(timer);
  }, [active, rows]);
  useEffect(() => {
    if (!latest?.length) return;
    setArchive((prev) => {
      if (!prev["world-juniors"]) return prev;
      const games = prev["world-juniors"];
      const additions = latest.filter(
        (g) => !games.some((old) => old.id === g.id),
      );
      if (!additions.length) return prev;
      const current = [
        ...games.filter((g) => g.year === 2027),
        ...additions,
      ].sort((a, b) => (a.sourceRow ?? 0) - (b.sourceRow ?? 0));
      return {
        ...prev,
        "world-juniors": [...current, ...games.filter((g) => g.year !== 2027)],
      };
    });
  }, [latest]);
  if (failed && enabled) throw new Error("Archive unavailable");
  return { games, signedOut };
}
