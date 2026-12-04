import QRCode from "qrcode"
import type { PayrollCalculation, StaffPayoutAccount } from "../types"

const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/
const BANK_ACCOUNT_REGEX = /^[0-9]{9,18}$/

export function validateUpiId(upiId: string): boolean {
  return UPI_REGEX.test(upiId.trim())
}

export function validateIfsc(ifsc: string): boolean {
  return IFSC_REGEX.test(ifsc.trim().toUpperCase())
}

export function validateBankAccountNumber(accountNo: string): boolean {
  return BANK_ACCOUNT_REGEX.test(accountNo.replace(/\s+/g, ""))
}

export function maskBankAccount(accountNo: string): string {
  const clean = accountNo.replace(/\s+/g, "")
  if (clean.length <= 4) return clean
  return `•••• ${clean.slice(-4)}`
}

/**
 * Builds an official NPCI UPI 2.0 payment URI (`upi://pay?...`)
 * Scannable by GPay, PhonePe, Paytm, BHIM, Amazon Pay, CRED & all Indian bank apps.
 */
export function buildUpiPayUri(params: {
  upiId: string
  payeeName: string
  amount: number
  note: string
  txnRef: string
}): string {
  const cleanAmount = Math.max(0.01, Number(params.amount)).toFixed(2)
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim().slice(0, 50),
    am: cleanAmount,
    cu: "INR",
    tn: params.note.trim().slice(0, 80),
    tr: params.txnRef.replace(/[^A-Za-z0-9]/g, "").slice(0, 35),
  })
  return `upi://pay?${query.toString()}`
}

/**
 * Generates a high-contrast, scannable PNG data URL for any UPI URI.
 */
export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  })
}

/**
 * Generates an Indian Bank Bulk NEFT / IMPS Upload CSV (compatible with HDFC / ICICI / SBI Corporate NetBanking).
 */
export function buildBankNeftBatchCsv(
  rows: PayrollCalculation[],
  payoutAccounts: Record<string, StaffPayoutAccount>,
  orgName: string
): string {
  const escape = (val: string | number) => {
    const str = String(val ?? "")
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const headers = [
    "Payment Mode",
    "Beneficiary Name",
    "Account Number",
    "IFSC Code",
    "Bank Name",
    "UPI ID (Optional)",
    "Amount (INR)",
    "Payslip Ref",
    "Narration",
  ]

  const lines = rows.map((row) => {
    const acc = payoutAccounts[row.memberId]
    const payslipRef =
      row.payslipNo ??
      `PAY-${row.payrollMonth.replace("-", "")}-${row.memberId.slice(-4).toUpperCase()}`
    const mode = row.netPay <= 500000 ? "IMPS" : "NEFT"
    return [
      mode,
      acc?.accountHolderName || row.staffName,
      acc?.bankAccountNumber || "",
      (acc?.bankIfsc || "").toUpperCase(),
      acc?.bankName || "",
      acc?.upiId || "",
      row.netPay.toFixed(2),
      payslipRef,
      `${orgName} Salary ${row.payrollMonth} ${row.staffName}`.slice(0, 45),
    ]
      .map(escape)
      .join(",")
  })

  return [headers.join(","), ...lines].join("\n")
}

/**
 * Builds a free one-click WhatsApp (`wa.me`) salary credit alert for the employee.
 */
export function buildSalaryCreditWhatsAppUrl(params: {
  phone: string
  staffName: string
  orgName: string
  payrollMonth: string
  netPayFormatted: string
  payslipNo: string
  paymentModeLabel: string
  utrNumber?: string
}): string {
  const digits = params.phone.replace(/\D/g, "")
  const normalizedPhone = digits.length === 10 ? `91${digits}` : digits
  const monthLabel = new Date(`${params.payrollMonth}-01`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  })

  const lines = [
    `Hello ${params.staffName},`,
    ``,
    `Your salary for *${monthLabel}* has been disbursed by *${params.orgName}*.`,
    `• Net Amount: *${params.netPayFormatted}*`,
    `• Mode: ${params.paymentModeLabel}`,
    `• Payslip No: ${params.payslipNo}`,
    ...(params.utrNumber ? [`• UTR / Ref: ${params.utrNumber}`] : []),
    ``,
    `Thank you for your work!`,
  ]

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(lines.join("\n"))}`
}
