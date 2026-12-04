/**
 * Server-Only Real SMS & WhatsApp Provider Dispatch Client.
 * Supports:
 *  - MSG91 (India DLT-compliant SMS Flow API v5)
 *  - Meta WhatsApp Cloud API v20.0 (Official Approved Template Messages)
 *  - Twilio REST API (SMS & WhatsApp)
 *  - Custom Webhook Provider
 *  - Sandbox Simulator (enforces approval checks locally)
 */

export type MessagingProvider =
  | "sandbox_simulator"
  | "msg91"
  | "meta_whatsapp"
  | "twilio"
  | "custom_webhook"

export type TemplateApprovalStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"

export interface MarketingTemplateRecord {
  id: string
  name: string
  channel: "sms" | "whatsapp"
  category: "MARKETING" | "UTILITY"
  languageCode: string
  dltTemplateId?: string
  metaTemplateName?: string
  body: string
  approvalStatus: TemplateApprovalStatus
}

export interface ProviderRuntimeConfig {
  provider: MessagingProvider
  smsSenderId?: string
  dltEntityId?: string
  whatsappPhoneNumberId?: string
  webhookUrl?: string
  webhookAuthHeader?: string
}

export interface RecipientDispatchItem {
  name: string
  phone: string
  loyaltyPoints: number
  businessName: string
  renderedMessage: string
}

export interface RecipientDeliveryResult {
  name: string
  phone: string
  status: "sent" | "failed"
  providerMsgId?: string
  error?: string
}

export function getMarketingEnvStatus() {
  return {
    hasMsg91Key: Boolean(process.env.MSG91_AUTH_KEY),
    hasWhatsappToken: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
    hasWhatsappPhoneId: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
    hasTwilioSid: Boolean(process.env.TWILIO_ACCOUNT_SID),
    hasTwilioToken: Boolean(process.env.TWILIO_AUTH_TOKEN),
    hasTwilioFrom: Boolean(process.env.TWILIO_FROM_NUMBER),
    hasWebhookVerifyToken: Boolean(process.env.MARKETING_WEBHOOK_VERIFY_TOKEN),
  }
}

