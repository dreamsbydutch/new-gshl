/** A thin share bar. Browsers ignore accent colors once a bar is resized. */
export function TrafficBar({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  /** Omit when the number is already written beside the bar. */
  label?: string;
}) {
  return (
    <progress
      aria-hidden={label ? undefined : true}
      aria-label={label}
      value={value}
      max={max}
      className="mt-1 block h-1 w-full appearance-none overflow-hidden rounded-full bg-slate-200 [&::-moz-progress-bar]:bg-slate-600 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-slate-600"
    />
  );
}
