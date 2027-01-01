"use client";

import type { TeamWeekDisplayProps } from "@gshl-lib/types/team-props";

export function WeekDisplay({ label }: TeamWeekDisplayProps) {
  return <div className="place-self-center font-varela">{label}</div>;
}
