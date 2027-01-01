"use client";

import type { HealthToggleProps } from "@gshl-lib/types/admin-props";

/** One choice from a short list, matching the traffic page controls. */
export function HealthToggle<Key extends string>({
  label,
  options,
  value,
  onChange,
}: HealthToggleProps<Key>) {
  return (
    <div
      className="flex w-fit rounded-md border p-0.5"
      role="group"
      aria-label={label}
    >
      {options.map(([key, name]) => (
        <button
          key={key}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className="h-9 rounded px-3 text-xs font-medium aria-pressed:bg-slate-900 aria-pressed:text-white"
        >
          {name}
        </button>
      ))}
    </div>
  );
}
