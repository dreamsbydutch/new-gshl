import type { Metadata } from "next";
import { Suspense } from "react";
import { InternationalHockey } from "@gshl-components/international/InternationalHockey";
import { requireActiveUser } from "@gshl-lib/auth/require-user";
import type { ProtectedRoutePageProps } from "@gshl-types";
export const metadata: Metadata = { title: "International hockey" };
export default async function InternationalPage({
  searchParams,
}: ProtectedRoutePageProps) {
  await requireActiveUser("/international", await searchParams);
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6">
          Loading international hockey…
        </p>
      }
    >
      <InternationalHockey />
    </Suspense>
  );
}
