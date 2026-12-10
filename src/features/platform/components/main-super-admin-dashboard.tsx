"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  Crown,
  Edit3,
  Globe,
  MapPin,
  Plus,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Store,
  Trash2,
  UserCheck,
  UserX,
  Users,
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
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import {
  deleteSuperAdminAction,
  getPlatformHydrationAction,
  recordSubscriptionPaymentAction,
  savePlatformAreaAction,
  savePlatformGlobalSettingsAction,
  saveSuperAdminAction,
  toggleRetailerStatusAction,
  toggleSuperAdminStatusAction,
} from "../actions"
import { usePlatformStore } from "../hooks/use-platform-store"
import type {
  PlatformArea,
  PlatformRetailer,
  PlatformSuperAdmin,
  SubscriptionPayment,
  SubscriptionPlanTier,
  UserActivityLog,
} from "../types"

type MainTab =
  | "overview"
  | "super_admins"
  | "areas"
  | "retailers"
  | "subscriptions"
  | "activity"
  | "settings"

export function MainSuperAdminDashboard() {
  const { activeRole, authUser, updateBusinessProfile } = useLayoutStore()
  const {
    areas,
    superAdmins,
    retailers,
    payments,
    activityLogs,
    globalSettings,
    hydrateFromServer,
    saveArea,
    toggleAreaActive,
    saveSuperAdmin,
    toggleSuperAdminStatus,
    deleteSuperAdmin,
    setRetailerStatus,
    recordPayment,
    updateGlobalSettings,
  } = usePlatformStore()

  const [activeTab, setActiveTab] = React.useState<MainTab>("overview")

  // Area Modal State
  const [areaModalOpen, setAreaModalOpen] = React.useState(false)
  const [editingAreaId, setEditingAreaId] = React.useState<string | undefined>()
  const [areaName, setAreaName] = React.useState("")
  const [areaDistrict, setAreaDistrict] = React.useState("")
  const [areaState, setAreaState] = React.useState("West Bengal")
  const [areaPincode, setAreaPincode] = React.useState("")

  // Super Admin Modal State
  const [saModalOpen, setSaModalOpen] = React.useState(false)
  const [editingSaId, setEditingSaId] = React.useState<string | undefined>()
  const [saName, setSaName] = React.useState("")
  const [saEmail, setSaEmail] = React.useState("")
  const [saPhone, setSaPhone] = React.useState("")
  const [saNotes, setSaNotes] = React.useState("")
  const [saAssignedAreas, setSaAssignedAreas] = React.useState<string[]>([])
  const [saFormError, setSaFormError] = React.useState<string | null>(null)
  const [saSaving, setSaSaving] = React.useState(false)
  const [createdSaCreds, setCreatedSaCreds] = React.useState<{
    accountCode: string
    fullName: string
    email: string
    phone: string
    inviteUrl?: string
    mailtoUrl?: string
    smsUrl?: string
    whatsappUrl?: string
  } | null>(null)

  // Payment Modal State
  const [payModalOpen, setPayModalOpen] = React.useState(false)
  const [payOrgId, setPayOrgId] = React.useState(retailers[0]?.id ?? "")
  const [payPlan, setPayPlan] = React.useState<SubscriptionPlanTier>("growth")
  const [payCycle, setPayCycle] = React.useState<"monthly" | "quarterly" | "yearly">("monthly")
  const [payAmount, setPayAmount] = React.useState(999)
  const [payMode, setPayMode] = React.useState<"UPI" | "Bank_Transfer" | "Card" | "Cash">("UPI")
  const [payNotes, setPayNotes] = React.useState("")

  // Global Settings Draft
  const [settingsDraft, setSettingsDraft] = React.useState(globalSettings)
  React.useEffect(() => {
    setSettingsDraft(globalSettings)
  }, [globalSettings])

  React.useEffect(() => {
    void getPlatformHydrationAction().then((res) => {
      if (res.success && res.mode === "live" && res.data) {
        hydrateFromServer(res.data)
      }
    })
  }, [hydrateFromServer])

  // KPIs
  const totalGmv = retailers.reduce((sum, r) => sum + r.monthlySalesGmv, 0)
  const activeRetailers = retailers.filter((r) => r.accountStatus === "active").length
  const totalSubRevenue = payments.reduce((sum, p) => sum + p.amount, 0)
  const activeSuperAdmins = superAdmins.filter((s) => s.status === "active").length

  const openNewAreaModal = (area?: PlatformArea) => {
    setEditingAreaId(area?.id)
    setAreaName(area?.name ?? "")
    setAreaDistrict(area?.district ?? "")
    setAreaState(area?.state ?? "West Bengal")
    setAreaPincode(area?.pincodePrefix ?? "")
    setAreaModalOpen(true)
  }

  const handleSaveArea = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      id: editingAreaId,
      name: areaName.trim(),
      district: areaDistrict.trim(),
      state: areaState.trim() || "West Bengal",
      pincodePrefix: areaPincode.trim(),
      isActive: true,
    }
    const res = await savePlatformAreaAction(payload, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to save Area", type: "error" })
      return
    }
    saveArea(payload, authUser?.fullName ?? "Main Super Admin")
    toast.add({ title: editingAreaId ? "Area updated" : "New Area created", type: "success" })
    setAreaModalOpen(false)
  }

  const openSuperAdminModal = (sa?: PlatformSuperAdmin) => {
    setEditingSaId(sa?.id)
    setSaName(sa?.fullName ?? "")
    setSaEmail(sa?.email ?? "")
    setSaPhone(sa?.phone ?? "")
    setSaNotes(sa?.notes ?? "")
    setSaFormError(null)
    setSaAssignedAreas(sa?.assignedAreaIds ?? (areas[0] ? [areas[0].id] : []))
    setSaModalOpen(true)
  }

  const toggleAreaSelection = (areaId: string) => {
    setSaAssignedAreas((prev) =>
      prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]
    )
  }

  const handleSaveSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaFormError(null)
    setSaSaving(true)
    const payload = {
      id: editingSaId,
      fullName: saName.trim(),
      email: saEmail.trim(),
      phone: saPhone.trim(),
      assignedAreaIds: saAssignedAreas,
      status: "active" as const,
      notes: saNotes.trim(),
    }
    const res = await saveSuperAdminAction(payload, activeRole)
    setSaSaving(false)
    if (!res.success) {
      const msg = res.error ?? "Failed to save Area Super Admin"
      setSaFormError(msg)
      toast.add({ title: msg, type: "error" })
      return
    }
    const saved = saveSuperAdmin(payload, authUser?.fullName ?? "Main Super Admin")
    void getPlatformHydrationAction().then((hyd) => {
      if (hyd.success && hyd.mode === "live" && hyd.data) {
        hydrateFromServer(hyd.data)
      }
    })
    toast.add({ title: editingSaId ? "Super Admin updated" : "Area Super Admin created", type: "success" })
    setSaModalOpen(false)
    if (!editingSaId) {
      setCreatedSaCreds({
        accountCode: saved.accountCode,
        fullName: saved.fullName,
        email: saved.email,
        phone: saved.phone,
        inviteUrl: res.data?.inviteUrl,
        mailtoUrl: res.data?.mailtoUrl,
        smsUrl: res.data?.smsUrl,
        whatsappUrl: res.data?.whatsappUrl,
      })
    }
  }

  const handleToggleSaStatus = async (sa: PlatformSuperAdmin) => {
    const next = sa.status === "active" ? "suspended" : "active"
    const res = await toggleSuperAdminStatusAction(sa.id, next, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to update status", type: "error" })
      return
    }
    toggleSuperAdminStatus(sa.id, authUser?.fullName ?? "Main Super Admin")
    toast.add({ title: `Super Admin ${next === "suspended" ? "suspended" : "activated"}`, type: "success" })
  }

  const handleDeleteSa = async (sa: PlatformSuperAdmin) => {
    const res = await deleteSuperAdminAction(sa.id, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to delete Super Admin", type: "error" })
      return
    }
    deleteSuperAdmin(sa.id, authUser?.fullName ?? "Main Super Admin")
    toast.add({ title: `Removed ${sa.fullName}`, type: "success" })
  }

  const handleToggleRetailer = async (r: PlatformRetailer) => {
    const next = r.accountStatus === "suspended" ? "active" : "suspended"
    const res = await toggleRetailerStatusAction(r.id, next, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to update Retailer status", type: "error" })
      return
    }
    setRetailerStatus(r.id, next, authUser?.fullName ?? "Main Super Admin", "main_super_admin")
    updateBusinessProfile(r.id, { accountStatus: next })
    toast.add({ title: `${r.shopName} ${next === "suspended" ? "suspended" : "activated"}`, type: "success" })
  }

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      orgId: payOrgId,
      planName: payPlan,
      billingCycle: payCycle,
      amount: Number(payAmount),
      paymentMode: payMode,
      notes: payNotes.trim(),
    }
    const res = await recordSubscriptionPaymentAction(payload, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to record payment", type: "error" })
      return
    }
    recordPayment(payload, authUser?.fullName ?? "Main Super Admin")
    toast.add({ title: "Subscription payment recorded", type: "success" })
    setPayModalOpen(false)
  }

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await savePlatformGlobalSettingsAction(settingsDraft, activeRole)
    if (!res.success) {
      toast.add({ title: res.error ?? "Failed to save global settings", type: "error" })
      return
    }
    updateGlobalSettings(settingsDraft, authUser?.fullName ?? "Main Super Admin")
    toast.add({ title: "RJ Tech Global Platform Settings saved", type: "success" })
  }

  // Table Columns
  const superAdminColumns: ColumnDef<PlatformSuperAdmin>[] = [
    {
      accessorKey: "fullName",
      header: "Super Admin",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-slate-900">{row.original.fullName}</div>
          <div className="text-xs text-slate-500">
            {row.original.accountCode} • {row.original.email}
          </div>
        </div>
      ),
    },
    {
      id: "areas",
      header: "Assigned Areas / Territories",
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.assignedAreaIds.map((aid) => {
            const area = areas.find((a) => a.id === aid)
            return (
              <Badge key={aid} variant="secondary" className="text-xs">
                <MapPin className="w-3 h-3 mr-1" />
                {area?.name ?? aid}
              </Badge>
            )
          })}
        </div>
      ),
    },
    {
      id: "retailerCount",
      header: "Retailers Onboarded",
      cell: ({ row }) => {
        const count = retailers.filter(
          (r) => r.onboardedBySuperAdminId === row.original.id
        ).length
        return (
          <span className="font-semibold text-indigo-700">{count} Retailers</span>
        )
      },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.status === "active" ? (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Active</Badge>
        ) : (
          <Badge variant="destructive">Suspended</Badge>
        ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const sa = row.original
        const openSaInvite = () => {
          const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"
          const inviteUrl = sa.inviteToken ? `${origin}/invite/${sa.inviteToken}` : `${origin}/platform`
          const cleanPhone = sa.phone.replace(/\D/g, "")
          const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone
          const subject = "Invitation to join RJ Tech as Area Super Admin"
          const msg = `Hi ${sa.fullName}, you have been invited to join RJ Tech as an Area Super Admin. Open this link to create your password (or sign in if already registered): ${inviteUrl}`
          setCreatedSaCreds({
            accountCode: sa.accountCode,
            fullName: sa.fullName,
            email: sa.email,
            phone: sa.phone,
            inviteUrl,
            mailtoUrl: `mailto:${encodeURIComponent(sa.email.trim().toLowerCase())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`,
            smsUrl: `sms:${cleanPhone}?body=${encodeURIComponent(msg)}`,
            whatsappUrl: `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`,
          })
        }
        return (
          <div className="flex items-center gap-1.5">
            {sa.inviteToken && sa.status === "active" && (
              <Button
                size="sm"
                variant="outline"
                className="text-emerald-700 border-emerald-300 hover:bg-emerald-50 gap-1"
                onClick={openSaInvite}
                title="Send Invite via Email, WhatsApp, or SMS"
              >
                <Send className="w-3.5 h-3.5" /> Invite
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => openSuperAdminModal(sa)}
              title="Edit Super Admin & Areas"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleToggleSaStatus(sa)}
              title={sa.status === "active" ? "Suspend Account" : "Activate Account"}
            >
              {sa.status === "active" ? (
                <UserX className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleDeleteSa(sa)}
              title="Delete Super Admin"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-600" />
            </Button>
          </div>
        )
      },
    },
  ]

  const areaColumns: ColumnDef<PlatformArea>[] = [
    {
      accessorKey: "name",
      header: "Area / Territory",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-slate-900">{row.original.name}</div>
          <div className="text-xs text-slate-500">
            {row.original.areaCode} • {row.original.district}, {row.original.state}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "pincodePrefix",
      header: "Pincode Prefix",
      cell: ({ row }) => (
        <span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded">
          {row.original.pincodePrefix || "—"}
        </span>
      ),
    },
    {
      id: "retailersInArea",
      header: "Retailers",
      cell: ({ row }) => (
        <span className="font-medium">
          {retailers.filter((r) => r.areaId === row.original.id).length} Shops
        </span>
      ),
    },
    {
      accessorKey: "isActive",
      header: "Active",
      cell: ({ row }) => (
        <Switch
          checked={row.original.isActive}
          onCheckedChange={() => toggleAreaActive(row.original.id)}
        />
      ),
    },
    {
      id: "actions",
      header: "Edit",
      cell: ({ row }) => (
        <Button size="sm" variant="outline" onClick={() => openNewAreaModal(row.original)}>
          <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit
        </Button>
      ),
    },
  ]

  const retailerColumns: ColumnDef<PlatformRetailer>[] = [
    {
      accessorKey: "shopName",
      header: "Retailer / Shop",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-slate-900">{row.original.shopName}</div>
          <div className="text-xs text-slate-500">
            {row.original.accountCode} • Owner: {row.original.ownerName}
          </div>
        </div>
      ),
    },
    {
      id: "territory",
      header: "Area & Super Admin",
      cell: ({ row }) => {
        const area = areas.find((a) => a.id === row.original.areaId)
        const sa = superAdmins.find((s) => s.id === row.original.onboardedBySuperAdminId)
        return (
          <div className="text-xs">
            <div className="font-medium text-slate-800">{area?.name ?? "Unassigned"}</div>
            <div className="text-slate-500">By: {sa?.fullName ?? "Platform"}</div>
          </div>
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
      accessorKey: "subscriptionPlan",
      header: "Plan",
      cell: ({ row }) => (
        <Badge variant="outline" className="capitalize">
          {row.original.subscriptionPlan} ({formatINR(row.original.monthlyFeeInr)}/mo)
        </Badge>
      ),
    },
    {
      accessorKey: "accountStatus",
      header: "Access",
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

  const paymentColumns: ColumnDef<SubscriptionPayment>[] = [
    { accessorKey: "receiptNo", header: "Receipt #" },
    {
      accessorKey: "retailerName",
      header: "Retailer",
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.retailerName}</div>
          <div className="text-xs text-slate-500">{row.original.retailerCode}</div>
        </div>
      ),
    },
    {
      accessorKey: "planName",
      header: "Plan / Cycle",
      cell: ({ row }) => (
        <span className="capitalize">
          {row.original.planName} ({row.original.billingCycle})
        </span>
      ),
    },
    {
      accessorKey: "amount",
      header: "Amount",
      cell: ({ row }) => (
        <span className="font-semibold text-emerald-700">{formatINR(row.original.amount)}</span>
      ),
    },
    { accessorKey: "paymentMode", header: "Mode" },
    {
      accessorKey: "paidAt",
      header: "Date",
      cell: ({ row }) => new Date(row.original.paidAt).toLocaleDateString("en-IN"),
    },
  ]

  const logColumns: ColumnDef<UserActivityLog>[] = [
    {
      accessorKey: "createdAt",
      header: "Timestamp",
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
          <div className="font-medium text-slate-900">{row.original.actorName}</div>
          <div className="text-xs text-slate-500">
            {row.original.accountCode} • {row.original.actorRole}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "eventType",
      header: "Event",
      cell: ({ row }) => <Badge variant="secondary">{row.original.eventType}</Badge>,
    },
    { accessorKey: "summary", header: "Activity Details" },
  ]

  const tabs: { id: MainTab; label: string; icon: React.ElementType }[] = [
    { id: "overview", label: "Overview", icon: Crown },
    { id: "super_admins", label: "Area Super Admins", icon: Users },
    { id: "areas", label: "Areas & Territories", icon: MapPin },
    { id: "retailers", label: "All Retailers", icon: Store },
    { id: "subscriptions", label: "Subscriptions & Payments", icon: CreditCard },
    { id: "activity", label: "Login & Activity Logs", icon: Activity },
    { id: "settings", label: "Global Settings", icon: Settings },
  ]

  return (
    <div className="space-y-6">
      {/* Platform Owner Header */}
      <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
              <Crown className="w-4 h-4 text-amber-400" />
              Level 1 — Main Super Admin (Platform Owner)
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              {globalSettings.platformName} — Multi-Tenant SaaS Control Center
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Manage Area Super Admins, Territory Assignments, Retailers, Subscriptions & Global Audit Logs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => openNewAreaModal()}
              variant="secondary"
              className="bg-white/10 text-white hover:bg-white/20 border-white/20"
            >
              <MapPin className="w-4 h-4 mr-1.5" /> Add Area
            </Button>
            <Button
              onClick={() => openSuperAdminModal()}
              className="bg-indigo-500 hover:bg-indigo-400 text-white"
            >
              <Plus className="w-4 h-4 mr-1.5" /> Create Super Admin
            </Button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Area Super Admins</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {activeSuperAdmins} / {superAdmins.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">Across {areas.length} active territories</p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Retailers (Shops)</span>
            <Building2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {activeRetailers} / {retailers.length}
          </div>
          <p className="mt-1 text-xs text-emerald-600">Active tenant storefronts</p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Platform Monthly GMV</span>
            <Globe className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{formatINR(totalGmv)}</div>
          <p className="mt-1 text-xs text-slate-500">Aggregated Retailer billing volume</p>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>SaaS Subscription Revenue</span>
            <CreditCard className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {formatINR(totalSubRevenue)}
          </div>
          <p className="mt-1 text-xs text-slate-500">{payments.length} recorded payments</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b pb-3">
        {tabs.map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <Button
              key={t.id}
              variant={active ? "default" : "ghost"}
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

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Super Admin Onboarding Leaderboard
            </h2>
            <div className="space-y-3">
              {superAdmins.map((sa) => {
                const count = retailers.filter((r) => r.onboardedBySuperAdminId === sa.id).length
                const saGmv = retailers
                  .filter((r) => r.onboardedBySuperAdminId === sa.id)
                  .reduce((s, r) => s + r.monthlySalesGmv, 0)
                return (
                  <div
                    key={sa.id}
                    className="flex items-center justify-between rounded-lg border p-3 bg-slate-50"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{sa.fullName}</div>
                      <div className="text-xs text-slate-500">
                        {sa.accountCode} • {sa.assignedAreaIds.length} Area(s)
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-indigo-700">{count} Retailers</div>
                      <div className="text-xs text-slate-500">GMV: {formatINR(saGmv)}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Recent Platform Audit Events
            </h2>
            <div className="space-y-2.5">
              {activityLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="flex items-start gap-2.5 text-sm border-b pb-2 last:border-0">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900 truncate">{log.summary}</div>
                    <div className="text-xs text-slate-500">
                      {log.actorName} ({log.actorRole}) •{" "}
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "super_admins" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">Area Super Admins</h2>
              <p className="text-xs text-slate-500">
                Create, edit, suspend, delete, and assign 1 or multiple Areas to each Super Admin.
              </p>
            </div>
            <Button onClick={() => openSuperAdminModal()} size="sm">
              <Plus className="w-4 h-4 mr-1" /> New Super Admin
            </Button>
          </div>
          <DataTable
            columns={superAdminColumns}
            data={superAdmins}
            searchPlaceholder="Search Super Admins..."
            emptyTitle="No Super Admins yet"
            emptyDescription="Create an Area Super Admin to start onboarding Retailers."
          />
        </div>
      )}

      {activeTab === "areas" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">Areas & Territories</h2>
              <p className="text-xs text-slate-500">
                Define geographic territories for Area Super Admin assignment.
              </p>
            </div>
            <Button onClick={() => openNewAreaModal()} size="sm">
              <Plus className="w-4 h-4 mr-1" /> Add Area
            </Button>
          </div>
          <DataTable
            columns={areaColumns}
            data={areas}
            searchPlaceholder="Search Areas..."
            emptyTitle="No Areas defined"
            emptyDescription="Add your first territory."
          />
        </div>
      )}

      {activeTab === "retailers" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">All Platform Retailers</h2>
            <p className="text-xs text-slate-500">
              Monitor business performance across all tenants and suspend/activate access immediately.
            </p>
          </div>
          <DataTable
            columns={retailerColumns}
            data={retailers}
            searchPlaceholder="Search Retailers or Owners..."
            emptyTitle="No Retailers found"
            emptyDescription="Area Super Admins can onboard Retailers from their dashboard."
          />
        </div>
      )}

      {activeTab === "subscriptions" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">SaaS Subscriptions & Payments</h2>
              <p className="text-xs text-slate-500">
                Track Retailer plan renewals, billing cycles, and payment receipts.
              </p>
            </div>
            <Button onClick={() => setPayModalOpen(true)} size="sm">
              <Plus className="w-4 h-4 mr-1" /> Record Payment
            </Button>
          </div>
          <DataTable
            columns={paymentColumns}
            data={payments}
            searchPlaceholder="Search receipts or Retailers..."
            emptyTitle="No payments recorded"
            emptyDescription="Record a subscription payment to activate/renew a Retailer plan."
          />
        </div>
      )}

      {activeTab === "activity" && (
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Global Login & Activity Audit Logs</h2>
            <p className="text-xs text-slate-500">
              Immutable platform-wide trail of logins, role/permission changes, suspensions, and onboarding.
            </p>
          </div>
          <DataTable
            columns={logColumns}
            data={activityLogs}
            searchPlaceholder="Search actor or event..."
            emptyTitle="No activity logs"
            emptyDescription="Platform actions will appear here."
          />
        </div>
      )}

      {activeTab === "settings" && (
        <form
          onSubmit={handleSaveGlobalSettings}
          className="rounded-xl border bg-white p-6 shadow-sm space-y-5 max-w-3xl"
        >
          <div>
            <h2 className="text-lg font-semibold">Global Platform Configuration</h2>
            <p className="text-xs text-slate-500">
              Control RJ Tech branding, default subscription pricing, self-signup, and maintenance mode.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-700">Platform Name</label>
              <Input
                value={settingsDraft.platformName}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, platformName: e.target.value }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Support Email</label>
              <Input
                value={settingsDraft.supportEmail}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, supportEmail: e.target.value }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Starter Plan (₹/mo)</label>
              <Input
                type="number"
                value={settingsDraft.starterPlanInr}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, starterPlanInr: Number(e.target.value) }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Growth Plan (₹/mo)</label>
              <Input
                type="number"
                value={settingsDraft.growthPlanInr}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, growthPlanInr: Number(e.target.value) }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Enterprise Plan (₹/mo)</label>
              <Input
                type="number"
                value={settingsDraft.enterprisePlanInr}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, enterprisePlanInr: Number(e.target.value) }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Default Trial Days</label>
              <Input
                type="number"
                value={settingsDraft.defaultTrialDays}
                onChange={(e) =>
                  setSettingsDraft((s) => ({ ...s, defaultTrialDays: Number(e.target.value) }))
                }
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Platform Announcement Banner</label>
            <Input
              value={settingsDraft.announcementBanner}
              onChange={(e) =>
                setSettingsDraft((s) => ({ ...s, announcementBanner: e.target.value }))
              }
            />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border p-3 bg-slate-50">
            <div>
              <div className="text-sm font-medium">Maintenance Mode</div>
              <div className="text-xs text-slate-500">
                Temporarily lock non-owner logins during scheduled upgrades.
              </div>
            </div>
            <Switch
              checked={settingsDraft.maintenanceMode}
              onCheckedChange={(checked) =>
                setSettingsDraft((s) => ({ ...s, maintenanceMode: checked }))
              }
            />
          </div>

          <Button type="submit" className="gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Save Global Settings
          </Button>
        </form>
      )}

      {/* Create/Edit Area Modal */}
      <Dialog open={areaModalOpen} onOpenChange={setAreaModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingAreaId ? "Edit Area" : "Add New Area / Territory"}</DialogTitle>
            <DialogDescription>
              Assign territories to Area Super Admins for strict regional isolation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveArea} className="space-y-3">
            <div>
              <label className="text-xs font-medium">Area / Territory Name *</label>
              <Input
                required
                placeholder="e.g. Salt Lake & New Town"
                value={areaName}
                onChange={(e) => setAreaName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">District *</label>
                <Input
                  required
                  placeholder="North 24 Parganas"
                  value={areaDistrict}
                  onChange={(e) => setAreaDistrict(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium">State *</label>
                <Input
                  required
                  value={areaState}
                  onChange={(e) => setAreaState(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Pincode Prefix</label>
              <Input
                placeholder="7001"
                value={areaPincode}
                onChange={(e) => setAreaPincode(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAreaModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Area</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create/Edit Super Admin Modal */}
      <Dialog open={saModalOpen} onOpenChange={setSaModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingSaId ? "Edit Area Super Admin" : "Create Area Super Admin"}
            </DialogTitle>
            <DialogDescription>
              Assign one or multiple Areas/Territories. Super Admins only see Retailers in their assigned Areas.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSuperAdmin} className="space-y-3">
            {saFormError && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                {saFormError}
              </div>
            )}
            <div>
              <label className="text-xs font-medium">Full Name *</label>
              <Input
                required
                placeholder="e.g. Arindam Sen"
                value={saName}
                onChange={(e) => setSaName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Login Email *</label>
                <Input
                  required
                  type="email"
                  placeholder="name@rjtech.in"
                  value={saEmail}
                  onChange={(e) => setSaEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Phone *</label>
                <Input
                  required
                  placeholder="9830012345"
                  value={saPhone}
                  onChange={(e) => setSaPhone(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium block mb-1.5">
                Assign Areas / Territories (Select 1 or more) *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto rounded-lg border p-2.5">
                {areas.map((area) => {
                  const selected = saAssignedAreas.includes(area.id)
                  return (
                    <label
                      key={area.id}
                      className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs cursor-pointer ${
                        selected
                          ? "border-indigo-500 bg-indigo-50 text-indigo-900 font-medium"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleAreaSelection(area.id)}
                      />
                      <span>{area.name}</span>
                    </label>
                  )
                })}
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Notes</label>
              <Input
                placeholder="Territory responsibilities..."
                value={saNotes}
                onChange={(e) => setSaNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saSaving || saAssignedAreas.length === 0}>
                {saSaving
                  ? "Saving..."
                  : editingSaId
                    ? "Update Super Admin"
                    : "Create Super Admin"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Subscription Payment Modal */}
      <Dialog open={payModalOpen} onOpenChange={setPayModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Subscription Payment</DialogTitle>
            <DialogDescription>
              Log a Retailer SaaS payment and extend their active subscription.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <div>
              <label className="text-xs font-medium">Retailer *</label>
              <select
                className="w-full rounded-md border px-3 py-2 text-sm"
                value={payOrgId}
                onChange={(e) => setPayOrgId(e.target.value)}
              >
                {retailers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.shopName} ({r.accountCode})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Plan</label>
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={payPlan}
                  onChange={(e) => setPayPlan(e.target.value as SubscriptionPlanTier)}
                >
                  <option value="starter">Starter</option>
                  <option value="growth">Growth</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Billing Cycle</label>
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={payCycle}
                  onChange={(e) =>
                    setPayCycle(e.target.value as "monthly" | "quarterly" | "yearly")
                  }
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Amount (₹) *</label>
                <Input
                  type="number"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Payment Mode</label>
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={payMode}
                  onChange={(e) =>
                    setPayMode(e.target.value as "UPI" | "Bank_Transfer" | "Card" | "Cash")
                  }
                >
                  <option value="UPI">UPI</option>
                  <option value="Bank_Transfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Notes</label>
              <Input
                placeholder="Transaction ref / remarks"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Record Payment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

            {createdSaCreds && (
        <Dialog open={Boolean(createdSaCreds)} onOpenChange={() => setCreatedSaCreds(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Send Area Super Admin Invite</DialogTitle>
              <DialogDescription>
                Share the invite link with <strong>{createdSaCreds.fullName}</strong> ({createdSaCreds.accountCode}). If they are new, they will create their own password; if already registered, they will sign in.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border bg-slate-50 p-3 text-xs space-y-1 font-mono">
              <div>Unique ID: <strong>{createdSaCreds.accountCode}</strong></div>
              <div>Email: <strong>{createdSaCreds.email}</strong></div>
              {createdSaCreds.inviteUrl && (
                <div className="truncate">Invite: <strong>{createdSaCreds.inviteUrl}</strong></div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2">
              {createdSaCreds.mailtoUrl && (
                <a
                  href={createdSaCreds.mailtoUrl}
                  className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Open Email App ({createdSaCreds.email})
                </a>
              )}
              {createdSaCreds.whatsappUrl && (
                <a
                  href={createdSaCreds.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Open WhatsApp ({createdSaCreds.phone})
                </a>
              )}
              {createdSaCreds.smsUrl && (
                <a
                  href={createdSaCreds.smsUrl}
                  className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  Open SMS App ({createdSaCreds.phone})
                </a>
              )}
              {createdSaCreds.inviteUrl && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(createdSaCreds.inviteUrl!)
                    toast.add({ title: "Invite link copied to clipboard", type: "success" })
                  }}
                >
                  Copy Invite Link
                </Button>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => setCreatedSaCreds(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {globalSettings.maintenanceMode && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          Maintenance Mode is currently ENABLED. Non-owner logins are restricted.
        </div>
      )}
    </div>
  )
}
