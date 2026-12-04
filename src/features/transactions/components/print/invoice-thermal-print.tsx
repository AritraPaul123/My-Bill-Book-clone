/**
 * 80mm Thermal Receipt Print Template
 * Narrow 80mm format for POS printers — monospace font, minimal styling.
 */
"use client"

import * as React from "react"
import { formatINR } from "@/lib/utils"
import type { Invoice } from "../../types"

interface InvoiceThermalPrintProps {
  invoice: Invoice
  orgName?: string
  orgAddress?: string
  orgPhone?: string
  orgGstin?: string
}

export function InvoiceThermalPrint({
  invoice,
  orgName = "My Store",
  orgAddress = "",
  orgPhone = "",
  orgGstin = "",
}: InvoiceThermalPrintProps) {
  return (
    <>
      <style>{`
        @media print {
          html, body { margin: 0; padding: 0; }
          .thermal-receipt {
            width: 80mm;
            font-family: 'Courier New', monospace;
            font-size: 9pt;
            color: #000;
            padding: 4mm;
          }
          .no-print { display: none !important; }
        }
        .thermal-receipt {
          width: 80mm;
          max-width: 80mm;
          font-family: 'Courier New', Courier, monospace;
          font-size: 11px;
          color: #000;
          padding: 8px;
          margin: 0 auto;
          background: #fff;
        }
        .t-center { text-align: center; }
        .t-right { text-align: right; }
        .t-bold { font-weight: bold; }
        .t-line { border-top: 1px dashed #000; margin: 4px 0; }
        .t-double { border-top: 2px solid #000; margin: 4px 0; }
        .t-row { display: flex; justify-content: space-between; }
        .t-row-3 { display: grid; grid-template-columns: 1fr auto auto; gap: 4px; }
      `}</style>

      <div className="thermal-receipt">
        {/* Header */}
        <div className="t-center t-bold" style={{ fontSize: 13 }}>{orgName}</div>
        {orgAddress && <div className="t-center" style={{ fontSize: 9 }}>{orgAddress}</div>}
        {orgPhone && <div className="t-center">Ph: {orgPhone}</div>}
        {orgGstin && <div className="t-center">GSTIN: {orgGstin}</div>}

        <div className="t-line" />

        {/* Invoice Info */}
        <div className="t-row">
          <span className="t-bold">{invoice.invoiceType === "sales_return" ? "RETURN" : "RECEIPT"}</span>
          <span className="t-bold">{invoice.invoiceNo}</span>
        </div>
        <div className="t-row">
          <span>Date:</span>
          <span>{new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}</span>
        </div>
        {invoice.partyName && (
          <div className="t-row">
            <span>Customer:</span>
            <span style={{ maxWidth: "55mm", textAlign: "right", wordBreak: "break-word" }}>
              {invoice.partyName}
            </span>
          </div>
        )}

        <div className="t-line" />

        {/* Line Items */}
        <div className="t-bold" style={{ fontSize: 9 }}>
          <div className="t-row-3">
            <span>ITEM</span>
            <span style={{ textAlign: "right" }}>QTY</span>
            <span style={{ textAlign: "right" }}>AMT</span>
          </div>
        </div>
        <div className="t-line" />

        {(invoice.items ?? []).map((item, idx) => (
          <div key={idx} style={{ marginBottom: 3 }}>
            <div style={{ fontSize: 10, fontWeight: "bold" }}>{item.itemName}</div>
            <div className="t-row-3" style={{ fontSize: 9, color: "#333" }}>
              <span style={{ fontSize: 9 }}>
                {formatINR(item.unitPrice)} × {item.quantity}
                {item.discountPct > 0 ? ` (-${item.discountPct}%)` : ""}
              </span>
              <span style={{ textAlign: "right" }}>{item.quantity} {item.unit}</span>
              <span style={{ textAlign: "right", fontWeight: "bold" }}>{formatINR(item.totalAmount)}</span>
            </div>
            {/* GST */}
            <div style={{ fontSize: 8, color: "#666" }}>
              {!invoice.isInterstate
                ? `CGST ${item.cgstRate}%: ${formatINR(item.cgstAmount)} | SGST ${item.sgstRate}%: ${formatINR(item.sgstAmount)}`
                : `IGST ${item.igstRate}%: ${formatINR(item.igstAmount)}`}
            </div>
          </div>
        ))}

        <div className="t-line" />

        {/* Totals */}
        <div className="t-row"><span>Subtotal:</span><span>{formatINR(invoice.subtotal)}</span></div>
        {invoice.discountAmount > 0 && (
          <div className="t-row"><span>Discount:</span><span>- {formatINR(invoice.discountAmount)}</span></div>
        )}
        <div className="t-row"><span>Taxable Amt:</span><span>{formatINR(invoice.taxableAmount)}</span></div>
        {!invoice.isInterstate ? (
          <>
            <div className="t-row" style={{ fontSize: 9, color: "#555" }}>
              <span>CGST:</span><span>{formatINR(invoice.cgstAmount)}</span>
            </div>
            <div className="t-row" style={{ fontSize: 9, color: "#555" }}>
              <span>SGST:</span><span>{formatINR(invoice.sgstAmount)}</span>
            </div>
          </>
        ) : (
          <div className="t-row" style={{ fontSize: 9, color: "#555" }}>
            <span>IGST:</span><span>{formatINR(invoice.igstAmount)}</span>
          </div>
        )}
        {invoice.loyaltyDiscountAmount > 0 && (
          <div className="t-row"><span>Loyalty Off:</span><span>- {formatINR(invoice.loyaltyDiscountAmount)}</span></div>
        )}

        <div className="t-double" />
        <div className="t-row t-bold" style={{ fontSize: 13 }}>
          <span>TOTAL</span>
          <span>{formatINR(invoice.totalAmount)}</span>
        </div>
        <div className="t-double" />

        {invoice.paymentMode && (
          <div className="t-row">
            <span>Payment:</span>
            <span>{invoice.paymentMode.replace("_", " ")}</span>
          </div>
        )}
        {invoice.amountPaid > 0 && invoice.balanceDue > 0 && (
          <>
            <div className="t-row"><span>Paid:</span><span>{formatINR(invoice.amountPaid)}</span></div>
            <div className="t-row t-bold"><span>Balance Due:</span><span>{formatINR(invoice.balanceDue)}</span></div>
          </>
        )}

        {invoice.loyaltyPointsEarned > 0 && (
          <>
            <div className="t-line" />
            <div className="t-center" style={{ fontSize: 9 }}>
              🎁 You earned <strong>{invoice.loyaltyPointsEarned}</strong> loyalty points!
            </div>
          </>
        )}

        {/* IRN */}
        {invoice.eInvoiceIrn && (
          <>
            <div className="t-line" />
            <div style={{ fontSize: 7, wordBreak: "break-all" }}>
              IRN: {invoice.eInvoiceIrn}
            </div>
          </>
        )}

        {invoice.notes && (
          <>
            <div className="t-line" />
            <div style={{ fontSize: 9, fontStyle: "italic" }}>{invoice.notes}</div>
          </>
        )}

        <div className="t-line" />
        <div className="t-center" style={{ fontSize: 9 }}>Thank you! Visit again!</div>
        <div className="t-center" style={{ fontSize: 7, color: "#666", marginTop: 4 }}>
          Powered by myBillBook
        </div>
      </div>
    </>
  )
}
