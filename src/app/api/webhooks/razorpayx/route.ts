import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { verifyRazorpayXWebhookSignature } from "@/features/payroll/lib/razorpayx-client"

interface RazorpayXWebhookEvent {
  event?: string
  payload?: {
    payout?: {
      entity?: {
        id?: string
        status?: string
        utr?: string | null
        failure_reason?: string | null
      }
    }
  }
}

function mapRazorpayStatus(
  event: string,
  entityStatus?: string
): "queued" | "processing" | "processed" | "reversed" | "failed" {
  if (event === "payout.processed" || entityStatus === "processed") return "processed"
  if (event === "payout.reversed" || entityStatus === "reversed") return "reversed"
  if (
    event === "payout.failed" ||
    event === "payout.rejected" ||
    entityStatus === "failed" ||
    entityStatus === "rejected"
  ) {
    return "failed"
  }
  if (event === "payout.queued" || entityStatus === "queued") return "queued"
  return "processing"
}

/**
 * RazorpayX Payout Settlement Webhook (`POST /api/webhooks/razorpayx`).
 * Verifies HMAC-SHA256 `x-razorpay-signature` and reconciles UTR & final status in Postgres.
 */
export async function POST(request: Request) {
  const rawBody = await request.text()
  const signature = request.headers.get("x-razorpay-signature") ?? ""
  const webhookSecret = process.env.RAZORPAYX_WEBHOOK_SECRET?.trim() ?? ""

  if (!webhookSecret) {
    return NextResponse.json(
      { error: "RAZORPAYX_WEBHOOK_SECRET is not configured on the server." },
      { status: 503 }
    )
  }

  if (!verifyRazorpayXWebhookSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json(
      { error: "Invalid RazorpayX webhook signature." },
      { status: 401 }
    )
  }

  let body: RazorpayXWebhookEvent
  try {
    body = JSON.parse(rawBody) as RazorpayXWebhookEvent
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 })
  }

  const entity = body.payload?.payout?.entity
  if (!entity?.id) {
    return NextResponse.json({ received: true, ignored: true })
  }

  const nextStatus = mapRazorpayStatus(body.event ?? "", entity.status)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc("update_payout_status_from_webhook", {
      p_gateway_payout_id: entity.id,
      p_status: nextStatus,
      p_utr: entity.utr ?? null,
      p_failure_reason: entity.failure_reason ?? null,
    })

    if (error) {
      return NextResponse.json({ received: true, warning: error.message }, { status: 200 })
    }

    return NextResponse.json({
      received: true,
      payoutId: entity.id,
      status: nextStatus,
      utr: entity.utr ?? null,
      dbResult: data,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      {
        received: true,
        warning: err instanceof Error ? err.message : "Database reconciliation failed",
      },
      { status: 200 }
    )
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "myBillBook RazorpayX Payout Webhook",
    webhookSecretConfigured: Boolean(process.env.RAZORPAYX_WEBHOOK_SECRET?.trim()),
  })
}
