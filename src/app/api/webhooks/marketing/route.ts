/**
 * SMS & WhatsApp Delivery Receipt Webhook Endpoint
 * Route: GET & POST /api/webhooks/marketing
 *  - GET: Meta WhatsApp Cloud API webhook verification handshake (`hub.challenge`)
 *  - POST: Receives delivery status callbacks (sent / delivered / read / failed)
 *          from Meta WhatsApp, MSG91, or Twilio and updates `marketing_delivery_logs`.
 */

import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const mode = searchParams.get("hub.mode")
  const token = searchParams.get("hub.verify_token")
  const challenge = searchParams.get("hub.challenge")

  const expectedToken =
    process.env.MARKETING_WEBHOOK_VERIFY_TOKEN || "mybillbook-verify-token"

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200 })
  }

  return NextResponse.json({ ok: false, error: "Webhook verification failed" }, { status: 403 })
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text()
  let payload: Record<string, unknown> = {}

  try {
    payload = JSON.parse(rawBody)
  } catch {
    // Support Twilio x-www-form-urlencoded status callbacks
    const params = new URLSearchParams(rawBody)
    payload = Object.fromEntries(params.entries())
  }

  const updates: Array<{ providerMsgId: string; status: string; error?: string }> = []

  // 1. Parse Meta WhatsApp Cloud API delivery status format
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const metaEntries = (payload as any)?.entry
  if (Array.isArray(metaEntries)) {
    for (const entry of metaEntries) {
      for (const change of entry?.changes ?? []) {
        for (const st of change?.value?.statuses ?? []) {
          if (st?.id && st?.status) {
            updates.push({
              providerMsgId: String(st.id),
              status: String(st.status),
              error: st?.errors?.[0]?.title,
            })
          }
        }
      }
    }
  }

  // 2. Parse Twilio / MSG91 flat callback format
  const flatId =
    (payload.MessageSid as string | undefined) ||
    (payload.request_id as string | undefined) ||
    (payload.providerMsgId as string | undefined)
  const flatStatus =
    (payload.MessageStatus as string | undefined) ||
    (payload.status as string | undefined)

  if (flatId && flatStatus) {
    updates.push({
      providerMsgId: flatId,
      status: flatStatus.toLowerCase(),
      error: (payload.ErrorMessage as string | undefined) || undefined,
    })
  }

  try {
    const supabase = await createClient()
    for (const u of updates) {
      const normalized =
        u.status === "read"
          ? "read"
          : u.status === "delivered"
            ? "delivered"
            : u.status === "failed" || u.status === "undelivered"
              ? "failed"
              : "sent"

      await supabase
        .from("marketing_delivery_logs")
        .update({
          delivery_status: normalized,
          ...(u.error ? { error_message: u.error } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("provider_msg_id", u.providerMsgId)
    }

    return NextResponse.json({ ok: true, processed: updates.length })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
