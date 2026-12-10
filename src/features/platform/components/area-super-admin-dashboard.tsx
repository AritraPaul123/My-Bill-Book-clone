"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  Activity,
  Building2,
  LifeBuoy,
  MapPin,
  Plus,
  ShieldCheck,
  Store,
  TrendingUp,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable } from "@/components/ui/data-table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import {
  getPlatformHydrationAction,
  onboardRetailerAction,
  toggleRetailerStatusAction,
} from "../actions"
import { usePlatformStore } from "../hooks/use-platform-store"
import type { PlatformRetailer, SubscriptionPlanTier, UserActivityLog } from "../types"

type AreaTab = "growth" | "retailers" | "support" | "activity"

export function AreaSuperAdminDashboard() {
  const {
    activeRole,
    activeSuperAdminId,
    authUser,
    addBusiness,
    updateBusinessProfile,
  } = useLayoutStore()
  const {
    areas,
    superAdmins,
    retailers,
    activityLogs,
    hydrateFromServer,
    onboardRetailer,
    setRetailerStatus,
  } = usePlatformStore()

  React.useEffect(() => {
    void getPlatformHydrationAction().then((res) => {
      if (res.success && res.mode === "live" && res.data) {
        hydrateFromServer(res.data)
      }
    })
  }, [hydrateFromServer])

  const [activeTab, setActiveTab] = React.useState<AreaTab>("growth")

  // Resolve active Area Super Admin by signed-in email first, then activeSuperAdminId
  const activeSa =
    (authUser?.email
      ? superAdmins.find(
          (s) => s.email.toLowerCase().trim() === authUser.email.toLowerCase().trim()
        )
      : undefined) ??
    superAdmins.find((s) => s.id === activeSuperAdminId) ??
    superAdmins[0]

  const assignedAreaIds = React.useMemo(
    () => new Set(activeSa?.assignedAreaIds ?? []),
    [activeSa]
  )
  const myAreas = React.useMemo(
    () => areas.filter((a) => assignedAreaIds.has(a.id)),
    [areas, assignedAreaIds]
  )

  // Strict Territory Isolation: only Retailers in assigned Areas or onboarded by this Super Admin
  const myRetailers = React.useMemo(
    () =>
      retailers.filter(
        (r) =>
          r.onboardedBySuperAdminId === activeSa?.id ||
          assignedAreaIds.has(r.areaId)
      ),
    [retailers, activeSa, assignedAreaIds]
  )

  const myLogs = React.useMemo(
    () =>
      activityLogs.filter(
        (l) =>
          (l.areaId && assignedAreaIds.has(l.areaId)) ||
          l.accountCode === activeSa?.accountCode
      ),
    [activityLogs, assignedAreaIds, activeSa]
  )

  // Onboard Retailer Modal
  const [onboardOpen, setOnboardOpen] = React.useState(false)
  const [shopName, setShopName] = React.useState("")
  const [ownerName, setOwnerName] = React.useState("")
  const [ownerEmail, setOwnerEmail] = React.useState("")
  const [ownerPhone, setOwnerPhone] = React.useState("")
  const [gstin, setGstin] = React.useState("")
  const [address, setAddress] = React.useState("")
  const [areaId, setAreaId] = React.useState(myAreas[0]?.id ?? "")
  const [plan, setPlan] = React.useState<SubscriptionPlanTier>("growth")
  const [onboardError, setOnboardError] = React.useState<string | null>(null)
  const [onboardSaving, setOnboardSaving] = React.useState(false)
  const [onboardedCreds, setOnboardedCreds] = React.useState<{
    accountCode: string
    shopName: string
    ownerName: string
    ownerEmail: string
    ownerPhone: string
    inviteUrl?: string
    mailtoUrl?: string
    smsUrl?: string
    whatsappUrl?: string
  } | null>(null)

  React.useEffect(() => {
    if (myAreas.length > 0 && !assignedAreaIds.has(areaId)) {
      setAreaId(myAreas[0].id)
    }
  }, [myAreas, assignedAreaIds, areaId])

  const totalAreaGmv = myRetailers.reduce((s, r) => s + r.monthlySalesGmv, 0)
  const activeCount = myRetailers.filter((r) => r.accountStatus === "active").length
  const totalInvoices = myRetailers.reduce((s, r) => s + r.totalInvoicesCount, 0)

  const handleOnboardRetailer = async (e: React.FormEvent) => {
    e.preventDefault()
    setOnboardError(null)
    setOnboardSaving(true)
    const feeMap: Record<SubscriptionPlanTier, number> = {
      trial: 0,
      starter: 499,
      growth: 999,
      enterprise: 2499,
    }
    const payload = {
      shopName: shopName.trim(),
      ownerName: ownerName.trim(),
      ownerEmail: ownerEmail.trim(),
      ownerPhone: ownerPhone.trim(),
      gstin: gstin.trim(),
      address: address.trim(),
      areaId: areaId || myAreas[0]?.id || "",
      subscriptionPlan: plan,
      monthlyFeeInr: feeMap[plan],
    }

    const res = await onboardRetailerAction(payload, activeRole)
    setOnboardSaving(false)
    if (!res.success) {
      const msg = res.error ?? "Failed to onboard Retailer"
      setOnboardError(msg)
      toast.add({ title: msg, type: "error" })
      return
    }

    void getPlatformHydrationAction().then((hyd) => {
      if (hyd.success && hyd.mode === "live" && hyd.data) {
        hydrateFromServer(hyd.data)
      }
    })

    const created = onboardRetailer(
      payload,
      activeSa?.id ?? "sa-arindam",
      authUser?.fullName ?? activeSa?.fullName ?? "Area Super Admin"
    )
    const areaObj = areas.find((a) => a.id === created.areaId)
    addBusiness({
      id: created.id,
      accountCode: created.accountCode,
      name: created.shopName,
      ownerName: created.ownerName,
      gstin: created.gstin,
      storefrontSlug: created.storefrontSlug,
      storefrontEnabled: created.storefrontEnabled,
      role: "admin",
      areaId: created.areaId,
      areaName: areaObj?.name,
      onboardedBySuperAdminId: created.onboardedBySuperAdminId,
      accountStatus: created.accountStatus,
      subscriptionPlan: created.subscriptionPlan,
    })

    toast.add({ title: `Onboarded "${created.shopName}" (${res.data?.accountCode ?? created.accountCode})`, type: "success" })
    setOnboardedCreds({
      accountCode: res.data?.accountCode ?? created.accountCode,
      shopName: created.shopName,
      ownerName: created.ownerName,
      ownerEmail: created.ownerEmail,
      ownerPhone: created.ownerPhone,
      inviteUrl: res.data?.inviteUrl,
      mailtoUrl: res.data?.mailtoUrl,
      smsUrl: res.data?.smsUrl,
      whatsappUrl: res.data?.whatsappUrl,
    })
    setShopName("")
    setOwnerName("")
    setOwnerEmail("")
    setOwnerPhone("")
    setGstin("")
    setAddress("")
    setOnboardOpen(false)
  }

  const handleToggleRetailer = async (r: PlatformRetailer) => {
    const next = r.accountStatus === "suspended" ? "active" : "suspended"
    const res = await toggleRetailerStatusAction(r.id, next, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to update Retailer status", type: "error" })
      return
    }
    setRetailerStatus(
      r.id,
      next,
      authUser?.fullName ?? activeSa?.fullName ?? "Area Super Admin",
      "super_admin"
    )
    updateBusinessProfile(r.id, { accountStatus: next })
    toast.add({ title: `${r.shopName} ${next === "suspended" ? "suspended" : "activated"}`, type: "success" })
  }

  const retailerColumns: ColumnDef<PlatformRetailer>[] = [
    {
      accessorKey: "shopName",
      header: "Retailer / Shop",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-slate-900">{row.original.shopName}</div>
          <div className="text-xs text-slate-500">
            {row.original.accountCode} • {row.original.ownerName} ({row.original.ownerPhone})
          </div>
        </div>
      ),
    },
    {
      id: "area",
      header: "Area",
      cell: ({ row }) => {
        const area = areas.find((a) => a.id === row.original.areaId)
        return (
          <Badge variant="secondary" className="text-xs">
            <MapPin className="w-3 h-3 mr-1" />
            {area?.name ?? row.original.areaId}
          </Badge>
        )
      },
    },
    {
      accessorKey: "monthlySalesGmv",
      header: "Monthly Sales",
      cell: ({ row }) => (
        <span className="font-semibold text-slate-900">
          {formatINR(row.original.monthlySalesGmv)}
        </span>
      ),
    },
    {
      accessorKey: "totalInvoicesCount",
      header: "Invoices",
      cell: ({ row }) => <span>{row.original.totalInvoicesCount}</span>,
    },
    {
      accessorKey: "accountStatus",
      header: "Status",
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {row.original.accountStatus === "active" ? (
            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Active</Badge>
          ) : (
            <Badge variant="destructive">Suspended</Badge>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => handleToggleRetailer(row.original)}
          >
            {row.original.accountStatus === "suspended" ? "Activate" : "Suspend"}
          </Button>
        </div>
      ),
    },
  ]

  const logColumns: ColumnDef<UserActivityLog>[] = [
    {
      accessorKey: "createdAt",
      header: "Time",
      cell: ({ row }) => (
        <span className="text-xs text-slate-500">
          {new Date(row.original.createdAt).toLocaleString("en-IN")}
        </span>
      ),
    },
    {
      accessorKey: "actorName",
      header: "Actor",
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.actorName}</div>
          <div className="text-xs text-slate-500">{row.original.accountCode}</div>
        </div>
      ),
    },
    {
      accessorKey: "eventType",
      header: "Event",
      cell: ({ row }) => <Badge variant="secondary">{row.original.eventType}</Badge>,
    },
    { accessorKey: "summary", header: "Summary" },
  ]

  const tabs: { id: AreaTab; label: string; icon: React.ElementType }[] = [
    { id: "growth", label: "Area Growth & Sales", icon: TrendingUp },
    { id: "retailers", label: "My Retailers", icon: Store },
    { id: "support", label: "Retailer Support", icon: LifeBuoy },
    { id: "activity", label: "Area Activity Logs", icon: Activity },
  ]

  return (
    <div className="space-y-6">
      {/* Area Super Admin Header */}
      <div className="rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-950 via-slate-900 to-teal-900 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              Level 2 — Area Super Admin ({activeSa?.accountCode ?? "RJT-SA"})
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              {activeSa?.fullName ?? "Area Manager"} — Territory Console
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-300 mr-1">Assigned Areas:</span>
              {myAreas.map((a) => (
                <Badge key={a.id} className="bg-emerald-500/20 text-emerald-100 border-emerald-400/30">
                  <MapPin className="w-3 h-3 mr-1" />
                  {a.name}
                </Badge>
              ))}
            </div>
          </div>

          <Button
            onClick={() => setOnboardOpen(true)}
            className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Onboard New Retailer
          </Button>
        </div>
      </div>

      {/* Territory KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>My Area Retailers</span>
            <Building2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {activeCount} / {myRetailers.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">Isolated to your assigned Areas</p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Area Monthly Sales GMV</span>
            <TrendingUp className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {formatINR(totalAreaGmv)}
          </div>
          <p className="mt-1 text-xs text-slate-500">Across {myAreas.length} territory(s)</p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Invoices Billed</span>
            <Store className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{totalInvoices}</div>
          <p className="mt-1 text-xs text-slate-500">Active Retailer billing volume</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b pb-3">
        {tabs.map((t) => {
          const Icon = t.icon
          return (
            <Button
              key={t.id}
              variant={activeTab === t.id ? "default" : "ghost"}
              size="sm"
              onClick={() => setActiveTab(t.id)}
              className="gap-1.5"
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </Button>
          )
        })}
      </div>

      {activeTab === "growth" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold mb-3">Territory Performance Breakdown</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {myAreas.map((area) => {
              const areaShops = myRetailers.filter((r) => r.areaId === area.id)
              const areaGmv = areaShops.reduce((s, r) => s + r.monthlySalesGmv, 0)
              return (
                <div key={area.id} className="rounded-lg border p-4 bg-slate-50">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-slate-900">{area.name}</div>
                    <Badge variant="outline">{area.areaCode}</Badge>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {area.district}, {area.state}
                  </div>
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <span>{areaShops.length} Onboarded Retailers</span>
                    <span className="font-bold text-emerald-700">{formatINR(areaGmv)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {activeTab === "retailers" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">My Territory Retailers</h2>
              <p className="text-xs text-slate-500">
                Strict isolation: You only see Retailers in your assigned Areas. Other Super Admins&apos; data is hidden.
              </p>
            </div>
            <Button size="sm" onClick={() => setOnboardOpen(true)}>
              <Plus className="w-4 h-4 mr-1" /> Onboard Retailer
            </Button>
          </div>
          <DataTable
            columns={retailerColumns}
            data={myRetailers}
            searchPlaceholder="Search your Retailers..."
            emptyTitle="No Retailers in your Area yet"
            emptyDescription="Click 'Onboard Retailer' to register your first shop."
          />
        </div>
      )}

      {activeTab === "support" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-lg font-semibold">Retailer Support & Onboarding Desk</h2>
          <p className="text-sm text-slate-600">
            Contact your assigned Retailers directly for training, GST setup, or subscription renewals.
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {myRetailers.map((r) => (
              <div key={r.id} className="rounded-lg border p-4 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{r.shopName}</div>
                  <div className="text-xs text-slate-500">
                    {r.ownerName} • {r.ownerPhone} • {r.ownerEmail}
                  </div>
                </div>
                <Badge variant={r.subscriptionStatus === "past_due" ? "destructive" : "secondary"}>
                  {r.subscriptionStatus}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "activity" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold mb-3">Territory Activity Logs</h2>
          <DataTable
            columns={logColumns}
            data={myLogs}
            searchPlaceholder="Search territory logs..."
            emptyTitle="No territory logs"
            emptyDescription="Retailer onboarding and status changes appear here."
          />
        </div>
      )}

      {/* Onboard New Retailer Modal */}
      <Dialog open={onboardOpen} onOpenChange={setOnboardOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Onboard New Retailer</DialogTitle>
            <DialogDescription>
              Register a new Shop Owner in your assigned Area. Creates their Retailer Admin account & Main Store branch.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOnboardRetailer} className="space-y-3">
            {onboardError && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                {onboardError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Shop / Business Name *</label>
                <Input
                  required
                  placeholder="e.g. Bengal Mega Mart"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Owner Full Name *</label>
                <Input
                  required
                  placeholder="e.g. Soumen Mitra"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Owner Login Email *</label>
                <Input
                  required
                  type="email"
                  placeholder="owner@shop.in"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Owner Phone *</label>
                <Input
                  required
                  placeholder="9830011223"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Assigned Area *</label>
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={areaId}
                  onChange={(e) => setAreaId(e.target.value)}
                >
                  {myAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Subscription Plan</label>
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as SubscriptionPlanTier)}
                >
                  <option value="trial">14-Day Free Trial</option>
                  <option value="starter">Starter (₹499/mo)</option>
                  <option value="growth">Growth (₹999/mo)</option>
                  <option value="enterprise">Enterprise (₹2,499/mo)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">GSTIN (Optional)</label>
              <Input
                placeholder="19AABCU9603R1ZX"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs font-medium">Shop Address *</label>
              <Input
                required
                placeholder="Full shop address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOnboardOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={onboardSaving}>
                {onboardSaving ? "Registering..." : "Register Retailer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {onboardedCreds && (
        <Dialog open={Boolean(onboardedCreds)} onOpenChange={() => setOnboardedCreds(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Send Retailer Invite ({onboardedCreds.accountCode})</DialogTitle>
              <DialogDescription>
                Share the invite link with <strong>{onboardedCreds.ownerName}</strong> ({onboardedCreds.shopName}). They will set their own password (or sign in if already registered).
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border bg-slate-50 p-3 text-xs space-y-1 font-mono">
              <div>Retailer ID: <strong>{onboardedCreds.accountCode}</strong></div>
              <div>Owner Email: <strong>{onboardedCreds.ownerEmail}</strong></div>
              {onboardedCreds.inviteUrl && (
                <div className="truncate">Invite: <strong>{onboardedCreds.inviteUrl}</strong></div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2">
              {onboardedCreds.mailtoUrl && (
                <a
                  href={onboardedCreds.mailtoUrl}
                  className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Open Email App ({onboardedCreds.ownerEmail})
                </a>
              )}
              {onboardedCreds.whatsappUrl && (
                <a
                  href={onboardedCreds.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Open WhatsApp ({onboardedCreds.ownerPhone})
                </a>
              )}
              {onboardedCreds.smsUrl && (
                <a
                  href={onboardedCreds.smsUrl}
                  className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  Open SMS App ({onboardedCreds.ownerPhone})
                </a>
              )}
              {onboardedCreds.inviteUrl && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(onboardedCreds.inviteUrl!)
                    toast.add({ title: "Invite link copied to clipboard", type: "success" })
                  }}
                >
                  Copy Invite Link
                </Button>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => setOnboardedCreds(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
