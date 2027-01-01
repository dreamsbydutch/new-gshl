import Image from "next/image";
import Link from "next/link";
import type { SignInContentProps } from "@gshl-lib/types/auth-props";

export function SignInContent({
  destinationTitle,
  error,
  isDisabledUser,
  isOAuthConfigured,
  signInAction,
}: SignInContentProps) {
  return (
    <main className="flex min-h-[calc(100vh-5rem)] items-center justify-center px-4">
      <section className="w-full max-w-sm border-y border-slate-200 py-6 text-center">
        <Image
          src="/favicon.ico"
          alt="GSHL"
          width={64}
          height={64}
          className="mx-auto mb-3 h-14 w-14 object-contain"
        />
        <h1 className="text-2xl font-bold">Sign in to GSHL</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {destinationTitle
            ? `${destinationTitle} is for signed-in members. You will go straight there after signing in.`
            : "Access My Team, free agency, records, and draft tools."}
        </p>
        {isDisabledUser ? (
          <p
            role="alert"
            className="mt-4 border-y border-red-200 py-2 text-sm text-red-700"
          >
            This account is turned off. Ask a commissioner to turn it back on.
          </p>
        ) : error ? (
          <p
            role="alert"
            className="mt-4 border-y border-red-200 py-2 text-sm text-red-700"
          >
            Sign-in failed. Confirm your account is active or ask a
            commissioner.
          </p>
        ) : null}
        {isOAuthConfigured ? (
          <form className="mt-6" action={signInAction}>
            <button
              type="submit"
              className="w-full rounded-lg border bg-white px-4 py-3 font-semibold shadow-sm transition hover:bg-gray-50"
            >
              Continue with Google
            </button>
          </form>
        ) : (
          <p className="mt-6 border-y border-amber-200 py-2 text-sm text-amber-800">
            Google sign-in is not configured for this deployment.
          </p>
        )}
        <Link href="/" className="gshl-text-action mt-3 justify-center">
          Keep browsing without signing in
        </Link>
        <p className="mt-3 text-xs text-muted-foreground">
          New accounts receive viewer access until a commissioner approves a
          different role.
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          GSHL uses{" "}
          <a
            className="underline"
            href="https://www.cloudflare.com/web-analytics/"
          >
            Cloudflare Web Analytics
          </a>{" "}
          to measure page views, visits and page performance without analytics
          cookies. GSHL uses PostHog for screen and window sizes, visible time,
          page transitions, loading times and browser errors. Reports include
          page names, code locations and error request IDs. We omit account
          details, URL parameters and raw error messages. We do not record
          sessions.
        </p>
      </section>
    </main>
  );
}
