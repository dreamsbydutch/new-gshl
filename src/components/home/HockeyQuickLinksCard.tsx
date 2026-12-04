import { ShieldCheck, Users, Wallet, Trophy } from "lucide-react";
import { SectionHeading } from "@gshl-components/ui/SectionHeading";

const links = [
  {
    label: "Starting goalies",
    accessibleLabel: "Daily Faceoff starting goalies",
    href: "https://www.dailyfaceoff.com/starting-goalies",
    icon: ShieldCheck,
  },
  {
    label: "Line combos",
    accessibleLabel: "Daily Faceoff line combinations",
    href: "https://www.dailyfaceoff.com/teams",
    icon: Users,
  },
  {
    label: "PuckPedia",
    accessibleLabel: "PuckPedia",
    href: "https://puckpedia.com/",
    icon: Wallet,
  },
  {
    label: "Yahoo league",
    accessibleLabel: "GSHL Yahoo league",
    href: "https://hockey.fantasysports.yahoo.com/hockey/44541",
    icon: Trophy,
  },
];

export function HockeyQuickLinksCard() {
  return (
    <section
      aria-labelledby="hockey-quick-links-heading"
      className="gshl-section"
    >
      <SectionHeading id="hockey-quick-links-heading" title="Quick links" />
      <ul className="mx-auto grid max-w-sm grid-cols-2 gap-2 py-2">
        {links.map(({ label, accessibleLabel, href, icon: Icon }) => (
          <li key={href}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${accessibleLabel} (opens in a new tab)`}
              title={accessibleLabel}
              className="flex min-h-14 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
            >
              <Icon
                className="h-5 w-5 shrink-0 text-slate-500"
                aria-hidden="true"
              />
              <span>{label}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
