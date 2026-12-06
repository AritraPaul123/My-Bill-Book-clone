export type BackupFrequency = "hourly" | "daily" | "weekly"

export type BackupTriggerType = "manual" | "scheduled" | "pre_restore"

export type SoftDeletableTable =
  | "items"
  | "categories"
  | "parties"
  | "invoices"
  | "purchase_bills"
  | "expenses"
  | "automated_bills"
  | "cheques"
  | "staff_invitations"

export type AuditActionType =
  | "INSERT"
  | "UPDATE"
  | "SOFT_DELETE"
  | "RESTORE"
  | "BACKUP_CREATED"
  | "PITR_RESTORE"

export interface BackupSchedule {
  orgId: string
  enabled: boolean
  frequency: BackupFrequency
  retentionDays: number
  pitrEnabled: boolean
  lastBackupAt: string | null
  nextBackupAt: string | null
}

export interface BackupSnapshot {
  id: string
  orgId: string
  label: string
  triggerType: BackupTriggerType
  pitrTimestamp: string
  recordCounts: {
    items: number
    parties: number
    invoices: number
    purchase_bills: number
    expenses: number
    bank_accounts: number
    ledger_entries: number
    payroll_runs: number
  }
  totalRecords: number
  sizeBytes: number
  checksumSha256: string
  expiresAt: string
  createdByLabel: string
  createdAt: string
}

export interface SoftDeletedRecord {
  id: string
  orgId: string
  entityTable: SoftDeletableTable
  entityLabel: string
  amountOrStockSummary: string
  deletedAt: string
  deletedBy: string
  deleteReason: string
  /**
   * Optional full snapshot of the deleted object so instant client/Demo-Mode
   * recovery reconstructs every field accurately across routes.
   */
  payload?: unknown
}

export interface AuditLogEntry {
  id: string
  orgId: string
  entityTable: string
  entityId: string
  entityLabel: string
  action: AuditActionType
  actorLabel: string
  reason?: string | null
  changedFields: string[]
  beforeSummary?: string | null
  afterSummary?: string | null
  createdAt: string
}
