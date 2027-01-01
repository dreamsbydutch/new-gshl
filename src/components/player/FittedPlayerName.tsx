"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { abbreviatePlayerName } from "@gshl-utils/core/format";
import type { FittedPlayerNameProps } from "@gshl-lib/types/player-props";

export function FittedPlayerName({
  name,
  className = "max-w-24 lg:max-w-none",
}: FittedPlayerNameProps) {
  const container = useRef<HTMLSpanElement>(null);
  const full = useRef<HTMLSpanElement>(null);
  const [shorten, setShorten] = useState(false);
  useLayoutEffect(() => {
    const box = container.current;
    const text = full.current;
    if (!box || !text) return;
    const measure = () => setShorten(text.offsetWidth > box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(text);
    return () => observer.disconnect();
  }, [name]);

  // Keep the full name in layout so abbreviating it never changes the measurement.
  return (
    <span
      ref={container}
      className={`relative block overflow-hidden whitespace-nowrap ${className}`}
      title={name}
    >
      <span
        ref={full}
        className={`inline-block w-max ${shorten ? "opacity-0" : ""}`}
      >
        {name}
      </span>
      {shorten && (
        <span aria-hidden="true" className="absolute inset-0 truncate">
          {abbreviatePlayerName(name)}
        </span>
      )}
    </span>
  );
}
