"use client"

import * as React from "react"
import { Party, LedgerEntry } from "../types"
import { formatINR } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  BookOpen,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  FileSpreadsheet,
  Printer,
  Share2,
} from "lucide-react"

interface PartyLedgerModalProps {
  isOpen: boolean
  onClose: () => void
  party: Party | null
}

const MOCK_LEDGER_ENTRIES: LedgerEntry[] = [
  {
    id: "led-1",
    partyId: "p-1",
    date: "2024-11-01",
    txnType: "Opening Balance",
    txnNo: "OB-001",
    debit: 15000,
    credit: 0,
    runningBalance: 15000,
    notes: "Previous financial year balance forward",
  },
  {
    id: "led-2",
    partyId: "p-1",
    date: "2024-11-05",
    txnType: "Sales Invoice",
    txnNo: "INV-2024-0012",
    debit: 48500,
    credit: 0,
    runningBalance: 63500,
    notes: "MacBook Pro Accessories & Supplies",
  },
  {
    id: "led-3",
    partyId: "p-1",
    date: "2024-11-12",
    txnType: "Payment In",
    txnNo: "REC-2024-004",
    debit: 0,
    credit: 40000,
    runningBalance: 23500,
    paymentMode: "Online",
    notes: "NEFT Reference #908123712",
  },
  {
    id: "led-4",
    partyId: "p-1",
    date: "2024-11-18",
    txnType: "Sales Invoice",
    txnNo: "INV-2024-0028",
    debit: 18500,
    credit: 0,
    runningBalance: 42000,
    notes: "Dell UltraSharp Monitors order",
  },
]

export function PartyLedgerModal({
  isOpen,
  onClose,
  party,
}: PartyLedgerModalProps) {
  if (!party) return null

  const isReceivable = party.currentBalance >= 0

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="sm:max-w-4xl w-[95vw] max-h-[90vh] flex flex-col p-6"
        style={{ maxWidth: "900px", width: "95vw" }}
      >
        <DialogHeader className="border-b pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-md bg-blue-500/10 text-blue-600">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold">
                  {party.name} - Statement of Ledger
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {party.phone ? `Phone: ${party.phone}` : "No phone"} &bull; {party.gstin ? `GST: ${party.gstin}` : "Unregistered"}
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="h-8 text-xs gap-1"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1 text-emerald-600"
              >
                <Share2 className="h-3.5 w-3.5" /> WhatsApp
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Ledger Summary Header */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-2">
          <div className="p-3 rounded-xl border bg-card">
            <span className="text-[11px] font-medium text-muted-foreground block">
              Opening Balance
            </span>
            <span className="text-lg font-bold text-foreground">
              {formatINR(party.openingBalance)}
            </span>
          </div>

          <div className="p-3 rounded-xl border bg-card">
            <span className="text-[11px] font-medium text-muted-foreground block">
              Credit Limit
            </span>
            <span className="text-lg font-bold text-foreground">
              {party.creditLimit ? formatINR(party.creditLimit) : "Unlimited"}
            </span>
          </div>

          <div className="p-3 rounded-xl border bg-card">
            <span className="text-[11px] font-medium text-muted-foreground block">
              Net Outstanding Balance
            </span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className={`text-lg font-extrabold ${
                  isReceivable
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600"
                }`}
              >
                {formatINR(Math.abs(party.currentBalance))}
              </span>
              <Badge
                variant={isReceivable ? "default" : "destructive"}
                className="text-[10px] py-0 px-1"
              >
                {isReceivable ? "To Collect" : "To Pay"}
              </Badge>
            </div>
          </div>
        </div>

        {/* Ledger Transactions Table */}
        <div className="flex-1 overflow-y-auto border rounded-xl overflow-hidden bg-card">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-muted/50 border-b font-semibold text-muted-foreground">
              <tr>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Type &amp; Ref #</th>
                <th className="p-2.5 text-right">Debit (₹)</th>
                <th className="p-2.5 text-right">Credit (₹)</th>
                <th className="p-2.5 text-right">Balance (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {MOCK_LEDGER_ENTRIES.map((entry) => (
                <tr key={entry.id} className="hover:bg-muted/30 transition-colors">
                  <td className="p-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {entry.date}
                  </td>
                  <td className="p-2.5">
                    <div className="font-semibold text-foreground flex items-center gap-1">
                      {entry.debit > 0 ? (
                        <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <ArrowDownLeft className="h-3.5 w-3.5 text-blue-500" />
                      )}
                      <span>{entry.txnType}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {entry.txnNo} {entry.notes ? `• ${entry.notes}` : ""}
                    </span>
                  </td>
                  <td className="p-2.5 text-right font-medium">
                    {entry.debit > 0 ? formatINR(entry.debit) : "—"}
                  </td>
                  <td className="p-2.5 text-right font-medium text-emerald-600 dark:text-emerald-400">
                    {entry.credit > 0 ? formatINR(entry.credit) : "—"}
                  </td>
                  <td className="p-2.5 text-right font-bold text-foreground">
                    {formatINR(entry.runningBalance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  )
}
