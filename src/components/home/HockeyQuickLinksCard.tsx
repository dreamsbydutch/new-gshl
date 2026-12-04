import { ArrowUpRight } from "lucide-react";
import { SectionHeading } from "@gshl-components/ui/SectionHeading";

const links = [
  {
    label: "Daily Faceoff starting goalies",
    description: "Check projected and confirmed starters.",
    href: "https://www.dailyfaceoff.com/starting-goalies",
  },
  {
    label: "Daily Faceoff line combinations",
    description: "Forward lines, defensive pairs and special teams.",
    href: "https://www.dailyfaceoff.com/teams",
  },
  {
    label: "PuckPedia",
    description: "NHL contracts, salary caps and rosters.",
    href: "https://puckpedia.com/",
  },
];

export function HockeyQuickLinksCard() {
  return (
    <section
      aria-labelledby="hockey-quick-links-heading"
      className="gshl-section"
    >
      <SectionHeading
        id="hockey-quick-links-heading"
        title="Hockey quick links"
      />
      <ul className="mx-auto max-w-sm divide-y divide-slate-100">
        {links.map((link) => (
          <li key={link.href}>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${link.label} (opens in a new tab)`}
              className="flex min-h-11 items-center justify-between gap-3 rounded py-3 text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
            >
              <span>
                <span className="block text-xs font-semibold">
                  {link.label}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {link.description}
                </span>
              </span>
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-slate-400"
                aria-hidden="true"
              />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
