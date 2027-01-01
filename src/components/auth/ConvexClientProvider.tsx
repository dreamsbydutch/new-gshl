"use client";

import { reportBrowserError } from "@gshl-hooks/main/useTrafficDiagnostics";
import { useMemo } from "react";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { useConvexAuth } from "@gshl-hooks";
import type { ConvexClientProviderProps } from "@gshl-lib/types/auth-props";

export function ConvexClientProvider({ children }: ConvexClientProviderProps) {
  const client = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) throw new Error("NEXT_PUBLIC_CONVEX_URL is required");
    return new ConvexReactClient(url, {
      logger: {
        logVerbose: () => undefined,
        log: (...args: unknown[]) => console.log(...args),
        warn: (...args: unknown[]) => console.warn(...args),
        error: (...args: unknown[]) => {
          console.error(...args);
          const message = args[0];
          if (
            typeof message === "string" &&
            message.startsWith("[CONVEX ") &&
            message.includes("[Request ID:")
          )
            reportBrowserError(message, "Convex");
        },
      },
    });
  }, []);

  return (
    <ConvexProviderWithAuth client={client} useAuth={useConvexAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
