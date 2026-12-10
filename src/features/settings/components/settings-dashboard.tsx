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
  Eye,
  EyeOff,
  X,
  DatabaseBackup,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Truck,
  ArchiveRestore,
  Store,
  Send,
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
  updateStaffMemberAction,
  toggleSuperAdminVisibilityAction,
  removeStaffMemberAction,
  updateMemberRoleAction,
  saveRolePermissionsAction,
  saveStaffCategoryAction,
  deleteStaffCategoryAction,
} from "../actions"
import { DataSafetyPanel } from "@/features/backups/components/data-safety-panel"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import {
  applyRecoveryDelta,
  useRecycleBinStore,
} from "@/features/backups/hooks/use-recycle-bin-store"
import { StaffCategoryBuilderModal } from "./staff-category-builder-modal"
import { usePlatformStore } from "@/features/platform/hooks/use-platform-store"
import { saveRetailerBranchAction } from "@/features/platform/actions"
import type { RetailerBranch } from "@/features/platform/types"

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ALL_ROLES: { value: UserRole; label: string }[] = [
  { value: "main_super_admin", label: "Main Super Admin" },
  { value: "super_admin", label: "Area Super Admin" },
  { value: "admin", label: "Retailer Admin" },
  { value: "partner", label: "Partner" },
  { value: "store_manager", label: "Store Manager" },
  { value: "stock_manager", label: "Stock Manager" },
  { value: "salesman", label: "Sales Staff / Cashier" },
  { value: "delivery_boy", label: "Delivery Boy" },
]

