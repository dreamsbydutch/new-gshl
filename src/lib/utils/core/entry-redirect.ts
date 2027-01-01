/** Old addresses. Each keeps its query only where the new page reads it. */
const ALIASES: Record<string, { to: string; keepQuery?: boolean }> = {
  "/draftboard": { to: "/draft", keepQuery: true },
  "/players": { to: "/stats" },
  "/rules": { to: "/rulebook" },
};
/** Pages that call requireActiveUser. Public pages can sit below them. */
const SIGNED_IN_PAGES = new Set([
  "/admin",
  "/draft",
  "/draft/my-team",
  "/draft/teams",
  "/international",
  "/leagueoffice",
  "/leagueoffice/mock-draft",
  "/nhl",
  "/notifications",
  "/records",
]);
/** Auth.js splits large sessions into numbered cookies. */
const SESSION_COOKIE = /^(__Secure-)?authjs\.session-token(\.\d+)?$/;

/**
 * Where a request should go before any page starts rendering, or null to
 * continue. A redirect sent from inside a loading page can crash the router.
 * The cookie only shows that someone signed in. Pages still check the account.
 */
export function entryRedirect(
  url: { pathname: string; search: string },
  cookieNames: readonly string[],
): string | null {
  const { pathname, search } = url;
  const alias = ALIASES[pathname];
  if (alias) return alias.to + (alias.keepQuery ? search : "");
  if (
    pathname === "/leagueoffice" &&
    new URLSearchParams(search).get("view") === "rules"
  )
    return "/rulebook";
  if (
    !SIGNED_IN_PAGES.has(pathname) ||
    cookieNames.some((name) => SESSION_COOKIE.test(name))
  )
    return null;
  return `/signin?callbackUrl=${encodeURIComponent(pathname + search)}`;
}
