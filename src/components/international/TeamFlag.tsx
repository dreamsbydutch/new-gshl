import Image from "next/image";
import { Globe2 } from "lucide-react";
import { playerCountryFlag } from "@gshl-utils/features/player-profile";

export function teamLabel(team: string) {
  return team === "USA" ? "United States" : team;
}

export function TeamFlag({
  team,
  compact = false,
}: {
  team: string;
  compact?: boolean;
}) {
  const flag = playerCountryFlag(team);
  if (!flag) {
    if (team !== "Europe" && team !== "North America") return <>{team}</>;
    return (
      <span className="inline-flex items-center gap-1 align-middle">
        <Globe2 aria-hidden="true" className="size-4 shrink-0" />
        {team}
      </span>
    );
  }
  const name = team === "Great Britain" ? team : flag.name;
  return (
    <span
      title={name}
      className="inline-flex items-center gap-1.5 align-middle"
    >
      <Image
        unoptimized
        src={flag.src}
        alt={compact ? name : ""}
        width={20}
        height={14}
        className="h-3.5 w-5 shrink-0 object-contain"
      />
      {!compact && name}
    </span>
  );
}
