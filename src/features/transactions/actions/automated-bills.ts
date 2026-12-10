"use server"

import { createClient } from "@/lib/supabase/server"
import type { AutomatedBill } from "../types"

const MOCK_AUTOMATED: AutomatedBill[] = [
  {
    id: "ab-001",
    orgId: "org-demo",
    partyId: "party-001",
    partyName: "Rajan Electronics",
    name: "Monthly Maintenance Bill",
    frequency: "monthly",
    startDate: "2024-01-01",
    nextRunDate: "2024-12-01",
    lastRunDate: "2024-11-01",
    templateInvoiceData: { invoiceType: "sales_invoice" },
    isActive: true,
    totalRuns: 11,
    maxRuns: null,
    createdAt: "2024-01-01T00:00:00Z",
    updatedAt: "2024-11-01T00:00:00Z",
  },
]

export async function getAutomatedBillsAction(
  orgId: string
): Promise<{ data: AutomatedBill[]; error?: string }> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("automated_bills")
      .select(`*, parties(name)`)
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })

    if (error) throw error

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bills: AutomatedBill[] = (data || []).map((row: any) => ({
      id: row.id,
      orgId: row.org_id,
      partyId: row.party_id,
      partyName: row.parties?.name ?? null,
      name: row.name,
      frequency: row.frequency,
      startDate: row.start_date,
      nextRunDate: row.next_run_date,
      lastRunDate: row.last_run_date,
      templateInvoiceData: row.template_invoice_data,
      isActive: row.is_active,
      totalRuns: row.total_runs,
      maxRuns: row.max_runs,
      notes: row.notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))

    return { data: bills }
  } catch {
    return { data: MOCK_AUTOMATED }
  }
}

export async function saveAutomatedBillAction(
  orgId: string,
  values: {
    id?: string
    partyId?: string
    name: string
    frequency: "weekly" | "monthly" | "yearly"
    startDate: string
    maxRuns?: number
    notes?: string
    templateInvoiceData?: Record<string, unknown>
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()

    const payload = {
      org_id: orgId,
      party_id: values.partyId?.trim() || null,
      name: values.name,
      frequency: values.frequency,
      start_date: values.startDate,
      next_run_date: values.startDate,
      max_runs: values.maxRuns ?? null,
      notes: values.notes ?? null,
      template_invoice_data: values.templateInvoiceData ?? {},
      is_active: true,
    }

    if (values.id) {
      const { error } = await supabase
        .from("automated_bills")
        .update(payload)
        .eq("id", values.id)
      if (error) throw error
    } else {
      const { error } = await supabase.from("automated_bills").insert(payload)
      if (error) throw error
    }

    return { success: true }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Failed to save automated bill schedule."
    return { success: false, error: msg }
  }
}

export async function toggleAutomatedBillAction(
  billId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("automated_bills")
      .update({ is_active: isActive })
      .eq("id", billId)
    if (error) throw error
    return { success: true }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Failed to save automated bill schedule."
    return { success: false, error: msg }
  }
}

export async function deleteAutomatedBillAction(
  billId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    // Soft-delete instead of hard DELETE so recurring billing history never vanishes silently
    const { error } = await supabase
      .from("automated_bills")
      .update({
        deleted_at: new Date().toISOString(),
        delete_reason: "Archived by user",
        is_active: false,
      })
      .eq("id", billId)
    if (error) throw error
    return { success: true }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Failed to save automated bill schedule."
    return { success: false, error: msg }
  }
}
