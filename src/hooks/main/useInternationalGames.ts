"use client";
import { useEffect, useState } from "react";
import type {
  Competition,
  InternationalGame,
} from "@gshl-lib/types/international";

export function useInternationalGames(competition: Competition) {
  const [archive, setArchive] =
    useState<Record<Competition, InternationalGame[]>>();
  const [signedOut, setSignedOut] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/international", {
        signal: controller.signal,
      });
      if (response.status === 401) {
        setSignedOut(true);
        return;
      }
      if (!response.ok) throw new Error("Archive unavailable");
      const data = (await response.json()) as Record<
        Competition,
        InternationalGame[]
      >;
      if (!controller.signal.aborted) setArchive(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, []);
  if (failed) throw new Error("Archive unavailable");
  return { games: archive?.[competition], signedOut };
}
