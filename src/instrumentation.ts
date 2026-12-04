import type { Instrumentation } from "next"
import { validateStartupEnv } from "@/lib/env"
import { captureException, logger } from "@/lib/observability/logger"

/**
 * Next.js 16 Startup Instrumentation Hook:
 * Runs once when the server boots to validate environment variables & log readiness.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const report = validateStartupEnv({
      forceRefresh: true,
      throwOnProductionFailure: false,
    })

    if (report.valid) {
      logger.info("startup.env.validated", {
        nodeEnv: report.nodeEnv,
        appUrl: report.appUrl,
        sslEnforced: report.sslEnforced,
        warnings: report.warnings,
      })
    } else {
      logger.error("startup.env.invalid", {
        missingRequired: report.missingRequired,
        warnings: report.warnings,
      })
    }
  }
}

/**
 * Captures every unhandled Server Component, Route Handler, and Server Action error automatically.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  const digest =
    typeof err === "object" && err !== null && "digest" in err
      ? String((err as { digest?: unknown }).digest)
      : undefined

  await captureException(err, {
    source: "server",
    route: request.path,
    digest,
    meta: {
      method: request.method,
      routerKind: context.routerKind,
      routeType: context.routeType,
      routePath: context.routePath,
    },
  })
}
