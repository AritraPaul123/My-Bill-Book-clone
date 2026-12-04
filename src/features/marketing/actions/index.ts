"use server"

import { createClient } from "@/lib/supabase/server"
import type { CampaignChannel } from "../types"
import {
  dispatchCampaignBatch,
  getMarketingEnvStatus,
  type MarketingTemplateRecord,
  type ProviderRuntimeConfig,
  type RecipientDeliveryResult,
  type RecipientDispatchItem,
} from "../lib/messaging-client"

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

export async function getMarketingEnvStatusAction() {
  return getMarketingEnvStatus()
}

export async function sendMarketingCampaignAction(payload: {
  orgId: string
  name: string
  channel: CampaignChannel
  audienceFilter: string
  template: MarketingTemplateRecord
  config: ProviderRuntimeConfig
  recipients: RecipientDispatchItem[]
}): Promise<{
  success: boolean
  deliveredCount: number
  failedCount: number
  providerSummary: string
  results: RecipientDeliveryResult[]
  error?: string
}> {
  if (payload.recipients.length === 0) {
    return {
      success: false,
      deliveredCount: 0,
      failedCount: 0,
      providerSummary: "No recipients selected",
      results: [],
      error: "No recipients match the selected audience filter.",
    }
  }

  const dispatch = await dispatchCampaignBatch({
    campaignName: payload.name,
    channel: payload.channel,
    audienceFilter: payload.audienceFilter,
    template: payload.template,
    config: payload.config,
    recipients: payload.recipients,
  })

  // Persist campaign & per-recipient delivery logs when connected to Supabase
  if (isUuid(payload.orgId)) {
    try {
      const supabase = await createClient()
      const { data: camp } = await supabase
        .from("marketing_campaigns")
        .insert({
          org_id: payload.orgId,
          name: payload.name,
          channel: payload.channel,
          audience_filter: payload.audienceFilter,
          template_body: payload.template.body,
          webhook_url: payload.config.webhookUrl ?? null,
          recipient_count: dispatch.deliveredCount,
          status: dispatch.success ? "sent" : "failed",
        })
        .select("id")
        .single()

      if (dispatch.results.length > 0) {
        await supabase.from("marketing_delivery_logs").insert(
          dispatch.results.map((r) => ({
            org_id: payload.orgId,
            campaign_id: camp?.id ?? null,
            provider: payload.config.provider,
            channel: payload.channel,
            recipient_name: r.name,
            recipient_phone: r.phone,
            provider_msg_id: r.providerMsgId ?? null,
            delivery_status: r.status,
            error_message: r.error ?? null,
          }))
        )
      }
    } catch {
      // Non-blocking audit persistence
    }
  }

  return dispatch
}
