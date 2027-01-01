import "server-only";

import { headers } from "next/headers";
import { auth, signIn } from "@gshl-auth";
import { env } from "@gshl-env";
import { getAppShellRouteContext } from "@gshl-utils/features/app-shell";
import { resolveRequestCallbackPath } from "@gshl-utils/core/auth-callback";

function describeSignInDestination(destination: string) {
  const [pathname = "/", search = ""] = destination.split("?");
  const { title, activeNavId } = getAppShellRouteContext(pathname, search);
  return activeNavId && pathname !== "/" ? title : null;
}

export async function prepareSignIn(callbackUrl?: string) {
  const destination = resolveRequestCallbackPath(callbackUrl, await headers());
  const isOAuthConfigured = Boolean(
    env.AUTH_SECRET &&
      env.AUTH_GOOGLE_ID &&
      env.AUTH_GOOGLE_SECRET &&
      env.CONVEX_SERVER_SECRET,
  );
  const session = env.AUTH_SECRET ? await auth() : null;

  async function signInAction() {
    "use server";
    await signIn("google", { redirectTo: destination });
  }

  return {
    destination,
    destinationTitle: callbackUrl
      ? describeSignInDestination(destination)
      : null,
    isDisabledUser: session?.user.status === "disabled",
    isActiveUser: session?.user.status === "active",
    isOAuthConfigured,
    signInAction,
  };
}
