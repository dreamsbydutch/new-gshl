import { callConvex } from "@gshl-lib/data/convex-store";
import type { AuthUser } from "@gshl-types";

export async function upsertGoogleUser(input: {
  googleSubject: string;
  email: string;
  name?: string;
  image?: string;
}): Promise<AuthUser> {
  return callConvex<AuthUser>("mutation", "authUsers:upsertGoogleUser", input);
}

export async function getAuthUserByGoogleSubject(
  googleSubject: string,
): Promise<AuthUser | null> {
  return callConvex<AuthUser | null>("query", "authUsers:byGoogleSubject", {
    googleSubject,
  });
}