export async function dispatchCampaignBatch(params: {
  campaignName: string
  channel: "sms" | "whatsapp"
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
  const { config, template, recipients, channel } = params

  // 1. Strict Template Approval Guard (enforced for real providers & simulator)
  if (template.approvalStatus !== "approved") {
    return {
      success: false,
      deliveredCount: 0,
      failedCount: recipients.length,
      providerSummary: "Blocked by Template Approval Guard",
      results: [],
      error: `Template "${template.name}" is currently "${template.approvalStatus.replace("_", " ")}". Only DLT/Meta Approved templates can be dispatched.`,
    }
  }

  // 2. Sandbox Simulator
  if (config.provider === "sandbox_simulator") {
    await new Promise((r) => setTimeout(r, 200))
    const results: RecipientDeliveryResult[] = recipients.map((rec, idx) => ({
      name: rec.name,
      phone: rec.phone,
      status: "sent",
      providerMsgId: `SIM-${channel.toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${idx + 1}`,
    }))
    return {
      success: true,
      deliveredCount: results.length,
      failedCount: 0,
      providerSummary: `Sandbox Simulator accepted ${results.length} ${channel.toUpperCase()} messages using approved template "${template.name}".`,
      results,
    }
  }

  // 3. MSG91 (India DLT SMS Flow API v5)
  if (config.provider === "msg91") {
    const authKey = process.env.MSG91_AUTH_KEY
    if (!authKey) {
      return {
        success: false,
        deliveredCount: 0,
        failedCount: recipients.length,
        providerSummary: "Missing MSG91_AUTH_KEY",
        results: [],
        error: "Missing MSG91_AUTH_KEY in .env.local.",
      }
    }
    if (!template.dltTemplateId) {
      return {
        success: false,
        deliveredCount: 0,
        failedCount: recipients.length,
        providerSummary: "Missing DLT Template ID",
        results: [],
        error: `Template "${template.name}" is missing its Indian DLT Template ID (required by TRAI/MSG91).`,
      }
    }

    try {
      const res = await fetch("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          authkey: authKey,
        },
        body: JSON.stringify({
          template_id: template.dltTemplateId,
          short_url: "0",
          recipients: recipients.map((r) => ({
            mobiles: r.phone.replace(/\D/g, ""),
            customer_name: r.name,
            business_name: r.businessName,
            loyalty_points: String(r.loyaltyPoints),
          })),
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.type === "error") {
        return {
          success: false,
          deliveredCount: 0,
          failedCount: recipients.length,
          providerSummary: `MSG91 HTTP ${res.status}`,
          results: [],
          error: data.message ?? `MSG91 API error (HTTP ${res.status})`,
        }
      }

      const reqId = data.message ?? `MSG91-${Date.now()}`
      const results: RecipientDeliveryResult[] = recipients.map((r) => ({
        name: r.name,
        phone: r.phone,
        status: "sent",
        providerMsgId: String(reqId),
      }))
      return {
        success: true,
        deliveredCount: results.length,
        failedCount: 0,
        providerSummary: `MSG91 Flow accepted batch (Request ID: ${reqId})`,
        results,
      }
    } catch (err) {
      return {
        success: false,
        deliveredCount: 0,
        failedCount: recipients.length,
        providerSummary: "MSG91 Network Error",
        results: [],
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  // 4. Meta WhatsApp Cloud API v20.0 (Official Approved Templates)
  if (config.provider === "meta_whatsapp") {
    const token = process.env.WHATSAPP_ACCESS_TOKEN
    const phoneId = config.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID
    if (!token || !phoneId) {
      return {
        success: false,
        deliveredCount: 0,
        failedCount: recipients.length,
        providerSummary: "Missing Meta WhatsApp credentials",
        results: [],
        error: "Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env.local.",
      }
    }
    if (!template.metaTemplateName) {
      return {
        success: false,
        deliveredCount: 0,
        failedCount: recipients.length,
        providerSummary: "Missing Meta Template Name",
        results: [],
        error: `Template "${template.name}" requires an approved Meta WhatsApp template name (e.g. vip_weekend_offer).`,
      }
    }

    const results: RecipientDeliveryResult[] = []
    for (const rec of recipients) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v20.0/${phoneId}/messages`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: rec.phone.replace(/\D/g, ""),
              type: "template",
              template: {
                name: template.metaTemplateName,
                language: { code: template.languageCode || "en" },
                components: [
                  {
                    type: "body",
                    parameters: [
                      { type: "text", text: rec.name },
                      { type: "text", text: rec.businessName },
                      { type: "text", text: String(rec.loyaltyPoints) },
                    ],
                  },
                ],
              },
            }),
          }
        )
        const data = await res.json().catch(() => ({}))
        if (res.ok && data?.messages?.[0]?.id) {
          results.push({
            name: rec.name,
            phone: rec.phone,
            status: "sent",
            providerMsgId: data.messages[0].id,
          })
        } else {
          results.push({
            name: rec.name,
            phone: rec.phone,
            status: "failed",
            error: data?.error?.message ?? `HTTP ${res.status}`,
          })
        }
      } catch (err) {
        results.push({
          name: rec.name,
          phone: rec.phone,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    const deliveredCount = results.filter((r) => r.status === "sent").length
    const failedCount = results.length - deliveredCount
    return {
      success: deliveredCount > 0,
      deliveredCount,
      failedCount,
      providerSummary: `Meta WhatsApp Cloud API: ${deliveredCount} sent, ${failedCount} failed`,
      results,
      error: deliveredCount === 0 ? results[0]?.error : undefined,
    }
  }

  // 5. Twilio REST API (SMS & WhatsApp)
  if (config.provider === "twilio") {
    const sid = process.env.TWILIO_ACCOUNT_SID
    const token = process.env.TWILIO_AUTH_TOKEN
    const fromNum = process.env.TWILIO_FROM_NUMBER
    if (!sid || !token || !fromNum) {
      return {
        success: false,
        deliveredCount: 0,
        failedCount: recipients.length,
        providerSummary: "Missing Twilio credentials",
        results: [],
        error: "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in .env.local.",
      }
    }

    const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`
    const results: RecipientDeliveryResult[] = []

    for (const rec of recipients) {
      try {
        const cleanTo = `+${rec.phone.replace(/\D/g, "")}`
        const formBody = new URLSearchParams({
          From: channel === "whatsapp" ? `whatsapp:${fromNum}` : fromNum,
          To: channel === "whatsapp" ? `whatsapp:${cleanTo}` : cleanTo,
          Body: rec.renderedMessage,
        })
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: authHeader,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: formBody.toString(),
          }
        )
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.sid) {
          results.push({ name: rec.name, phone: rec.phone, status: "sent", providerMsgId: data.sid })
        } else {
          results.push({
            name: rec.name,
            phone: rec.phone,
            status: "failed",
            error: data.message ?? `HTTP ${res.status}`,
          })
        }
      } catch (err) {
        results.push({
          name: rec.name,
          phone: rec.phone,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    const deliveredCount = results.filter((r) => r.status === "sent").length
    const failedCount = results.length - deliveredCount
    return {
      success: deliveredCount > 0,
      deliveredCount,
      failedCount,
      providerSummary: `Twilio API: ${deliveredCount} sent, ${failedCount} failed`,
      results,
      error: deliveredCount === 0 ? results[0]?.error : undefined,
    }
  }

  // 6. Custom Webhook Provider
  const trimmedUrl = (config.webhookUrl ?? "").trim()
  if (!trimmedUrl.startsWith("https://")) {
    return {
      success: false,
      deliveredCount: 0,
      failedCount: recipients.length,
      providerSummary: "Invalid Webhook URL",
      results: [],
      error: "Custom Webhook requires a valid https:// URL.",
    }
  }

  try {
    const res = await fetch(trimmedUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.webhookAuthHeader ? { Authorization: config.webhookAuthHeader } : {}),
      },
      body: JSON.stringify({
        campaignName: params.campaignName,
        channel,
        audience: params.audienceFilter,
        template: {
          name: template.name,
          dltTemplateId: template.dltTemplateId,
          metaTemplateName: template.metaTemplateName,
        },
        recipients,
        sentAt: new Date().toISOString(),
      }),
    })
    const results: RecipientDeliveryResult[] = recipients.map((r, i) => ({
      name: r.name,
      phone: r.phone,
      status: res.ok ? "sent" : "failed",
      providerMsgId: res.ok ? `WHK-${Date.now()}-${i + 1}` : undefined,
      error: res.ok ? undefined : `Webhook HTTP ${res.status}`,
    }))
    return {
      success: res.ok,
      deliveredCount: res.ok ? recipients.length : 0,
      failedCount: res.ok ? 0 : recipients.length,
      providerSummary: `Custom Webhook HTTP ${res.status}`,
      results,
      error: res.ok ? undefined : `Webhook returned HTTP ${res.status}`,
    }
  } catch (err) {
    return {
      success: false,
      deliveredCount: 0,
      failedCount: recipients.length,
      providerSummary: "Webhook Network Error",
      results: [],
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
