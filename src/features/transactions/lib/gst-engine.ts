/**
 * Authoritative Indian GST Calculation & Supply Regime Engine.
 * Handles edge cases:
 *  1. Place of Supply (PoS) vs Supplier State Code (Section 10 IGST Act)
 *  2. SEZ & Export supplies -> ALWAYS Inter-State (IGST), even within same state (Sec 7(5)(b))
 *  3. Union Territories without legislature -> CGST + UTGST label
 *  4. Bill-To (GSTIN state) vs Ship-To (Place of Supply) mismatch advisory
 *  5. Zero-paisa-drift tax split: sgstOrUtgst = round(totalTax - cgst, 2)
 */

export type GSTSupplyCategory =
  | "regular"
  | "sez_with_tax"
  | "sez_without_tax"
  | "export"

/** Indian Union Territories without legislature (levy UTGST instead of SGST) */
export const UTGST_STATE_CODES = new Set(["04", "26", "31", "35", "38"])

export interface GSTRegimeResult {
  isInterstate: boolean
  taxLabelPrimary: "IGST" | "CGST"
  taxLabelSecondary: "SGST" | "UTGST" | null
  zeroRated: boolean
  reason: string
  advisory?: string
}

export function resolveGSTSupplyRegime(params: {
  orgStateCode: string
  placeOfSupply?: string | null
  partyGstin?: string | null
  supplyCategory?: GSTSupplyCategory
}): GSTRegimeResult {
  const orgState = (params.orgStateCode || "27").trim()
  const gstinState =
    params.partyGstin && params.partyGstin.trim().length >= 2
      ? params.partyGstin.trim().slice(0, 2)
      : null
  const pos = (params.placeOfSupply || gstinState || orgState).trim()
  const category = params.supplyCategory ?? "regular"

  // Bill-to / Ship-to mismatch advisory
  const advisory =
    gstinState && params.placeOfSupply && gstinState !== params.placeOfSupply
      ? `Bill-To GSTIN state (${gstinState}) differs from Place of Supply (${params.placeOfSupply}). Under Sec 10 IGST Act, tax regime follows Place of Supply.`
      : undefined

  // Edge Case A: SEZ without tax (LUT) or Export under LUT -> Zero-rated Inter-State
  if (category === "sez_without_tax" || category === "export") {
    return {
      isInterstate: true,
      taxLabelPrimary: "IGST",
      taxLabelSecondary: null,
      zeroRated: true,
      reason:
        category === "export"
          ? "Export supply under LUT (Zero-Rated Inter-State)"
          : "SEZ supply under LUT (Zero-Rated Inter-State)",
      advisory,
    }
  }

  // Edge Case B: SEZ with tax -> ALWAYS IGST even if inside same state!
  if (category === "sez_with_tax") {
    return {
      isInterstate: true,
      taxLabelPrimary: "IGST",
      taxLabelSecondary: null,
      zeroRated: false,
      reason: "SEZ supply is mandatorily Inter-State (IGST) under Sec 7(5)(b), even within same state.",
      advisory,
    }
  }

  // Edge Case C: Place of Supply differs from Supplier State -> Inter-State (IGST)
  if (pos !== orgState) {
    return {
      isInterstate: true,
      taxLabelPrimary: "IGST",
      taxLabelSecondary: null,
      zeroRated: false,
      reason: `Inter-State supply (Origin ${orgState} → PoS ${pos}) → IGST`,
      advisory,
    }
  }

  // Edge Case D: Intra-UT (UTGST) vs Intra-State (SGST)
  if (UTGST_STATE_CODES.has(orgState)) {
    return {
      isInterstate: false,
      taxLabelPrimary: "CGST",
      taxLabelSecondary: "UTGST",
      zeroRated: false,
      reason: `Intra-Union Territory supply (${orgState}) → CGST + UTGST`,
      advisory,
    }
  }

  return {
    isInterstate: false,
    taxLabelPrimary: "CGST",
    taxLabelSecondary: "SGST",
    zeroRated: false,
    reason: `Intra-State supply (${orgState}) → CGST + SGST`,
    advisory,
  }
}

/**
 * Computes line-item GST with exact zero-paisa-drift rounding:
 * Guarantees cgst + sgst === totalTax down to ₹0.01 (never drifts on odd paise).
 */
export function calculateGSTLineExact(params: {
  quantity: number
  unitPrice: number
  discountPct: number
  taxRate: number
  regime: GSTRegimeResult
}) {
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

  const lineSubtotal = round2(params.quantity * params.unitPrice)
  const discountAmount = round2((lineSubtotal * params.discountPct) / 100)
  const taxableAmount = round2(lineSubtotal - discountAmount)

  const effectiveRate = params.regime.zeroRated ? 0 : params.taxRate
  const totalTax = round2((taxableAmount * effectiveRate) / 100)

  let cgst = 0
  let sgst = 0
  let igst = 0

  if (params.regime.isInterstate) {
    igst = totalTax
  } else {
    cgst = round2(totalTax / 2)
    // Exact remainder prevents ₹0.01 rounding drift on odd-paisa taxes (e.g. ₹5.01 -> ₹2.51 + ₹2.50)
    sgst = round2(totalTax - cgst)
  }

  const totalAmount = round2(taxableAmount + totalTax)

  return {
    lineSubtotal,
    discountAmount,
    taxableAmount,
    effectiveRate,
    cgst,
    sgst,
    igst,
    totalTax,
    totalAmount,
  }
}
