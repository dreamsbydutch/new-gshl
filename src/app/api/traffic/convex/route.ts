import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@gshl-env";
import { callConvex } from "@gshl-lib/data/convex-store";
import { backendIssues } from "@gshl-utils/features/traffic-diagnostics";

export async function POST(request: Request) {
  const secret = env.GSHL_CONVEX_LOG_SECRET;
  const signature = request.headers.get("x-webhook-signature") ?? "";
  if (
    !secret ||
    process.env.VERCEL_ENV !== "production" ||
    !/^sha256=[a-f0-9]{64}$/.test(signature)
  )
    return new Response(null, { status: 401 });
  const body = Buffer.from(await request.arrayBuffer());
  const digest = createHmac("sha256", secret).update(body).digest();
  if (!timingSafeEqual(digest, Buffer.from(signature.slice(7), "hex")))
    return new Response(null, { status: 401 });
  try {
    const failures = backendIssues(
      JSON.parse(body.toString("utf8")),
      Date.now(),
    );
    for (let i = 0; i < failures.length; i += 100)
      await callConvex("mutation", "traffic:failures", {
        issues: failures.slice(i, i + 100),
      });
    return new Response("OK");
  } catch {
    return new Response(null, { status: 503 });
  }
}
