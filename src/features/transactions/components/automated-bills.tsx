"use client"

import * as React from "react"
import { useForm, Controller } from "react-hook-form"
import {
  RefreshCw, Plus, Trash2, Power, PowerOff, AlertTriangle, Clock, ArchiveRestore,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useLayoutStore } from "@/components/layout/layout-store"
import { RecycleBinModal } from "@/features/backups/components/recycle-bin-modal"
import {
  applyRecoveryDelta,
  useRecycleBinStore,
} from "@/features/backups/hooks/use-recycle-bin-store"
import type { AutomatedBill, RecurringFrequency } from "../types"
import {
  getAutomatedBillsAction,
  saveAutomatedBillAction,
  toggleAutomatedBillAction,
  deleteAutomatedBillAction,
} from "../actions/automated-bills"

const FREQ_LABELS: Record<RecurringFrequency, string> = {
  weekly: "Weekly", monthly: "Monthly", yearly: "Yearly",
}
const FREQ_COLORS: Record<RecurringFrequency, string> = {
  weekly: "bg-purple-100 text-purple-700",
  monthly: "bg-blue-100 text-blue-700",
  yearly: "bg-amber-100 text-amber-700",
}

interface AutomatedBillsManagerProps { orgId: string }

export function AutomatedBillsManager({ orgId }: AutomatedBillsManagerProps) {
  const { activeRole } = useLayoutStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"
  const isRealOrg = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId)
  const { buckets, ensureHydrated, archiveRecords } = useRecycleBinStore()

  const [bills, setBills] = React.useState<AutomatedBill[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showForm, setShowForm] = React.useState(false)
  const [editBill, setEditBill] = React.useState<AutomatedBill | null>(null)
  const [togglingId, setTogglingId] = React.useState<string | null>(null)
  const [showRecycleBin, setShowRecycleBin] = React.useState(false)

  const load = React.useCallback(async () => {
    setLoading(true)
    const result = await getAutomatedBillsAction(orgId)
    setBills(result.data)
    setLoading(false)
  }, [orgId])

  React.useEffect(() => {
    ensureHydrated(orgId, isRealOrg)
    load()
  }, [load, ensureHydrated, orgId, isRealOrg])

  const activeBills = React.useMemo(
    () => (isRealOrg ? bills : applyRecoveryDelta(buckets[orgId], "automated_bills", bills)),
    [isRealOrg, bills, buckets, orgId]
  )

  const deletedAutoCount = React.useMemo(
    () =>
      (buckets[orgId]?.records ?? []).filter((r) => r.entityTable === "automated_bills")
        .length,
    [buckets, orgId]
  )

  const handleToggle = async (bill: AutomatedBill) => {
    setTogglingId(bill.id)
    await toggleAutomatedBillAction(bill.id, !bill.isActive)
    if (!isRealOrg) {
      setBills((prev) =>
        prev.map((b) => (b.id === bill.id ? { ...b, isActive: !b.isActive } : b))
      )
    } else {
      await load()
    }
    setTogglingId(null)
  }

  const handleDelete = async (bill: AutomatedBill) => {
    if (!confirm(`Soft-delete recurring schedule "${bill.name}"? You can restore it anytime from the Recycle Bin.`)) return
    await deleteAutomatedBillAction(bill.id)
    archiveRecords(orgId, [
      {
        id: bill.id,
        orgId,
        entityTable: "automated_bills",
        entityLabel: bill.name,
        amountOrStockSummary: `${FREQ_LABELS[bill.frequency]} Recurring Schedule`,
        deletedAt: new Date().toISOString(),
        deletedBy: activeRole === "super_admin" ? "Super Admin" : "Admin",
        deleteReason: "Deleted from Automated Bills",
        payload: bill,
      },
    ])
    setBills((prev) => prev.filter((b) => b.id !== bill.id))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32 text-muted-foreground">
        <RefreshCw className="h-5 w-5 animate-spin mr-2" /> Loading...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" />
            Automated Bills
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Recurring invoices scheduled weekly, monthly, or yearly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRecycleBin(true)}
              className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ArchiveRestore className="h-4 w-4 text-emerald-600" />
              Recycle Bin{deletedAutoCount > 0 ? ` (${deletedAutoCount})` : ""}
            </Button>
          )}
          <Button onClick={() => { setEditBill(null); setShowForm(true) }} className="gap-2">
            <Plus className="h-4 w-4" /> New Schedule
          </Button>
        </div>
      </div>

      {/* Form */}
      {showForm && (
        <div className="rounded-lg border bg-card shadow-sm p-6">
          <h3 className="text-base font-semibold mb-4">
            {editBill ? "Edit Schedule" : "New Recurring Schedule"}
          </h3>
          <AutomatedBillForm
            orgId={orgId}
            existing={editBill}
            onSuccess={async () => { setShowForm(false); setEditBill(null); await load() }}
            onCancel={() => { setShowForm(false); setEditBill(null) }}
          />
        </div>
      )}

      {/* Bill list */}
      {activeBills.length === 0 ? (
        <div className="rounded-lg border border-dashed p-12 text-center">
          <Clock className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">No automated bills yet</p>
          <p className="text-sm text-muted-foreground mt-1">
            Create a recurring schedule to auto-generate invoices.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {activeBills.map((bill) => (
            <div
              key={bill.id}
              className={`rounded-lg border bg-card shadow-sm p-4 space-y-3 transition-opacity ${
                !bill.isActive ? "opacity-60" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">{bill.name}</div>
                  {bill.partyName && (
                    <div className="text-xs text-muted-foreground">{bill.partyName}</div>
                  )}
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${FREQ_COLORS[bill.frequency]}`}>
                  {FREQ_LABELS[bill.frequency]}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div>
                  <span className="font-medium text-foreground">Started:</span>{" "}
                  {new Date(bill.startDate).toLocaleDateString("en-IN")}
                </div>
                <div>
                  <span className="font-medium text-foreground">Next Run:</span>{" "}
                  {bill.nextRunDate
                    ? new Date(bill.nextRunDate).toLocaleDateString("en-IN")
                    : "—"}
                </div>
                <div>
                  <span className="font-medium text-foreground">Runs:</span> {bill.totalRuns}
                  {bill.maxRuns ? ` / ${bill.maxRuns}` : ""}
                </div>
                <div>
                  <span className="font-medium text-foreground">Last Run:</span>{" "}
                  {bill.lastRunDate
                    ? new Date(bill.lastRunDate).toLocaleDateString("en-IN")
                    : "Never"}
                </div>
              </div>

              {bill.notes && (
                <p className="text-xs text-muted-foreground italic">{bill.notes}</p>
              )}

              <div className="flex items-center gap-2 pt-1 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => handleToggle(bill)}
                  disabled={togglingId === bill.id}
                >
                  {bill.isActive ? (
                    <><PowerOff className="h-3 w-3" /> Disable</>
                  ) : (
                    <><Power className="h-3 w-3 text-emerald-600" /> Enable</>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => { setEditBill(bill); setShowForm(true) }}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 ml-auto text-muted-foreground hover:text-destructive"
                  onClick={() => handleDelete(bill)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        orgId={orgId}
        callerRole={activeRole}
        defaultTableFilter="automated_bills"
        onRestored={async (rec) => {
          if (rec.entityTable === "automated_bills" && rec.payload && !isRealOrg) {
            const restored = rec.payload as AutomatedBill
            setBills((prev) =>
              prev.some((b) => b.id === restored.id) ? prev : [restored, ...prev]
            )
          }
          if (isRealOrg) {
            await load()
          }
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Inline Form
// ---------------------------------------------------------------------------
interface AutomatedBillFormProps {
  orgId: string
  existing?: AutomatedBill | null
  onSuccess: () => void
  onCancel: () => void
}

function AutomatedBillForm({ orgId, existing, onSuccess, onCancel }: AutomatedBillFormProps) {
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  interface ScheduleFormValues {
    name: string
    partyId: string
    frequency: RecurringFrequency
    startDate: string
    maxRuns?: number
    notes: string
  }

  const form = useForm<ScheduleFormValues>({
    defaultValues: {
      name: existing?.name ?? "",
      partyId: existing?.partyId ?? "",
      frequency: (existing?.frequency ?? "monthly") as RecurringFrequency,
      startDate: existing?.startDate ?? new Date().toISOString().split("T")[0],
      maxRuns: existing?.maxRuns ?? undefined,
      notes: existing?.notes ?? "",
    },
  })

  const handleSubmit = async (values: ScheduleFormValues) => {
    setSubmitting(true); setError(null)
    const result = await saveAutomatedBillAction(orgId, {
      id: existing?.id,
      ...values,
      maxRuns: values.maxRuns ? Number(values.maxRuns) : undefined,
    })
    if (result.success) onSuccess()
    else setError(result.error ?? "Failed to save")
    setSubmitting(false)
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium">Schedule Name *</label>
          <Input placeholder="e.g. Monthly Maintenance" {...form.register("name")} required />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Frequency</label>
          <Controller control={form.control} name="frequency" render={({ field }) => (
            <select {...field} className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          )} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Start Date *</label>
          <Input type="date" {...form.register("startDate")} required />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Max Runs (blank = unlimited)</label>
          <Input type="number" min={1} placeholder="e.g. 12" {...form.register("maxRuns")} />
        </div>
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">Notes</label>
        <Input placeholder="Optional description" {...form.register("notes")} />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />{error}
        </div>
      )}

      <div className="flex gap-3 justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : "Save Schedule"}</Button>
      </div>
    </form>
  )
}
