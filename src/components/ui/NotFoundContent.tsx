import Link from "next/link";

const DESTINATIONS = [
  { href: "/", label: "Home" },
  { href: "/schedule?view=week", label: "This week's matchups" },
  { href: "/teams", label: "Teams" },
  { href: "/league", label: "League" },
] as const;

export function NotFoundContent() {
  return (
    <main className="container mx-auto flex min-h-[50vh] flex-col items-center justify-center gap-3 px-4 py-10 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="max-w-md text-sm text-gray-600">
        The link may be old or mistyped. Try one of these instead.
      </p>
      <nav
        aria-label="Suggested pages"
        className="flex flex-wrap justify-center gap-2"
      >
        {DESTINATIONS.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            {label}
          </Link>
        ))}
      </nav>
    </main>
  );
}
