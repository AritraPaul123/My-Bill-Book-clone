"use client"

import * as React from "react"
import { X, ShieldCheck, Lock, Layers } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import type { UserRole } from "@/components/layout/layout-store"
import {
  PERMISSION_KEYS,
  type PermissionKey,
  type StaffCategory,
} from "../types"

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: "delivery_boy", label: "Delivery Boy" },
  { value: "salesman", label: "Sales Staff / Cashier" },
  { value: "stock_manager", label: "Stock Manager" },
  { value: "store_manager", label: "Store Manager" },
  { value: "partner", label: "Partner" },
  { value: "admin", label: "Retailer Admin" },
]

const COLOR_OPTIONS = [
  { value: "indigo", label: "Indigo", swatch: "bg-indigo-500" },
  { value: "emerald", label: "Emerald", swatch: "bg-emerald-500" },
  { value: "amber", label: "Amber", swatch: "bg-amber-500" },
  { value: "sky", label: "Sky", swatch: "bg-sky-500" },
  { value: "rose", label: "Rose", swatch: "bg-rose-500" },
  { value: "violet", label: "Violet", swatch: "bg-violet-500" },
]

export function makeEmptyPermissions(): Record<PermissionKey, boolean> {
  return {
    create_invoice: false,
    delete_invoice: false,
    view_purchase_price: false,
    manage_inventory: false,
    manage_parties: false,
    manage_deliveries: false,
    manage_banking: false,
    record_expenses: false,
    export_reports: false,
    manage_payroll: false,
    send_campaigns: false,
    manage_settings: false,
  }
}

interface StaffCategoryBuilderModalProps {
  initialCategory?: StaffCategory | null
  isSuperAdmin: boolean
  defaultMatrix: Record<UserRole, Record<PermissionKey, boolean>>
  onClose: () => void
  onSave: (payload: {
    id?: string
    name: string
    description: string
    baseRole: UserRole
    permissions: Record<PermissionKey, boolean>
    color: string
  }) => Promise<void>
}

export function StaffCategoryBuilderModal({
  initialCategory,
  isSuperAdmin,
  defaultMatrix,
  onClose,
  onSave,
}: StaffCategoryBuilderModalProps) {
  const [name, setName] = React.useState(initialCategory?.name ?? "")
  const [description, setDescription] = React.useState(initialCategory?.description ?? "")
  const [baseRole, setBaseRole] = React.useState<UserRole>(
    initialCategory?.baseRole ?? "delivery_boy"
  )
  const [color, setColor] = React.useState(initialCategory?.color ?? "sky")
  const [permissions, setPermissions] = React.useState<Record<PermissionKey, boolean>>(
    initialCategory?.permissions
      ? { ...makeEmptyPermissions(), ...initialCategory.permissions }
      : { ...defaultMatrix.delivery_boy }
  )
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handleBaseRoleChange = (nextRole: UserRole) => {
    setBaseRole(nextRole)
    const preset = { ...defaultMatrix[nextRole] }
    if (nextRole !== "admin" && nextRole !== "super_admin") {
      preset.view_purchase_price = false
    }
    setPermissions(preset)
  }

  const togglePerm = (key: PermissionKey) => {
    if (key === "view_purchase_price" && baseRole !== "admin" && baseRole !== "super_admin") {
      return
    }
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) {
      setError("Category name must be at least 2 characters.")
      return
    }
    setError(null)
    setSaving(true)
    await onSave({
      id: initialCategory?.id,
      name: name.trim(),
      description: description.trim(),
      baseRole,
      permissions:
        baseRole !== "admin" && baseRole !== "super_admin"
          ? { ...permissions, view_purchase_price: false }
          : permissions,
      color,
    })
    setSaving(false)
  }

  const grantedCount = Object.values(permissions).filter(Boolean).length

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-2xl p-6 space-y-4 my-8 border">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Layers className="h-5 w-5 text-primary" />
              {initialCategory ? "Edit Staff Category" : "Custom Staff Category Builder"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Define reusable staff roles (e.g. Delivery Rider, Counter Cashier, Field Sales) with exact module access.
            </p>
          </div>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Category Name *</label>
              <Input
                placeholder="e.g. Delivery Rider, Counter Cashier, Warehouse Helper"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Underlying Base Role *</label>
              <select
                value={baseRole}
                onChange={(e) => handleBaseRoleChange(e.target.value as UserRole)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {ROLE_OPTIONS.map((r) => {
                  const locked = r.value === "admin" && !isSuperAdmin
                  return (
                    <option key={r.value} value={r.value} disabled={locked}>
                      {r.label}
                      {locked ? " (Super Admin only)" : ""}
                    </option>
                  )
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium">Description</label>
              <Input
                placeholder="e.g. Handles doorstep order dispatch, COD delivery, and status updates"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Badge Color</label>
              <div className="flex items-center gap-1.5 h-9 px-2 rounded-md border border-input">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onClick={() => setColor(c.value)}
                    className={`h-5 w-5 rounded-full ${c.swatch} transition-transform ${
                      color === c.value ? "ring-2 ring-offset-2 ring-foreground scale-110" : "opacity-65 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                Selectable Module Access ({grantedCount} / {PERMISSION_KEYS.length} enabled)
              </label>
              <span className="text-[11px] text-muted-foreground">
                Real purchase cost stays masked for non-admin base roles (Rule 2)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {PERMISSION_KEYS.map((perm) => {
                const isRule2Locked =
                  perm.key === "view_purchase_price" &&
                  baseRole !== "admin" &&
                  baseRole !== "super_admin"
                const checked = isRule2Locked ? false : Boolean(permissions[perm.key])
                return (
                  <label
                    key={perm.key}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                      isRule2Locked
                        ? "bg-muted/40 text-muted-foreground cursor-not-allowed opacity-75"
                        : checked
                          ? "border-primary/40 bg-primary/5 cursor-pointer"
                          : "hover:bg-muted/40 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isRule2Locked}
                        onChange={() => togglePerm(perm.key)}
                        className="h-4 w-4 rounded border-input accent-primary"
                      />
                      <span className="truncate font-medium">{perm.label}</span>
                    </div>
                    {isRule2Locked && (
                      <Badge variant="outline" className="text-[9px] shrink-0 gap-1 border-amber-300 text-amber-700">
                        <Lock className="h-2.5 w-2.5" /> Locked
                      </Badge>
                    )}
                  </label>
                )
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : initialCategory ? "Update Category" : "Create Staff Category"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
