"use client";

/** One choice from a short list, matching the traffic page controls. */
export function HealthToggle<Key extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [Key, string])[];
  value: Key;
  onChange: (value: Key) => void;
}) {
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
