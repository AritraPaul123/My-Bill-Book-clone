"use client"

import * as React from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ColumnDef } from "@tanstack/react-table"
import {
  Settings,
  Building2,
  MapPin,
  Users,
  ShieldCheck,
  Lock,
  UserPlus,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  EyeOff,
  X,
  Link2,
  DatabaseBackup,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Truck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore, type UserRole } from "@/components/layout/layout-store"
import {
  PERMISSION_KEYS,
  type OrganizationSettings,
  type OrgUserMember,
  type PermissionKey,
  type RolePermissionMatrix,
  type StaffCategory,
} from "../types"
import { InviteStaffSchema, type InviteStaffFormValues } from "../schemas"
import {
  getOrgSettingsHydrationAction,
  saveOrgSettingsAction,
  inviteStaffMemberAction,
  updateMemberRoleAction,
  saveRolePermissionsAction,
  saveStaffCategoryAction,
  deleteStaffCategoryAction,
} from "../actions"
import { DataSafetyPanel } from "@/features/backups/components/data-safety-panel"
import { StaffCategoryBuilderModal } from "./staff-category-builder-modal"

const ALL_ROLES: { value: UserRole; label: string }[] = [
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Admin" },
  { value: "partner", label: "Partner" },
  { value: "stock_manager", label: "Stock Manager" },
  { value: "salesman", label: "Salesman" },
  { value: "delivery_boy", label: "Delivery Boy" },
]

const DEFAULT_MATRIX: RolePermissionMatrix = {
  super_admin: {
    create_invoice: true, delete_invoice: true, view_purchase_price: true,
    manage_inventory: true, manage_parties: true, manage_deliveries: true,
    manage_banking: true, record_expenses: true, export_reports: true,
    manage_payroll: true, send_campaigns: true, manage_settings: true,
  },
  admin: {
    create_invoice: true, delete_invoice: true, view_purchase_price: true,
    manage_inventory: true, manage_parties: true, manage_deliveries: true,
    manage_banking: true, record_expenses: true, export_reports: true,
    manage_payroll: true, send_campaigns: true, manage_settings: true,
  },
  partner: {
    create_invoice: true, delete_invoice: false, view_purchase_price: false,
    manage_inventory: true, manage_parties: true, manage_deliveries: true,
    manage_banking: true, record_expenses: true, export_reports: true,
    manage_payroll: false, send_campaigns: true, manage_settings: false,
  },
  stock_manager: {
    create_invoice: false, delete_invoice: false, view_purchase_price: false,
    manage_inventory: true, manage_parties: false, manage_deliveries: false,
    manage_banking: false, record_expenses: false, export_reports: true,
    manage_payroll: false, send_campaigns: false, manage_settings: false,
  },
  salesman: {
    create_invoice: true, delete_invoice: false, view_purchase_price: false,
    manage_inventory: false, manage_parties: true, manage_deliveries: false,
    manage_banking: false, record_expenses: false, export_reports: false,
    manage_payroll: false, send_campaigns: false, manage_settings: false,
  },
  delivery_boy: {
    create_invoice: false, delete_invoice: false, view_purchase_price: false,
    manage_inventory: false, manage_parties: false, manage_deliveries: true,
    manage_banking: false, record_expenses: false, export_reports: false,
    manage_payroll: false, send_campaigns: false, manage_settings: false,
  },
}

const INITIAL_STAFF_CATEGORIES: StaffCategory[] = [
  {
    id: "cat-delivery-rider",
    orgId: "org-1",
    name: "Delivery Rider",
    description: "Dispatches storefront orders, collects COD, and marks deliveries completed.",
    baseRole: "delivery_boy",
    permissions: { ...DEFAULT_MATRIX.delivery_boy },
    color: "sky",
    isSystem: true,
  },
  {
    id: "cat-counter-cashier",
    orgId: "org-1",
    name: "POS Counter Cashier",
    description: "Fast checkout billing and customer lookup without inventory deletion or cost visibility.",
    baseRole: "salesman",
    permissions: { ...DEFAULT_MATRIX.salesman, create_invoice: true, manage_parties: true },
    color: "emerald",
  },
  {
    id: "cat-warehouse-helper",
    orgId: "org-1",
    name: "Warehouse Supervisor",
    description: "Handles bulk stock inward, pack-to-piece unpacking, and stock audits.",
    baseRole: "stock_manager",
    permissions: { ...DEFAULT_MATRIX.stock_manager, manage_inventory: true, manage_deliveries: true },
    color: "amber",
  },
]

