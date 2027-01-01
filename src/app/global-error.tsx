"use client";

import "@gshl-styles";
import { PageError } from "@gshl-components/performance/PageError";

/** Last resort when the root layout itself cannot render. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <PageError error={error} reset={reset} />
      </body>
    </html>
  );
}
