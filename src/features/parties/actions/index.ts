"use server"

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { isRealOrgUuid, ROLE_GROUPS, verifyServerOrgRole } from "@/lib/security/rbac-guard"
import type { UserRole } from "@/components/layout/layout-store"
import {
  Party,
  type CustomPriceOverride,
  type CustomerTier,
  type PartyPhoneEntry,
  type PartyType,
} from "../types"
import { PartyFormValues, PartyFormSchema, LoyaltyAdjustmentValues } from "../schemas"

interface PartyDbRow {
  id: string
  org_id: string
  type: PartyType
  name: string
  phone: string | null
  additional_phones?: PartyPhoneEntry[] | null
  email: string | null
  gstin: string | null
  billing_address: string | null
  shipping_address: string | null
  credit_limit: number | string | null
  customer_tier: CustomerTier | null
  custom_discount_pct: number | string | null
  custom_price_overrides: CustomPriceOverride[] | null
  opening_balance: number | string | null
  current_balance: number | string | null
  loyalty_points: number | string | null
  created_at: string
  updated_at: string
}

function mapPartyRow(row: PartyDbRow): Party {
  return {
    id: row.id,
    orgId: row.org_id,
    type: row.type,
    name: row.name,
    phone: row.phone,
    additionalPhones: Array.isArray(row.additional_phones) ? row.additional_phones : [],
    email: row.email,
    gstin: row.gstin,
    billingAddress: row.billing_address,
    shippingAddress: row.shipping_address,
    creditLimit:
      row.credit_limit !== null && row.credit_limit !== undefined ? Number(row.credit_limit) : null,
    customerTier: row.customer_tier,
    customDiscountPct: Number(row.custom_discount_pct || 0),
    customPriceOverrides: Array.isArray(row.custom_price_overrides)
      ? row.custom_price_overrides
      : [],
    openingBalance: Number(row.opening_balance || 0),
    currentBalance: Number(row.current_balance || 0),
    loyaltyPoints: Number(row.loyalty_points || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function getErrMsg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

/**
 * Fetch all active (non-deleted) parties for an organization
 */
export async function getPartiesAction(orgId: string): Promise<{
  data: Party[]
  error: string | null
}> {
  try {
    const supabase = await createClient()

    const { data: rows, error } = await supabase
      .from("parties")
      .select("*")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("name", { ascending: true })

    if (error) {
      return { data: [], error: error.message }
    }

    const parties: Party[] = ((rows as PartyDbRow[] | null) || []).map(mapPartyRow)
    return { data: parties, error: null }
  } catch (err: unknown) {
    return { data: [], error: getErrMsg(err, "Failed to fetch parties") }
  }
}

/**
 * Create or update a customer/supplier party with multiple phone numbers support.
 */
export async function savePartyAction(
  orgId: string,
  values: PartyFormValues,
  callerRole?: UserRole
): Promise<{ success: boolean; data?: Party; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.BILLING, {
    demoRole: callerRole,
    actionLabel: "create or edit customers and suppliers",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  try {
    const validated = PartyFormSchema.parse(values)
    const cleanPhones = (validated.additionalPhones ?? [])
      .map((p) => ({ label: p.label.trim() || "Alternate", number: p.number.trim() }))
      .filter((p) => p.number.length > 0)

    if (!isRealOrgUuid(orgId)) {
      const now = new Date().toISOString()
      return {
        success: true,
        data: {
          id: validated.id || `p-${Date.now()}`,
          orgId,
          type: validated.type,
          name: validated.name,
          phone: validated.phone || null,
          additionalPhones: cleanPhones,
          email: validated.email || null,
          gstin: validated.gstin ? validated.gstin.toUpperCase() : null,
          billingAddress: validated.billingAddress || null,
          shippingAddress: validated.shippingAddress || null,
          creditLimit: validated.creditLimit ?? null,
          customerTier: validated.type === "supplier" ? null : validated.customerTier || "Regular",
          customDiscountPct: validated.customDiscountPct,
          customPriceOverrides: validated.customPriceOverrides || [],
          openingBalance: validated.openingBalance,
          currentBalance: validated.openingBalance,
          loyaltyPoints: 0,
          createdAt: now,
          updatedAt: now,
        },
        error: null,
      }
    }

    const supabase = await createClient()

    const payload = {
      org_id: orgId,
      name: validated.name,
      type: validated.type,
      phone: validated.phone || null,
      additional_phones: cleanPhones,
      email: validated.email || null,
      gstin: validated.gstin ? validated.gstin.toUpperCase() : null,
      billing_address: validated.billingAddress || null,
      shipping_address: validated.shippingAddress || null,
      credit_limit: validated.creditLimit ?? null,
      customer_tier: validated.type === "supplier" ? null : validated.customerTier || "Regular",
      custom_discount_pct: validated.customDiscountPct,
      custom_price_overrides: validated.customPriceOverrides || [],
      opening_balance: validated.openingBalance,
    }

    if (validated.id) {
      const { data, error } = await supabase
        .from("parties")
        .update(payload)
        .eq("id", validated.id)
        .eq("org_id", orgId)
        .select()
        .single()

      if (error) return { success: false, error: error.message }
      revalidatePath("/parties")
      return { success: true, data: data ? mapPartyRow(data as PartyDbRow) : undefined, error: null }
    } else {
      const { data, error } = await supabase
        .from("parties")
        .insert({
          ...payload,
          current_balance: validated.openingBalance,
          loyalty_points: 0,
        })
        .select()
        .single()

      if (error) return { success: false, error: error.message }
      revalidatePath("/parties")
      return { success: true, data: data ? mapPartyRow(data as PartyDbRow) : undefined, error: null }
    }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to save party") }
  }
}

/**
 * Soft-delete a customer / supplier party (Admin-only, Recycle Bin safe, preserves ledger history).
 */
export async function deletePartyAction(
  orgId: string,
  partyId: string,
  reason?: string,
  callerRole?: UserRole
): Promise<{ success: boolean; error: string | null }> {
  const authCheck = await verifyServerOrgRole(orgId, ROLE_GROUPS.ADMIN_ONLY, {
    demoRole: callerRole,
    actionLabel: "delete customers or suppliers",
  })
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error ?? "Access denied" }
  }

  if (!isRealOrgUuid(orgId) || !isRealOrgUuid(partyId)) {
    return { success: true, error: null }
  }

  try {
    const supabase = await createClient()
    const cleanReason = reason?.trim() || "Deleted from Parties Management"

    const { error: rpcError } = await supabase.rpc("soft_delete_record", {
      p_org_id: orgId,
      p_table_name: "parties",
      p_record_id: partyId,
      p_reason: cleanReason,
    })

    if (rpcError) {
      // Fallback if soft_delete_record RPC is not deployed yet
      const { error: updErr } = await supabase
        .from("parties")
        .update({
          deleted_at: new Date().toISOString(),
          delete_reason: cleanReason,
        })
        .eq("id", partyId)
        .eq("org_id", orgId)
      if (updErr) return { success: false, error: updErr.message }
    }

    revalidatePath("/parties")
    return { success: true, error: null }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to delete party") }
  }
}

/**
 * Adjust loyalty points / cashback for a party atomically via `adjust_party_loyalty_atomic` RPC.
 */
export async function adjustLoyaltyPointsAction(
  orgId: string,
  values: LoyaltyAdjustmentValues
): Promise<{ success: boolean; newTotal?: number; error: string | null }> {
  if (!isRealOrgUuid(orgId)) {
    return { success: true, newTotal: Math.max(0, values.points), error: null }
  }

  try {
    const supabase = await createClient()

    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "adjust_party_loyalty_atomic",
      {
        p_org_id: orgId,
        p_party_id: values.partyId,
        p_delta: values.points,
      }
    )

    if (!rpcErr && rpcData && typeof rpcData === "object") {
      revalidatePath("/parties")
      return {
        success: true,
        newTotal: Number((rpcData as { new_total?: number }).new_total ?? 0),
        error: null,
      }
    }

    const { data: party, error: fetchErr } = await supabase
      .from("parties")
      .select("id, loyalty_points")
      .eq("id", values.partyId)
      .eq("org_id", orgId)
      .single()

    if (fetchErr || !party) {
      return { success: false, error: "Party not found" }
    }

    const currentPts = Number(party.loyalty_points || 0)
    const newTotal = Math.max(0, currentPts + values.points)

    const { error: updateErr } = await supabase
      .from("parties")
      .update({ loyalty_points: newTotal })
      .eq("id", values.partyId)
      .eq("org_id", orgId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    revalidatePath("/parties")
    return { success: true, newTotal, error: null }
  } catch (err: unknown) {
    return { success: false, error: getErrMsg(err, "Failed to adjust loyalty points") }
  }
}
