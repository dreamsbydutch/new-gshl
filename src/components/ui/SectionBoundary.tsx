"use client";

import type { SectionBoundaryProps } from "@gshl-types";
import { ErrorBoundary } from "./ErrorBoundaryPrimitive";

/** Contains one section's failure so the rest of the page keeps working. */
export function SectionBoundary({ label, children }: SectionBoundaryProps) {
  return (
    <ErrorBoundary
      fallback={(_error, reset) => (
        <section aria-label={label} className="gshl-section">
          <div
            role="alert"
            className="flex items-center justify-between gap-2 text-sm text-slate-600"
          >
            <p>{label} could not be loaded.</p>
            <button type="button" onClick={reset} className="gshl-text-action">
              Try again
            </button>
          </div>
        </section>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
