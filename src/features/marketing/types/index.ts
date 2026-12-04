export type CampaignChannel = "sms" | "whatsapp"

export type AudienceSegment =
  | "all"
  | "VIP"
  | "Regular"
  | "Investor"
  | "One-time"
  | "inactive_60d"

export interface MarketingCustomer {
  id: string
  name: string
  phone: string
  tier: "VIP" | "Regular" | "Investor" | "One-time"
  lastOrderDate: string
  daysSinceLastOrder: number
  loyaltyPoints: number
  lifetimeSpend: number
}

export interface CampaignLog {
  id: string
  name: string
  channel: CampaignChannel
  provider: string
  templateName: string
  audienceFilter: string
  recipientCount: number
  failedCount: number
  templateBody: string
  status: "sent" | "failed"
  sentAt: string
}
