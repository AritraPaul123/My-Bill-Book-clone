import { z } from "zod"

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url("NEXT_PUBLIC_SUPABASE_URL must be a valid HTTPS URL"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required"),
  NEXT_PUBLIC_APP_URL: z.string().url().optional().or(z.literal("")),
  CRON_SECRET: z.string().min(12).optional().or(z.literal("")),
  GSP_CLIENT_ID: z.string().optional(),
  GSP_CLIENT_SECRET: z.string().optional(),
  RAZORPAYX_KEY_ID: z.string().optional(),
  RAZORPAYX_KEY_SECRET: z.string().optional(),
  RAZORPAYX_ACCOUNT_NUMBER: z.string().optional(),
  RAZORPAYX_WEBHOOK_SECRET: z.string().optional(),
  SUPPORT_WEBHOOK_URL: z.string().url().optional().or(z.literal("")),
  ERROR_WEBHOOK_URL: z.string().url().optional().or(z.literal("")),
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional().or(z.literal("")),
})

export interface EnvCheckItem {
  key: string
  group: "Core" | "Domain & Cron" | "GST E-Invoicing" | "RazorpayX Payouts" | "Observability"
  required: boolean
  configured: boolean
  status: "ok" | "missing_required" | "optional_unset" | "warning"
  detail: string
}

export interface StartupEnvReport {
  valid: boolean
  nodeEnv: string
  appUrl: string
  sslEnforced: boolean
  missingRequired: string[]
  warnings: string[]
  checks: EnvCheckItem[]
  checkedAt: string
}

let cachedReport: StartupEnvReport | null = null

/**
 * Validates all required and optional environment variables at startup & health-check time.
 * Never returns raw secret values — safe to expose status matrix to Admin dashboards.
 */
