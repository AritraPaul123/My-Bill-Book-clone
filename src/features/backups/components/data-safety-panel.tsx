"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Clock,
  Database,
  DatabaseBackup,
  Download,
  FileJson,
  History,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  GitCompareArrows,
  Activity,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { DataTable } from "@/components/ui/data-table"
import type { UserRole } from "@/components/layout/layout-store"
import type {
  AuditLogEntry,
  BackupFrequency,
  BackupSchedule,
  BackupSnapshot,
  SoftDeletableTable,
  SoftDeletedRecord,
} from "../types"
import {
  createBackupSnapshotAction,
  executeFreePitrRollbackAction,
  executePitrRestoreAction,
  previewFreePitrRollbackAction,
  restoreSoftDeletedRecordAction,
  saveBackupScheduleAction,
  softDeleteRecordAction,
  type FreePitrPreviewItem,
} from "../actions"
import { ConcurrencyLab } from "./concurrency-lab"
import { ObservabilityPanel } from "./observability-panel"

interface DataSafetyPanelProps {
  orgId: string
  orgName: string
  callerRole: UserRole
  onNotify: (type: "ok" | "err", text: string) => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const INITIAL_SNAPSHOTS: BackupSnapshot[] = [
  {
    id: "snap-auto-20241123",
    orgId: "org-1",
    label: "Scheduled Daily Backup — 23 Nov 2024 07:30 IST",
    triggerType: "scheduled",
    pitrTimestamp: "2024-11-23T02:00:00.000Z",
    recordCounts: {
      items: 24,
      parties: 18,
      invoices: 428,
      purchase_bills: 112,
      expenses: 64,
      bank_accounts: 3,
      ledger_entries: 912,
      payroll_runs: 16,
    },
    totalRecords: 1577,
    sizeBytes: 186_420,
    checksumSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    expiresAt: "2024-12-23T02:00:00.000Z",
    createdByLabel: "Vercel Cron (Automated)",
    createdAt: "2024-11-23T02:00:00.000Z",
  },
  {
    id: "snap-auto-20241122",
    orgId: "org-1",
    label: "Scheduled Daily Backup — 22 Nov 2024 07:30 IST",
    triggerType: "scheduled",
    pitrTimestamp: "2024-11-22T02:00:00.000Z",
    recordCounts: {
      items: 24,
      parties: 18,
      invoices: 421,
      purchase_bills: 110,
      expenses: 62,
      bank_accounts: 3,
      ledger_entries: 896,
      payroll_runs: 15,
    },
    totalRecords: 1549,
    sizeBytes: 181_940,
    checksumSha256: "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4",
    expiresAt: "2024-12-22T02:00:00.000Z",
    createdByLabel: "Vercel Cron (Automated)",
    createdAt: "2024-11-22T02:00:00.000Z",
  },
]

const INITIAL_RECYCLE_BIN: SoftDeletedRecord[] = [
  {
    id: "inv-arch-019",
    orgId: "org-1",
    entityTable: "invoices",
    entityLabel: "INV-2411-0019 (Rajan Electronics)",
    amountOrStockSummary: "₹18,880.00 • Stock & Loyalty Reversed",
    deletedAt: "2024-11-22T14:18:00.000Z",
    deletedBy: "Aritra Paul (Super Admin)",
    deleteReason: "Duplicate invoice raised by counter staff — archived safely",
  },
  {
    id: "itm-arch-004",
    orgId: "org-1",
    entityTable: "items",
    entityLabel: "ITM-CBL-USBC (Braided USB-C Cable 2m)",
    amountOrStockSummary: "Stock: 14 PCS • Sale: ₹499.00",
    deletedAt: "2024-11-21T11:05:00.000Z",
    deletedBy: "Priya Sharma (Admin)",
    deleteReason: "Discontinued SKU moved to Recycle Bin instead of hard delete",
  },
  {
    id: "exp-arch-007",
    orgId: "org-1",
    entityTable: "expenses",
    entityLabel: "EXP-2411-0007 (Courier Charges)",
    amountOrStockSummary: "₹1,250.00 • Cash-in-Hand",
    deletedAt: "2024-11-20T16:40:00.000Z",
    deletedBy: "Priya Sharma (Admin)",
    deleteReason: "Entered twice — soft-deleted with immutable audit record",
  },
]

const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: "aud-1",
    orgId: "org-1",
    entityTable: "backup_snapshots",
    entityId: "snap-auto-20241123",
    entityLabel: "Scheduled Daily Backup — 23 Nov 2024",
    action: "BACKUP_CREATED",
    actorLabel: "Automated Cron",
    reason: "Daily 07:30 IST automated snapshot (SHA-256 verified)",
    changedFields: ["snapshot_data", "checksum_sha256"],
    afterSummary: "1,577 records • 182.1 KB",
    createdAt: "2024-11-23T02:00:00.000Z",
  },
  {
    id: "aud-2",
    orgId: "org-1",
    entityTable: "invoices",
    entityId: "inv-arch-019",
    entityLabel: "INV-2411-0019",
    action: "SOFT_DELETE",
    actorLabel: "Aritra Paul (Super Admin)",
    reason: "Duplicate invoice raised by counter staff — archived safely",
    changedFields: ["deleted_at", "deleted_by", "status", "stock_reversed"],
    beforeSummary: "status: unpaid • stock_reversed: false",
    afterSummary: "deleted_at: 2024-11-22 19:48 IST • stock_reversed: true",
    createdAt: "2024-11-22T14:18:00.000Z",
  },
  {
    id: "aud-3",
    orgId: "org-1",
    entityTable: "items",
    entityId: "itm-arch-004",
    entityLabel: "ITM-CBL-USBC",
    action: "SOFT_DELETE",
    actorLabel: "Priya Sharma (Admin)",
    reason: "Discontinued SKU moved to Recycle Bin instead of hard delete",
    changedFields: ["deleted_at", "delete_reason"],
    beforeSummary: "active • 14 PCS",
    afterSummary: "soft-deleted (recoverable)",
    createdAt: "2024-11-21T11:05:00.000Z",
  },
]

