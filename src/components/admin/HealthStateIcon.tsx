import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  TriangleAlert,
} from "lucide-react";
import type { HealthState } from "@gshl-types";

const states = {
  ok: { Icon: CircleCheck, label: "Healthy", color: "text-emerald-700" },
  warning: { Icon: TriangleAlert, label: "Warning", color: "text-amber-600" },
  critical: { Icon: CircleAlert, label: "Problem", color: "text-red-600" },
  unknown: { Icon: CircleDashed, label: "No data", color: "text-slate-400" },
};

export function HealthStateIcon({
  state,
  label,
  size = 16,
}: {
  state: HealthState;
  /** Shown beside the icon. Otherwise the state is read aloud only. */
  label?: string;
  size?: number;
}) {
  const { Icon, color, label: name } = states[state];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon size={size} className={"shrink-0 " + color} aria-hidden="true" />
      {label ? <span>{label}</span> : <span className="sr-only">{name}</span>}
    </span>
  );
}