const INITIAL_MEMBERS: OrgUserMember[] = [
  { id: "m-1", orgId: "org-1", fullName: "Aritra Paul", email: "owner@techmatrix.in", phone: "9820000001", role: "super_admin", baseSalary: 0, hourlyRate: 0, isActive: true, status: "active", joinedAt: "2024-04-01" },
  { id: "m-2", orgId: "org-1", fullName: "Priya Sharma", email: "priya.admin@techmatrix.in", phone: "9820000002", role: "admin", baseSalary: 45000, hourlyRate: 0, isActive: true, status: "active", joinedAt: "2024-05-10" },
  { id: "m-3", orgId: "org-1", fullName: "Sanya Mehta", email: "sanya@techmatrix.in", phone: "9820777888", role: "partner", baseSalary: 0, hourlyRate: 210, isActive: true, status: "active", joinedAt: "2024-06-01" },
  { id: "m-4", orgId: "org-1", fullName: "Neha Kulkarni", email: "neha.stock@techmatrix.in", phone: "9820333444", role: "stock_manager", staffCategoryId: "cat-warehouse-helper", staffCategoryName: "Warehouse Supervisor", baseSalary: 32000, hourlyRate: 0, isActive: true, status: "active", joinedAt: "2024-06-15" },
  { id: "m-5", orgId: "org-1", fullName: "Rohan Deshmukh", email: "rohan.sales@techmatrix.in", phone: "9820111222", role: "salesman", staffCategoryId: "cat-counter-cashier", staffCategoryName: "POS Counter Cashier", baseSalary: 28000, hourlyRate: 0, isActive: true, status: "active", joinedAt: "2024-07-01" },
  { id: "m-6", orgId: "org-1", fullName: "Vikram Yadav", email: "vikram.delivery@techmatrix.in", phone: "9820555666", role: "delivery_boy", staffCategoryId: "cat-delivery-rider", staffCategoryName: "Delivery Rider", customPermissions: { ...DEFAULT_MATRIX.delivery_boy }, baseSalary: 18500, hourlyRate: 0, isActive: true, status: "active", joinedAt: "2024-08-12" },
]

