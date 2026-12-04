"use client"

import * as React from "react"
import { Printer, X, CheckCircle2, Clock, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import type { PayrollCalculation } from "../types"
import { buildSalaryCreditWhatsAppUrl } from "../lib/payout-utils"

interface PayslipModalProps {
  record: PayrollCalculation
  staffPhone?: string
  orgName: string
  orgGstin?: string
  onClose: () => void
}

export function PayslipModal({
  record,
  staffPhone,
  orgName,
  orgGstin,
  onClose,
}: PayslipModalProps) {
  const monthLabel = new Date(`${record.payrollMonth}-01`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  })

  const whatsappUrl =
    record.status === "paid" && staffPhone
      ? buildSalaryCreditWhatsAppUrl({
          phone: staffPhone,
          staffName: record.staffName,
          orgName,
          payrollMonth: record.payrollMonth,
          netPayFormatted: formatINR(record.netPay),
          payslipNo: record.payslipNo ?? `PAY-${record.payrollMonth}`,
          paymentModeLabel: (record.paymentMode ?? "Bank_Transfer").replace("_", " "),
          utrNumber: record.utrNumber,
        })
      : null

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-background rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden">
        {/* Modal Header (Hidden when printing) */}
        <div className="flex items-center justify-between p-4 border-b no-print">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">Employee Payslip — {monthLabel}</h2>
            {record.status === "paid" ? (
              <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 gap-1">
                <CheckCircle2 className="h-3 w-3" /> Paid
              </Badge>
            ) : (
              <Badge variant="outline" className="text-amber-700 border-amber-300 gap-1">
                <Clock className="h-3 w-3" /> Draft / Unpaid
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                <Button size="sm" variant="outline" className="gap-1.5 text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100">
                  <MessageCircle className="h-4 w-4" /> WhatsApp Receipt
                </Button>
              </a>
            )}
            <Button size="sm" onClick={() => window.print()} className="gap-1.5">
              <Printer className="h-4 w-4" /> Print Payslip
            </Button>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Printable Payslip Body */}
        <div className="p-6 bg-white text-slate-900 space-y-5 print:p-8">
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <div className="text-xl font-bold">{orgName}</div>
              {orgGstin && <div className="text-xs text-slate-600 font-mono">GSTIN: {orgGstin}</div>}
              <div className="text-xs text-slate-500 mt-1">Salary Slip for {monthLabel}</div>
            </div>
            <div className="text-right text-xs space-y-0.5">
              <div className="font-bold text-sm uppercase tracking-wide">PAYSLIP</div>
              <div className="font-mono">{record.payslipNo ?? `DRAFT-${record.payrollMonth}`}</div>
              {record.paidAt && (
                <div className="text-slate-600">
                  Paid on: {new Date(record.paidAt).toLocaleDateString("en-IN")}
                </div>
              )}
            </div>
          </div>

          {/* Employee Details */}
          <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 rounded-lg p-3.5 border">
            <div className="space-y-1">
              <div><span className="text-slate-500">Employee Name:</span> <strong>{record.staffName}</strong></div>
              <div><span className="text-slate-500">Designation:</span> <strong>{record.designation}</strong></div>
              <div><span className="text-slate-500">Pay Basis:</span> <strong className="capitalize">{record.payBasis}</strong></div>
            </div>
            <div className="space-y-1">
              <div><span className="text-slate-500">Worked Hours:</span> <strong>{record.totalWorkedHours} hrs</strong></div>
              <div><span className="text-slate-500">Present Days:</span> <strong>{record.presentDays} days</strong> (Late: {record.lateMarks})</div>
              <div><span className="text-slate-500">Leaves:</span> <strong>{record.paidLeaves} Paid</strong> / <strong className="text-red-600">{record.unpaidLeaves} Unpaid</strong></div>
            </div>
          </div>

          {/* Earnings & Deductions Table */}
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left">Earnings</th>
                <th className="border border-slate-300 p-2 text-right">Amount</th>
                <th className="border border-slate-300 p-2 text-left">Deductions</th>
                <th className="border border-slate-300 p-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 p-2">
                  {record.payBasis === "hourly"
                    ? `Base Hourly Wages (${Math.max(0, record.totalWorkedHours - record.overtimeHours).toFixed(2)} hrs × ${formatINR(record.hourlyRate)}/hr)`
                    : "Base Monthly Salary"}
                </td>
                <td className="border border-slate-300 p-2 text-right font-medium tabular-nums">
                  {formatINR(record.grossPay - record.overtimePay - record.holidayBonusPay)}
                </td>
                <td className="border border-slate-300 p-2">
                  {record.unpaidLeaves > 0
                    ? `Unpaid Leave Deduction (${record.unpaidLeaves} days)`
                    : "No Deductions"}
                </td>
                <td className="border border-slate-300 p-2 text-right font-medium text-red-600 tabular-nums">
                  {formatINR(record.deductions)}
                </td>
              </tr>
              {record.overtimePay > 0 && (
                <tr>
                  <td className="border border-slate-300 p-2">
                    Overtime Pay ({record.overtimeHours} hrs)
                  </td>
                  <td className="border border-slate-300 p-2 text-right font-medium text-blue-700 tabular-nums">
                    {formatINR(record.overtimePay)}
                  </td>
                  <td className="border border-slate-300 p-2 text-slate-400">—</td>
                  <td className="border border-slate-300 p-2 text-right text-slate-400">—</td>
                </tr>
              )}
              {record.holidayBonusPay > 0 && (
                <tr>
                  <td className="border border-slate-300 p-2">
                    Paid Holiday Work Bonus ({record.holidayWorkDays} day)
                  </td>
                  <td className="border border-slate-300 p-2 text-right font-medium text-emerald-700 tabular-nums">
                    {formatINR(record.holidayBonusPay)}
                  </td>
                  <td className="border border-slate-300 p-2 text-slate-400">—</td>
                  <td className="border border-slate-300 p-2 text-right text-slate-400">—</td>
                </tr>
              )}
              <tr className="bg-slate-50 font-semibold">
                <td className="border border-slate-300 p-2">Gross Earnings</td>
                <td className="border border-slate-300 p-2 text-right tabular-nums">
                  {formatINR(record.grossPay)}
                </td>
                <td className="border border-slate-300 p-2">Total Deductions</td>
                <td className="border border-slate-300 p-2 text-right text-red-600 tabular-nums">
                  {formatINR(record.deductions)}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Net Pay Summary */}
          <div className="flex items-center justify-between rounded-lg border-2 border-slate-900 p-4 bg-slate-50">
            <div>
              <div className="text-xs uppercase font-semibold text-slate-600">Net Payable Salary</div>
              {record.paymentMode && (
                <div className="text-xs text-slate-500 mt-0.5 space-y-0.5">
                  <div>
                    Paid via {record.paymentMode.replace("_", " ")} • {record.accountName}
                    {record.expenseNo && ` • Voucher: ${record.expenseNo}`}
                  </div>
                  {(record.utrNumber || record.gatewayPayoutId || record.recipientSummary) && (
                    <div className="font-mono text-[11px] text-slate-700">
                      {record.utrNumber && `UTR / Ref: ${record.utrNumber}`}
                      {record.gatewayPayoutId && ` • RazorpayX: ${record.gatewayPayoutId}`}
                      {record.recipientSummary && ` • To: ${record.recipientSummary}`}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="text-2xl font-bold tabular-nums text-emerald-700">
              {formatINR(record.netPay)}
            </div>
          </div>

          <div className="text-center text-[10px] text-slate-400 pt-2">
            System-generated payslip from myBillBook Automated Payroll Engine.
          </div>
        </div>
      </div>
    </div>
  )
}
