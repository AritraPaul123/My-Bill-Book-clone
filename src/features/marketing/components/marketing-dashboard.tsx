"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  MessageCircle,
  Send,
  Users,
  Webhook,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Settings2,
  Plus,
  Copy,
  FileCheck2,
  XCircle,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import {
  getMarketingEnvStatusAction,
  sendMarketingCampaignAction,
} from "../actions"
import type {
  MarketingTemplateRecord,
  MessagingProvider,
  ProviderRuntimeConfig,
  RecipientDeliveryResult,
  TemplateApprovalStatus,
} from "../lib/messaging-client"
import type {
  AudienceSegment,
  CampaignChannel,
  CampaignLog,
  MarketingCustomer,
} from "../types"

const DEMO_AUDIENCE: MarketingCustomer[] = [
  { id: "c1", name: "Rajan Electronics", phone: "919820112233", tier: "VIP", lastOrderDate: "2024-11-20", daysSinceLastOrder: 2, loyaltyPoints: 480, lifetimeSpend: 1485000 },
  { id: "c2", name: "MK Traders", phone: "919820445566", tier: "VIP", lastOrderDate: "2024-11-10", daysSinceLastOrder: 12, loyaltyPoints: 310, lifetimeSpend: 590000 },
  { id: "c3", name: "Priya Fashion House", phone: "919819223344", tier: "Regular", lastOrderDate: "2024-11-05", daysSinceLastOrder: 17, loyaltyPoints: 120, lifetimeSpend: 684000 },
  { id: "c4", name: "Aarav Tech Hub", phone: "919833445566", tier: "Investor", lastOrderDate: "2024-09-02", daysSinceLastOrder: 81, loyaltyPoints: 850, lifetimeSpend: 1120000 },
  { id: "c5", name: "Kiran Mobile Point", phone: "919821778899", tier: "Regular", lastOrderDate: "2024-08-18", daysSinceLastOrder: 96, loyaltyPoints: 90, lifetimeSpend: 215000 },
  { id: "c6", name: "Nikhil Enterprises", phone: "919867112200", tier: "One-time", lastOrderDate: "2024-07-10", daysSinceLastOrder: 135, loyaltyPoints: 40, lifetimeSpend: 68000 },
]

const INITIAL_TEMPLATES: MarketingTemplateRecord[] = [
  {
    id: "tpl-1",
    name: "VIP Weekend Exclusive",
    channel: "whatsapp",
    category: "MARKETING",
    languageCode: "en",
    metaTemplateName: "vip_weekend_offer",
    dltTemplateId: "1207169845123456789",
    body: "Hi {{customer_name}}, as a valued VIP member at {{business_name}}, enjoy an extra 10% OFF this weekend + redeem your {{loyalty_points}} loyalty points!",
    approvalStatus: "approved",
  },
  {
    id: "tpl-2",
    name: "Inactive 60d Win-Back",
    channel: "sms",
    category: "MARKETING",
    languageCode: "en",
    dltTemplateId: "1207169845987654321",
    metaTemplateName: "winback_60d_offer",
    body: "We miss you, {{customer_name}}! Visit {{business_name}} this week and get flat ₹500 OFF on orders above ₹5,000. Your {{loyalty_points}} pts are waiting!",
    approvalStatus: "approved",
  },
  {
    id: "tpl-3",
    name: "New Year Mega Clearance (Unapproved Draft)",
    channel: "whatsapp",
    category: "MARKETING",
    languageCode: "en",
    metaTemplateName: "new_year_clearance_v1",
    body: "Namaste {{customer_name}}! Mega Clearance is LIVE at {{business_name}}. Up to 25% OFF. Redeem {{loyalty_points}} pts today!",
    approvalStatus: "pending_approval",
  },
]

const INITIAL_LOGS: CampaignLog[] = [
  {
    id: "cmp-1",
    name: "Diwali VIP Early Access",
    channel: "whatsapp",
    provider: "meta_whatsapp",
    templateName: "VIP Weekend Exclusive",
    audienceFilter: "VIP",
    recipientCount: 2,
    failedCount: 0,
    templateBody: INITIAL_TEMPLATES[0].body,
    status: "sent",
    sentAt: "2024-10-28T10:15:00Z",
  },
]

function ApprovalBadge({ status }: { status: TemplateApprovalStatus }) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-700">
        <CheckCircle2 className="h-3 w-3" /> Approved
      </span>
    )
  }
  if (status === "pending_approval") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 text-amber-700">
        <Clock className="h-3 w-3" /> Pending DLT/Meta Approval
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted text-muted-foreground">
      Draft
    </span>
  )
}

