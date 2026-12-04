"use client"

import * as React from "react"
import {
  Headphones,
  Send,
  Plus,
  MessageCircle,
  CheckCircle2,
  Clock,
  ArrowLeft,
  RefreshCw,
} from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { useLayoutStore } from "@/components/layout/layout-store"
import { createClient } from "@/lib/supabase/client"
import type { SupportTicketRecord } from "@/app/api/support/route"

const QUICK_TOPICS = [
  "E-Invoicing IRN help",
  "POS 80mm thermal print setup",
  "Geofence GPS attendance issue",
  "Install mobile PWA app",
]

export function SupportChatSheet() {
  const { isChatSupportOpen, setChatSupportOpen, activeBusiness, activeRole } =
    useLayoutStore()

  const [view, setView] = React.useState<"chat" | "tickets" | "new_ticket">("chat")
  const [tickets, setTickets] = React.useState<SupportTicketRecord[]>([])
  const [activeTicketId, setActiveTicketId] = React.useState<string>("")
  const [loading, setLoading] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [draft, setDraft] = React.useState("")
  const [webhookConfigured, setWebhookConfigured] = React.useState(false)

  // New Ticket Form
  const [newCategory, setNewCategory] = React.useState("GST / E-Invoicing")
  const [newPriority, setNewPriority] = React.useState<"low" | "normal" | "high" | "urgent">("normal")
  const [newSubject, setNewSubject] = React.useState("")
  const [newMessage, setNewMessage] = React.useState("")

  const scrollRef = React.useRef<HTMLDivElement>(null)

  const fetchTickets = React.useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/support?orgId=${encodeURIComponent(activeBusiness.id)}`)
      const data = await res.json()
      if (data.ok && Array.isArray(data.tickets)) {
        setTickets(data.tickets)
        setWebhookConfigured(Boolean(data.webhookConfigured))
        setActiveTicketId((prev) => prev || data.tickets[0]?.id || "")
      }
    } catch {
      // ignore network error
    } finally {
      setLoading(false)
    }
  }, [activeBusiness.id])

  React.useEffect(() => {
    if (isChatSupportOpen) {
      fetchTickets()
    }
  }, [isChatSupportOpen, fetchTickets])

  const activeTicket =
    tickets.find((t) => t.id === activeTicketId) ?? tickets[0] ?? null

  // Scroll to bottom when new messages arrive
  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [activeTicket?.messages.length, view])

  // Subscribe to Supabase Realtime for live agent replies when using real UUID tickets
  React.useEffect(() => {
    if (!isChatSupportOpen || !activeTicket?.id) return
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        activeTicket.id
      )
    if (!isUuid) return

    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null
    try {
      const supabase = createClient()
      channel = supabase
        .channel(`support-ticket-${activeTicket.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "support_messages",
            filter: `ticket_id=eq.${activeTicket.id}`,
          },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (payload: any) => {
            const m = payload.new
            if (!m) return
            setTickets((prev) =>
              prev.map((t) =>
                t.id === activeTicket.id && !t.messages.some((x) => x.id === m.id)
                  ? {
                      ...t,
                      messages: [
                        ...t.messages,
                        {
                          id: m.id,
                          ticketId: m.ticket_id,
                          senderType: m.sender_type,
                          senderName: m.sender_name,
                          body: m.body,
                          createdAt: m.created_at,
                        },
                      ],
                    }
                  : t
              )
            )
          }
        )
        .subscribe()
    } catch {
      // Realtime optional if Supabase env isn't active
    }

    return () => {
      if (channel) {
        try {
          createClient().removeChannel(channel)
        } catch {
          // ignore
        }
      }
    }
  }, [isChatSupportOpen, activeTicket?.id])

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? draft).trim()
    if (!text || !activeTicket || sending) return
    setSending(true)
    if (!textOverride) setDraft("")

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "send_message",
          orgId: activeBusiness.id,
          userName: `${activeBusiness.name} (${activeRole})`,
          userRole: activeRole,
          ticketId: activeTicket.id,
          ticketNo: activeTicket.ticketNo,
          message: text,
        }),
      })
      const data = await res.json()
      if (data.ok && Array.isArray(data.messages)) {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === activeTicket.id
              ? { ...t, messages: [...t.messages, ...data.messages] }
              : t
          )
        )
      }
    } finally {
      setSending(false)
    }
  }

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newSubject.trim() || !newMessage.trim()) return
    setSending(true)
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "create_ticket",
          orgId: activeBusiness.id,
          userName: `${activeBusiness.name} (${activeRole})`,
          userRole: activeRole,
          category: newCategory,
          priority: newPriority,
          subject: newSubject,
          message: newMessage,
        }),
      })
      const data = await res.json()
      if (data.ok && data.ticket) {
        setTickets((prev) => [data.ticket, ...prev])
        setActiveTicketId(data.ticket.id)
        setNewSubject("")
        setNewMessage("")
        setView("chat")
      }
    } finally {
      setSending(false)
    }
  }

  const openWhatsAppEscalation = () => {
    const msg = encodeURIComponent(
      `Hi myBillBook Support! Business: ${activeBusiness.name} (${activeBusiness.gstin ?? "Unregistered"}). Ticket: ${activeTicket?.ticketNo ?? "New Inquiry"}. I need assistance.`
    )
    window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener,noreferrer")
  }

  return (
    <Sheet open={isChatSupportOpen} onOpenChange={setChatSupportOpen}>
      <SheetContent className="sm:max-w-md flex flex-col h-full p-0">
        {/* Header */}
        <div className="p-4 border-b space-y-3">
          <SheetHeader>
            <div className="flex items-center justify-between pr-6">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-500/10 text-emerald-600 rounded-lg">
                  <Headphones className="h-5 w-5" />
                </div>
                <div>
                  <SheetTitle className="text-base">myBillBook Live Support</SheetTitle>
                  <SheetDescription className="text-xs flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                    Online • {webhookConfigured ? "Webhook Connected" : "DB Persisted"}
                  </SheetDescription>
                </div>
              </div>
            </div>
          </SheetHeader>

          {/* View Switcher */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex gap-1 p-0.5 rounded-lg bg-muted">
              <button
                type="button"
                onClick={() => setView("chat")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  view === "chat" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                Active Chat
              </button>
              <button
                type="button"
                onClick={() => setView("tickets")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  view === "tickets" ? "bg-background shadow-sm" : "text-muted-foreground"
                }`}
              >
                Tickets ({tickets.length})
              </button>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1"
              onClick={() => setView("new_ticket")}
            >
              <Plus className="h-3.5 w-3.5" /> New Ticket
            </Button>
          </div>
        </div>

        {/* ===================== VIEW 1: LIVE CHAT ===================== */}
        {view === "chat" && (
          <div className="flex-1 flex flex-col min-h-0">
            {activeTicket && (
              <div className="px-4 py-2 bg-muted/40 border-b flex items-center justify-between text-xs">
                <div className="truncate">
                  <span className="font-mono font-semibold text-primary">{activeTicket.ticketNo}</span>
                  <span className="text-muted-foreground ml-1.5 truncate">{activeTicket.subject}</span>
                </div>
                <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                  {activeTicket.status}
                </Badge>
              </div>
            )}

            {/* Message Feed */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/10">
              {loading && tickets.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-xs text-muted-foreground">
                  <RefreshCw className="h-4 w-4 animate-spin mr-2" /> Loading support thread…
                </div>
              ) : (
                (activeTicket?.messages ?? []).map((m) => {
                  const isUser = m.senderType === "user"
                  return (
                    <div key={m.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                      <div
                        className={`rounded-xl px-3 py-2 text-xs max-w-[85%] shadow-sm leading-relaxed ${
                          isUser
                            ? "bg-primary text-primary-foreground"
                            : "bg-card border text-foreground"
                        }`}
                      >
                        <div className="font-semibold text-[10px] opacity-75 mb-0.5">
                          {m.senderName}
                        </div>
                        {m.body}
                      </div>
                      <span className="text-[10px] text-muted-foreground mt-0.5 px-1">
                        {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  )
                })
              )}
            </div>

            {/* Quick Topic Chips */}
            <div className="px-3 pt-2 flex flex-wrap gap-1 border-t bg-background">
              {QUICK_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(topic)}
                  className="text-[11px] px-2 py-0.5 rounded-full bg-muted hover:bg-primary/10 hover:text-primary transition-colors"
                >
                  {topic}
                </button>
              ))}
            </div>

            {/* Input Footer */}
            <div className="p-3 border-t bg-background space-y-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  sendMessage()
                }}
                className="flex items-center gap-2"
              >
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Type your message and press Enter…"
                  className="text-xs h-9"
                  disabled={sending}
                />
                <Button type="submit" size="sm" className="h-9 px-3" disabled={sending || !draft.trim()}>
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openWhatsAppEscalation}
                className="w-full h-7 text-[11px] gap-1.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Escalate Directly on WhatsApp (Free)
              </Button>
            </div>
          </div>
        )}

        {/* ===================== VIEW 2: TICKET LIST ===================== */}
        {view === "tickets" && (
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTicketId(t.id)
                  setView("chat")
                }}
                className="w-full text-left rounded-xl border p-3 hover:border-primary/60 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-primary">{t.ticketNo}</span>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {t.status === "resolved" ? (
                      <CheckCircle2 className="h-3 w-3 mr-1 text-emerald-600" />
                    ) : (
                      <Clock className="h-3 w-3 mr-1 text-amber-600" />
                    )}
                    {t.status}
                  </Badge>
                </div>
                <div className="font-semibold text-xs">{t.subject}</div>
                <div className="text-[11px] text-muted-foreground flex justify-between">
                  <span>{t.category}</span>
                  <span>{t.messages.length} msgs</span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* ===================== VIEW 3: NEW TICKET FORM ===================== */}
        {view === "new_ticket" && (
          <form onSubmit={handleCreateTicket} className="flex-1 overflow-y-auto p-4 space-y-3.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs gap-1 -ml-2"
              onClick={() => setView("chat")}
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Chat
            </Button>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option>GST / E-Invoicing</option>
                  <option>Inventory &amp; POS</option>
                  <option>Payroll &amp; Geo</option>
                  <option>Billing &amp; Account</option>
                  <option>Bug Report</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Priority</label>
                <select
                  value={newPriority}
                  onChange={(e) =>
                    setNewPriority(e.target.value as "low" | "normal" | "high" | "urgent")
                  }
                  className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Subject *</label>
              <Input
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g. Thermal printer alignment on 80mm receipt"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Describe Your Issue *</label>
              <textarea
                rows={4}
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Include invoice number or steps to reproduce…"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                required
              />
            </div>

            <Button type="submit" disabled={sending} className="w-full gap-1.5">
              <Send className="h-3.5 w-3.5" />
              {sending ? "Creating Ticket…" : "Create Support Ticket"}
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  )
}
