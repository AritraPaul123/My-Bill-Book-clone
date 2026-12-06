"use client"

import { create } from "zustand"
import type {
  AuditLogEntry,
  SoftDeletableTable,
  SoftDeletedRecord,
} from "../types"

const ALL_TABLES: SoftDeletableTable[] = [
  "items",
  "categories",
  "parties",
  "invoices",
  "purchase_bills",
  "expenses",
  "automated_bills",
  "cheques",
  "staff_invitations",
]

type DeletedIdMap = Record<SoftDeletableTable, string[]>
type RestoredPayloadMap = Record<SoftDeletableTable, Record<string, unknown>>

function emptyDeletedIds(): DeletedIdMap {
  return {
    items: [],
    categories: [],
    parties: [],
    invoices: [],
    purchase_bills: [],
    expenses: [],
    automated_bills: [],
    cheques: [],
    staff_invitations: [],
  }
}

function emptyRestoredPayloads(): RestoredPayloadMap {
  return {
    items: {},
    categories: {},
    parties: {},
    invoices: {},
    purchase_bills: {},
    expenses: {},
    automated_bills: {},
    cheques: {},
    staff_invitations: {},
  }
}

export function buildInitialRecycleBin(orgId = "org-1"): SoftDeletedRecord[] {
  return [
    {
      id: "inv-arch-019",
      orgId,
      entityTable: "invoices",
      entityLabel: "INV-2411-0019 (Rajan Electronics)",
      amountOrStockSummary: "₹18,880.00 • Stock & Loyalty Reversed",
      deletedAt: "2024-11-22T14:18:00.000Z",
      deletedBy: "Aritra Paul (Super Admin)",
      deleteReason: "Duplicate invoice raised by counter staff — archived safely",
      payload: {
        id: "inv-arch-019",
        orgId,
        invoiceNo: "INV-2411-0019",
        invoiceType: "sales_invoice",
        partyId: "party-001",
        partyName: "Rajan Electronics",
        partyGstin: "27AABCR1234B1Z5",
        invoiceDate: "2024-11-22",
        dueDate: "2024-12-06",
        status: "sent",
        paymentMode: "Credit",
        subtotal: 16000,
        discountAmount: 0,
        taxableAmount: 16000,
        cgstAmount: 1440,
        sgstAmount: 1440,
        igstAmount: 0,
        totalTaxAmount: 2880,
        totalAmount: 18880,
        amountPaid: 0,
        balanceDue: 18880,
        loyaltyPointsRedeemed: 0,
        loyaltyDiscountAmount: 0,
        loyaltyPointsEarned: 188,
        isInterstate: false,
        placeOfSupply: "27",
        reverseCharge: false,
        eInvoiceStatus: "pending",
        revisionNo: 1,
        stockReversed: false,
        items: [],
        createdAt: "2024-11-22T13:55:00.000Z",
        updatedAt: "2024-11-22T14:18:00.000Z",
      },
    },
    {
      id: "itm-arch-004",
      orgId,
      entityTable: "items",
      entityLabel: "ITM-CBL-2M (Braided USB-C Cable 2m Pro)",
      amountOrStockSummary: "Stock: 14 PCS • Sale: ₹499.00",
      deletedAt: "2024-11-21T11:05:00.000Z",
      deletedBy: "Priya Sharma (Admin)",
      deleteReason: "Discontinued SKU moved to Recycle Bin instead of hard delete",
      payload: {
        id: "itm-arch-004",
        orgId,
        categoryId: "cat-2",
        subcategoryId: "subcat-2-1",
        subSubcategoryId: null,
        itemCode: "ITM-CBL-2M",
        name: "Braided USB-C Cable 2m Pro",
        hsnSac: "85444299",
        unit: "PCS",
        purchaseUnit: "BOX",
        unitsPerPack: 10,
        salePrice: 499,
        purchasePrice: 280,
        packPurchasePrice: 2800,
        dummyPurchasePrice: 330,
        taxRate: 18,
        currentStock: 14,
        lowStockAlert: 5,
        description: "Restorable archived SKU from Recycle Bin",
        imageUrl: null,
        isPublicStorefront: true,
        isActive: true,
        createdAt: "2024-11-01T10:00:00.000Z",
        updatedAt: "2024-11-21T11:05:00.000Z",
      },
    },
    {
      id: "exp-arch-007",
      orgId,
      entityTable: "expenses",
      entityLabel: "EXP-2411-0007 (Courier Charges)",
      amountOrStockSummary: "₹1,250.00 • Cash-in-Hand",
      deletedAt: "2024-11-20T16:40:00.000Z",
      deletedBy: "Priya Sharma (Admin)",
      deleteReason: "Entered twice — soft-deleted with immutable audit record",
      payload: {
        id: "exp-arch-007",
        orgId,
        expenseNo: "EXP-2411-0007",
        category: "Logistics & Freight",
        description: "Courier Charges — Express Dispatch",
        vendorName: "BlueDart Express",
        baseAmount: 1250,
        hasGstItc: false,
        gstRate: 0,
        gstAmount: 0,
        totalAmount: 1250,
        paymentMode: "Cash",
        accountId: "acc-cash-1",
        accountName: "Cash-in-Hand (Counter Drawer)",
        expenseDate: "2024-11-20",
        receiptRef: "BD-77412",
        createdAt: "2024-11-20T16:10:00.000Z",
      },
    },
  ]
}

