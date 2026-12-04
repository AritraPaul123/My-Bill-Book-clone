/**
 * Asynchronous GSP E-Invoicing Webhook Endpoint
 * Route: POST /api/webhooks/einvoice
 * Verifies HMAC-SHA256 signature via `x-gsp-signature` header using `GSP_WEBHOOK_SECRET`,
 * updates invoice IRN / Signed QR / cancellation status, and logs webhook delivery.
 */

import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { verifyWebhookHmac } from "@/features/transactions/lib/gsp-crypto"

export async function POST(request: NextRequest) {
  const start = Date.now()
  const rawBody = await request.text()
  const signature =
    request.headers.get("x-gsp-signature") ??
    request.headers.get("x-webhook-signature")
  const webhookSecret = process.env.GSP_WEBHOOK_SECRET

  // Enforce HMAC-SHA256 signature whenever GSP_WEBHOOK_SECRET is configured
  if (webhookSecret && !verifyWebhookHmac(rawBody, signature, webhookSecret)) {
    return NextResponse.json(
      { ok: false, error: "Invalid HMAC-SHA256 webhook signature" },
      { status: 401 }
    )
  }

  let body: {
    event?: "IRN_GENERATED" | "IRN_CANCELLED" | "IRN_FAILED"
    orgId?: string
    invoiceId?: string
    invoiceNo?: string
    irn?: string
    ackNo?: string
    ackDate?: string
    signedQrCode?: string
    errorCode?: string
    errorMessage?: string
  }

  try {
    body = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed JSON payload" }, { status: 400 })
  }

  if (!body.event || !body.invoiceId) {
    return NextResponse.json(
      { ok: false, error: "Missing required fields: event, invoiceId" },
      { status: 400 }
    )
  }

  try {
    const supabase = await createClient()

    if (body.event === "IRN_GENERATED" && body.irn) {
      await supabase
        .from("invoices")
        .update({
          e_invoice_status: "generated",
          e_invoice_irn: body.irn,
          e_invoice_ack_no: body.ackNo ?? null,
          e_invoice_ack_date: body.ackDate ?? new Date().toISOString(),
          e_invoice_signed_qr: body.signedQrCode ?? null,
        })
        .eq("id", body.invoiceId)
    } else if (body.event === "IRN_CANCELLED") {
      await supabase
        .from("invoices")
        .update({
          e_invoice_status: "cancelled",
          e_invoice_cancelled_at: new Date().toISOString(),
        })
        .eq("id", body.invoiceId)
    }

    if (body.orgId) {
      await supabase.from("einvoice_api_logs").insert({
        org_id: body.orgId,
        invoice_id: body.invoiceId,
        invoice_no: body.invoiceNo ?? null,
        action: "webhook",
        provider: "nic_irp",
        environment: "production",
        attempt_no: 1,
        http_status: 200,
        nic_error_code: body.errorCode ?? null,
        nic_error_message: body.errorMessage ?? null,
        response_payload: body,
        status: body.event === "IRN_FAILED" ? "fatal_error" : "success",
        duration_ms: Date.now() - start,
      })
    }

    return NextResponse.json({
      ok: true,
      receivedEvent: body.event,
      invoiceId: body.invoiceId,
      processedMs: Date.now() - start,
    })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
