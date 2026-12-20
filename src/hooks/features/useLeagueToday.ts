"use client";
import { useEffect, useState } from "react";
import { leagueDay } from "@gshl-utils/core/league-day";
export function useLeagueToday() {
  const [today, setToday] = useState(() => leagueDay());
  useEffect(() => {
    const refresh = () => setToday(leagueDay());
    const timer = setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}