export function buildInitialAuditLogs(orgId = "org-1"): AuditLogEntry[] {
  return [
    {
      id: "aud-1",
      orgId,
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
      orgId,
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
      orgId,
      entityTable: "items",
      entityId: "itm-arch-004",
      entityLabel: "ITM-CBL-2M",
      action: "SOFT_DELETE",
      actorLabel: "Priya Sharma (Admin)",
      reason: "Discontinued SKU moved to Recycle Bin instead of hard delete",
      changedFields: ["deleted_at", "delete_reason"],
      beforeSummary: "active • 14 PCS",
      afterSummary: "soft-deleted (recoverable)",
      createdAt: "2024-11-21T11:05:00.000Z",
    },
  ]
}

interface OrgRecoveryBucket {
  records: SoftDeletedRecord[]
  auditLogs: AuditLogEntry[]
  deletedIds: DeletedIdMap
  restoredPayloads: RestoredPayloadMap
}

interface RecycleBinState {
  hydratedOrgs: Record<string, boolean>
  buckets: Record<string, OrgRecoveryBucket>
  versionCounter: number

  ensureHydrated: (orgId: string, isLiveDb?: boolean) => void
  syncLiveRecords: (orgId: string, liveRecords: SoftDeletedRecord[]) => void
  archiveRecords: (orgId: string, entries: SoftDeletedRecord[]) => void
  restoreRecordLocal: (
    orgId: string,
    recordId: string,
    actorLabel: string
  ) => SoftDeletedRecord | null
  restoreAfterTimestampLocal: (
    orgId: string,
    cutoffIso: string,
    actorLabel: string
  ) => SoftDeletedRecord[]
  appendAuditLog: (orgId: string, entry: AuditLogEntry) => void
}

function loadBucketFromStorage(orgId: string, isLiveDb = false): OrgRecoveryBucket {
  const defaultBucket: OrgRecoveryBucket = {
    records: isLiveDb ? [] : buildInitialRecycleBin(orgId),
    auditLogs: isLiveDb ? [] : buildInitialAuditLogs(orgId),
    deletedIds: emptyDeletedIds(),
    restoredPayloads: emptyRestoredPayloads(),
  }

  if (typeof window === "undefined") return defaultBucket

  try {
    const rawBin = window.localStorage.getItem(`mybillbook_recycle_${orgId}`)
    const rawAudit = window.localStorage.getItem(`mybillbook_audit_${orgId}`)
    const rawDel = window.localStorage.getItem(`mybillbook_deleted_ids_${orgId}`)
    const rawRestored = window.localStorage.getItem(`mybillbook_restored_payloads_${orgId}`)

    const parsedBin: SoftDeletedRecord[] | null = rawBin ? JSON.parse(rawBin) : null
    const parsedAudit: AuditLogEntry[] | null = rawAudit ? JSON.parse(rawAudit) : null
    const parsedDel: Partial<DeletedIdMap> | null = rawDel ? JSON.parse(rawDel) : null
    const parsedRestored: Partial<RestoredPayloadMap> | null = rawRestored
      ? JSON.parse(rawRestored)
      : null

    // Backfill payloads for pre-existing sample records if saved before payload support
    const seedMap = new Map(buildInitialRecycleBin(orgId).map((r) => [r.id, r.payload]))
    const hydratedRecords = (parsedBin ?? defaultBucket.records).map((r) => ({
      ...r,
      payload: r.payload !== undefined ? r.payload : seedMap.get(r.id),
    }))

    return {
      records: hydratedRecords,
      auditLogs: parsedAudit ?? defaultBucket.auditLogs,
      deletedIds: { ...emptyDeletedIds(), ...(parsedDel ?? {}) },
      restoredPayloads: { ...emptyRestoredPayloads(), ...(parsedRestored ?? {}) },
    }
  } catch {
    return defaultBucket
  }
}

