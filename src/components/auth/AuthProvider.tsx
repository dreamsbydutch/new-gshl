"use client";

import { SessionProvider } from "next-auth/react";
import type { AuthProviderProps } from "@gshl-lib/types/auth-props";

export function AuthProvider({ children, session }: AuthProviderProps) {
  return <SessionProvider session={session}>{children}</SessionProvider>;
}
