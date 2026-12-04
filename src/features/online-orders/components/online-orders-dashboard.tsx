"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileCheck2,
  Loader2,
  MessageCircle,
  Package,
  RefreshCw,
  Store,
  Truck,
  X,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import type { OnlineOrderRecord, OnlineOrderStatus } from "../types"
import {
  convertOnlineOrderToInvoiceAction,
  getOnlineOrdersAction,
  updateOnlineOrderStatusAction,
} from "../actions"

const STATUS_BADGE: Record<OnlineOrderStatus, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-300",
  confirmed: "bg-blue-50 text-blue-700 border-blue-300",
  shipped: "bg-indigo-50 text-indigo-700 border-indigo-300",
  delivered: "bg-emerald-50 text-emerald-700 border-emerald-300",
  cancelled: "bg-red-50 text-red-700 border-red-300",
}

function buildOrderWhatsAppUrl(order: OnlineOrderRecord, orgName: string): string {
  const digits = order.customerPhone.replace(/\D/g, "")
  const phone = digits.length === 10 ? `91${digits}` : digits
  const lines = [
    `Hello ${order.customerName},`,
    ``,
    `Update on your *${orgName}* order *${order.orderNumber}*:`,
    `• Status: *${order.status.toUpperCase()}*`,
    `• Total: *${formatINR(order.totalAmount)}* (${order.paymentMethod})`,
    ...(order.convertedInvoiceNo ? [`• GST Invoice: ${order.convertedInvoiceNo}`] : []),
    ``,
    `Thank you for shopping with us!`,
  ]
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`
}

export function OnlineOrdersDashboard() {
  const { activeBusiness } = useLayoutStore()
  const [orders, setOrders] = React.useState<OnlineOrderRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [isLiveDb, setIsLiveDb] = React.useState(false)
  const [statusFilter, setStatusFilter] = React.useState<OnlineOrderStatus | "all">("all")
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [inspectOrder, setInspectOrder] = React.useState<OnlineOrderRecord | null>(null)
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)

  const notify = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text })
    setTimeout(() => setFeedback(null), 4500)
  }

  const loadOrders = React.useCallback(async () => {
    setLoading(true)
    const res = await getOnlineOrdersAction(activeBusiness.id)
    setOrders(res.data)
    setIsLiveDb(res.isLiveDb)
    setLoading(false)
  }, [activeBusiness.id])

  React.useEffect(() => {
    loadOrders()
  }, [loadOrders])

  const handleStatusChange = async (order: OnlineOrderRecord, nextStatus: OnlineOrderStatus) => {
    setBusyId(order.id)
    const res = await updateOnlineOrderStatusAction(activeBusiness.id, order.id, nextStatus)
    setBusyId(null)
    if (!res.success) {
      notify("err", res.error ?? "Could not update order status.")
      return
    }
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)))
    notify("ok", `Order ${order.orderNumber} marked as ${nextStatus}.`)
  }

  const handleConvertToInvoice = async (order: OnlineOrderRecord) => {
    setBusyId(order.id)
    const res = await convertOnlineOrderToInvoiceAction(activeBusiness.id, order)
    setBusyId(null)
    if (!res.success) {
      notify("err", res.error ?? "Failed to convert order to GST invoice.")
      return
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? { ...o, status: "confirmed", convertedInvoiceNo: res.invoiceNo }
          : o
      )
    )
    notify(
      "ok",
      `Converted ${order.orderNumber} into GST Sales Invoice ${res.invoiceNo} (stock deducted atomically).`
    )
  }

  const filtered = React.useMemo(() => {
    if (statusFilter === "all") return orders
    return orders.filter((o) => o.status === statusFilter)
  }, [orders, statusFilter])

  const stats = React.useMemo(() => {
    const active = orders.filter((o) => o.status !== "cancelled")
    return {
      pending: orders.filter((o) => o.status === "pending").length,
      confirmedOrShipped: orders.filter((o) => o.status === "confirmed" || o.status === "shipped").length,
      delivered: orders.filter((o) => o.status === "delivered").length,
      totalValue: active.reduce((s, o) => s + o.totalAmount, 0),
    }
  }, [orders])

  const columns: ColumnDef<OnlineOrderRecord>[] = [
    {
      accessorKey: "orderNumber",
      header: "Order & Date",
      cell: ({ row }) => (
        <div>
          <div className="font-mono font-semibold text-xs sm:text-sm">{row.original.orderNumber}</div>
          <div className="text-[11px] text-muted-foreground">
            {new Date(row.original.createdAt).toLocaleString("en-IN", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
          {row.original.convertedInvoiceNo && (
            <Badge variant="secondary" className="text-[10px] font-mono mt-1">
              {row.original.convertedInvoiceNo}
            </Badge>
          )}
        </div>
      ),
    },
    {
      accessorKey: "customerName",
      header: "Customer",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-xs sm:text-sm">{row.original.customerName}</div>
          <div className="text-[11px] text-muted-foreground font-mono">{row.original.customerPhone}</div>
          <div className="text-[11px] text-muted-foreground truncate max-w-[220px]">
            {row.original.deliveryAddress}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "totalAmount",
      header: "Items & Total",
      cell: ({ row }) => (
        <div className="text-xs tabular-nums">
          <div className="font-bold text-foreground">{formatINR(row.original.totalAmount)}</div>
          <div className="text-muted-foreground">
            {row.original.items.reduce((s, i) => s + i.quantity, 0)} unit(s) • {row.original.paymentMethod}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={`capitalize text-[11px] ${STATUS_BADGE[row.original.status]}`}
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Fulfillment Actions",
      cell: ({ row }) => {
        const o = row.original
        const busy = busyId === o.id
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setInspectOrder(o)}
              title="Inspect order items"
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <a
              href={buildOrderWhatsAppUrl(o, activeBusiness.name)}
              target="_blank"
              rel="noopener noreferrer"
              title="Message customer on WhatsApp"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100"
              >
                <MessageCircle className="h-3.5 w-3.5" />
              </Button>
            </a>
            {!o.convertedInvoiceNo && o.status !== "cancelled" && (
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs gap-1"
                disabled={busy}
                onClick={() => handleConvertToInvoice(o)}
              >
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileCheck2 className="h-3 w-3" />}
                Invoice
              </Button>
            )}
            {o.status === "confirmed" && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 text-xs gap-1"
                disabled={busy}
                onClick={() => handleStatusChange(o, "shipped")}
              >
                <Truck className="h-3 w-3" /> Ship
              </Button>
            )}
            {o.status === "shipped" && (
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={busy}
                onClick={() => handleStatusChange(o, "delivered")}
              >
                <CheckCircle2 className="h-3 w-3" /> Deliver
              </Button>
            )}
            {o.status === "pending" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-destructive"
                disabled={busy}
                onClick={() => handleStatusChange(o, "cancelled")}
                title="Cancel order"
              >
                <XCircle className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  const storefrontUrl = `/store/${activeBusiness.storefrontSlug || "techmatrix"}`

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Store className="h-6 w-6 text-primary" />
            Online Storefront Orders
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Manage incoming customer catalog orders for <strong>{activeBusiness.name}</strong> · Convert to GST Invoices in 1 click
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-xs">
            {isLiveDb ? "Live Supabase DB" : "Demo Storefront"}
          </Badge>
          <Button variant="outline" size="sm" onClick={loadOrders} className="gap-1.5 h-8 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <a href={storefrontUrl} target="_blank" rel="noopener noreferrer">
            <Button size="sm" className="gap-1.5 h-8 text-xs">
              <ExternalLink className="h-3.5 w-3.5" />
              Open Public Storefront
            </Button>
          </a>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border p-3 text-xs flex items-center gap-2 ${
            feedback.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 text-red-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-600" /> Pending Review
          </div>
          <div className="text-2xl font-bold text-amber-600 tabular-nums mt-1">{stats.pending}</div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Truck className="h-3.5 w-3.5 text-blue-600" /> Confirmed / In Transit
          </div>
          <div className="text-2xl font-bold text-blue-600 tabular-nums mt-1">{stats.confirmedOrShipped}</div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Delivered
          </div>
          <div className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">{stats.delivered}</div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Package className="h-3.5 w-3.5 text-primary" /> Active Order Value
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{formatINR(stats.totalValue)}</div>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(["all", "pending", "confirmed", "shipped", "delivered", "cancelled"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors border ${
              statusFilter === st
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Orders Table */}
      <DataTable
        columns={columns}
        data={filtered}
        isLoading={loading}
        searchPlaceholder="Search order no, customer name, phone…"
        emptyTitle="No online storefront orders yet"
        emptyDescription={`Share your public catalog link (${storefrontUrl}) with customers on WhatsApp to start receiving orders.`}
        emptyAction={
          <a href={storefrontUrl} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline" className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" /> Visit Storefront
            </Button>
          </a>
        }
      />

      {/* Order Details Modal */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl border shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold font-mono">{inspectOrder.orderNumber}</h2>
                <p className="text-xs text-muted-foreground">{inspectOrder.customerName} • {inspectOrder.customerPhone}</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setInspectOrder(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="text-xs space-y-1 bg-muted/30 rounded-lg p-3 border">
              <div><strong>Delivery Address:</strong> {inspectOrder.deliveryAddress}</div>
              {inspectOrder.customerNotes && (
                <div><strong>Customer Note:</strong> {inspectOrder.customerNotes}</div>
              )}
              <div><strong>Payment Method:</strong> {inspectOrder.paymentMethod}</div>
            </div>
            <div className="divide-y rounded-lg border text-xs">
              {inspectOrder.items.map((it, idx) => (
                <div key={idx} className="p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{it.name}</div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      {it.itemCode} • {it.quantity} × {formatINR(it.unitPrice)} (GST {it.taxRate}%)
                    </div>
                  </div>
                  <div className="font-semibold tabular-nums">{formatINR(it.subtotal)}</div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t pt-3">
              <span className="text-sm font-semibold">Order Total</span>
              <span className="text-lg font-bold text-emerald-600 tabular-nums">
                {formatINR(inspectOrder.totalAmount)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