export function SettingsDashboard() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const isSuperAdmin = activeRole === "super_admin"
  const isAdmin = activeRole === "super_admin" || activeRole === "admin"

  const [activeTab, setActiveTab] = React.useState<"org" | "gps" | "users" | "permissions" | "backups">("org")
  const [settings, setSettings] = React.useState<OrganizationSettings>({
    id: activeBusiness.id,
    name: activeBusiness.name,
    gstin: activeBusiness.gstin ?? "27AABCU9603R1ZX",
    phone: "+91 98200 12345",
    email: "billing@techmatrix.in",
    address: "Unit 402, Trade Centre, Bandra Kurla Complex, Mumbai, Maharashtra 400051",
    stateCode: "27",
    storefrontSlug: activeBusiness.storefrontSlug ?? "techmatrix",
    storefrontEnabled: activeBusiness.storefrontEnabled ?? true,
    showDummyPurchasePrice: true,
    bankName: "HDFC Bank",
    bankAccountNumber: "50200048291034",
    bankIfsc: "HDFC0000240",
    upiId: "techmatrix.hdfc@okhdfcbank",
    officeLat: 19.0760,
    officeLng: 72.8777,
    geofenceRadiusMeters: 100,
  })

  const [members, setMembers] = React.useState<OrgUserMember[]>(INITIAL_MEMBERS)
  const [staffCategories, setStaffCategories] = React.useState<StaffCategory[]>(
    INITIAL_STAFF_CATEGORIES
  )
  const [matrix, setMatrix] = React.useState<RolePermissionMatrix>(DEFAULT_MATRIX)
  const [showInviteModal, setShowInviteModal] = React.useState(false)
  const [editingCategory, setEditingCategory] = React.useState<StaffCategory | null | undefined>(
    undefined
  )
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)
  const [saving, setSaving] = React.useState(false)

  // Hydrate live organization settings, custom staff categories & invitations from Supabase for real UUID orgs
  React.useEffect(() => {
    let active = true
    setSettings((prev) => ({
      ...prev,
      id: activeBusiness.id,
      name: activeBusiness.name,
      gstin: activeBusiness.gstin ?? prev.gstin,
      storefrontSlug: activeBusiness.storefrontSlug ?? prev.storefrontSlug,
      storefrontEnabled: activeBusiness.storefrontEnabled ?? prev.storefrontEnabled,
    }))
    getOrgSettingsHydrationAction(activeBusiness.id).then((res) => {
      if (!active || !res.isLiveDb) return
      if (res.settings) {
        setSettings((prev) => ({ ...prev, ...res.settings }))
      }
      if (res.invitations) {
        setMembers(res.invitations)
      }
      if (res.staffCategories) {
        setStaffCategories(res.staffCategories)
      }
    })
    return () => {
      active = false
    }
  }, [activeBusiness.id, activeBusiness.name, activeBusiness.gstin, activeBusiness.storefrontSlug, activeBusiness.storefrontEnabled])

  const notify = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text })
    setTimeout(() => setFeedback(null), 4000)
  }

  const handleSaveOrgSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const res = await saveOrgSettingsAction(settings, activeRole)
    setSaving(false)
    if (res.success) notify("ok", "Organization settings saved successfully.")
    else notify("err", res.error ?? "Failed to save settings.")
  }

  const handleLocateOffice = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      notify("err", "Browser geolocation not available.")
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSettings((s) => ({
          ...s,
          officeLat: Number(pos.coords.latitude.toFixed(6)),
          officeLng: Number(pos.coords.longitude.toFixed(6)),
        }))
        notify("ok", "Captured current GPS coordinates for office geofence.")
      },
      (err) => notify("err", `Location error: ${err.message}`)
    )
  }

  const handleRoleChange = async (member: OrgUserMember, newRole: UserRole) => {
    const res = await updateMemberRoleAction({
      orgId: activeBusiness.id,
      callerRole: activeRole,
      memberId: member.id,
      currentRole: member.role,
      newRole,
    })
    if (!res.success) {
      notify("err", res.error ?? "Permission denied.")
      return
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, role: newRole } : m))
    )
    notify("ok", `Updated ${member.fullName} to ${newRole.replace("_", " ")}.`)
  }

  const handleTogglePermission = (role: UserRole, perm: PermissionKey) => {
    if (!isAdmin) return
    // Enforce AGENTS.md Rule 2: Non-admins can NEVER view real purchase_price
    if (
      perm === "view_purchase_price" &&
      role !== "super_admin" &&
      role !== "admin"
    ) {
      notify("err", "Security Policy (Rule 2): Real purchase_price cannot be granted to non-admin roles.")
      return
    }
    if ((role === "super_admin" || role === "admin") && !isSuperAdmin) {
      notify("err", "Only a Super Admin can modify Admin/Super Admin permissions.")
      return
    }
    setMatrix((prev) => ({
      ...prev,
      [role]: { ...prev[role], [perm]: !prev[role][perm] },
    }))
  }

  const handleSaveMatrix = async () => {
    const res = await saveRolePermissionsAction(activeBusiness.id, activeRole, matrix)
    if (res.success) notify("ok", "Granular role permissions saved.")
    else notify("err", res.error ?? "Failed to save permissions.")
  }

  const memberColumns: ColumnDef<OrgUserMember>[] = [
    {
      accessorKey: "fullName",
      header: "Staff Member",
      cell: ({ row }) => {
        const m = row.original
        const grantedCount = m.customPermissions
          ? Object.values(m.customPermissions).filter(Boolean).length
          : null
        return (
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-sm">{m.fullName}</span>
              {m.role === "delivery_boy" && (
                <Badge variant="outline" className="text-[10px] gap-1 bg-sky-50 text-sky-700 border-sky-200">
                  <Truck className="h-2.5 w-2.5" /> Delivery
                </Badge>
              )}
              {m.staffCategoryName && (
                <Badge variant="secondary" className="text-[10px]">
                  {m.staffCategoryName}
                </Badge>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {m.email} • {m.phone}
              {grantedCount !== null && (
                <span className="ml-1.5 text-primary font-medium">
                  · {grantedCount} custom access rules
                </span>
              )}
            </div>
          </div>
        )
      },
    },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => {
        const m = row.original
        const lockedForCaller =
          !isAdmin || ((m.role === "super_admin" || m.role === "admin") && !isSuperAdmin)

        return (
          <div className="flex items-center gap-1.5">
            <select
              value={m.role}
              disabled={lockedForCaller}
              onChange={(e) => handleRoleChange(m, e.target.value as UserRole)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium disabled:opacity-60"
            >
              {ALL_ROLES.map((r) => {
                const optionLocked =
                  (r.value === "admin" || r.value === "super_admin") && !isSuperAdmin
                return (
                  <option key={r.value} value={r.value} disabled={optionLocked}>
                    {r.label}{optionLocked ? " (Super Admin only)" : ""}
                  </option>
                )
              })}
            </select>
            {lockedForCaller && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
          </div>
        )
      },
    },
    {
      accessorKey: "baseSalary",
      header: "Compensation",
      cell: ({ row }) => (
        <span className="text-xs tabular-nums">
          {row.original.hourlyRate > 0
            ? `${formatINR(row.original.hourlyRate)}/hr`
            : row.original.baseSalary > 0
              ? `${formatINR(row.original.baseSalary, { showDecimals: false })}/mo`
              : "Owner / Partner"}
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const m = row.original
        const copyInviteLink = async () => {
          const token = m.inviteToken ?? `demo-inv-${m.id}`
          const url = `${window.location.origin}/invite/${token}`
          try {
            await navigator.clipboard.writeText(url)
            notify("ok", `Copied invite link for ${m.fullName}: /invite/${token}`)
          } catch {
            notify("ok", `Invite URL: ${url}`)
          }
        }
        return (
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={
                m.status === "active"
                  ? "text-emerald-700 border-emerald-300 bg-emerald-50 text-xs"
                  : "text-blue-700 border-blue-300 bg-blue-50 text-xs"
              }
            >
              {m.status === "active" ? "Active" : "Invited"}
            </Badge>
            {m.status === "invited" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyInviteLink}
                className="h-7 px-2 text-[11px] gap-1"
              >
                <Link2 className="h-3 w-3" /> Copy Link
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Settings className="h-6 w-6 text-primary" />
            Settings &amp; Unlimited User Management
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            GST &amp; Bank Profile · Dummy Purchase Price Control · Office GPS · Unlimited Staff RBAC
          </p>
        </div>
        <Badge variant="outline" className="gap-1.5 self-start">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          Signed in as: <strong className="capitalize">{activeRole.replace("_", " ")}</strong>
        </Badge>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-lg border p-3 text-sm flex items-center gap-2 ${feedback.type === "ok"
            ? "border-emerald-300 bg-emerald-50 text-emerald-900"
            : "border-red-300 bg-red-50 text-red-900"
            }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
          )}
          {feedback.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-muted w-fit">
        {(
          [
            { id: "org", label: "GST, Bank & Pricing", icon: Building2 },
            { id: "gps", label: "Office GPS Geofence", icon: MapPin },
            { id: "users", label: `Unlimited Users (${members.length})`, icon: Users },
            { id: "permissions", label: "Role Permission Matrix", icon: ShieldCheck },
            { id: "backups", label: "Data Safety & Backups", icon: DatabaseBackup },
          ] as const
        ).map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${activeTab === t.id
                ? "bg-background shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* ===================== TAB 1: ORG, GST, BANK & DUMMY PRICE ===================== */}
      {activeTab === "org" && (
        <form onSubmit={handleSaveOrgSettings} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Business & GST */}
            <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
              <h2 className="text-base font-semibold">Organization &amp; GST Details</h2>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Business Legal Name *</label>
                  <Input
                    value={settings.name}
                    onChange={(e) => setSettings({ ...settings, name: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">GSTIN</label>
                    <Input
                      value={settings.gstin}
                      onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
                      className="font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Phone</label>
                    <Input
                      value={settings.phone}
                      onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Registered Address</label>
                  <Input
                    value={settings.address}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 items-center pt-1">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Public Storefront Slug</label>
                    <Input
                      value={settings.storefrontSlug}
                      onChange={(e) => setSettings({ ...settings, storefrontSlug: e.target.value })}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between border rounded-lg p-2.5 mt-4">
                    <span className="text-xs font-medium">Public Storefront</span>
                    <Switch
                      checked={settings.storefrontEnabled}
                      onCheckedChange={(v) => setSettings({ ...settings, storefrontEnabled: v })}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bank Details & Dummy Purchase Price Security Toggle */}
            <div className="space-y-6">
              <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
                <h2 className="text-base font-semibold">Invoice Bank &amp; UPI Details</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Bank Name</label>
                    <Input
                      value={settings.bankName}
                      onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">IFSC Code</label>
                    <Input
                      value={settings.bankIfsc}
                      onChange={(e) => setSettings({ ...settings, bankIfsc: e.target.value.toUpperCase() })}
                      className="font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Account Number</label>
                    <Input
                      value={settings.bankAccountNumber}
                      onChange={(e) => setSettings({ ...settings, bankAccountNumber: e.target.value })}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">UPI ID (for QR)</label>
                    <Input
                      value={settings.upiId}
                      onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* show_dummy_purchase_price toggle */}
              <div className="rounded-xl border border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 p-5 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-semibold text-sm flex items-center gap-1.5">
                      <EyeOff className="h-4 w-4 text-amber-600" />
                      Show Dummy Purchase Price to Staff (<code>show_dummy_purchase_price</code>)
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Real <code>purchase_price</code> is strictly masked server-side for Salesman, Stock Manager, and Partner roles. Enabling this displays an approximate bargaining floor (<code>dummy_purchase_price</code>) without ever exposing invoice cost.
                    </p>
                  </div>
                  <Switch
                    checked={settings.showDummyPurchasePrice}
                    onCheckedChange={(v) =>
                      setSettings({ ...settings, showDummyPurchasePrice: v })
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !isAdmin}>
              {saving ? "Saving…" : "Save Organization Settings"}
            </Button>
          </div>
        </form>
      )}

      {/* ===================== TAB 2: OFFICE GPS GEOFENCE ===================== */}
      {activeTab === "gps" && (
        <form onSubmit={handleSaveOrgSettings} className="rounded-xl border bg-card p-6 shadow-sm max-w-2xl space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Office GPS Coordinates &amp; Attendance Radius</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Used by the server-side Haversine geofence check during staff check-in/out.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handleLocateOffice} className="gap-1.5">
              <Navigation className="h-3.5 w-3.5" /> Use Current Location
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">Office Latitude</label>
              <Input
                type="number"
                step="0.000001"
                value={settings.officeLat}
                onChange={(e) => setSettings({ ...settings, officeLat: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Office Longitude</label>
              <Input
                type="number"
                step="0.000001"
                value={settings.officeLng}
                onChange={(e) => setSettings({ ...settings, officeLng: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Geofence Radius (Meters)</label>
              <Input
                type="number"
                min={20}
                max={5000}
                value={settings.geofenceRadiusMeters}
                onChange={(e) =>
                  setSettings({ ...settings, geofenceRadiusMeters: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving || !isAdmin}>
              {saving ? "Saving…" : "Save Geofence Configuration"}
            </Button>
          </div>
        </form>
      )}

      {/* ===================== TAB 3: UNLIMITED USERS & CUSTOM STAFF CATEGORY BUILDER ===================== */}
      {activeTab === "users" && (
        <div className="space-y-5">
          {/* Custom Staff Category Builder Section */}
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  Custom Staff Categories Builder
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Build custom staff categories (e.g. Delivery Rider, Counter Cashier, Warehouse Helper) with tailored selectable access presets.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={!isAdmin}
                onClick={() => setEditingCategory(null)}
                className="gap-1.5 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" /> New Staff Category
              </Button>
            </div>

            {staffCategories.length === 0 ? (
              <div className="text-xs text-muted-foreground rounded-lg border border-dashed p-4 text-center">
                No custom staff categories yet. Click <strong>New Staff Category</strong> to build your first custom role template.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {staffCategories.map((cat) => {
                  const enabledCount = Object.values(cat.permissions ?? {}).filter(Boolean).length
                  return (
                    <div
                      key={cat.id}
                      className="rounded-lg border bg-background p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate">{cat.name}</span>
                          <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                            {cat.baseRole.replace("_", " ")}
                          </Badge>
                        </div>
                        {cat.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {cat.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t">
                        <span className="text-[11px] font-medium text-primary">
                          {enabledCount} / {PERMISSION_KEYS.length} access permissions
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!isAdmin}
                            className="h-7 w-7 p-0"
                            title="Edit Category"
                            onClick={() => setEditingCategory(cat)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!isAdmin}
                            className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                            title="Delete Category"
                            onClick={async () => {
                              const res = await deleteStaffCategoryAction(
                                activeBusiness.id,
                                activeRole,
                                cat.id
                              )
                              if (res.success) {
                                setStaffCategories((prev) => prev.filter((c) => c.id !== cat.id))
                                notify("ok", `Deleted staff category "${cat.name}".`)
                              } else {
                                notify("err", res.error ?? "Failed to delete category.")
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Unlimited Staff Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border bg-card p-4">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold">Unlimited Staff &amp; Delivery Team</div>
              <p className="text-xs text-muted-foreground">
                Add unlimited staff (including <strong>Delivery Boy</strong> and custom categories) with selectable per-staff access. <strong>Only Super Admin</strong> can create or edit Admin accounts.
              </p>
            </div>
            <Button size="sm" disabled={!isAdmin} onClick={() => setShowInviteModal(true)} className="gap-1.5 shrink-0">
              <UserPlus className="h-4 w-4" /> Add / Invite Staff
            </Button>
          </div>

          <DataTable
            columns={memberColumns}
            data={members}
            searchPlaceholder="Search staff name, email, role, category…"
          />
        </div>
      )}

      {/* ===================== TAB 4: GRANULAR PERMISSION MATRIX ===================== */}
      {activeTab === "permissions" && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4 overflow-x-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Granular Role Permissions</h2>
              <p className="text-xs text-muted-foreground">
                Configure module capabilities per role. Real purchase price access is hardware-locked off for non-admin roles.
              </p>
            </div>
            <Button size="sm" disabled={!isAdmin} onClick={handleSaveMatrix}>
              Save Permission Matrix
            </Button>
          </div>

          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="p-2.5 text-left font-semibold">Permission</th>
                {ALL_ROLES.map((r) => (
                  <th key={r.value} className="p-2.5 text-center font-semibold whitespace-nowrap">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {PERMISSION_KEYS.map((perm) => (
                <tr key={perm.key} className="hover:bg-muted/20">
                  <td className="p-2.5 font-medium">
                    {perm.label}
                    {"adminOnly" in perm && perm.adminOnly && (
                      <Badge variant="outline" className="ml-2 text-[10px] text-amber-700 border-amber-300">
                        Rule 2 Locked
                      </Badge>
                    )}
                  </td>
                  {ALL_ROLES.map((r) => {
                    const checked = matrix[r.value][perm.key]
                    const isRule2Locked =
                      perm.key === "view_purchase_price" &&
                      r.value !== "super_admin" &&
                      r.value !== "admin"
                    const disabled =
                      !isAdmin ||
                      isRule2Locked ||
                      ((r.value === "super_admin" || r.value === "admin") && !isSuperAdmin)
                    return (
                      <td key={r.value} className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isRule2Locked ? false : checked}
                          disabled={disabled}
                          onChange={() => handleTogglePermission(r.value, perm.key)}
                          className="h-4 w-4 rounded border-input accent-primary disabled:opacity-40 cursor-pointer"
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================== TAB 5: DATA SAFETY, SOFT-DELETES & BACKUPS ===================== */}
      {activeTab === "backups" && (
        <DataSafetyPanel
          orgId={activeBusiness.id}
          orgName={activeBusiness.name}
          callerRole={activeRole}
          onNotify={notify}
        />
      )}

      {/* ===================== CUSTOM STAFF CATEGORY BUILDER MODAL ===================== */}
      {editingCategory !== undefined && (
        <StaffCategoryBuilderModal
          initialCategory={editingCategory}
          isSuperAdmin={isSuperAdmin}
          defaultMatrix={matrix}
          onClose={() => setEditingCategory(undefined)}
          onSave={async (payload) => {
            const res = await saveStaffCategoryAction({
              orgId: activeBusiness.id,
              callerRole: activeRole,
              ...payload,
            })
            if (!res.success || !res.category) {
              notify("err", res.error ?? "Failed to save custom staff category.")
              return
            }
            setStaffCategories((prev) => {
              const exists = prev.some((c) => c.id === res.category!.id)
              return exists
                ? prev.map((c) => (c.id === res.category!.id ? res.category! : c))
                : [res.category!, ...prev]
            })
            setEditingCategory(undefined)
            notify("ok", `Saved custom staff category "${res.category.name}".`)
          }}
        />
      )}

      {/* ===================== CUSTOM STAFF ADD / INVITE MODAL ===================== */}
      {showInviteModal && (
        <InviteStaffModal
          orgId={activeBusiness.id}
          callerRole={activeRole}
          isSuperAdmin={isSuperAdmin}
          staffCategories={staffCategories}
          defaultMatrix={matrix}
          onClose={() => setShowInviteModal(false)}
          onOpenCategoryBuilder={() => {
            setShowInviteModal(false)
            setEditingCategory(null)
          }}
          onInvited={async (values, customPermissions) => {
            const res = await inviteStaffMemberAction({
              orgId: activeBusiness.id,
              callerRole: activeRole,
              ...values,
              customPermissions,
            })
            if (!res.success) {
              notify("err", res.error ?? "Invite failed")
              return
            }
            const matchedCat = staffCategories.find((c) => c.id === values.staffCategoryId)
            setMembers((prev) => [
              {
                id: `m-${Date.now()}`,
                orgId: activeBusiness.id,
                fullName: values.fullName,
                email: values.email,
                phone: values.phone,
                role: values.role,
                staffCategoryId: matchedCat?.id ?? null,
                staffCategoryName: matchedCat?.name ?? null,
                customPermissions,
                baseSalary: values.baseSalary,
                hourlyRate: values.hourlyRate,
                isActive: true,
                status: "invited",
                joinedAt: new Date().toISOString().split("T")[0],
                inviteToken: res.inviteToken,
              },
              ...prev,
            ])
            setShowInviteModal(false)
            notify(
              "ok",
              `Staff member ${values.fullName} added (${matchedCat?.name ?? values.role.replace("_", " ")}). Click "Copy Link" to share their /invite URL.`
            )
          }}
        />
      )}
    </div>
  )
}

function InviteStaffModal({
  orgId,
  callerRole,
  isSuperAdmin,
  staffCategories,
  defaultMatrix,
  onClose,
  onOpenCategoryBuilder,
  onInvited,
}: {
  orgId: string
  callerRole: UserRole
  isSuperAdmin: boolean
  staffCategories: StaffCategory[]
  defaultMatrix: RolePermissionMatrix
  onClose: () => void
  onOpenCategoryBuilder: () => void
  onInvited: (
    values: InviteStaffFormValues,
    customPermissions: Record<PermissionKey, boolean>
  ) => Promise<void>
}) {
  const form = useForm<InviteStaffFormValues>({
    resolver: zodResolver(InviteStaffSchema) as unknown as Resolver<InviteStaffFormValues>,
    defaultValues: {
      fullName: "",
      email: "",
      phone: "",
      role: "salesman",
      staffCategoryId: "",
      baseSalary: 0,
      hourlyRate: 0,
    },
  })

  const selectedRole = form.watch("role")
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>("")
  const [customPerms, setCustomPerms] = React.useState<Record<PermissionKey, boolean>>({
    ...defaultMatrix.salesman,
  })

  const applyCategory = (catId: string) => {
    setSelectedCategoryId(catId)
    form.setValue("staffCategoryId", catId || null)
    const cat = staffCategories.find((c) => c.id === catId)
    if (cat) {
      form.setValue("role", cat.baseRole)
      setCustomPerms({
        ...defaultMatrix[cat.baseRole],
        ...cat.permissions,
        ...(cat.baseRole !== "admin" && cat.baseRole !== "super_admin"
          ? { view_purchase_price: false }
          : {}),
      })
    }
  }

  const applyRole = (nextRole: UserRole) => {
    form.setValue("role", nextRole)
    setSelectedCategoryId("")
    form.setValue("staffCategoryId", null)
    const preset = { ...defaultMatrix[nextRole] }
    if (nextRole !== "admin" && nextRole !== "super_admin") {
      preset.view_purchase_price = false
    }
    setCustomPerms(preset)
  }

  const togglePerm = (key: PermissionKey) => {
    if (key === "view_purchase_price" && selectedRole !== "admin" && selectedRole !== "super_admin") {
      return
    }
    setCustomPerms((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const enabledCount = Object.values(customPerms).filter(Boolean).length

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-xl p-6 space-y-4 my-8 border">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-semibold">Add Custom Staff Member</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Assign a built-in role (including Delivery Boy) or custom staff category and fine-tune selectable access.
            </p>
          </div>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form
          onSubmit={form.handleSubmit((vals) => onInvited(vals, customPerms))}
          className="space-y-3.5"
          data-org={orgId}
          data-role={callerRole}
        >
          <div className="space-y-1">
            <label className="text-xs font-medium">Full Name *</label>
            <Input placeholder="e.g. Amit Verma" {...form.register("fullName")} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Email *</label>
              <Input type="email" placeholder="amit@store.in" {...form.register("email")} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Phone *</label>
              <Input placeholder="9820123456" {...form.register("phone")} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Custom Staff Category</label>
                <button
                  type="button"
                  onClick={onOpenCategoryBuilder}
                  className="text-[11px] text-primary hover:underline font-medium"
                >
                  + Build Category
                </button>
              </div>
              <select
                value={selectedCategoryId}
                onChange={(e) => applyCategory(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— None (Use Built-in Role) —</option>
                {staffCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.baseRole.replace("_", " ")})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">System Base Role *</label>
              <select
                value={selectedRole}
                onChange={(e) => applyRole(e.target.value as UserRole)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {ALL_ROLES.map((r) => {
                  const locked = (r.value === "admin" || r.value === "super_admin") && !isSuperAdmin
                  return (
                    <option key={r.value} value={r.value} disabled={locked}>
                      {r.label}{locked ? " (Super Admin only)" : ""}
                    </option>
                  )
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Monthly Salary (₹)</label>
              <Input type="number" min={0} {...form.register("baseSalary", { valueAsNumber: true })} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Hourly Rate (₹/hr)</label>
              <Input type="number" min={0} {...form.register("hourlyRate", { valueAsNumber: true })} />
            </div>
          </div>

          {/* Selectable Per-Staff Access */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                Selectable Staff Access ({enabledCount} / {PERMISSION_KEYS.length})
              </label>
              <span className="text-[10px] text-muted-foreground">
                Customize per staff member
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
              {PERMISSION_KEYS.map((perm) => {
                const isRule2Locked =
                  perm.key === "view_purchase_price" &&
                  selectedRole !== "admin" &&
                  selectedRole !== "super_admin"
                const checked = isRule2Locked ? false : Boolean(customPerms[perm.key])
                return (
                  <label
                    key={perm.key}
                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                      isRule2Locked
                        ? "bg-muted/40 text-muted-foreground cursor-not-allowed opacity-70"
                        : checked
                          ? "border-primary/40 bg-primary/5 cursor-pointer"
                          : "hover:bg-muted/30 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isRule2Locked}
                        onChange={() => togglePerm(perm.key)}
                        className="h-3.5 w-3.5 rounded border-input accent-primary"
                      />
                      <span className="truncate">{perm.label}</span>
                    </div>
                    {isRule2Locked && <Lock className="h-3 w-3 text-amber-600 shrink-0" />}
                  </label>
                )
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit">Add Staff &amp; Generate Invite</Button>
          </div>
        </form>
      </div>
    </div>
  )
}
