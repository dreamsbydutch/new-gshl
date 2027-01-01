"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@gshl-hooks/main/useTrafficDiagnostics";
import type { PageErrorProps } from "@gshl-lib/types/performance-props";
import { Button } from "@gshl-ui";
import { isOutdatedAppError } from "@gshl-utils/core/error";

export function PageError({ error, reset }: PageErrorProps) {
  useEffect(() => reportBrowserError(error, "React"), [error]);
  const isOutdated = isOutdatedAppError(error);
  return (
    <main role="alert" className="mx-auto max-w-lg px-4 py-12 text-center">
      <h1 className="text-xl font-semibold">
        {isOutdated ? "GSHL has been updated" : "This page could not load"}
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        {isOutdated
          ? "Reload to get the latest version."
          : "Your data is safe. Try again, or go back to Home."}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <Button
          className="min-h-11"
          onClick={() => (isOutdated ? window.location.reload() : reset())}
        >
          {isOutdated ? "Reload" : "Try again"}
        </Button>
        {/* A full load also clears whatever broke this page. */}
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => window.location.assign("/")}
        >
          Go to Home
        </Button>
      </div>
    </main>
  );
}
