"use client"

import * as React from "react"
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Landmark,
  Loader2,
  QrCode,
  Receipt,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import type { BankAccount } from "@/features/banking/types"
import type { PaymentMode } from "@/features/transactions/types"
import type {
  PayrollCalculation,
  PayoutChannel,
  PayoutGatewayStatus,
  StaffPayoutAccount,
} from "../types"
import type { RazorpayXConfigStatus } from "../lib/razorpayx-client"
import {
  buildBankNeftBatchCsv,
  buildUpiPayUri,
  generateUpiQrDataUrl,
  validateBankAccountNumber,
  validateIfsc,
  validateUpiId,
} from "../lib/payout-utils"
import {
  getPayoutGatewayStatusAction,
  initiateLiveSalaryPayoutAction,
  saveStaffPayoutAccountAction,
} from "../actions"

export interface CompletedPayoutPayload {
  payslipNo: string
  paidAt: string
  paymentMode: PaymentMode
  accountId: string
  accountName: string
  expenseNo: string
  utrNumber?: string
  gatewayPayoutId?: string
  payoutChannel: PayoutChannel
  payoutStatus: PayoutGatewayStatus
  chequeNo?: string
  chequeDate?: string
  recipientSummary?: string
}

interface DisburseSalaryModalProps {
  orgId: string
  orgName: string
  target: PayrollCalculation
  staffPhone: string
  accounts: BankAccount[]
  initialPayoutAccount: StaffPayoutAccount
  onSavePayoutAccount: (updated: StaffPayoutAccount) => void
  onComplete: (result: CompletedPayoutPayload) => void
  onClose: () => void
}

type RailTab = "upi_qr" | "razorpayx" | "neft_manual" | "cash_cheque"

