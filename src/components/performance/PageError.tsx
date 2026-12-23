"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@gshl-hooks/main/useTrafficDiagnostics";

export function PageError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  useEffect(() => reportBrowserError(error, "React"), [error]);
  return (
    <main className="mx-auto max-w-lg px-4 py-12 text-center">
      <h1 className="font-semibold">This page could not load</h1>
      <button
        className="mt-3 rounded-md border px-3 py-2 text-sm"
        onClick={reset}
      >
        Try again
      </button>
    </main>
  );
}