const DEFAULT_MATRIX: RolePermissionMatrix = {
  main_super_admin: {
    create_invoice: true, delete_invoice: true, view_purchase_price: true,
    manage_inventory: true, manage_parties: true, manage_deliveries: true,
    manage_banking: true, record_expenses: true, export_reports: true,
    manage_payroll: true, send_campaigns: true, manage_settings: true,
  },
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
  store_manager: {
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

const INITIAL_STAFF_CATEGORIES: StaffCategory[] = []

const INITIAL_MEMBERS: OrgUserMember[] = []

export function SettingsDashboard() {
  const { activeBusiness, activeRole, authUser } = useLayoutStore()
  const isSuperAdmin =
    activeRole === "main_super_admin" || activeRole === "super_admin"
  const isAdmin = isSuperAdmin || activeRole === "admin"
  const isRealOrg = UUID_REGEX.test(activeBusiness.id)

  const { buckets, ensureHydrated, archiveRecords } = useRecycleBinStore()
  const {
    branches: allBranches,
    saveBranch: savePlatformBranch,
    toggleBranchActive,
  } = usePlatformStore()
  const orgBranches = React.useMemo(
    () => allBranches.filter((b) => b.orgId === activeBusiness.id),
    [allBranches, activeBusiness.id]
  )

  const [activeTab, setActiveTab] = React.useState<
    "org" | "branches" | "gps" | "users" | "permissions" | "backups"
  >("org")
  const [branchModalOpen, setBranchModalOpen] = React.useState(false)
  const [editingBranch, setEditingBranch] = React.useState<RetailerBranch | null>(null)
  const [brName, setBrName] = React.useState("")
  const [brCode, setBrCode] = React.useState("")
  const [brAddress, setBrAddress] = React.useState("")
  const [brPhone, setBrPhone] = React.useState("")
  const [brManager, setBrManager] = React.useState("")
  const [brIsMain, setBrIsMain] = React.useState(false)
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

  const [baseMembers, setBaseMembers] = React.useState<OrgUserMember[]>(INITIAL_MEMBERS)
  const [liveCallerCanViewSa, setLiveCallerCanViewSa] = React.useState<boolean | null>(null)
  const [simulatedMemberId, setSimulatedMemberId] = React.useState<string>("")
  const [staffCategories, setStaffCategories] = React.useState<StaffCategory[]>(
    INITIAL_STAFF_CATEGORIES
  )
  const [matrix, setMatrix] = React.useState<RolePermissionMatrix>(DEFAULT_MATRIX)
  const [showInviteModal, setShowInviteModal] = React.useState(false)
  const [editingMember, setEditingMember] = React.useState<OrgUserMember | null>(null)
  const [pendingInviteShare, setPendingInviteShare] = React.useState<{
    fullName: string
    email: string
    phone: string
    inviteUrl: string
    mailtoUrl: string
    smsUrl: string
    whatsappUrl: string
  } | null>(null)
  const [showRecycleModal, setShowRecycleModal] = React.useState(false)
  const [editingCategory, setEditingCategory] = React.useState<StaffCategory | null | undefined>(
    undefined
  )
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)
  const [saving, setSaving] = React.useState(false)

  const persistDemoMembers = React.useCallback(
    (next: OrgUserMember[]) => {
      if (isRealOrg || typeof window === "undefined") return
      try {
        window.localStorage.setItem(
          `mybillbook_members_${activeBusiness.id}`,
          JSON.stringify(next)
        )
      } catch {
        // ignore storage quota errors
      }
    },
    [activeBusiness.id, isRealOrg]
  )

  // Hydrate persisted Demo members or live Supabase members/categories
  React.useEffect(() => {
    let active = true
    ensureHydrated(activeBusiness.id, isRealOrg)
    setSettings((prev) => ({
      ...prev,
      id: activeBusiness.id,
      name: activeBusiness.name,
      gstin: activeBusiness.gstin ?? prev.gstin,
      storefrontSlug: activeBusiness.storefrontSlug ?? prev.storefrontSlug,
      storefrontEnabled: activeBusiness.storefrontEnabled ?? prev.storefrontEnabled,
    }))

    if (!isRealOrg) {
      setLiveCallerCanViewSa(null)
      if (typeof window !== "undefined") {
        try {
          const saved = window.localStorage.getItem(`mybillbook_members_${activeBusiness.id}`)
          if (saved) {
            const parsed = JSON.parse(saved) as OrgUserMember[]
            setBaseMembers(
              parsed.map((m) => ({
                ...m,
                canViewSuperAdmin:
                  m.role === "super_admin" ? true : Boolean(m.canViewSuperAdmin),
              }))
            )
            return
          }
        } catch {
          // ignore
        }
      }
      setBaseMembers(
        INITIAL_MEMBERS.map((m) => ({ ...m, orgId: activeBusiness.id }))
      )
      return
    }

    getOrgSettingsHydrationAction(activeBusiness.id).then((res) => {
      if (!active || !res.isLiveDb) return
      if (res.settings) {
        setSettings((prev) => ({ ...prev, ...res.settings }))
      }
      if (res.invitations) {
        setBaseMembers(res.invitations)
      }
      if (res.staffCategories) {
        setStaffCategories(res.staffCategories)
      }
      if (res.callerCanViewSuperAdmin !== undefined) {
        setLiveCallerCanViewSa(res.callerCanViewSuperAdmin)
      }
    })
    return () => {
      active = false
    }
  }, [
    activeBusiness.id,
    activeBusiness.name,
    activeBusiness.gstin,
    activeBusiness.storefrontSlug,
    activeBusiness.storefrontEnabled,
    isRealOrg,
    ensureHydrated,
  ])

  // Apply Recycle Bin delta so soft-deleted staff stay archived and restored staff reappear immediately
  const allActiveMembers = React.useMemo(
    () => applyRecoveryDelta(buckets[activeBusiness.id], "staff_invitations", baseMembers),
    [buckets, activeBusiness.id, baseMembers]
  )

  // Members matching current simulated role (for Demo Mode stealth verification)
  const matchingRoleMembers = React.useMemo(
    () => allActiveMembers.filter((m) => m.role === activeRole && m.isActive),
    [allActiveMembers, activeRole]
  )

  React.useEffect(() => {
    if (matchingRoleMembers.length === 0) {
      setSimulatedMemberId("")
      return
    }
    if (!matchingRoleMembers.some((m) => m.id === simulatedMemberId)) {
      setSimulatedMemberId(matchingRoleMembers[0].id)
    }
  }, [matchingRoleMembers, simulatedMemberId])

  const activeSimulatedMember = React.useMemo(
    () => matchingRoleMembers.find((m) => m.id === simulatedMemberId) ?? matchingRoleMembers[0] ?? null,
    [matchingRoleMembers, simulatedMemberId]
  )

  /**
   * Determines whether the current viewer is permitted to see Super Admin accounts.
   * - Super Admin always sees themselves.
   * - In Live DB mode: enforced server-side via `callerCanViewSuperAdmin`.
   * - In Demo Mode: uses the active member's `canViewSuperAdmin` flag set by Super Admin.
   */
  const viewerCanSeeSuperAdmin = React.useMemo(() => {
    if (isSuperAdmin) return true
    if (isRealOrg && liveCallerCanViewSa !== null) return liveCallerCanViewSa
    if (activeSimulatedMember) return Boolean(activeSimulatedMember.canViewSuperAdmin)
    return false
  }, [isSuperAdmin, isRealOrg, liveCallerCanViewSa, activeSimulatedMember])

  const visibleMembers = React.useMemo(
    () =>
      viewerCanSeeSuperAdmin
        ? allActiveMembers
        : allActiveMembers.filter((m) => m.role !== "super_admin"),
    [allActiveMembers, viewerCanSeeSuperAdmin]
  )

  const subordinateMembers = React.useMemo(
    () => allActiveMembers.filter((m) => m.role !== "super_admin"),
    [allActiveMembers]
  )

  const allowedSubordinateCount = React.useMemo(
    () => subordinateMembers.filter((m) => Boolean(m.canViewSuperAdmin)).length,
    [subordinateMembers]
  )

  const deletedStaffCount = React.useMemo(
    () =>
      (buckets[activeBusiness.id]?.records ?? []).filter(
        (r) => r.entityTable === "staff_invitations"
      ).length,
    [buckets, activeBusiness.id]
  )

  const visibleRoleOptions = React.useMemo(
    () =>
      viewerCanSeeSuperAdmin
        ? ALL_ROLES
        : ALL_ROLES.filter((r) => r.value !== "super_admin"),
    [viewerCanSeeSuperAdmin]
  )

  const notify = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text })
    setTimeout(() => setFeedback(null), 4000)
  }

  const updateMembersState = (updater: (prev: OrgUserMember[]) => OrgUserMember[]) => {
    setBaseMembers((prev) => {
      const next = updater(prev)
      persistDemoMembers(next)
      return next
    })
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
    updateMembersState((prev) =>
      prev.map((m) =>
        m.id === member.id
          ? {
              ...m,
              role: newRole,
              canViewSuperAdmin: newRole === "super_admin" ? true : m.canViewSuperAdmin,
            }
          : m
      )
    )
    notify("ok", `Updated ${member.fullName} to ${newRole.replace("_", " ")}.`)
  }

  const handleToggleMemberSeeSuperAdmin = async (
    member: OrgUserMember,
    nextVal: boolean
  ) => {
    if (!isSuperAdmin || member.role === "super_admin") return
    const res = await toggleSuperAdminVisibilityAction({
      orgId: activeBusiness.id,
      callerRole: activeRole,
      memberIds: [member.id],
      canViewSuperAdmin: nextVal,
    })
    if (!res.success) {
      notify("err", res.error ?? "Only Super Admin can change visibility.")
      return
    }
    updateMembersState((prev) =>
      prev.map((m) =>
        m.id === member.id ? { ...m, canViewSuperAdmin: nextVal } : m
      )
    )
    notify(
      "ok",
      nextVal
        ? `${member.fullName} can now see Super Admin.`
        : `Super Admin is now hidden from ${member.fullName} (Stealth Mode).`
    )
  }

  const handleBulkToggleSuperAdminVisibility = async (nextVal: boolean) => {
    if (!isSuperAdmin || subordinateMembers.length === 0) return
    const targetIds = subordinateMembers.map((m) => m.id)
    const res = await toggleSuperAdminVisibilityAction({
      orgId: activeBusiness.id,
      callerRole: activeRole,
      memberIds: targetIds,
      canViewSuperAdmin: nextVal,
    })
    if (!res.success) {
      notify("err", res.error ?? "Only Super Admin can change visibility.")
      return
    }
    updateMembersState((prev) =>
      prev.map((m) =>
        m.role === "super_admin" ? m : { ...m, canViewSuperAdmin: nextVal }
      )
    )
    notify(
      "ok",
      nextVal
        ? `Allowed all ${subordinateMembers.length} subordinate members to see Super Admin.`
        : `Hidden Super Admin from all ${subordinateMembers.length} subordinate members.`
    )
  }

  const handleRemoveStaff = async (member: OrgUserMember) => {
    if (member.role === "super_admin") {
      notify("err", "Super Admin owner account cannot be deleted.")
      return
    }
    if (member.role === "admin" && !isSuperAdmin) {
      notify("err", "Only Super Admin can remove an Admin account.")
      return
    }
    const ok = window.confirm(
      `Move "${member.fullName}" to Recycle Bin? You can restore this staff member anytime from the Recycle Bin.`
    )
    if (!ok) return

    const res = await removeStaffMemberAction({
      orgId: activeBusiness.id,
      callerRole: activeRole,
      memberId: member.id,
      targetRole: member.role,
      reason: "Removed from Team & Staff",
    })
    if (!res.success) {
      notify("err", res.error ?? "Failed to remove staff member.")
      return
    }

    const nowIso = new Date().toISOString()
    archiveRecords(activeBusiness.id, [
      {
        id: member.id,
        orgId: activeBusiness.id,
        entityTable: "staff_invitations",
        entityLabel: `${member.fullName} (${member.email})`,
        amountOrStockSummary: `Role: ${member.role.replace("_", " ")}`,
        deletedAt: nowIso,
        deletedBy: isSuperAdmin ? "Super Admin" : "Admin",
        deleteReason: "Removed from Team & Staff",
        payload: member,
      },
    ])
    updateMembersState((prev) => prev.filter((m) => m.id !== member.id))
    notify("ok", `Moved "${member.fullName}" to Recycle Bin. Click Recycle Bin to restore if needed.`)
  }

  const handleTogglePermission = (role: UserRole, perm: PermissionKey) => {
    if (!isAdmin) return
    if (
      perm === "view_purchase_price" &&
      role !== "main_super_admin" &&
      role !== "super_admin" &&
      role !== "admin"
    ) {
      notify("err", "Security Policy (Rule 2): Real purchase_price cannot be granted to non-admin roles.")
      return
    }
    if (
      (role === "main_super_admin" || role === "super_admin" || role === "admin") &&
      !isSuperAdmin
    ) {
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

  const memberColumns = React.useMemo<ColumnDef<OrgUserMember>[]>(() => {
    const cols: ColumnDef<OrgUserMember>[] = [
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
                {m.role === "super_admin" && (
                  <Badge variant="outline" className="text-[10px] bg-violet-50 text-violet-700 border-violet-200">
                    Super Admin
                  </Badge>
                )}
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
                {visibleRoleOptions.map((r) => {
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
    ]

    // Strictly Super-Admin-Only Column: toggle whether each created member can see Super Admin
    if (isSuperAdmin) {
      cols.push({
        id: "canViewSuperAdmin",
        header: "Can See Super Admin",
        cell: ({ row }) => {
          const m = row.original
          if (m.role === "super_admin") {
            return (
              <Badge variant="outline" className="text-[11px] bg-violet-50 text-violet-700 border-violet-200">
                Owner (Self)
              </Badge>
            )
          }
          const allowed = Boolean(m.canViewSuperAdmin)
          return (
            <div className="flex items-center gap-2">
              <Switch
                checked={allowed}
                onCheckedChange={(val) => handleToggleMemberSeeSuperAdmin(m, val)}
              />
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium ${
                  allowed ? "text-emerald-700" : "text-muted-foreground"
                }`}
              >
                {allowed ? (
                  <>
                    <Eye className="h-3.5 w-3.5 text-emerald-600" /> Can see you
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5 text-amber-600" /> Hidden
                  </>
                )}
              </span>
            </div>
          )
        },
      })
    }

    cols.push(
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const m = row.original
          const openInviteModal = () => {
            let token = m.inviteToken
            if (!token) {
              const encoded = btoa(
                unescape(
                  encodeURIComponent(
                    JSON.stringify({
                      orgId: activeBusiness.id,
                      orgName: activeBusiness.name,
                      fullName: m.fullName,
                      email: m.email.trim().toLowerCase(),
                      role: m.role,
                    })
                  )
                )
              )
                .replace(/\+/g, "-")
                .replace(/\//g, "_")
                .replace(/=+$/, "")
              token = `demo-inv-${encoded}`
            }
            const inviteUrl = `${window.location.origin}/invite/${token}`
            const cleanPhone = m.phone.replace(/\D/g, "")
            const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone
            const roleLabel = m.role.replace(/_/g, " ")
            const subject = `Invitation to join ${activeBusiness.name} on RJ Tech (${roleLabel})`
            const messageText = `Hi ${m.fullName}, you have been invited to join ${activeBusiness.name} on RJ Tech with the role "${roleLabel}". Open this link to create your password (or log in if already registered) and enter the platform: ${inviteUrl}`
            setPendingInviteShare({
              fullName: m.fullName,
              email: m.email,
              phone: m.phone,
              inviteUrl,
              mailtoUrl: `mailto:${encodeURIComponent(m.email.trim().toLowerCase())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(messageText)}`,
              smsUrl: `sms:${cleanPhone}?body=${encodeURIComponent(messageText)}`,
              whatsappUrl: `https://wa.me/${waPhone}?text=${encodeURIComponent(messageText)}`,
            })
          }
          return (
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={
                  !m.isActive || m.status === "suspended"
                    ? "text-amber-700 border-amber-300 bg-amber-50 text-xs"
                    : m.status === "active"
                      ? "text-emerald-700 border-emerald-300 bg-emerald-50 text-xs"
                      : "text-blue-700 border-blue-300 bg-blue-50 text-xs"
                }
              >
                {!m.isActive || m.status === "suspended"
                  ? "Suspended"
                  : m.status === "active"
                    ? "Active"
                    : "Invited"}
              </Badge>
              {isAdmin && m.isActive && m.role !== "main_super_admin" && m.role !== "super_admin" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openInviteModal}
                  className="h-7 px-2 text-[11px] gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                  title="Open Email, SMS, or WhatsApp app to send invite"
                >
                  <Send className="h-3 w-3" /> Send Invite
                </Button>
              )}
            </div>
          )
        },
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const m = row.original
          const canEditThisMember =
            activeRole === "main_super_admin" ||
            (activeRole === "super_admin" && m.role !== "main_super_admin") ||
            (activeRole === "admin" &&
              m.role !== "main_super_admin" &&
              m.role !== "super_admin")
          const canDeleteThisMember =
            m.role !== "main_super_admin" &&
            m.role !== "super_admin" &&
            (isSuperAdmin || (isAdmin && m.role !== "admin"))

          if (!canEditThisMember) {
            return (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <Lock className="h-3 w-3" /> Super Admin / Admin Only
              </span>
            )
          }

          return (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1 text-blue-700 border-blue-200 bg-blue-50/50 hover:bg-blue-100/70"
                onClick={() => setEditingMember(m)}
                title="Edit Staff Details"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
              {canDeleteThisMember && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                  onClick={() => handleRemoveStaff(m)}
                  title="Move Staff to Recycle Bin"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )
        },
      }
    )

    return cols
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, isSuperAdmin, visibleRoleOptions])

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
            GST &amp; Bank Profile · Dummy Purchase Price Control · Office GPS · Staff Editing &amp; Super Admin Visibility
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {!isSuperAdmin && !authUser && matchingRoleMembers.length > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-xs">
              <span className="text-muted-foreground">Member view:</span>
              <select
                value={activeSimulatedMember?.id ?? ""}
                onChange={(e) => setSimulatedMemberId(e.target.value)}
                className="bg-transparent font-semibold text-foreground focus:outline-none"
              >
                {matchingRoleMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Badge variant="outline" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            Signed in as: <strong className="capitalize">{activeRole.replace("_", " ")}</strong>
          </Badge>
        </div>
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
            { id: "branches", label: `Stores & Branches (${orgBranches.length})`, icon: Store },
            { id: "gps", label: "Office GPS Geofence", icon: MapPin },
            { id: "users", label: `Unlimited Users (${visibleMembers.length})`, icon: Users },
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

      {/* ===================== TAB 3: UNLIMITED USERS, EDITING & SUPER ADMIN VISIBILITY ===================== */}
      {activeTab === "users" && (
        <div className="space-y-5">
          {/* Super Admin Stealth & Visibility Control (Visible ONLY to Super Admin) */}
          {isSuperAdmin && (
            <div className="rounded-xl border border-violet-300 bg-violet-50/60 dark:bg-violet-950/20 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold flex items-center gap-1.5 text-violet-950 dark:text-violet-200">
                    <EyeOff className="h-4 w-4 text-violet-600" />
                    Super Admin Visibility Control (Who Can See You)
                  </span>
                  <Badge variant="outline" className="text-[11px] bg-background border-violet-300 text-violet-700">
                    {allowedSubordinateCount} / {subordinateMembers.length} below members can see you
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed max-w-2xl">
                  Select whether the subordinate members you created (Admin, Partner, Stock Manager, Salesman, Delivery Boy) can see your <strong>Super Admin</strong> profile in Team, Settings, and Activity views. Toggle per member in the table below or apply in bulk.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkToggleSuperAdminVisibility(true)}
                  className="h-8 text-xs gap-1.5 border-emerald-300 text-emerald-700 bg-background hover:bg-emerald-50"
                >
                  <Eye className="h-3.5 w-3.5" /> Allow All Below
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkToggleSuperAdminVisibility(false)}
                  className="h-8 text-xs gap-1.5 border-violet-300 text-violet-800 bg-background hover:bg-violet-100"
                >
                  <EyeOff className="h-3.5 w-3.5" /> Hide From All Below
                </Button>
              </div>
            </div>
          )}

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
                Add or edit staff profiles, salaries, categories, and per-staff access. <strong>Only Super Admin</strong> can create or edit Admin accounts.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowRecycleModal(true)}
                  className="gap-1.5"
                >
                  <ArchiveRestore className="h-4 w-4 text-emerald-600" />
                  Recycle Bin{deletedStaffCount > 0 ? ` (${deletedStaffCount})` : ""}
                </Button>
              )}
              <Button
                size="sm"
                disabled={!isAdmin}
                onClick={() => setShowInviteModal(true)}
                className="gap-1.5"
              >
                <UserPlus className="h-4 w-4" /> Add / Invite Staff
              </Button>
            </div>
          </div>

          <DataTable
            columns={memberColumns}
            data={visibleMembers}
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
                {visibleRoleOptions.map((r) => (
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
                  {visibleRoleOptions.map((r) => {
                    const checked = matrix[r.value][perm.key]
                    const isRule2Locked =
                      perm.key === "view_purchase_price" &&
                      r.value !== "main_super_admin" &&
                      r.value !== "super_admin" &&
                      r.value !== "admin"
                    const disabled =
                      !isAdmin ||
                      isRule2Locked ||
                      ((r.value === "main_super_admin" || r.value === "super_admin" || r.value === "admin") && !isSuperAdmin)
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
          hideSuperAdminActor={!viewerCanSeeSuperAdmin}
          onNotify={notify}
        />
      )}

      {/* ===================== TAB 6: MULTI-STORE / BRANCH MANAGEMENT ===================== */}
      {activeTab === "branches" && (
        <div className="rounded-xl border bg-card p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Store className="h-4 w-4 text-primary" />
                Multi-Store &amp; Branch Management
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Operate multiple outlets, godowns, or branches under <strong>{activeBusiness.name}</strong> and switch between them from the top header.
              </p>
            </div>
            {isAdmin && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingBranch(null)
                  setBrName("")
                  setBrCode(`BR-0${orgBranches.length + 1}`)
                  setBrAddress("")
                  setBrPhone("")
                  setBrManager("")
                  setBrIsMain(orgBranches.length === 0)
                  setBranchModalOpen(true)
                }}
              >
                <Plus className="h-4 w-4 mr-1.5" /> Add Store / Branch
              </Button>
            )}
          </div>

          <DataTable
            columns={[
              {
                accessorKey: "name",
                header: "Store / Branch Name",
                cell: ({ row }) => (
                  <div>
                    <div className="font-semibold text-foreground flex items-center gap-2">
                      {row.original.name}
                      {row.original.isMainBranch && (
                        <Badge variant="outline" className="text-[10px] bg-indigo-50 text-indigo-700 border-indigo-200">
                          Main Store
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{row.original.address}</div>
                  </div>
                ),
              },
              {
                accessorKey: "branchCode",
                header: "Branch Code",
                cell: ({ row }) => (
                  <span className="font-mono text-xs bg-muted px-2 py-1 rounded">
                    {row.original.branchCode}
                  </span>
                ),
              },
              {
                accessorKey: "managerName",
                header: "Store Manager / Phone",
                cell: ({ row }) => (
                  <div className="text-xs">
                    <div className="font-medium">{row.original.managerName || "—"}</div>
                    <div className="text-muted-foreground">{row.original.phone}</div>
                  </div>
                ),
              },
              {
                accessorKey: "isActive",
                header: "Active",
                cell: ({ row }) => (
                  <Switch
                    checked={row.original.isActive}
                    disabled={!isAdmin}
                    onCheckedChange={() => toggleBranchActive(row.original.id)}
                  />
                ),
              },
              {
                id: "actions",
                header: "Edit",
                cell: ({ row }) =>
                  isAdmin ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const b = row.original
                        setEditingBranch(b)
                        setBrName(b.name)
                        setBrCode(b.branchCode)
                        setBrAddress(b.address)
                        setBrPhone(b.phone)
                        setBrManager(b.managerName)
                        setBrIsMain(b.isMainBranch)
                        setBranchModalOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                  ) : null,
              },
            ]}
            data={orgBranches}
            searchPlaceholder="Search stores or branch codes..."
            emptyTitle="No branches added yet"
            emptyDescription="Click 'Add Store / Branch' to register your main shop and additional branches."
          />

          {branchModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const payload = {
                    id: editingBranch?.id,
                    name: brName.trim(),
                    branchCode: brCode.trim().toUpperCase(),
                    address: brAddress.trim(),
                    phone: brPhone.trim(),
                    managerName: brManager.trim(),
                    isMainBranch: brIsMain,
                    isActive: editingBranch?.isActive ?? true,
                  }
                  const res = await saveRetailerBranchAction(activeBusiness.id, payload, activeRole)
                  if (!res.success) {
                    notify("err", res.error ?? "Failed to save branch")
                    return
                  }
                  savePlatformBranch(activeBusiness.id, payload, authUser?.fullName ?? "Retailer Admin")
                  setBranchModalOpen(false)
                  notify("ok", editingBranch ? `Updated branch "${payload.name}".` : `Created branch "${payload.name}".`)
                }}
                className="w-full max-w-md rounded-xl border bg-background p-5 shadow-xl space-y-3"
              >
                <div className="flex items-center justify-between border-b pb-2.5">
                  <h3 className="text-base font-semibold">
                    {editingBranch ? "Edit Store / Branch" : "Add New Store / Branch"}
                  </h3>
                  <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setBranchModalOpen(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium">Store / Branch Name *</label>
                    <Input required placeholder="e.g. Salt Lake Outlet" value={brName} onChange={(e) => setBrName(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-xs font-medium">Branch Code *</label>
                    <Input required placeholder="BR-02" value={brCode} onChange={(e) => setBrCode(e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium">Store Manager Name</label>
                    <Input placeholder="e.g. Ritwik Paul" value={brManager} onChange={(e) => setBrManager(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-xs font-medium">Branch Phone *</label>
                    <Input required placeholder="9830012345" value={brPhone} onChange={(e) => setBrPhone(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium">Branch Address *</label>
                  <Input required placeholder="Full branch address" value={brAddress} onChange={(e) => setBrAddress(e.target.value)} />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium pt-1 cursor-pointer">
                  <input type="checkbox" checked={brIsMain} onChange={(e) => setBrIsMain(e.target.checked)} />
                  Set as Main Store / Flagship Branch
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setBranchModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm">
                    {editingBranch ? "Update Branch" : "Save Branch"}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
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

      {pendingInviteShare && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-background p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Send Invite to {pendingInviteShare.fullName}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Open your Email, WhatsApp, or SMS app to send the invite link to{" "}
                <strong>{pendingInviteShare.email}</strong> /{" "}
                <strong>{pendingInviteShare.phone}</strong>.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <a
                href={pendingInviteShare.mailtoUrl}
                className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Open Email App ({pendingInviteShare.email})
              </a>
              <a
                href={pendingInviteShare.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Open WhatsApp ({pendingInviteShare.phone})
              </a>
              <a
                href={pendingInviteShare.smsUrl}
                className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
              >
                Open SMS App ({pendingInviteShare.phone})
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(pendingInviteShare.inviteUrl)
                  notify("ok", "Invite link copied to clipboard")
                }}
              >
                Copy Invite Link
              </Button>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPendingInviteShare(null)}
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ADD OR EDIT STAFF MEMBER MODAL ===================== */}
      {(showInviteModal || editingMember) && (
        <StaffMemberModal
          orgId={activeBusiness.id}
          callerRole={activeRole}
          isSuperAdmin={isSuperAdmin}
          initialMember={editingMember}
          staffCategories={staffCategories}
          defaultMatrix={matrix}
          onClose={() => {
            setShowInviteModal(false)
            setEditingMember(null)
          }}
          onOpenCategoryBuilder={() => {
            setShowInviteModal(false)
            setEditingMember(null)
            setEditingCategory(null)
          }}
          onSubmitMember={async (values, customPermissions) => {
            const matchedCat = staffCategories.find((c) => c.id === values.staffCategoryId)

            if (editingMember) {
              const isActiveFlag = values.isActive ?? editingMember.isActive
              const res = await updateStaffMemberAction({
                orgId: activeBusiness.id,
                callerRole: activeRole,
                memberId: editingMember.id,
                currentRole: editingMember.role,
                fullName: values.fullName,
                email: values.email,
                phone: values.phone,
                role: values.role,
                staffCategoryId: matchedCat?.id ?? null,
                customPermissions,
                canViewSuperAdmin: isSuperAdmin
                  ? values.role === "super_admin"
                    ? true
                    : Boolean(values.canViewSuperAdmin)
                  : undefined,
                baseSalary: values.baseSalary,
                hourlyRate: values.hourlyRate,
                isActive: isActiveFlag,
              })
              if (!res.success) {
                const msg = res.error ?? "Failed to update staff member."
                notify("err", msg)
                throw new Error(msg)
              }
              updateMembersState((prev) =>
                prev.map((m) =>
                  m.id === editingMember.id
                    ? {
                        ...m,
                        fullName: values.fullName,
                        email: values.email,
                        phone: values.phone,
                        role: values.role,
                        staffCategoryId: matchedCat?.id ?? null,
                        staffCategoryName: matchedCat?.name ?? null,
                        customPermissions,
                        canViewSuperAdmin:
                          values.role === "super_admin"
                            ? true
                            : isSuperAdmin
                              ? Boolean(values.canViewSuperAdmin)
                              : m.canViewSuperAdmin,
                        baseSalary: values.baseSalary,
                        hourlyRate: values.hourlyRate,
                        isActive: isActiveFlag,
                        status: !isActiveFlag
                          ? "suspended"
                          : m.status === "suspended"
                            ? "active"
                            : m.status,
                      }
                    : m
                )
              )
              setEditingMember(null)
              notify("ok", `Updated staff details for ${values.fullName}.`)
              return
            }

            const res = await inviteStaffMemberAction({
              orgId: activeBusiness.id,
              orgName: activeBusiness.name,
              callerRole: activeRole,
              ...values,
              customPermissions,
              canViewSuperAdmin: isSuperAdmin ? Boolean(values.canViewSuperAdmin) : false,
            })
            if (!res.success) {
              notify("err", res.error ?? "Invite failed")
              return
            }
            const resolvedCanSeeSa =
              values.role === "super_admin"
                ? true
                : isSuperAdmin
                  ? Boolean(values.canViewSuperAdmin)
                  : false

            updateMembersState((prev) => [
              {
                id: res.memberId ?? `m-${Date.now()}`,
                orgId: activeBusiness.id,
                fullName: values.fullName,
                email: values.email,
                phone: values.phone,
                role: values.role,
                staffCategoryId: matchedCat?.id ?? null,
                staffCategoryName: matchedCat?.name ?? null,
                customPermissions,
                canViewSuperAdmin: resolvedCanSeeSa,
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
            if (res.inviteUrl && res.mailtoUrl && res.smsUrl && res.whatsappUrl) {
              setPendingInviteShare({
                fullName: values.fullName,
                email: values.email,
                phone: values.phone,
                inviteUrl: res.inviteUrl,
                mailtoUrl: res.mailtoUrl,
                smsUrl: res.smsUrl,
                whatsappUrl: res.whatsappUrl,
              })
            }
            notify(
              "ok",
              `Staff member ${values.fullName} added (${matchedCat?.name ?? values.role.replace("_", " ")}) — Super Admin ${resolvedCanSeeSa ? "visible" : "hidden"}.`
            )
          }}
        />
      )}

      {pendingInviteShare && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-background p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Send Invite to {pendingInviteShare.fullName}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Open your Email, WhatsApp, or SMS app to send the invite link to{" "}
                <strong>{pendingInviteShare.email}</strong> /{" "}
                <strong>{pendingInviteShare.phone}</strong>.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <a
                href={pendingInviteShare.mailtoUrl}
                className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Open Email App ({pendingInviteShare.email})
              </a>
              <a
                href={pendingInviteShare.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Open WhatsApp ({pendingInviteShare.phone})
              </a>
              <a
                href={pendingInviteShare.smsUrl}
                className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
              >
                Open SMS App ({pendingInviteShare.phone})
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(pendingInviteShare.inviteUrl)
                  notify("ok", "Invite link copied to clipboard")
                }}
              >
                Copy Invite Link
              </Button>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPendingInviteShare(null)}
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== STAFF RECYCLE BIN MODAL ===================== */}
      <RecycleBinModal
        isOpen={showRecycleModal}
        onClose={() => setShowRecycleModal(false)}
        orgId={activeBusiness.id}
        callerRole={activeRole}
        defaultTableFilter="staff_invitations"
        onRestored={(rec) => {
          if (rec.entityTable === "staff_invitations" && rec.payload) {
            const restoredMember = rec.payload as OrgUserMember
            updateMembersState((prev) =>
              prev.some((m) => m.id === restoredMember.id)
                ? prev
                : [restoredMember, ...prev]
            )
          }
        }}
      />
    </div>
  )
}

function StaffMemberModal({
  orgId,
  callerRole,
  isSuperAdmin,
  initialMember,
  staffCategories,
  defaultMatrix,
  onClose,
  onOpenCategoryBuilder,
  onSubmitMember,
}: {
  orgId: string
  callerRole: UserRole
  isSuperAdmin: boolean
  initialMember?: OrgUserMember | null
  staffCategories: StaffCategory[]
  defaultMatrix: RolePermissionMatrix
  onClose: () => void
  onOpenCategoryBuilder: () => void
  onSubmitMember: (
    values: InviteStaffFormValues,
    customPermissions: Record<PermissionKey, boolean>
  ) => Promise<void>
}) {
  const isEditing = Boolean(initialMember)
  const initialRole: UserRole = initialMember?.role ?? "salesman"

  const form = useForm<InviteStaffFormValues>({
    resolver: zodResolver(InviteStaffSchema) as unknown as Resolver<InviteStaffFormValues>,
    defaultValues: {
      fullName: initialMember?.fullName ?? "",
      email: initialMember?.email ?? "",
      phone: initialMember?.phone ?? "",
      role: initialRole,
      staffCategoryId: initialMember?.staffCategoryId ?? "",
      baseSalary: initialMember?.baseSalary ?? 0,
      hourlyRate: initialMember?.hourlyRate ?? 0,
      canViewSuperAdmin:
        initialRole === "super_admin"
          ? true
          : Boolean(initialMember?.canViewSuperAdmin ?? false),
      isActive: initialMember?.isActive ?? true,
    },
  })

  const selectedRole = form.watch("role")
  const canViewSaValue = Boolean(form.watch("canViewSuperAdmin"))
  const isActiveValue = form.watch("isActive") ?? true

  const [modalError, setModalError] = React.useState<string | null>(null)
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>(
    initialMember?.staffCategoryId ?? ""
  )
  const [customPerms, setCustomPerms] = React.useState<Record<PermissionKey, boolean>>(() => {
    const merged = {
      ...defaultMatrix[initialRole],
      ...(initialMember?.customPermissions ?? {}),
    }
    if (initialRole !== "admin" && initialRole !== "super_admin") {
      merged.view_purchase_price = false
    }
    return merged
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
    if (nextRole === "super_admin") {
      form.setValue("canViewSuperAdmin", true)
    }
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
  const roleOptions =
    callerRole === "main_super_admin"
      ? ALL_ROLES
      : callerRole === "super_admin"
        ? ALL_ROLES.filter((r) => r.value !== "main_super_admin")
        : ALL_ROLES.filter(
            (r) => r.value !== "main_super_admin" && r.value !== "super_admin"
          )

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-xl p-6 space-y-4 my-8 border">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-semibold">
              {isEditing ? `Edit Staff Details — ${initialMember?.fullName}` : "Add Custom Staff Member"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isEditing
                ? "Update profile details, compensation, role, custom permissions, and visibility."
                : "Assign a built-in role (including Delivery Boy) or custom staff category and fine-tune selectable access."}
            </p>
          </div>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form
          onSubmit={form.handleSubmit(
            async (vals) => {
              setModalError(null)
              try {
                await onSubmitMember(vals, customPerms)
              } catch (err) {
                setModalError(err instanceof Error ? err.message : "Failed to save staff.")
              }
            },
            (errs) => {
              const firstErr = Object.values(errs)[0]?.message
              setModalError(typeof firstErr === "string" ? firstErr : "Please check all required fields.")
            }
          )}
          className="space-y-3.5"
          data-org={orgId}
          data-role={callerRole}
        >
          {modalError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
              {modalError}
            </div>
          )}
          <div className="space-y-1">
            <label className="text-xs font-medium">Full Name *</label>
            <Input placeholder="e.g. Amit Verma" {...form.register("fullName")} />
            {form.formState.errors.fullName && (
              <p className="text-xs text-destructive">{form.formState.errors.fullName.message}</p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Email *</label>
              <Input type="email" placeholder="amit@store.in" {...form.register("email")} />
              {form.formState.errors.email && (
                <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Phone *</label>
              <Input placeholder="9820123456" {...form.register("phone")} />
              {form.formState.errors.phone && (
                <p className="text-xs text-destructive">{form.formState.errors.phone.message}</p>
              )}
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
                {roleOptions.map((r) => {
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

          {/* Super Admin Only: Select whether this created below member can see Super Admin */}
          {isSuperAdmin && selectedRole !== "super_admin" && (
            <div className="rounded-lg border border-violet-300 bg-violet-50/60 dark:bg-violet-950/25 p-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold flex items-center gap-1.5 text-violet-950 dark:text-violet-200">
                  {canViewSaValue ? (
                    <Eye className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-violet-600" />
                  )}
                  Allow this member to see Super Admin
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {canViewSaValue
                    ? "Visible: This member will see your Super Admin account in Team & Settings."
                    : "Hidden (Stealth): Your Super Admin account will be invisible to this member."}
                </p>
              </div>
              <Switch
                checked={canViewSaValue}
                onCheckedChange={(val) => form.setValue("canViewSuperAdmin", val)}
              />
            </div>
          )}

          {/* Account Active / Suspended Toggle when editing */}
          {isEditing && initialMember?.role !== "super_admin" && (
            <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold">Staff Account Active</div>
                <p className="text-[11px] text-muted-foreground">
                  Turn off to temporarily suspend login &amp; billing access without deleting the member.
                </p>
              </div>
              <Switch
                checked={isActiveValue}
                onCheckedChange={(val) => form.setValue("isActive", val)}
              />
            </div>
          )}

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
            <Button type="submit">
              {isEditing ? "Save Staff Changes" : "Add Staff & Generate Invite"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