export function DisburseSalaryModal({
  orgId,
  orgName,
  target,
  staffPhone,
  accounts,
  initialPayoutAccount,
  onSavePayoutAccount,
  onComplete,
  onClose,
}: DisburseSalaryModalProps) {
  const defaultBankAcc =
    accounts.find((a) => a.accountType === "bank") ?? accounts[0]
  const defaultCashAcc =
    accounts.find((a) => a.accountType === "cash") ?? accounts[0]

  const [railTab, setRailTab] = React.useState<RailTab>("upi_qr")
  const [rzpMode, setRzpMode] = React.useState<"razorpayx_imps" | "razorpayx_neft" | "razorpayx_upi">("razorpayx_imps")
  const [cashOrCheque, setCashOrCheque] = React.useState<"cheque" | "cash">("cheque")
  const [sourceAccountId, setSourceAccountId] = React.useState<string>(defaultBankAcc?.id ?? "")

  const [recipient, setRecipient] = React.useState<StaffPayoutAccount>(initialPayoutAccount)
  const [editingBank, setEditingBank] = React.useState(false)
  const [savingAccount, setSavingAccount] = React.useState(false)

  const [upiQrDataUrl, setUpiQrDataUrl] = React.useState<string | null>(null)
  const [utrNumber, setUtrNumber] = React.useState("")
  const [chequeNo, setChequeNo] = React.useState("")
  const [chequeDate, setChequeDate] = React.useState(new Date().toISOString().split("T")[0])

  const [rzpStatus, setRzpStatus] = React.useState<RazorpayXConfigStatus | null>(null)
  const [copiedField, setCopiedField] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Check RazorpayX API availability on open
  React.useEffect(() => {
    getPayoutGatewayStatusAction().then(setRzpStatus).catch(() => null)
  }, [])

  // Auto-select Cash account when Cash voucher is chosen
  React.useEffect(() => {
    if (railTab === "cash_cheque" && cashOrCheque === "cash" && defaultCashAcc) {
      setSourceAccountId(defaultCashAcc.id)
    } else if (railTab !== "cash_cheque" && defaultBankAcc) {
      setSourceAccountId(defaultBankAcc.id)
    }
  }, [railTab, cashOrCheque, defaultBankAcc, defaultCashAcc])

  const draftPayslipNo = `PAY-${target.payrollMonth.replace("-", "")}-${target.memberId.slice(-4).toUpperCase()}`
  const isUpiValid = validateUpiId(recipient.upiId)
  const isBankValid =
    validateBankAccountNumber(recipient.bankAccountNumber) &&
    validateIfsc(recipient.bankIfsc)

  const upiUri = React.useMemo(() => {
    if (!isUpiValid) return ""
    return buildUpiPayUri({
      upiId: recipient.upiId,
      payeeName: recipient.accountHolderName || target.staffName,
      amount: target.netPay,
      note: `Salary ${target.payrollMonth} ${draftPayslipNo}`,
      txnRef: draftPayslipNo,
    })
  }, [isUpiValid, recipient.upiId, recipient.accountHolderName, target.staffName, target.netPay, target.payrollMonth, draftPayslipNo])

  // Generate live camera-scannable NPCI UPI QR whenever UPI URI changes
  React.useEffect(() => {
    let active = true
    if (!upiUri) {
      setUpiQrDataUrl(null)
      return
    }
    generateUpiQrDataUrl(upiUri)
      .then((url) => {
        if (active) setUpiQrDataUrl(url)
      })
      .catch(() => {
        if (active) setUpiQrDataUrl(null)
      })
    return () => {
      active = false
    }
  }, [upiUri])

  const selectedSourceAcc = accounts.find((a) => a.id === sourceAccountId)
  const insufficientBalance =
    selectedSourceAcc !== undefined && selectedSourceAcc.currentBalance < target.netPay

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val)
      setCopiedField(label)
      setTimeout(() => setCopiedField(null), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleSaveRecipient = async () => {
    setSavingAccount(true)
    setError(null)
    const res = await saveStaffPayoutAccountAction(orgId, recipient)
    setSavingAccount(false)
    if (!res.success) {
      setError(res.error ?? "Invalid bank/UPI details.")
      return
    }
    onSavePayoutAccount(recipient)
    setEditingBank(false)
  }

  const handleDownloadSingleNeftCsv = () => {
    const csv = buildBankNeftBatchCsv(
      [target],
      { [target.memberId]: recipient },
      orgName
    )
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `NEFT-Salary-${target.staffName.replace(/\s+/g, "-")}-${target.payrollMonth}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const activeChannel: PayoutChannel =
    railTab === "upi_qr"
      ? "upi_qr"
      : railTab === "razorpayx"
        ? rzpMode
        : railTab === "neft_manual"
          ? "neft_manual"
          : cashOrCheque

  const activePaymentMode: PaymentMode =
    activeChannel === "upi_qr" || activeChannel === "razorpayx_upi"
      ? "UPI"
      : activeChannel === "cash"
        ? "Cash"
        : activeChannel === "cheque"
          ? "Cheque"
          : "Bank_Transfer"

  const handleConfirmPayout = async () => {
    setError(null)
    if (!selectedSourceAcc) {
      setError("Please select a source Cash or Bank account.")
      return
    }
    if (insufficientBalance) {
      setError(
        `Insufficient balance in ${selectedSourceAcc.accountName}. Available: ${formatINR(selectedSourceAcc.currentBalance)}, Required: ${formatINR(target.netPay)}.`
      )
      return
    }

    setSubmitting(true)
    onSavePayoutAccount(recipient)

    const res = await initiateLiveSalaryPayoutAction({
      orgId,
      orgName,
      memberId: target.memberId,
      staffName: target.staffName,
      staffPhone,
      payrollMonth: target.payrollMonth,
      payBasis: target.payBasis,
      totalWorkedHours: target.totalWorkedHours,
      unpaidLeaveDays: target.unpaidLeaves,
      baseSalary: target.baseSalary,
      hourlyRate: target.hourlyRate,
      grossPay: target.grossPay,
      deductions: target.deductions,
      netPay: target.netPay,
      paymentMode: activePaymentMode,
      payoutChannel: activeChannel,
      accountId: selectedSourceAcc.id,
      sourceAccountBalance: selectedSourceAcc.currentBalance,
      recipientAccount: recipient,
      utrNumber: utrNumber.trim() || undefined,
      chequeNo: chequeNo.trim() || undefined,
    })

    setSubmitting(false)

    if (!res.success || !res.payslipNo || !res.expenseNo) {
      setError(res.error ?? "Salary payout failed.")
      return
    }

    onComplete({
      payslipNo: res.payslipNo,
      paidAt: new Date().toISOString(),
      paymentMode: activePaymentMode,
      accountId: selectedSourceAcc.id,
      accountName: selectedSourceAcc.accountName,
      expenseNo: res.expenseNo,
      utrNumber: res.utrNumber,
      gatewayPayoutId: res.gatewayPayoutId,
      payoutChannel: activeChannel,
      payoutStatus: res.payoutStatus ?? "processed",
      chequeNo: activeChannel === "cheque" ? chequeNo.trim() : undefined,
      chequeDate: activeChannel === "cheque" ? chequeDate : undefined,
      recipientSummary: res.recipientSummary,
    })
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-background rounded-xl border shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-background flex items-center justify-between px-5 py-4 border-b">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" />
              Disburse Salary Payout
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Real UPI QR / RazorpayX IMPS-NEFT-UPI / Bank NEFT CSV / Cheque + Atomic Ledger Posting
            </p>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-5 space-y-4">
          {/* Employee & Amount Summary */}
          <div className="rounded-xl border bg-muted/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-semibold text-sm flex items-center gap-2">
                {target.staffName}
                <Badge variant="outline" className="text-[10px] font-mono">
                  {draftPayslipNo}
                </Badge>
              </div>
              <div className="text-xs text-muted-foreground">
                Worked: {target.totalWorkedHours}h • OT: {formatINR(target.overtimePay)} • Holiday: {formatINR(target.holidayBonusPay)}
              </div>
            </div>
            <div className="text-2xl font-bold text-emerald-600 tabular-nums">
              {formatINR(target.netPay)}
            </div>
          </div>

          {/* Editable Staff Beneficiary Details */}
          <div className="rounded-lg border p-3 space-y-2.5 bg-card">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5 text-primary" />
                Employee Beneficiary Account
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs px-2"
                onClick={() => setEditingBank((v) => !v)}
              >
                {editingBank ? "Cancel" : "Edit UPI / Bank"}
              </Button>
            </div>

            {editingBank ? (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Account Holder Name</label>
                    <Input
                      value={recipient.accountHolderName}
                      onChange={(e) =>
                        setRecipient({ ...recipient, accountHolderName: e.target.value })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">UPI ID (VPA)</label>
                    <Input
                      placeholder="employee@okhdfcbank"
                      value={recipient.upiId}
                      onChange={(e) => setRecipient({ ...recipient, upiId: e.target.value })}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Account Number</label>
                    <Input
                      placeholder="50100234567890"
                      value={recipient.bankAccountNumber}
                      onChange={(e) =>
                        setRecipient({ ...recipient, bankAccountNumber: e.target.value })
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">IFSC Code</label>
                    <Input
                      placeholder="HDFC0000240"
                      value={recipient.bankIfsc}
                      onChange={(e) =>
                        setRecipient({ ...recipient, bankIfsc: e.target.value.toUpperCase() })
                      }
                      className="h-8 text-xs font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Bank Name</label>
                    <Input
                      placeholder="HDFC Bank"
                      value={recipient.bankName}
                      onChange={(e) => setRecipient({ ...recipient, bankName: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveRecipient}
                    disabled={savingAccount}
                    className="h-7 text-xs gap-1"
                  >
                    {savingAccount ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Save className="h-3 w-3" />
                    )}
                    Save Beneficiary Details
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div>
                  UPI:{" "}
                  <strong className="text-foreground font-mono">
                    {recipient.upiId || "Not set"}
                  </strong>
                </div>
                <div>
                  Bank:{" "}
                  <strong className="text-foreground font-mono">
                    {recipient.bankAccountNumber
                      ? `${recipient.bankName || "Bank"} ••••${recipient.bankAccountNumber.slice(-4)} (${recipient.bankIfsc})`
                      : "Not set"}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {/* 4 Real Payment Rail Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-muted">
            {(
              [
                { id: "upi_qr", label: "Live UPI QR", icon: QrCode },
                { id: "razorpayx", label: "RazorpayX API", icon: Zap },
                { id: "neft_manual", label: "NEFT / IMPS", icon: Building2 },
                { id: "cash_cheque", label: "Cheque / Cash", icon: Receipt },
              ] as const
            ).map((t) => {
              const Icon = t.icon
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setRailTab(t.id)
                    setError(null)
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors ${
                    railTab === t.id
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              )
            })}
          </div>

          {/* ================= RAIL 1: LIVE UPI QR & DEEP LINK ================= */}
          {railTab === "upi_qr" && (
            <div className="rounded-xl border p-4 space-y-3 bg-emerald-50/30 dark:bg-emerald-950/10">
              {isUpiValid ? (
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="bg-white p-2.5 rounded-xl border shadow-sm shrink-0">
                    {upiQrDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={upiQrDataUrl}
                        alt={`UPI QR to pay ${target.staffName}`}
                        className="h-40 w-40 object-contain"
                      />
                    ) : (
                      <div className="h-40 w-40 flex items-center justify-center text-xs text-muted-foreground">
                        Generating QR…
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-2.5 text-xs w-full">
                    <div className="font-semibold text-foreground flex items-center gap-1.5">
                      <Smartphone className="h-4 w-4 text-emerald-600" />
                      Scan with GPay, PhonePe, Paytm or BHIM
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      Pre-fills exact amount <strong>{formatINR(target.netPay)}</strong> to{" "}
                      <span className="font-mono text-foreground">{recipient.upiId}</span> with zero gateway fees.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a href={upiUri}>
                        <Button type="button" size="sm" className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open UPI App
                        </Button>
                      </a>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1"
                        onClick={() => copyText("upi", recipient.upiId)}
                      >
                        {copiedField === "upi" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedField === "upi" ? "Copied" : "Copy UPI ID"}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Enter a valid employee UPI ID above (click <strong>Edit UPI / Bank</strong>) to generate a live scannable UPI QR code.
                </div>
              )}

              <div className="space-y-1 pt-1 border-t">
                <label className="text-xs font-medium">
                  UTR / UPI Transaction Reference No. * (from your UPI app after payment)
                </label>
                <Input
                  placeholder="e.g. 432819204512 (12-digit NPCI UTR)"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  className="h-9 font-mono text-xs bg-background"
                />
              </div>
            </div>
          )}

          {/* ================= RAIL 2: RAZORPAYX AUTOMATED PAYOUTS ================= */}
          {railTab === "razorpayx" && (
            <div className="rounded-xl border p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  RazorpayX Payouts API v1 (Automated Bank Disbursement)
                </div>
                {rzpStatus?.configured ? (
                  <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-[10px]">
                    Connected ({rzpStatus.mode.toUpperCase()} • {rzpStatus.accountNumberMasked})
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-amber-700 border-amber-300 text-[10px]">
                    Credentials Needed
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "razorpayx_imps", label: "IMPS (Instant 24×7)" },
                    { id: "razorpayx_neft", label: "NEFT (High Limit)" },
                    { id: "razorpayx_upi", label: "UPI (VPA Instant)" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRzpMode(m.id)}
                    className={`rounded-lg border p-2 text-xs font-medium transition-colors ${
                      rzpMode === m.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "hover:bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {!rzpStatus?.configured ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs space-y-1.5 text-blue-950 dark:text-blue-100">
                  <div className="font-semibold">Connect RazorpayX for 1-Click Automated Payouts:</div>
                  <p className="text-[11px] leading-relaxed">
                    Add these keys to <code>.env.local</code> and restart the server:
                  </p>
                  <pre className="text-[10px] font-mono bg-background/80 p-2 rounded border overflow-x-auto">
{`RAZORPAYX_KEY_ID=rzp_test_...
RAZORPAYX_KEY_SECRET=...
RAZORPAYX_ACCOUNT_NUMBER=23232300...
RAZORPAYX_WEBHOOK_SECRET=whsec_...`}
                  </pre>
                  <div className="text-[11px]">
                    Webhook endpoint ready at: <code>/api/webhooks/razorpayx</code> (auto-reconciles UTR on <code>payout.processed</code>).
                  </div>
                </div>
              ) : (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  Clicking <strong>Send Live Payout via RazorpayX</strong> will immediately initiate a{" "}
                  <strong>{rzpMode.replace("razorpayx_", "").toUpperCase()}</strong> transfer of{" "}
                  <strong>{formatINR(target.netPay)}</strong> with idempotency key <code>{draftPayslipNo}</code>.
                </div>
              )}
            </div>
          )}

          {/* ================= RAIL 3: MANUAL NEFT / IMPS + BANK CSV ================= */}
          {railTab === "neft_manual" && (
            <div className="rounded-xl border p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Transfer via NetBanking (HDFC / ICICI / SBI)</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={handleDownloadSingleNeftCsv}
                  disabled={!isBankValid}
                >
                  <Download className="h-3.5 w-3.5" />
                  Bank NEFT CSV
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  { key: "acc", label: "Account No", val: recipient.bankAccountNumber || "Not set" },
                  { key: "ifsc", label: "IFSC Code", val: recipient.bankIfsc || "Not set" },
                ].map((f) => (
                  <div
                    key={f.key}
                    className="flex items-center justify-between rounded-md border bg-muted/30 px-2.5 py-2"
                  >
                    <div className="truncate">
                      <span className="text-[10px] text-muted-foreground block">{f.label}</span>
                      <span className="font-mono font-semibold">{f.val}</span>
                    </div>
                    {f.val !== "Not set" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={() => copyText(f.key, f.val)}
                      >
                        {copiedField === f.key ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">
                  NEFT / IMPS UTR Reference Number *
                </label>
                <Input
                  placeholder="e.g. HDFCR52024112300918273"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
          )}

          {/* ================= RAIL 4: CHEQUE / CASH ================= */}
          {railTab === "cash_cheque" && (
            <div className="rounded-xl border p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCashOrCheque("cheque")}
                  className={`rounded-lg border p-2 text-xs font-medium ${
                    cashOrCheque === "cheque"
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  Issued Cheque (Syncs to /cash-bank)
                </button>
                <button
                  type="button"
                  onClick={() => setCashOrCheque("cash")}
                  className={`rounded-lg border p-2 text-xs font-medium ${
                    cashOrCheque === "cash"
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  Cash Salary Voucher
                </button>
              </div>

              {cashOrCheque === "cheque" ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Cheque Number *</label>
                    <Input
                      placeholder="e.g. 549218"
                      value={chequeNo}
                      onChange={(e) => setChequeNo(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Cheque Date *</label>
                    <Input
                      type="date"
                      value={chequeDate}
                      onChange={(e) => setChequeDate(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Cash Voucher Ref (Optional)</label>
                  <Input
                    placeholder="e.g. CV-2411-04 (auto-generated if blank)"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* Source Account Selector + Balance Guard */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Debit Source Account (Cash &amp; Bank)</label>
            <select
              value={sourceAccountId}
              onChange={(e) => setSourceAccountId(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.accountName} ({formatINR(a.currentBalance)})
                </option>
              ))}
            </select>
            {insufficientBalance && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Insufficient balance! Selected account has{" "}
                  <strong>{formatINR(selectedSourceAcc?.currentBalance ?? 0)}</strong>, which is
                  less than <strong>{formatINR(target.netPay)}</strong>.
                </span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-start gap-2 text-xs text-muted-foreground bg-blue-50 dark:bg-blue-950/30 p-2.5 rounded-lg border border-blue-200 dark:border-blue-800">
            <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              Atomically posts to <strong>Expenses (Salaries)</strong>, debits{" "}
              <strong>Cash &amp; Bank</strong>
              {activeChannel === "cheque" ? ", logs an Issued Cheque" : ""}, and stamps the verified{" "}
              <strong>UTR / Payout Ref</strong> on the employee&apos;s payslip.
            </span>
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-2 pt-1 border-t">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                submitting ||
                insufficientBalance ||
                (railTab === "razorpayx" && !rzpStatus?.configured)
              }
              onClick={handleConfirmPayout}
              className="gap-1.5"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : railTab === "razorpayx" ? (
                <Send className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {submitting
                ? "Processing Payout…"
                : railTab === "razorpayx"
                  ? "Send Live Payout via RazorpayX"
                  : "Confirm & Post Verified Payout"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
