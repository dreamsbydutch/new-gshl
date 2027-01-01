import Link from "next/link";
import { NavContainer } from "./BaseComponents";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/teams", label: "Teams" },
  { href: "/schedule?view=week", label: "Season" },
  { href: "/league", label: "League" },
] as const;

/** Plain links that keep the site usable when account or team data fails. */
export function NavbarFallback() {
  return (
    <NavContainer ariaLabel="Primary">
      <div className="mx-auto flex h-[var(--app-primary-nav-height)] w-full max-w-7xl items-center justify-around px-2">
        {LINKS.map(({ href, label }) => (
          <Link key={href} href={href} className="gshl-text-action">
            {label}
          </Link>
        ))}
      </div>
    </NavContainer>
  );
}
