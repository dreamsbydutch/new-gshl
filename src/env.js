import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    // DATABASE_URL: z.string().url(),
    // DIRECT_URL: z.string().url(),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    CONVEX_URL: z.string().url().optional(),
    CONVEX_DEPLOYMENT: z.string().optional(),
    CONVEX_DEPLOY_KEY: z.string().optional(),
    CONVEX_SERVER_SECRET: z.string().min(32).optional(),
    CONVEX_AUTH_PRIVATE_KEY: z.string().optional(),
    CONVEX_AUTH_KEY_ID: z.string().default("gshl-convex-auth"),
    CONVEX_AUTH_ISSUER: z.string().url().optional(),
    AUTH_SECRET: z.string().min(32).optional(),
    AUTH_GOOGLE_ID: z.string().optional(),
    AUTH_GOOGLE_SECRET: z.string().optional(),
    UPLOADTHING_TOKEN: z.string().optional(),
    GSHL_CLOUDFLARE_BEACON_TOKEN: z.string().optional(),
    GSHL_CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
    GSHL_CLOUDFLARE_ANALYTICS_API_TOKEN: z.string().optional(),
    GSHL_POSTHOG_REGION: z.string().optional(),
    GSHL_POSTHOG_PROJECT_ID: z.string().optional(),
    GSHL_POSTHOG_PROJECT_TOKEN: z.string().optional(),
    GSHL_POSTHOG_READ_KEY: z.string().optional(),
    CRON_SECRET: z.string().optional(),
  },

  /**
   * Specify your client-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars. To expose them to the client, prefix them with
   * `NEXT_PUBLIC_`.
   */
  client: {
    NEXT_PUBLIC_CONVEX_URL: z.string().url().optional(),
  },

  /**
   * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
   * middlewares) or client-side so we need to destruct manually.
   */
  runtimeEnv: {
    // DATABASE_URL: process.env.DATABASE_URL,
    // DIRECT_URL: process.env.DIRECT_URL,
    NODE_ENV: process.env.NODE_ENV,
    CONVEX_URL: process.env.CONVEX_URL,
    CONVEX_DEPLOYMENT: process.env.CONVEX_DEPLOYMENT,
    CONVEX_DEPLOY_KEY: process.env.CONVEX_DEPLOY_KEY,
    CONVEX_SERVER_SECRET: process.env.CONVEX_SERVER_SECRET,
    CONVEX_AUTH_PRIVATE_KEY: process.env.CONVEX_AUTH_PRIVATE_KEY,
    CONVEX_AUTH_KEY_ID: process.env.CONVEX_AUTH_KEY_ID ?? "gshl-convex-auth",
    CONVEX_AUTH_ISSUER: process.env.CONVEX_AUTH_ISSUER,
    AUTH_SECRET: process.env.AUTH_SECRET,
    AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID,
    AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET,
    UPLOADTHING_TOKEN: process.env.UPLOADTHING_TOKEN,
    GSHL_CLOUDFLARE_BEACON_TOKEN: process.env.GSHL_CLOUDFLARE_BEACON_TOKEN,
    GSHL_CLOUDFLARE_ACCOUNT_ID: process.env.GSHL_CLOUDFLARE_ACCOUNT_ID,
    GSHL_CLOUDFLARE_ANALYTICS_API_TOKEN:
      process.env.GSHL_CLOUDFLARE_ANALYTICS_API_TOKEN,
    GSHL_POSTHOG_REGION: process.env.GSHL_POSTHOG_REGION,
    GSHL_POSTHOG_PROJECT_ID: process.env.GSHL_POSTHOG_PROJECT_ID,
    GSHL_POSTHOG_PROJECT_TOKEN: process.env.GSHL_POSTHOG_PROJECT_TOKEN,
    GSHL_POSTHOG_READ_KEY: process.env.GSHL_POSTHOG_READ_KEY,
    CRON_SECRET: process.env.CRON_SECRET,
    NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
  },
  /**
   * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially
   * useful for Docker builds.
   */
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,
});