function persistBucketToStorage(orgId: string, bucket: OrgRecoveryBucket) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(`mybillbook_recycle_${orgId}`, JSON.stringify(bucket.records))
    window.localStorage.setItem(`mybillbook_audit_${orgId}`, JSON.stringify(bucket.auditLogs))
    window.localStorage.setItem(
      `mybillbook_deleted_ids_${orgId}`,
      JSON.stringify(bucket.deletedIds)
    )
    window.localStorage.setItem(
      `mybillbook_restored_payloads_${orgId}`,
      JSON.stringify(bucket.restoredPayloads)
    )
  } catch {
    // ignore storage quota errors
  }
}

export const useRecycleBinStore = create<RecycleBinState>((set, get) => ({
  hydratedOrgs: {},
  buckets: {},
  versionCounter: 0,

  ensureHydrated: (orgId, isLiveDb = false) => {
    if (!orgId || get().hydratedOrgs[orgId]) return
    const loaded = loadBucketFromStorage(orgId, isLiveDb)
    set((s) => ({
      hydratedOrgs: { ...s.hydratedOrgs, [orgId]: true },
      buckets: { ...s.buckets, [orgId]: loaded },
      versionCounter: s.versionCounter + 1,
    }))
  },

  syncLiveRecords: (orgId, liveRecords) => {
    const existing = get().buckets[orgId] ?? loadBucketFromStorage(orgId, true)
    const payloadCache = new Map(existing.records.map((r) => [r.id, r.payload]))
    const merged = liveRecords.map((r) => ({
      ...r,
      payload: r.payload ?? payloadCache.get(r.id),
    }))
    const nextBucket: OrgRecoveryBucket = {
      ...existing,
      records: merged,
    }
    persistBucketToStorage(orgId, nextBucket)
    set((s) => ({
      hydratedOrgs: { ...s.hydratedOrgs, [orgId]: true },
      buckets: { ...s.buckets, [orgId]: nextBucket },
      versionCounter: s.versionCounter + 1,
    }))
  },

  archiveRecords: (orgId, entries) => {
    if (!orgId || entries.length === 0) return
    const existing = get().buckets[orgId] ?? loadBucketFromStorage(orgId)
    const incomingIds = new Set(entries.map((e) => e.id))

    const nextDeletedIds: DeletedIdMap = { ...existing.deletedIds }
    const nextRestored: RestoredPayloadMap = { ...existing.restoredPayloads }
    const newAudits: AuditLogEntry[] = []

    entries.forEach((e) => {
      const tbl = e.entityTable
      const curSet = new Set(nextDeletedIds[tbl] ?? [])
      curSet.add(e.id)
      nextDeletedIds[tbl] = Array.from(curSet)

      if (nextRestored[tbl] && e.id in nextRestored[tbl]) {
        const clone = { ...nextRestored[tbl] }
        delete clone[e.id]
        nextRestored[tbl] = clone
      }

      newAudits.push({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        orgId,
        entityTable: e.entityTable,
        entityId: e.id,
        entityLabel: e.entityLabel,
        action: "SOFT_DELETE",
        actorLabel: e.deletedBy,
        reason: e.deleteReason,
        changedFields: ["deleted_at", "deleted_by", "delete_reason"],
        beforeSummary: "deleted_at: null (active)",
        afterSummary: `deleted_at: ${new Date(e.deletedAt).toLocaleString("en-IN")}`,
        createdAt: e.deletedAt,
      })
    })

    const nextBucket: OrgRecoveryBucket = {
      records: [
        ...entries,
        ...existing.records.filter((r) => !incomingIds.has(r.id)),
      ],
      auditLogs: [...newAudits, ...existing.auditLogs],
      deletedIds: nextDeletedIds,
      restoredPayloads: nextRestored,
    }

    persistBucketToStorage(orgId, nextBucket)
    set((s) => ({
      hydratedOrgs: { ...s.hydratedOrgs, [orgId]: true },
      buckets: { ...s.buckets, [orgId]: nextBucket },
      versionCounter: s.versionCounter + 1,
    }))
  },

  restoreRecordLocal: (orgId, recordId, actorLabel) => {
    const existing = get().buckets[orgId] ?? loadBucketFromStorage(orgId)
    const target = existing.records.find((r) => r.id === recordId)
    if (!target) return null

    const tbl = target.entityTable
    const nextDeletedIds: DeletedIdMap = {
      ...existing.deletedIds,
      [tbl]: (existing.deletedIds[tbl] ?? []).filter((id) => id !== recordId),
    }

    const nextRestored: RestoredPayloadMap = { ...existing.restoredPayloads }
    if (target.payload !== undefined) {
      nextRestored[tbl] = {
        ...(nextRestored[tbl] ?? {}),
        [recordId]: target.payload,
      }
    }

    const nowIso = new Date().toISOString()
    const restoreAudit: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orgId,
      entityTable: tbl,
      entityId: target.id,
      entityLabel: target.entityLabel,
      action: "RESTORE",
      actorLabel,
      reason: "Restored from Soft-Delete Recycle Bin",
      changedFields: ["deleted_at", "deleted_by", "delete_reason"],
      beforeSummary: `soft-deleted on ${new Date(target.deletedAt).toLocaleDateString("en-IN")}`,
      afterSummary: "deleted_at: null (active)",
      createdAt: nowIso,
    }

    const nextBucket: OrgRecoveryBucket = {
      records: existing.records.filter((r) => r.id !== recordId),
      auditLogs: [restoreAudit, ...existing.auditLogs],
      deletedIds: nextDeletedIds,
      restoredPayloads: nextRestored,
    }

    persistBucketToStorage(orgId, nextBucket)
    set((s) => ({
      hydratedOrgs: { ...s.hydratedOrgs, [orgId]: true },
      buckets: { ...s.buckets, [orgId]: nextBucket },
      versionCounter: s.versionCounter + 1,
    }))

    return target
  },

  restoreAfterTimestampLocal: (orgId, cutoffIso, actorLabel) => {
    const existing = get().buckets[orgId] ?? loadBucketFromStorage(orgId)
    const cutoff = new Date(cutoffIso).getTime()
    const toRestore = existing.records.filter(
      (r) => new Date(r.deletedAt).getTime() > cutoff
    )
    if (toRestore.length === 0) return []

    const restoreIds = new Set(toRestore.map((r) => r.id))
    const nextDeletedIds: DeletedIdMap = { ...existing.deletedIds }
    const nextRestored: RestoredPayloadMap = { ...existing.restoredPayloads }

    ALL_TABLES.forEach((tbl) => {
      nextDeletedIds[tbl] = (nextDeletedIds[tbl] ?? []).filter(
        (id) => !restoreIds.has(id)
      )
    })

    toRestore.forEach((rec) => {
      if (rec.payload !== undefined) {
        nextRestored[rec.entityTable] = {
          ...(nextRestored[rec.entityTable] ?? {}),
          [rec.id]: rec.payload,
        }
      }
    })

    const nowIso = new Date().toISOString()
    const pitrAudit: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      orgId,
      entityTable: "backup_snapshots",
      entityId: `pitr-${Date.now().toString(36)}`,
      entityLabel: `PITR Rewind → ${new Date(cutoffIso).toLocaleString("en-IN")}`,
      action: "PITR_RESTORE",
      actorLabel,
      reason: `Restored ${toRestore.length} soft-deleted record(s) deleted after checkpoint`,
      changedFields: ["deleted_at", "is_active"],
      afterSummary: `${toRestore.length} record(s) restored`,
      createdAt: nowIso,
    }

    const nextBucket: OrgRecoveryBucket = {
      records: existing.records.filter((r) => !restoreIds.has(r.id)),
      auditLogs: [pitrAudit, ...existing.auditLogs],
      deletedIds: nextDeletedIds,
      restoredPayloads: nextRestored,
    }

    persistBucketToStorage(orgId, nextBucket)
    set((s) => ({
      hydratedOrgs: { ...s.hydratedOrgs, [orgId]: true },
      buckets: { ...s.buckets, [orgId]: nextBucket },
      versionCounter: s.versionCounter + 1,
    }))

    return toRestore
  },

  appendAuditLog: (orgId, entry) => {
    const existing = get().buckets[orgId] ?? loadBucketFromStorage(orgId)
    const nextBucket: OrgRecoveryBucket = {
      ...existing,
      auditLogs: [entry, ...existing.auditLogs],
    }
    persistBucketToStorage(orgId, nextBucket)
    set((s) => ({
      hydratedOrgs: { ...s.hydratedOrgs, [orgId]: true },
      buckets: { ...s.buckets, [orgId]: nextBucket },
      versionCounter: s.versionCounter + 1,
    }))
  },
}))

/**
 * Pure helper to merge Demo/client-side soft-deletions and Recycle Bin restorations
 * onto any module's base array so deleted items stay deleted across reloads and
 * restored items reappear immediately on the module page.
 */
export function applyRecoveryDelta<T extends { id: string }>(
  bucket: OrgRecoveryBucket | undefined,
  table: SoftDeletableTable,
  baseList: T[]
): T[] {
  if (!bucket) return baseList
  const deletedSet = new Set(bucket.deletedIds[table] ?? [])
  const restoredMap = (bucket.restoredPayloads[table] ?? {}) as Record<string, T>

  const activeBase = baseList.filter((item) => !deletedSet.has(item.id))
  const existingIds = new Set(activeBase.map((item) => item.id))

  const newlyRestored: T[] = []
  Object.entries(restoredMap).forEach(([id, payload]) => {
    if (!deletedSet.has(id) && payload && typeof payload === "object" && !existingIds.has(id)) {
      newlyRestored.push(payload)
    }
  })

  return [...newlyRestored, ...activeBase]
}
