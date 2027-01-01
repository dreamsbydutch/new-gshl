"use client";
import { useState } from "react";
import Image from "next/image";
import { Shield } from "lucide-react";
import type { PlayerTeamLogoProps } from "@gshl-lib/types/player-props";

/** Names remain available to assistive technology and in the native tooltip. */
export function PlayerTeamLogo({ src, name, size = 32 }: PlayerTeamLogoProps) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      title={name}
      className="inline-flex shrink-0 items-center justify-center align-middle"
      style={{ width: size, height: size }}
    >
      {src && src !== failed ? (
        <Image
          unoptimized
          src={src}
          alt={name}
          width={size}
          height={size}
          onError={() => setFailed(src)}
          className="h-full w-full object-contain"
        />
      ) : (
        <Shield
          role="img"
          aria-label={`${name}: logo unavailable`}
          size={size}
          className="text-slate-400"
        />
      )}
    </span>
  );
}