export function validateStartupEnv(options?: {
  forceRefresh?: boolean
  throwOnProductionFailure?: boolean
}): StartupEnvReport {
  if (cachedReport && !options?.forceRefresh) {
    return cachedReport
  }

  const raw = {
    NODE_ENV: process.env.NODE_ENV ?? "development",
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL ?? "",
    CRON_SECRET: process.env.CRON_SECRET ?? "",
    GSP_CLIENT_ID: process.env.GSP_CLIENT_ID ?? "",
    GSP_CLIENT_SECRET: process.env.GSP_CLIENT_SECRET ?? "",
    RAZORPAYX_KEY_ID: process.env.RAZORPAYX_KEY_ID ?? "",
    RAZORPAYX_KEY_SECRET: process.env.RAZORPAYX_KEY_SECRET ?? "",
    RAZORPAYX_ACCOUNT_NUMBER: process.env.RAZORPAYX_ACCOUNT_NUMBER ?? "",
    RAZORPAYX_WEBHOOK_SECRET: process.env.RAZORPAYX_WEBHOOK_SECRET ?? "",
    SUPPORT_WEBHOOK_URL: process.env.SUPPORT_WEBHOOK_URL ?? "",
    ERROR_WEBHOOK_URL: process.env.ERROR_WEBHOOK_URL ?? "",
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "",
  }

  const parsed = EnvSchema.safeParse(raw)
  const missingRequired: string[] = []
  const warnings: string[] = []

  const hasSupabaseUrl = Boolean(raw.NEXT_PUBLIC_SUPABASE_URL && raw.NEXT_PUBLIC_SUPABASE_URL.startsWith("https://"))
  const hasSupabaseAnon = raw.NEXT_PUBLIC_SUPABASE_ANON_KEY.length >= 20
  if (!hasSupabaseUrl) missingRequired.push("NEXT_PUBLIC_SUPABASE_URL")
  if (!hasSupabaseAnon) missingRequired.push("NEXT_PUBLIC_SUPABASE_ANON_KEY")

  const appUrl =
    raw.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  const sslEnforced = appUrl.startsWith("https://")

  if (raw.NODE_ENV === "production" && !sslEnforced) {
    warnings.push("NEXT_PUBLIC_APP_URL is not HTTPS — mobile GPS, PWA install, and secure cookies require HTTPS.")
  }
  if (raw.NODE_ENV === "production" && !raw.CRON_SECRET) {
    warnings.push("CRON_SECRET is unset — set it in Vercel so /api/cron/backup runs authenticated daily backups.")
  }

  const checks: EnvCheckItem[] = [
    {
      key: "NEXT_PUBLIC_SUPABASE_URL",
      group: "Core",
      required: true,
      configured: hasSupabaseUrl,
      status: hasSupabaseUrl ? "ok" : "missing_required",
      detail: hasSupabaseUrl
        ? `Connected (${new URL(raw.NEXT_PUBLIC_SUPABASE_URL).hostname})`
        : "Required for multi-tenant Postgres & Auth",
    },
    {
      key: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      group: "Core",
      required: true,
      configured: hasSupabaseAnon,
      status: hasSupabaseAnon ? "ok" : "missing_required",
      detail: hasSupabaseAnon ? "Configured (masked)" : "Required Supabase anon/publishable key",
    },
    {
      key: "NEXT_PUBLIC_APP_URL",
      group: "Domain & Cron",
      required: false,
      configured: Boolean(raw.NEXT_PUBLIC_APP_URL),
      status: sslEnforced ? "ok" : raw.NODE_ENV === "production" ? "warning" : "optional_unset",
      detail: sslEnforced ? `HTTPS active (${appUrl})` : `Current origin: ${appUrl} (set HTTPS custom domain in prod)`,
    },
    {
      key: "CRON_SECRET",
      group: "Domain & Cron",
      required: false,
      configured: Boolean(raw.CRON_SECRET),
      status: raw.CRON_SECRET ? "ok" : raw.NODE_ENV === "production" ? "warning" : "optional_unset",
      detail: raw.CRON_SECRET ? "Bearer token active for /api/cron/backup" : "Set for authenticated Vercel Cron backups",
    },
    {
      key: "GSP_CLIENT_ID / GSP_CLIENT_SECRET",
      group: "GST E-Invoicing",
      required: false,
      configured: Boolean(raw.GSP_CLIENT_ID && raw.GSP_CLIENT_SECRET),
      status: raw.GSP_CLIENT_ID && raw.GSP_CLIENT_SECRET ? "ok" : "optional_unset",
      detail: raw.GSP_CLIENT_ID && raw.GSP_CLIENT_SECRET ? "Sandbox/Live NIC GSP credentials loaded" : "Optional — configure for NIC IRN generation",
    },
    {
      key: "RAZORPAYX_KEY_ID / SECRET / ACCOUNT",
      group: "RazorpayX Payouts",
      required: false,
      configured: Boolean(raw.RAZORPAYX_KEY_ID && raw.RAZORPAYX_KEY_SECRET && raw.RAZORPAYX_ACCOUNT_NUMBER),
      status:
        raw.RAZORPAYX_KEY_ID && raw.RAZORPAYX_KEY_SECRET && raw.RAZORPAYX_ACCOUNT_NUMBER
          ? "ok"
          : "optional_unset",
      detail:
        raw.RAZORPAYX_KEY_ID && raw.RAZORPAYX_KEY_SECRET && raw.RAZORPAYX_ACCOUNT_NUMBER
          ? `Connected (${raw.RAZORPAYX_KEY_ID.startsWith("rzp_live_") ? "LIVE" : "TEST"} mode)`
          : "Optional — Live UPI QR & NEFT CSV work without API keys",
    },
    {
      key: "ERROR_WEBHOOK_URL / SENTRY_DSN",
      group: "Observability",
      required: false,
      configured: Boolean(raw.ERROR_WEBHOOK_URL || raw.NEXT_PUBLIC_SENTRY_DSN),
      status: raw.ERROR_WEBHOOK_URL || raw.NEXT_PUBLIC_SENTRY_DSN ? "ok" : "optional_unset",
      detail:
        raw.ERROR_WEBHOOK_URL || raw.NEXT_PUBLIC_SENTRY_DSN
          ? "External error alerting webhook active"
          : "Using built-in structured JSON logging & system_error_logs",
    },
  ]

  const report: StartupEnvReport = {
    valid: missingRequired.length === 0 && parsed.success,
    nodeEnv: raw.NODE_ENV,
    appUrl,
    sslEnforced,
    missingRequired,
    warnings,
    checks,
    checkedAt: new Date().toISOString(),
  }

  cachedReport = report

  // Fail fast ONLY in live production runtime (never during `next build` static phase)
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build"
  if (
    options?.throwOnProductionFailure &&
    raw.NODE_ENV === "production" &&
    !isBuildPhase &&
    missingRequired.length > 0
  ) {
    throw new Error(
      `[myBillBook Startup Env Validation Failed] Missing required environment variables: ${missingRequired.join(", ")}`
    )
  }

  return report
}
