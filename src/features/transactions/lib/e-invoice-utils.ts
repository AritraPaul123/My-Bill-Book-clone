/**
 * E-Invoice pure utility functions (no "use server" — these run client-side too)
 * GST IRN Payload Builder
 */
import type { Invoice, EInvoicePayload } from "../types"

export function generateEInvoicePayload(
  invoice: Invoice,
  orgGstin: string,
  orgName: string,
  orgAddress: string,
  orgStateCode: string,
  orgPin: number
): EInvoicePayload {
  const partyStateCode = invoice.partyGstin?.slice(0, 2) ?? orgStateCode
  const isB2B = !!(invoice.partyGstin && invoice.partyGstin.length === 15)

  const payload: EInvoicePayload = {
    version: "1.1",
    tranDtls: {
      taxSch: "GST",
      supTyp: isB2B ? "B2B" : "B2C",
      regRev: invoice.reverseCharge ? "Y" : "N",
      igstOnIntra: "N",
    },
    docDtls: {
      typ: "INV",
      no: invoice.invoiceNo,
      dt: formatDDMMYYYY(invoice.invoiceDate),
    },
    sellerDtls: {
      gstin: orgGstin,
      trdNm: orgName,
      addr1: orgAddress,
      loc: orgName,
      pin: orgPin,
      stcd: orgStateCode,
    },
    buyerDtls: {
      gstin: invoice.partyGstin || "URP",
      trdNm: invoice.partyName || "Consumer",
      addr1: "N/A",
      loc: invoice.placeOfSupply || orgStateCode,
      pin: 400001,
      stcd: partyStateCode,
      pos: invoice.placeOfSupply || orgStateCode,
    },
    itemList: (invoice.items || []).map((item, idx) => ({
      slNo: String(idx + 1),
      prdDesc: item.itemName,
      isServc: "N",
      hsnCd: item.hsnSac || "9999",
      qty: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice,
      totAmt: item.quantity * item.unitPrice,
      discount: (item.discountPct / 100) * item.quantity * item.unitPrice,
      assAmt: item.taxableAmount,
      gstRt: item.cgstRate + item.sgstRate + item.igstRate,
      igstAmt: item.igstAmount,
      cgstAmt: item.cgstAmount,
      sgstAmt: item.sgstAmount,
      totItemVal: item.totalAmount,
    })),
    valDtls: {
      assVal: invoice.taxableAmount,
      cgstVal: invoice.cgstAmount,
      sgstVal: invoice.sgstAmount,
      igstVal: invoice.igstAmount,
      totInvVal: invoice.totalAmount,
      rndOffAmt: 0,
    },
  }

  return payload
}

function formatDDMMYYYY(dateStr: string): string {
  const d = new Date(dateStr)
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const yyyy = d.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}