export function MarketingDashboard() {
  const { activeBusiness } = useLayoutStore()

  // Provider Config State (collapsed by default — One-Click WhatsApp wa.me is free & active!)
  const [showProviderPanel, setShowProviderPanel] = React.useState(false)
  const [providerConfig, setProviderConfig] = React.useState<ProviderRuntimeConfig>({
    provider: "sandbox_simulator",
    smsSenderId: "MYBILL",
    dltEntityId: "1201159876543210000",
    whatsappPhoneNumberId: "",
    webhookUrl: "",
    webhookAuthHeader: "",
  })
  const [envStatus, setEnvStatus] = React.useState<Record<string, boolean> | null>(null)
  const [waSentIds, setWaSentIds] = React.useState<Record<string, boolean>>({})

  // Templates & Approval Registry
  const [templates, setTemplates] = React.useState<MarketingTemplateRecord[]>(INITIAL_TEMPLATES)
  const [selectedTemplateId, setSelectedTemplateId] = React.useState<string>(INITIAL_TEMPLATES[0].id)
  const [showNewTemplateModal, setShowNewTemplateModal] = React.useState(false)

  // Campaign Composer
  const [campaignName, setCampaignName] = React.useState("November Win-Back Promo")
  const [channel, setChannel] = React.useState<CampaignChannel>("whatsapp")
  const [segment, setSegment] = React.useState<AudienceSegment>("inactive_60d")
  const [testRecipientPhone, setTestRecipientPhone] = React.useState("")
  const [sending, setSending] = React.useState(false)
  const [resultBanner, setResultBanner] = React.useState<{ type: "ok" | "err"; msg: string } | null>(null)
  const [logs, setLogs] = React.useState<CampaignLog[]>(INITIAL_LOGS)
  const [deliveryReceipts, setDeliveryReceipts] = React.useState<
    Array<RecipientDeliveryResult & { id: string; provider: string; channel: string; sentAt: string }>
  >([])

  React.useEffect(() => {
    getMarketingEnvStatusAction().then(setEnvStatus)
  }, [])

  const selectedTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0]

  const filteredAudience = React.useMemo(() => {
    return DEMO_AUDIENCE.filter((c) => {
      if (segment === "all") return true
      if (segment === "inactive_60d") return c.daysSinceLastOrder > 60
      return c.tier === segment
    })
  }, [segment])

  const renderForCustomer = (tpl: string, c: MarketingCustomer) =>
    tpl
      .replaceAll("{{customer_name}}", c.name)
      .replaceAll("{{business_name}}", activeBusiness.name)
      .replaceAll("{{loyalty_points}}", String(c.loyaltyPoints))

  const handleToggleTemplateApproval = (tplId: string) => {
    setTemplates((prev) =>
      prev.map((t) =>
        t.id === tplId
          ? {
              ...t,
              approvalStatus:
                t.approvalStatus === "approved" ? "pending_approval" : "approved",
            }
          : t
      )
    )
  }

  const openWhatsAppDirect = (recipient: {
    id: string
    name: string
    phone: string
    loyaltyPoints: number
  }) => {
    const cleanPhone = recipient.phone.replace(/\D/g, "")
    const text = selectedTemplate.body
      .replaceAll("{{customer_name}}", recipient.name)
      .replaceAll("{{business_name}}", activeBusiness.name)
      .replaceAll("{{loyalty_points}}", String(recipient.loyaltyPoints))
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
    window.open(url, "_blank", "noopener,noreferrer")

    setWaSentIds((prev) => ({ ...prev, [recipient.id]: true }))
    setDeliveryReceipts((prev) => [
      {
        id: `wa-${Date.now()}`,
        name: recipient.name,
        phone: cleanPhone,
        status: "sent",
        providerMsgId: "WA-DIRECT-FREE",
        provider: "wa.me (Free)",
        channel: "whatsapp",
        sentAt: new Date().toISOString(),
      },
      ...prev,
    ])
    setResultBanner({
      type: "ok",
      msg: `Opened WhatsApp for ${recipient.name} (+${cleanPhone}) with pre-filled personalized message — 100% free, no API key needed!`,
    })
  }

  const handleSendNextWhatsApp = () => {
    const cleanTest = testRecipientPhone.replace(/\D/g, "")
    if (cleanTest) {
      openWhatsAppDirect({
        id: `test-${cleanTest}`,
        name: "Customer",
        phone: cleanTest,
        loyaltyPoints: 500,
      })
      return
    }
    const nextUnsent = filteredAudience.find((c) => !waSentIds[c.id]) ?? filteredAudience[0]
    if (nextUnsent) openWhatsAppDirect(nextUnsent)
  }

  const handleSendCampaign = async () => {
    setSending(true)
    setResultBanner(null)
    const cleanTestPhone = testRecipientPhone.replace(/\D/g, "")
    const recipients = cleanTestPhone
      ? [
          {
            name: "Verified Test Recipient",
            phone: cleanTestPhone,
            loyaltyPoints: 500,
            businessName: activeBusiness.name,
            renderedMessage: selectedTemplate.body
              .replaceAll("{{customer_name}}", "Aritra")
              .replaceAll("{{business_name}}", activeBusiness.name)
              .replaceAll("{{loyalty_points}}", "500"),
          },
        ]
      : filteredAudience.map((c) => ({
          name: c.name,
          phone: c.phone,
          loyaltyPoints: c.loyaltyPoints,
          businessName: activeBusiness.name,
          renderedMessage: renderForCustomer(selectedTemplate.body, c),
        }))

    const res = await sendMarketingCampaignAction({
      orgId: activeBusiness.id,
      name: campaignName,
      channel,
      audienceFilter: segment,
      template: selectedTemplate,
      config: providerConfig,
      recipients,
    })

    if (res.results.length > 0) {
      const now = new Date().toISOString()
      setDeliveryReceipts((prev) => [
        ...res.results.map((r, i) => ({
          ...r,
          id: `dlv-${Date.now()}-${i}`,
          provider: providerConfig.provider,
          channel,
          sentAt: now,
        })),
        ...prev,
      ])
    }

    if (res.success) {
      setLogs((prev) => [
        {
          id: `cmp-${Date.now()}`,
          name: campaignName,
          channel,
          provider: providerConfig.provider,
          templateName: selectedTemplate.name,
          audienceFilter: segment,
          recipientCount: res.deliveredCount,
          failedCount: res.failedCount,
          templateBody: selectedTemplate.body,
          status: "sent",
          sentAt: new Date().toISOString(),
        },
        ...prev,
      ])
      setResultBanner({
        type: "ok",
        msg: `${res.providerSummary} (${res.deliveredCount} sent, ${res.failedCount} failed).`,
      })
    } else {
      setResultBanner({ type: "err", msg: res.error ?? res.providerSummary })
    }
    setSending(false)
  }

  const logColumns: ColumnDef<CampaignLog>[] = [
    {
      accessorKey: "sentAt",
      header: "Sent At",
      cell: ({ row }) => (
        <span className="text-xs whitespace-nowrap">
          {new Date(row.original.sentAt).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      accessorKey: "name",
      header: "Campaign",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-sm">{row.original.name}</div>
          <div className="text-[11px] text-muted-foreground">Template: {row.original.templateName}</div>
        </div>
      ),
    },
    {
      accessorKey: "provider",
      header: "Provider",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Badge variant="outline" className="uppercase text-[10px]">{row.original.channel}</Badge>
          <span className="text-xs font-mono text-muted-foreground">{row.original.provider}</span>
        </div>
      ),
    },
    {
      accessorKey: "audienceFilter",
      header: "Segment",
      cell: ({ row }) => <Badge variant="secondary" className="text-xs">{row.original.audienceFilter}</Badge>,
    },
    {
      accessorKey: "recipientCount",
      header: "Sent / Failed",
      cell: ({ row }) => (
        <span className="text-xs font-semibold tabular-nums">
          <span className="text-emerald-600">{row.original.recipientCount}</span>
          {" / "}
          <span className={row.original.failedCount > 0 ? "text-destructive" : "text-muted-foreground"}>
            {row.original.failedCount}
          </span>
        </span>
      ),
    },
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <MessageCircle className="h-6 w-6 text-primary" />
            SMS &amp; WhatsApp Campaigns
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            MSG91 DLT SMS · Meta WhatsApp Cloud API · Twilio · Template Approval Guard · Delivery Webhooks
          </p>
        </div>
        <div className="flex gap-2 self-start">
          <Button variant="outline" size="sm" onClick={() => setShowNewTemplateModal(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Register Template
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowProviderPanel(!showProviderPanel)} className="gap-1.5">
            <Settings2 className="h-4 w-4" /> {showProviderPanel ? "Hide" : "Provider"} Keys
          </Button>
        </div>
      </div>

      {/* ===================== PROVIDER API KEYS & WEBHOOK PANEL ===================== */}
      {showProviderPanel && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div className="text-sm font-semibold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              SMS / WhatsApp Provider Configuration
            </div>
            <Badge variant="outline" className="font-mono text-xs">{providerConfig.provider}</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Messaging Provider</label>
              <select
                value={providerConfig.provider}
                onChange={(e) =>
                  setProviderConfig((prev) => ({
                    ...prev,
                    provider: e.target.value as MessagingProvider,
                  }))
                }
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="sandbox_simulator">Sandbox Simulator (Local Approval Check)</option>
                <option value="msg91">MSG91 (India DLT SMS Flow v5)</option>
                <option value="meta_whatsapp">Meta WhatsApp Cloud API v20.0</option>
                <option value="twilio">Twilio REST API (SMS &amp; WhatsApp)</option>
                <option value="custom_webhook">Custom Webhook Provider</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Indian DLT Sender ID (6 chars)</label>
              <Input
                value={providerConfig.smsSenderId ?? ""}
                onChange={(e) =>
                  setProviderConfig((prev) => ({ ...prev, smsSenderId: e.target.value.toUpperCase() }))
                }
                maxLength={6}
                placeholder="MYBILL"
                className="h-9 text-xs font-mono uppercase"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">DLT Entity ID / WhatsApp Phone ID</label>
              <Input
                value={
                  providerConfig.provider === "meta_whatsapp"
                    ? providerConfig.whatsappPhoneNumberId ?? ""
                    : providerConfig.dltEntityId ?? ""
                }
                onChange={(e) =>
                  setProviderConfig((prev) =>
                    prev.provider === "meta_whatsapp"
                      ? { ...prev, whatsappPhoneNumberId: e.target.value }
                      : { ...prev, dltEntityId: e.target.value }
                  )
                }
                placeholder={
                  providerConfig.provider === "meta_whatsapp"
                    ? "Meta Phone Number ID (e.g. 1092837465)"
                    : "19-digit TRAI DLT Entity ID"
                }
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          {providerConfig.provider === "custom_webhook" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                value={providerConfig.webhookUrl ?? ""}
                onChange={(e) => setProviderConfig((p) => ({ ...p, webhookUrl: e.target.value }))}
                placeholder="https://api.your-provider.com/v1/send"
                className="h-9 text-xs font-mono"
              />
              <Input
                type="password"
                value={providerConfig.webhookAuthHeader ?? ""}
                onChange={(e) => setProviderConfig((p) => ({ ...p, webhookAuthHeader: e.target.value }))}
                placeholder="Authorization header (Bearer ...)"
                className="h-9 text-xs"
              />
            </div>
          )}

          {/* Server .env.local Secret Readiness & Delivery Receipt Webhook */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="font-semibold">Server-Side API Keys (.env.local)</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "hasMsg91Key", label: "MSG91_AUTH_KEY" },
                  { key: "hasWhatsappToken", label: "WHATSAPP_ACCESS_TOKEN" },
                  { key: "hasWhatsappPhoneId", label: "WHATSAPP_PHONE_NUMBER_ID" },
                  { key: "hasTwilioSid", label: "TWILIO_ACCOUNT_SID" },
                  { key: "hasTwilioToken", label: "TWILIO_AUTH_TOKEN" },
                  { key: "hasWebhookVerifyToken", label: "MARKETING_WEBHOOK_VERIFY_TOKEN" },
                ].map((s) => {
                  const ok = Boolean(envStatus?.[s.key])
                  return (
                    <Badge
                      key={s.key}
                      variant="outline"
                      className={`font-mono text-[10px] ${
                        ok ? "text-emerald-700 border-emerald-300 bg-emerald-50" : "text-muted-foreground"
                      }`}
                    >
                      {ok ? "✓" : "○"} {s.label}
                    </Badge>
                  )
                })}
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Webhook className="h-3.5 w-3.5 text-primary" />
                Delivery Status Webhook (Meta / MSG91 / Twilio)
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 bg-background border rounded px-2 py-1 text-[11px] truncate">
                  GET &amp; POST /api/webhooks/marketing
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() => {
                    const url = `${window.location.origin}/api/webhooks/marketing`
                    navigator.clipboard?.writeText(url)
                    setResultBanner({ type: "ok", msg: `Copied delivery webhook URL: ${url}` })
                  }}
                >
                  <Copy className="h-3 w-3" /> Copy
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {resultBanner && (
        <div
          className={`rounded-lg border p-3.5 text-sm flex items-center gap-2 ${
            resultBanner.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          {resultBanner.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
          )}
          {resultBanner.msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT: Campaign Composer + Approved Template Selector */}
        <div className="lg:col-span-7 rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Campaign Name</label>
              <Input value={campaignName} onChange={(e) => setCampaignName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Channel</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-muted">
                <button
                  type="button"
                  onClick={() => setChannel("whatsapp")}
                  className={`py-1.5 rounded-md text-xs font-medium ${
                    channel === "whatsapp" ? "bg-emerald-600 text-white shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setChannel("sms")}
                  className={`py-1.5 rounded-md text-xs font-medium ${
                    channel === "sms" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  Bulk SMS (DLT)
                </button>
              </div>
            </div>
          </div>

          {/* Audience Segment Pills */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-primary" /> Target Audience Filter
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { v: "all", l: "All Customers" },
                  { v: "VIP", l: "VIP Tier" },
                  { v: "Regular", l: "Regular Tier" },
                  { v: "Investor", l: "Investor Tier" },
                  { v: "inactive_60d", l: "Inactive > 60 Days" },
                ] as { v: AudienceSegment; l: string }[]
              ).map((seg) => (
                <button
                  key={seg.v}
                  type="button"
                  onClick={() => setSegment(seg.v)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    segment === seg.v
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {seg.l}
                </button>
              ))}
            </div>
          </div>

          {/* DLT / Meta Approved Template Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium flex items-center gap-1.5">
                <FileCheck2 className="h-3.5 w-3.5 text-primary" /> Registered Templates (DLT / Meta)
              </label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[11px]"
                onClick={() => handleToggleTemplateApproval(selectedTemplate.id)}
              >
                Toggle Approval ({selectedTemplate.approvalStatus === "approved" ? "Mark Pending" : "Mark Approved"})
              </Button>
            </div>

            <div className="space-y-1.5">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTemplateId(t.id)}
                  className={`w-full text-left rounded-lg border p-2.5 text-xs transition-all ${
                    selectedTemplateId === t.id
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{t.name}</span>
                    <ApprovalBadge status={t.approvalStatus} />
                  </div>
                  <div className="text-[11px] text-muted-foreground font-mono mt-0.5 flex flex-wrap gap-3">
                    {t.dltTemplateId && <span>DLT ID: {t.dltTemplateId}</span>}
                    {t.metaTemplateName && <span>Meta: {t.metaTemplateName}</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Template Body Preview */}
          <div className="rounded-lg border bg-muted/20 p-3 text-xs space-y-1">
            <div className="font-semibold text-muted-foreground">Template Body:</div>
            <p className="leading-relaxed">{selectedTemplate.body}</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-xs text-muted-foreground">
              Matched: <strong>{testRecipientPhone.trim() ? 1 : filteredAudience.length} customer(s)</strong>
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={handleSendNextWhatsApp}
                disabled={!testRecipientPhone.trim() && filteredAudience.length === 0}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <MessageCircle className="h-4 w-4" />
                One-Click WhatsApp (Free)
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSendCampaign}
                disabled={sending || (!testRecipientPhone.trim() && filteredAudience.length === 0)}
                className="gap-1.5 text-xs"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? "Dispatching…" : "API Dispatch"}
              </Button>
            </div>
          </div>
        </div>

        {/* RIGHT: Matched Recipients & Live Rendered Preview */}
        <div className="lg:col-span-5 rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Matched Recipients ({testRecipientPhone.trim() ? 1 : filteredAudience.length})</h2>
            <Badge variant="outline" className="text-xs">{testRecipientPhone.trim() ? "Test Override" : segment}</Badge>
          </div>

          {/* Verified Test Number Override (for Twilio Trial / Live Testing) */}
          <div className="rounded-lg border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 p-3 space-y-1.5">
            <label className="text-[11px] font-semibold text-blue-800 dark:text-blue-300 block">
              Send Live Test to Single Verified Number (Twilio Trial / Sandbox)
            </label>
            <Input
              value={testRecipientPhone}
              onChange={(e) => setTestRecipientPhone(e.target.value)}
              placeholder="e.g. +918100533049 (leave blank to send to segment)"
              className="h-8 text-xs font-mono bg-background"
            />
          </div>

          {filteredAudience[0] && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 space-y-1">
              <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                Rendered Message Preview ({filteredAudience[0].name}):
              </div>
              <p className="text-xs leading-relaxed">
                {renderForCustomer(selectedTemplate.body, filteredAudience[0])}
              </p>
            </div>
          )}

          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {filteredAudience.map((c) => {
              const isSent = Boolean(waSentIds[c.id])
              return (
                <div key={c.id} className="rounded-lg border p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold flex items-center gap-1.5">
                      {c.name}
                      <Badge variant="secondary" className="text-[10px]">{c.tier}</Badge>
                    </div>
                    <div className="text-muted-foreground font-mono">
                      +{c.phone} • {c.daysSinceLastOrder}d ago • {formatINR(c.lifetimeSpend, { showDecimals: false })}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={isSent ? "outline" : "default"}
                    onClick={() => openWhatsAppDirect(c)}
                    className={
                      isSent
                        ? "h-7 text-[11px] gap-1 text-emerald-700 border-emerald-300"
                        : "h-7 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                    }
                  >
                    {isSent ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Sent
                      </>
                    ) : (
                      <>
                        <MessageCircle className="h-3 w-3" /> WhatsApp
                      </>
                    )}
                  </Button>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Per-Recipient Delivery Receipts */}
      {deliveryReceipts.length > 0 && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold">Per-Recipient Delivery Receipts ({deliveryReceipts.length})</h2>
          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="p-2 text-left">Recipient</th>
                  <th className="p-2 text-left">Phone</th>
                  <th className="p-2 text-left">Provider Msg ID</th>
                  <th className="p-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {deliveryReceipts.map((d) => (
                  <tr key={d.id}>
                    <td className="p-2 font-medium">{d.name}</td>
                    <td className="p-2 font-mono">+{d.phone}</td>
                    <td className="p-2 font-mono text-muted-foreground">{d.providerMsgId ?? "—"}</td>
                    <td className="p-2">
                      {d.status === "sent" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Sent
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-destructive font-medium">
                          <XCircle className="h-3.5 w-3.5" /> {d.error ?? "Failed"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Campaign History */}
      <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
        <h2 className="text-base font-semibold">Campaign Dispatch History</h2>
        <DataTable columns={logColumns} data={logs} searchPlaceholder="Search campaign, template, provider…" />
      </div>

      {/* ===================== REGISTER TEMPLATE MODAL ===================== */}
      {showNewTemplateModal && (
        <RegisterTemplateModal
          onClose={() => setShowNewTemplateModal(false)}
          onAdd={(tpl) => {
            setTemplates((prev) => [tpl, ...prev])
            setSelectedTemplateId(tpl.id)
            setShowNewTemplateModal(false)
          }}
        />
      )}
    </div>
  )
}

function RegisterTemplateModal({
  onClose,
  onAdd,
}: {
  onClose: () => void
  onAdd: (tpl: MarketingTemplateRecord) => void
}) {
  const [name, setName] = React.useState("")
  const [channel, setChannel] = React.useState<"sms" | "whatsapp">("whatsapp")
  const [dltId, setDltId] = React.useState("")
  const [metaName, setMetaName] = React.useState("")
  const [body, setBody] = React.useState(
    "Hi {{customer_name}}, special offer from {{business_name}}! Redeem {{loyalty_points}} pts."
  )
  const [status, setStatus] = React.useState<TemplateApprovalStatus>("pending_approval")

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-base font-semibold">Register DLT / Meta Template</h2>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">Template Label *</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali Cashback" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Channel</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as "sms" | "whatsapp")}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="whatsapp">WhatsApp (Meta)</option>
                <option value="sms">SMS (India DLT)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Approval Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TemplateApprovalStatus)}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">DLT Template ID (SMS)</label>
              <Input value={dltId} onChange={(e) => setDltId(e.target.value)} placeholder="1207169845..." className="font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Meta Template Name</label>
              <Input value={metaName} onChange={(e) => setMetaName(e.target.value)} placeholder="diwali_offer_v1" className="font-mono text-xs" />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Template Body *</label>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!name.trim() || !body.trim()}
            onClick={() =>
              onAdd({
                id: `tpl-${Date.now()}`,
                name: name.trim(),
                channel,
                category: "MARKETING",
                languageCode: "en",
                dltTemplateId: dltId.trim() || undefined,
                metaTemplateName: metaName.trim() || undefined,
                body: body.trim(),
                approvalStatus: status,
              })
            }
          >
            Save Template
          </Button>
        </div>
      </div>
    </div>
  )
}