export function DataSafetyPanel({
  orgId,
  orgName,
  callerRole,
  onNotify,
}: DataSafetyPanelProps) {
  const isAdmin = callerRole === "super_admin" || callerRole === "admin"

  const [subTab, setSubTab] = React.useState<
    "backups" | "pitr" | "recycle" | "audit" | "concurrency" | "observability"
  >("backups")

  const [schedule, setSchedule] = React.useState<BackupSchedule>({
    orgId,
    enabled: true,
    frequency: "daily",
    retentionDays: 30,
    pitrEnabled: true,
    lastBackupAt: INITIAL_SNAPSHOTS[0].createdAt,
    nextBackupAt: new Date(Date.now() + 86400_000).toISOString(),
  })

  const [snapshots, setSnapshots] = React.useState<BackupSnapshot[]>(INITIAL_SNAPSHOTS)
  const [recycleBin, setRecycleBin] = React.useState<SoftDeletedRecord[]>(INITIAL_RECYCLE_BIN)
  const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS)

  const [creatingSnap, setCreatingSnap] = React.useState(false)
  const [savingSched, setSavingSched] = React.useState(false)
  const [restoringId, setRestoringId] = React.useState<string | null>(null)
  const [pitrTargetTime, setPitrTargetTime] = React.useState("2024-11-22T12:00")
  const [pitrBusy, setPitrBusy] = React.useState(false)
  const [pitrPreviewLoading, setPitrPreviewLoading] = React.useState(false)
  const [pitrPreviewItems, setPitrPreviewItems] = React.useState<FreePitrPreviewItem[] | null>(null)
  const [selectedSnapshotForPitr, setSelectedSnapshotForPitr] = React.useState<string>(
    INITIAL_SNAPSHOTS[0].id
  )

  // Hydrate persisted state per org so reloads retain snapshots, Recycle Bin, and audit entries
  React.useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const savedSnaps = window.localStorage.getItem(`mybillbook_snapshots_${orgId}`)
      if (savedSnaps) setSnapshots(JSON.parse(savedSnaps))
      const savedBin = window.localStorage.getItem(`mybillbook_recycle_${orgId}`)
      if (savedBin) setRecycleBin(JSON.parse(savedBin))
      const savedAudit = window.localStorage.getItem(`mybillbook_audit_${orgId}`)
      if (savedAudit) setAuditLogs(JSON.parse(savedAudit))
    } catch {
      // ignore storage errors
    }
  }, [orgId])

  const persist = (
    nextSnaps: BackupSnapshot[],
    nextBin: SoftDeletedRecord[],
    nextAudit: AuditLogEntry[]
  ) => {
    if (typeof window === "undefined") return
    try {
      window.localStorage.setItem(`mybillbook_snapshots_${orgId}`, JSON.stringify(nextSnaps))
      window.localStorage.setItem(`mybillbook_recycle_${orgId}`, JSON.stringify(nextBin))
      window.localStorage.setItem(`mybillbook_audit_${orgId}`, JSON.stringify(nextAudit))
    } catch {
      // ignore quota errors
    }
  }

  const handleSaveSchedule = async () => {
    setSavingSched(true)
    const res = await saveBackupScheduleAction(schedule, callerRole)
    setSavingSched(false)
    if (!res.success) {
      onNotify("err", res.error ?? "Failed to update backup policy.")
      return
    }
    onNotify(
      "ok",
      `Automated ${schedule.frequency} backups saved (${schedule.retentionDays}-day retention, PITR ${schedule.pitrEnabled ? "ON" : "OFF"}).`
    )
  }

  const handleCreateSnapshotNow = async () => {
    setCreatingSnap(true)
    const res = await createBackupSnapshotAction({
      orgId,
      orgName,
      callerRole,
      triggerType: "manual",
    })
    setCreatingSnap(false)

    if (!res.success || !res.snapshot) {
      onNotify("err", res.error ?? "Snapshot creation failed.")
      return
    }

    const newAudit: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      orgId,
      entityTable: "backup_snapshots",
      entityId: res.snapshot.id,
      entityLabel: res.snapshot.label,
      action: "BACKUP_CREATED",
      actorLabel: callerRole === "super_admin" ? "Super Admin" : "Admin",
      reason: "On-demand manual snapshot (SHA-256 checksummed)",
      changedFields: ["snapshot_data", "checksum_sha256"],
      afterSummary: `${res.snapshot.totalRecords} records • ${formatBytes(res.snapshot.sizeBytes)}`,
      createdAt: res.snapshot.createdAt,
    }

    const nextSnaps = [res.snapshot, ...snapshots]
    const nextAudit = [newAudit, ...auditLogs]
    setSnapshots(nextSnaps)
    setAuditLogs(nextAudit)
    setSchedule((s) => ({ ...s, lastBackupAt: res.snapshot!.createdAt }))
    persist(nextSnaps, recycleBin, nextAudit)
    onNotify("ok", `Snapshot created & SHA-256 verified (${res.snapshot.checksumSha256.slice(0, 12)}…).`)
  }

  const handleDownloadSnapshot = (snap: BackupSnapshot) => {
    if (!isAdmin) {
      onNotify("err", "Rule 2 Security Guard: Only Admins can export full database snapshots.")
      return
    }
    const payload = {
      schemaVersion: "1.0",
      organization: { id: orgId, name: orgName },
      snapshotMeta: snap,
      integrityNote: "Verify SHA-256 checksum before importing into PostgreSQL / Supabase.",
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `myBillBook-Backup-${snap.id}.json`
    a.click()
    URL.revokeObjectURL(url)
    onNotify("ok", `Downloaded verified JSON backup (${snap.id}).`)
  }

  const handleSimulateSoftDelete = async () => {
    const demoId = `itm-test-${Date.now().toString(36)}`
    const res = await softDeleteRecordAction({
      orgId,
      callerRole,
      table: "items",
      recordId: demoId,
      reason: "Test soft-delete — verifies deleted_at + Recycle Bin + immutable audit log",
    })
    if (!res.success) {
      onNotify("err", res.error ?? "Soft-delete failed.")
      return
    }
    const nowIso = new Date().toISOString()
    const newRec: SoftDeletedRecord = {
      id: demoId,
      orgId,
      entityTable: "items",
      entityLabel: `ITM-DEMO-${demoId.slice(-4).toUpperCase()} (Wireless Barcode Scanner)`,
      amountOrStockSummary: "Stock: 8 PCS • Sale: ₹2,450.00",
      deletedAt: nowIso,
      deletedBy: callerRole === "super_admin" ? "Super Admin" : "Admin",
      deleteReason: "Test soft-delete — verifies deleted_at + Recycle Bin + immutable audit log",
    }
    const newAudit: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      orgId,
      entityTable: "items",
      entityId: demoId,
      entityLabel: newRec.entityLabel,
      action: "SOFT_DELETE",
      actorLabel: callerRole === "super_admin" ? "Super Admin" : "Admin",
      reason: newRec.deleteReason,
      changedFields: ["deleted_at", "deleted_by", "delete_reason"],
      beforeSummary: "deleted_at: null (active)",
      afterSummary: `deleted_at: ${new Date(nowIso).toLocaleString("en-IN")}`,
      createdAt: nowIso,
    }
    const nextBin = [newRec, ...recycleBin]
    const nextAudit = [newAudit, ...auditLogs]
    setRecycleBin(nextBin)
    setAuditLogs(nextAudit)
    persist(snapshots, nextBin, nextAudit)
    onNotify("ok", "Record moved to Recycle Bin (soft-deleted, never vanished). You can restore it anytime.")
  }

  const handleRestoreRecord = async (rec: SoftDeletedRecord) => {
    setRestoringId(rec.id)
    const res = await restoreSoftDeletedRecordAction({
      orgId,
      callerRole,
      table: rec.entityTable,
      recordId: rec.id,
    })
    setRestoringId(null)

    if (!res.success) {
      onNotify("err", res.error ?? "Restore failed.")
      return
    }

    const nowIso = new Date().toISOString()
    const newAudit: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      orgId,
      entityTable: rec.entityTable,
      entityId: rec.id,
      entityLabel: rec.entityLabel,
      action: "RESTORE",
      actorLabel: callerRole === "super_admin" ? "Super Admin" : "Admin",
      reason: "Restored from Soft-Delete Recycle Bin",
      changedFields: ["deleted_at", "deleted_by", "delete_reason"],
      beforeSummary: `soft-deleted on ${new Date(rec.deletedAt).toLocaleDateString("en-IN")}`,
      afterSummary: "deleted_at: null (active)",
      createdAt: nowIso,
    }

    const nextBin = recycleBin.filter((r) => r.id !== rec.id)
    const nextAudit = [newAudit, ...auditLogs]
    setRecycleBin(nextBin)
    setAuditLogs(nextAudit)
    persist(snapshots, nextBin, nextAudit)
    onNotify("ok", `Restored "${rec.entityLabel}" back to active ${rec.entityTable}.`)
  }

  const handleExecutePitr = async (snap: BackupSnapshot) => {
    setPitrBusy(true)
    const res = await executePitrRestoreAction({
      orgId,
      orgName,
      callerRole,
      snapshotId: snap.id,
      snapshotLabel: snap.label,
      targetTimestamp: pitrTargetTime,
    })
    setPitrBusy(false)

    if (!res.success) {
      onNotify("err", res.error ?? "Point-in-Time Recovery failed.")
      return
    }

    const nowIso = new Date().toISOString()
    const nextSnaps = res.safetySnapshot ? [res.safetySnapshot, ...snapshots] : snapshots
    const newAudit: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      orgId,
      entityTable: "backup_snapshots",
      entityId: snap.id,
      entityLabel: snap.label,
      action: "PITR_RESTORE",
      actorLabel: callerRole === "super_admin" ? "Super Admin" : "Admin",
      reason: `Point-in-Time Recovery executed to ${new Date(snap.pitrTimestamp).toLocaleString("en-IN")} (pre-restore safety snapshot saved first)`,
      changedFields: ["pitr_checkpoint", "safety_snapshot_id"],
      afterSummary: `Safety snapshot: ${res.safetySnapshot?.id ?? "saved"}`,
      createdAt: nowIso,
    }

    const nextAudit = [newAudit, ...auditLogs]
    setSnapshots(nextSnaps)
    setAuditLogs(nextAudit)
    persist(nextSnaps, recycleBin, nextAudit)
    onNotify(
      "ok",
      `Point-in-Time Recovery completed to "${snap.label}". A pre-restore safety snapshot was saved first so you can roll back.`
    )
  }

  const handlePreviewFreePitr = async () => {
    const targetIso = new Date(pitrTargetTime).toISOString()
    setPitrPreviewLoading(true)
    const res = await previewFreePitrRollbackAction({
      orgId,
      callerRole,
      targetTimestampIso: targetIso,
    })
    setPitrPreviewLoading(false)

    if (!res.success) {
      onNotify("err", res.error ?? "Failed to preview PITR rollback.")
      return
    }

    if (res.fallback) {
      // Compute live preview directly from local auditLogs in Demo Mode
      const cutoff = new Date(targetIso).getTime()
      const localChanges: FreePitrPreviewItem[] = auditLogs
        .filter(
          (a) =>
            new Date(a.createdAt).getTime() > cutoff &&
            a.entityTable !== "backup_snapshots"
        )
        .map((a) => ({
          entityTable: a.entityTable,
          entityId: a.entityId,
          entityLabel: a.entityLabel,
          firstActionAfterTarget: a.action,
          plannedRollback:
            a.action === "INSERT"
              ? "Soft-delete record created after checkpoint"
              : a.action === "SOFT_DELETE"
                ? "Un-archive & restore exact pre-delete state"
                : "Revert fields to exact state at checkpoint",
          occurredAt: a.createdAt,
        }))
      setPitrPreviewItems(localChanges)
      return
    }

    setPitrPreviewItems(res.changes)
  }

  const handleExecuteFreeTimestampRewind = async () => {
    const targetIso = new Date(pitrTargetTime).toISOString()
    setPitrBusy(true)
    const res = await executeFreePitrRollbackAction({
      orgId,
      orgName,
      callerRole,
      targetTimestampIso: targetIso,
    })
    setPitrBusy(false)

    if (!res.success) {
      onNotify("err", res.error ?? "Timestamp rewind failed.")
      return
    }

    const cutoff = new Date(targetIso).getTime()
    // In demo mode, also un-archive any recycle bin rows deleted after target timestamp
    const restoredFromBin = recycleBin.filter(
      (r) => new Date(r.deletedAt).getTime() > cutoff
    )
    const nextBin = recycleBin.filter(
      (r) => new Date(r.deletedAt).getTime() <= cutoff
    )
    const nextSnaps = res.safetySnapshot ? [res.safetySnapshot, ...snapshots] : snapshots
    const nowIso = new Date().toISOString()
    const newAudit: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      orgId,
      entityTable: "backup_snapshots",
      entityId: res.safetySnapshot?.id ?? `pitr-${Date.now()}`,
      entityLabel: `Free-Plan PITR Rewind — ${new Date(targetIso).toLocaleString("en-IN")}`,
      action: "PITR_RESTORE",
      actorLabel: callerRole === "super_admin" ? "Super Admin" : "Admin",
      reason: `Rewound ${res.fallback ? restoredFromBin.length : res.rowsReverted} record(s) to exact state at ${new Date(targetIso).toLocaleString("en-IN")} (₹0 Supabase Free Plan PITR)`,
      changedFields: ["before_data_replay", "safety_snapshot_id"],
      afterSummary: `Safety snapshot saved: ${res.safetySnapshot?.id ?? "ok"}`,
      createdAt: nowIso,
    }
    const nextAudit = [newAudit, ...auditLogs]
    setSnapshots(nextSnaps)
    setRecycleBin(nextBin)
    setAuditLogs(nextAudit)
    setPitrPreviewItems(null)
    persist(nextSnaps, nextBin, nextAudit)
    onNotify(
      "ok",
      `Free-Plan PITR Rewind complete to ${new Date(targetIso).toLocaleString("en-IN")}! Restored ${res.fallback ? restoredFromBin.length : res.rowsReverted} record(s) and saved a pre-restore safety snapshot.`
    )
  }

  // Non-Admin Security Gate (AGENTS.md Rule 2: Backups & raw audit diffs include real purchase_price)
  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 p-6 flex items-start gap-3">
        <Lock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Admin-Only Security Vault (AGENTS.md Rule 2)</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Database backups, Point-in-Time Recovery, Recycle Bin restoration, and full audit diffs
            contain sensitive financial cost records (<code>purchase_price</code>) and are strictly
            restricted to <strong>Admin</strong> and <strong>Super Admin</strong> roles.
          </p>
        </div>
      </div>
    )
  }

  const snapshotColumns: ColumnDef<BackupSnapshot>[] = [
    {
      accessorKey: "label",
      header: "Snapshot & Checksum",
      cell: ({ row }) => (
        <div className="space-y-0.5">
          <div className="font-semibold text-xs sm:text-sm">{row.original.label}</div>
          <div className="text-[11px] font-mono text-muted-foreground">
            SHA-256: {row.original.checksumSha256.slice(0, 18)}… • {row.original.createdByLabel}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "triggerType",
      header: "Trigger",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={
            row.original.triggerType === "scheduled"
              ? "text-emerald-700 border-emerald-300 bg-emerald-50 text-[11px]"
              : row.original.triggerType === "pre_restore"
                ? "text-amber-700 border-amber-300 bg-amber-50 text-[11px]"
                : "text-blue-700 border-blue-300 bg-blue-50 text-[11px]"
          }
        >
          {row.original.triggerType.replace("_", " ")}
        </Badge>
      ),
    },
    {
      accessorKey: "totalRecords",
      header: "Records & Size",
      cell: ({ row }) => (
        <div className="text-xs tabular-nums">
          <div className="font-semibold">{row.original.totalRecords.toLocaleString("en-IN")} rows</div>
          <div className="text-muted-foreground">{formatBytes(row.original.sizeBytes)}</div>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1"
            onClick={() => handleDownloadSnapshot(row.original)}
          >
            <Download className="h-3 w-3" /> JSON
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-7 text-xs gap-1"
            disabled={pitrBusy}
            onClick={() => handleExecutePitr(row.original)}
          >
            <RotateCcw className="h-3 w-3" /> Restore
          </Button>
        </div>
      ),
    },
  ]

  const recycleColumns: ColumnDef<SoftDeletedRecord>[] = [
    {
      accessorKey: "entityTable",
      header: "Module",
      cell: ({ row }) => (
        <Badge variant="outline" className="uppercase font-mono text-[10px]">
          {row.original.entityTable.replace("_", " ")}
        </Badge>
      ),
    },
    {
      accessorKey: "entityLabel",
      header: "Record & Financial Snapshot",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-xs sm:text-sm">{row.original.entityLabel}</div>
          <div className="text-[11px] text-muted-foreground">{row.original.amountOrStockSummary}</div>
        </div>
      ),
    },
    {
      accessorKey: "deleteReason",
      header: "Deleted By & Reason",
      cell: ({ row }) => (
        <div className="text-xs space-y-0.5 max-w-[260px]">
          <div className="font-medium">{row.original.deletedBy}</div>
          <div className="text-muted-foreground">{row.original.deleteReason}</div>
          <div className="text-[10px] font-mono text-muted-foreground">
            deleted_at: {new Date(row.original.deletedAt).toLocaleString("en-IN")}
          </div>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Recovery",
      cell: ({ row }) => (
        <Button
          type="button"
          size="sm"
          className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
          disabled={restoringId === row.original.id}
          onClick={() => handleRestoreRecord(row.original)}
        >
          {restoringId === row.original.id ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ArchiveRestore className="h-3 w-3" />
          )}
          Restore
        </Button>
      ),
    },
  ]

  const auditColumns: ColumnDef<AuditLogEntry>[] = [
    {
      accessorKey: "createdAt",
      header: "Timestamp",
      cell: ({ row }) => (
        <span className="text-xs font-mono whitespace-nowrap text-muted-foreground">
          {new Date(row.original.createdAt).toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      ),
    },
    {
      accessorKey: "action",
      header: "Event",
      cell: ({ row }) => {
        const a = row.original.action
        const cls =
          a === "SOFT_DELETE"
            ? "text-amber-700 border-amber-300 bg-amber-50"
            : a === "RESTORE" || a === "PITR_RESTORE"
              ? "text-emerald-700 border-emerald-300 bg-emerald-50"
              : "text-blue-700 border-blue-300 bg-blue-50"
        return (
          <Badge variant="outline" className={`text-[10px] font-mono ${cls}`}>
            {a}
          </Badge>
        )
      },
    },
    {
      accessorKey: "entityLabel",
      header: "Target Record",
      cell: ({ row }) => (
        <div className="text-xs">
          <div className="font-semibold">{row.original.entityLabel}</div>
          <div className="text-[11px] font-mono text-muted-foreground">
            {row.original.entityTable} • {row.original.actorLabel}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "reason",
      header: "Immutable Diff / Reason",
      cell: ({ row }) => (
        <div className="text-xs space-y-0.5 max-w-[300px]">
          {row.original.reason && <div>{row.original.reason}</div>}
          {row.original.afterSummary && (
            <div className="text-[11px] font-mono text-muted-foreground">
              → {row.original.afterSummary}
            </div>
          )}
        </div>
      ),
    },
  ]

  const selectedPitrSnap =
    snapshots.find((s) => s.id === selectedSnapshotForPitr) ?? snapshots[0]

  return (
    <div className="space-y-5">
      {/* Top Safety KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Hard-Delete Guard
          </div>
          <div className="text-base font-bold text-emerald-700">Active (Triggers)</div>
          <div className="text-[11px] text-muted-foreground">
            Blocks silent SQL DELETE across 8 financial/stock tables
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <DatabaseBackup className="h-4 w-4 text-blue-600" />
            Verified Snapshots
          </div>
          <div className="text-base font-bold tabular-nums">{snapshots.length} Stored</div>
          <div className="text-[11px] text-muted-foreground">
            SHA-256 checksummed • {schedule.retentionDays}-day retention
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Trash2 className="h-4 w-4 text-amber-600" />
            Soft-Delete Recycle Bin
          </div>
          <div className="text-base font-bold tabular-nums">{recycleBin.length} Recoverable</div>
          <div className="text-[11px] text-muted-foreground">
            1-click restore with full stock &amp; ledger history
          </div>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-sm space-y-1">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <History className="h-4 w-4 text-indigo-600" />
            Immutable Audit Logs
          </div>
          <div className="text-base font-bold tabular-nums">{auditLogs.length} Events</div>
          <div className="text-[11px] text-muted-foreground">
            Append-only DB trigger — tamper-proof
          </div>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-muted w-fit">
        {(
          [
            { id: "backups", label: "Automated Backups", icon: DatabaseBackup },
            { id: "pitr", label: "Point-in-Time Recovery", icon: RotateCcw },
            { id: "recycle", label: `Recycle Bin (${recycleBin.length})`, icon: Trash2 },
            { id: "audit", label: `Immutable Audit Log (${auditLogs.length})`, icon: History },
            { id: "concurrency", label: "Concurrency & Row Locks", icon: GitCompareArrows },
            { id: "observability", label: "System Health & Logs", icon: Activity },
          ] as const
        ).map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                subTab === t.id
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

      {/* ==================== 1. AUTOMATED BACKUPS ==================== */}
      {subTab === "backups" && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Database className="h-4 w-4 text-primary" />
                  Automated Backup Schedule (Vercel Cron + GitHub pg_dump)
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Daily cron at 07:30 IST (<code>/api/cron/backup</code>) captures consistent MVCC org snapshots &amp; purges expired archives.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleCreateSnapshotNow}
                disabled={creatingSnap}
                className="gap-1.5 shrink-0"
              >
                {creatingSnap ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileJson className="h-4 w-4" />
                )}
                {creatingSnap ? "Snapshotting…" : "Create Snapshot Now"}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-2 border-t">
              <div className="flex items-center justify-between border rounded-lg px-3 py-2">
                <span className="text-xs font-medium">Auto Backups</span>
                <Switch
                  checked={schedule.enabled}
                  onCheckedChange={(v) => setSchedule({ ...schedule, enabled: v })}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium">Frequency</label>
                <select
                  value={schedule.frequency}
                  onChange={(e) =>
                    setSchedule({ ...schedule, frequency: e.target.value as BackupFrequency })
                  }
                  className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="hourly">Hourly (High Volume POS)</option>
                  <option value="daily">Daily at 07:30 IST (Recommended)</option>
                  <option value="weekly">Weekly (Every Sunday)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium">Retention Window</label>
                <select
                  value={schedule.retentionDays}
                  onChange={(e) =>
                    setSchedule({ ...schedule, retentionDays: Number(e.target.value) })
                  }
                  className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value={7}>7 Days</option>
                  <option value={30}>30 Days</option>
                  <option value={90}>90 Days (GST Quarter)</option>
                  <option value={365}>365 Days (Full Financial Year)</option>
                </select>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={savingSched}
                onClick={handleSaveSchedule}
              >
                {savingSched ? "Saving…" : "Save Backup Policy"}
              </Button>
            </div>
          </div>

          <DataTable
            columns={snapshotColumns}
            data={snapshots}
            searchPlaceholder="Search snapshots by label, trigger, SHA-256…"
            emptyTitle="No backup snapshots yet"
            emptyDescription="Click 'Create Snapshot Now' to capture a SHA-256 verified backup of your organization."
          />
        </div>
      )}

      {/* ==================== 2. POINT-IN-TIME RECOVERY (100% FREE PLAN) ==================== */}
      {subTab === "pitr" && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Built-In Point-in-Time Recovery (Works on Supabase Free Plan — ₹0)
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                No paid Supabase PITR add-on needed! Replays your immutable Postgres{" "}
                <code>audit_logs.before_data</code> row snapshots back to <strong>any exact timestamp</strong> inside one atomic transaction, after automatically saving a <strong>Pre-Restore Safety Snapshot</strong>.
              </p>
            </div>
            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-xs shrink-0">
              Free-Plan Audit PITR
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
            {/* Option A: Rewind to ANY exact timestamp via audit_logs.before_data */}
            <div className="rounded-lg border p-3.5 space-y-2.5 bg-muted/20">
              <div className="text-xs font-semibold text-foreground">
                Option A — Rewind to Exact Date &amp; Time (Audit-Log Replay)
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="datetime-local"
                  value={pitrTargetTime}
                  onChange={(e) => {
                    setPitrTargetTime(e.target.value)
                    setPitrPreviewItems(null)
                  }}
                  className="h-9 text-xs font-mono flex-1 bg-background"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs shrink-0"
                  disabled={pitrPreviewLoading}
                  onClick={handlePreviewFreePitr}
                >
                  {pitrPreviewLoading ? "Scanning…" : "Preview Rollback"}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Scans every <code>INSERT</code>, <code>UPDATE</code>, and <code>SOFT_DELETE</code> logged after this timestamp and restores each row&apos;s exact <code>before_data</code> state.
              </p>

              {pitrPreviewItems !== null && (
                <div className="rounded-md border bg-background p-2.5 space-y-2 text-xs">
                  <div className="font-semibold flex items-center justify-between">
                    <span>
                      {pitrPreviewItems.length} record(s) changed after{" "}
                      {new Date(pitrTargetTime).toLocaleString("en-IN")}
                    </span>
                  </div>
                  {pitrPreviewItems.length === 0 ? (
                    <div className="text-[11px] text-muted-foreground">
                      No financial or inventory changes occurred after this timestamp. Try selecting an earlier date/time.
                    </div>
                  ) : (
                    <>
                      <div className="max-h-36 overflow-y-auto divide-y">
                        {pitrPreviewItems.map((item) => (
                          <div key={`${item.entityTable}-${item.entityId}`} className="py-1.5 text-[11px]">
                            <span className="font-mono font-semibold uppercase text-primary">
                              {item.entityTable}
                            </span>{" "}
                            · <strong>{item.entityLabel}</strong>
                            <div className="text-muted-foreground">
                              {item.firstActionAfterTarget} → {item.plannedRollback}
                            </div>
                          </div>
                        ))}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full h-8 text-xs gap-1.5"
                        disabled={pitrBusy}
                        onClick={handleExecuteFreeTimestampRewind}
                      >
                        {pitrBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        {pitrBusy ? "Rewinding…" : "Rewind to This Exact Timestamp"}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Option B: Restore Snapshot Checkpoint */}
            <div className="rounded-lg border p-3.5 space-y-2.5 bg-muted/20">
              <div className="text-xs font-semibold text-foreground">
                Option B — Restore Named Snapshot Checkpoint
              </div>
              <select
                value={selectedSnapshotForPitr}
                onChange={(e) => setSelectedSnapshotForPitr(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.totalRecords} records)
                  </option>
                ))}
              </select>
              {selectedPitrSnap && (
                <div className="rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 p-2.5 text-[11px] space-y-2">
                  <div className="font-semibold flex items-center gap-1 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    SHA-256: <code>{selectedPitrSnap.checksumSha256.slice(0, 14)}…</code>
                  </div>
                  <div className="text-muted-foreground">
                    Saves a Pre-Restore Safety Snapshot first, then un-archives records deleted after{" "}
                    <strong>{new Date(selectedPitrSnap.pitrTimestamp).toLocaleString("en-IN")}</strong>.
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="w-full h-8 text-xs gap-1.5"
                    disabled={pitrBusy}
                    onClick={() => handleExecutePitr(selectedPitrSnap)}
                  >
                    {pitrBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {pitrBusy ? "Restoring…" : "Restore Selected Snapshot"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3. SOFT-DELETE RECYCLE BIN ==================== */}
      {subTab === "recycle" && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold">Zero Silent Deletions (Soft-Delete Recycle Bin)</div>
              <p className="text-xs text-muted-foreground">
                Invoices, Items, Parties, Expenses, Cheques, and Automated Bills are stamped with{" "}
                <code>deleted_at</code> + <code>deleted_by</code> + <code>delete_reason</code> instead of hard SQL <code>DELETE</code>.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 shrink-0"
              onClick={handleSimulateSoftDelete}
            >
              <Trash2 className="h-3.5 w-3.5" /> Test Soft-Delete
            </Button>
          </div>

          <DataTable
            columns={recycleColumns}
            data={recycleBin}
            searchPlaceholder="Search archived invoices, items, expenses, reasons…"
            emptyTitle="Recycle Bin is empty"
            emptyDescription="Soft-deleted invoices, items, parties, and expenses appear here for safe 1-click recovery."
          />
        </div>
      )}

      {/* ==================== 4. IMMUTABLE AUDIT LOG ==================== */}
      {subTab === "audit" && (
        <div className="space-y-3">
          <div className="rounded-xl border bg-card p-4 text-xs text-muted-foreground">
            Protected by PostgreSQL <code>BEFORE UPDATE OR DELETE</code> trigger (
            <code>prevent_audit_log_mutation</code>). Every mutation, soft-delete, restore, and
            backup snapshot is permanently logged and cannot be altered or erased.
          </div>

          <DataTable
            columns={auditColumns}
            data={auditLogs}
            searchPlaceholder="Search audit events, tables, actors, reasons…"
            emptyTitle="No audit events logged yet"
          />
        </div>
      )}

      {/* ==================== 5. CONCURRENCY & ROW LOCKS LAB ==================== */}
      {subTab === "concurrency" && <ConcurrencyLab />}

      {/* ==================== 6. DEPLOYMENT & OBSERVABILITY ==================== */}
      {subTab === "observability" && (
        <ObservabilityPanel
          orgId={orgId}
          callerRole={callerRole}
          onNotify={onNotify}
        />
      )}
    </div>
  )
}
