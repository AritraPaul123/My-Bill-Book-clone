/**
 * A4 GST Invoice Print Template
 * Uses @media print CSS — no external dependencies.
 * Import this component and call window.print() to trigger printing.
 */
"use client"

import * as React from "react"
import { formatINR } from "@/lib/utils"
import type { Invoice } from "../../types"

interface InvoiceA4PrintProps {
  invoice: Invoice
  orgName?: string
  orgGstin?: string
  orgAddress?: string
  orgPhone?: string
  orgLogo?: string
}

function numberToWords(n: number): string {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"]
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]
  const crore = Math.floor(n / 10000000); n %= 10000000
  const lakh = Math.floor(n / 100000); n %= 100000
  const thou = Math.floor(n / 1000); n %= 1000
  const hund = Math.floor(n / 100); n %= 100
  let str = ""
  if (crore) str += numberToWords(crore) + " Crore "
  if (lakh) str += numberToWords(lakh) + " Lakh "
  if (thou) str += numberToWords(thou) + " Thousand "
  if (hund) str += a[hund] + " Hundred "
  if (n) str += (str ? "and " : "") + (n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? " " + a[n % 10] : ""))
  return str.trim()
}

function amountInWords(amount: number): string {
  const rupees = Math.floor(amount)
  const paise = Math.round((amount - rupees) * 100)
  let str = "Rupees " + numberToWords(rupees)
  if (paise) str += " and " + numberToWords(paise) + " Paise"
  return str + " Only"
}

export function InvoiceA4Print({ invoice, orgName = "My Business", orgGstin = "", orgAddress = "", orgPhone = "", orgLogo }: InvoiceA4PrintProps) {
  const typeLabel: Record<string, string> = {
    sales_invoice: "TAX INVOICE",
    quotation: "QUOTATION",
    delivery_challan: "DELIVERY CHALLAN",
    sales_return: "CREDIT NOTE",
  }

  return (
    <>
      <style>{`
        @media print {
          html, body { margin: 0; padding: 0; font-size: 11pt; }
          .no-print { display: none !important; }
          .print-page {
            page-break-after: always;
            padding: 20mm 15mm;
            font-family: 'Arial', sans-serif;
            color: #000;
          }
        }
        .print-page { max-width: 210mm; margin: 0 auto; padding: 20px; font-family: Arial, sans-serif; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #000; padding: 4px 6px; font-size: 10pt; }
        th { background: #f0f0f0; font-weight: bold; }
        .text-right { text-align: right; }
        .text-center { text-align: center; }
      `}</style>

      <div className="print-page">
        {/* Header */}
        <table style={{ borderBottom: "2px solid #000", marginBottom: 8 }}>
          <tbody>
            <tr>
              <td style={{ border: "none", width: "60%" }}>
                {orgLogo && <img src={orgLogo} alt="Logo" style={{ maxHeight: 60 }} />}
                <div style={{ fontSize: 18, fontWeight: "bold" }}>{orgName}</div>
                <div style={{ fontSize: 10 }}>{orgAddress}</div>
                {orgPhone && <div style={{ fontSize: 10 }}>Ph: {orgPhone}</div>}
                {orgGstin && <div style={{ fontSize: 10 }}>GSTIN: <strong>{orgGstin}</strong></div>}
              </td>
              <td style={{ border: "none", textAlign: "right" }}>
                <div style={{ fontSize: 16, fontWeight: "bold" }}>
                  {typeLabel[invoice.invoiceType] ?? "TAX INVOICE"}
                </div>
                <table style={{ marginTop: 6 }}>
                  <tbody>
                    <tr>
                      <td style={{ border: "none", padding: "2px 4px", fontWeight: "bold" }}>Invoice No:</td>
                      <td style={{ border: "none", padding: "2px 4px" }}>{invoice.invoiceNo}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "none", padding: "2px 4px", fontWeight: "bold" }}>Date:</td>
                      <td style={{ border: "none", padding: "2px 4px" }}>
                        {new Date(invoice.invoiceDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                    </tr>
                    {invoice.dueDate && (
                      <tr>
                        <td style={{ border: "none", padding: "2px 4px", fontWeight: "bold" }}>Due Date:</td>
                        <td style={{ border: "none", padding: "2px 4px" }}>
                          {new Date(invoice.dueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </td>
                      </tr>
                    )}
                    {invoice.referenceNo && (
                      <tr>
                        <td style={{ border: "none", padding: "2px 4px", fontWeight: "bold" }}>Ref No:</td>
                        <td style={{ border: "none", padding: "2px 4px" }}>{invoice.referenceNo}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Bill To */}
        <table style={{ marginBottom: 8 }}>
          <tbody>
            <tr>
              <td style={{ width: "50%", verticalAlign: "top" }}>
                <div style={{ fontWeight: "bold", marginBottom: 4 }}>Bill To:</div>
                <div style={{ fontWeight: "bold" }}>{invoice.partyName ?? "—"}</div>
                {invoice.partyGstin && <div>GSTIN: {invoice.partyGstin}</div>}
              </td>
              <td style={{ width: "50%", verticalAlign: "top" }}>
                <div style={{ fontWeight: "bold", marginBottom: 4 }}>Payment Details:</div>
                <div>Mode: {(invoice.paymentMode ?? "—").replace("_", " ")}</div>
                <div>Place of Supply: {invoice.placeOfSupply ?? "—"}</div>
                {invoice.reverseCharge && <div>Reverse Charge: Yes</div>}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Line Items */}
        <table style={{ marginBottom: 8 }}>
          <thead>
            <tr>
              <th className="text-center" style={{ width: "4%" }}>#</th>
              <th style={{ width: "32%" }}>Item / Description</th>
              <th className="text-center">HSN/SAC</th>
              <th className="text-center">Qty</th>
              <th className="text-center">Unit</th>
              <th className="text-right">Rate</th>
              <th className="text-right">Disc%</th>
              <th className="text-right">Taxable Amt</th>
              {!invoice.isInterstate ? (
                <>
                  <th className="text-right">CGST</th>
                  <th className="text-right">SGST</th>
                </>
              ) : (
                <th className="text-right">IGST</th>
              )}
              <th className="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.items ?? []).map((item, idx) => (
              <tr key={idx}>
                <td className="text-center">{idx + 1}</td>
                <td>
                  <div style={{ fontWeight: 500 }}>{item.itemName}</div>
                  {item.itemCode && <div style={{ fontSize: 9, color: "#666" }}>Code: {item.itemCode}</div>}
                </td>
                <td className="text-center">{item.hsnSac ?? "—"}</td>
                <td className="text-center">{item.quantity}</td>
                <td className="text-center">{item.unit}</td>
                <td className="text-right">{formatINR(item.unitPrice)}</td>
                <td className="text-right">{item.discountPct > 0 ? `${item.discountPct}%` : "—"}</td>
                <td className="text-right">{formatINR(item.taxableAmount)}</td>
                {!invoice.isInterstate ? (
                  <>
                    <td className="text-right">
                      <div>{item.cgstRate}%</div>
                      <div>{formatINR(item.cgstAmount)}</div>
                    </td>
                    <td className="text-right">
                      <div>{item.sgstRate}%</div>
                      <div>{formatINR(item.sgstAmount)}</div>
                    </td>
                  </>
                ) : (
                  <td className="text-right">
                    <div>{item.igstRate}%</div>
                    <div>{formatINR(item.igstAmount)}</div>
                  </td>
                )}
                <td className="text-right" style={{ fontWeight: "bold" }}>{formatINR(item.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <table style={{ marginBottom: 8 }}>
          <tbody>
            <tr>
              {/* Amount in words */}
              <td style={{ width: "60%", border: "1px solid #000", verticalAlign: "top", padding: "6px 8px" }}>
                <div style={{ fontWeight: "bold", marginBottom: 4 }}>Amount in Words:</div>
                <div style={{ fontStyle: "italic" }}>{amountInWords(invoice.totalAmount)}</div>
                {invoice.notes && (
                  <div style={{ marginTop: 8 }}>
                    <span style={{ fontWeight: "bold" }}>Notes: </span>{invoice.notes}
                  </div>
                )}
                {invoice.termsConditions && (
                  <div style={{ marginTop: 4 }}>
                    <span style={{ fontWeight: "bold" }}>Terms: </span>{invoice.termsConditions}
                  </div>
                )}
              </td>
              {/* Summary */}
              <td style={{ width: "40%", border: "none", verticalAlign: "top", padding: 0 }}>
                <table>
                  <tbody>
                    <tr><td>Subtotal</td><td className="text-right">{formatINR(invoice.subtotal)}</td></tr>
                    {invoice.discountAmount > 0 && (
                      <tr><td>Discount</td><td className="text-right">- {formatINR(invoice.discountAmount)}</td></tr>
                    )}
                    <tr><td>Taxable Amount</td><td className="text-right">{formatINR(invoice.taxableAmount)}</td></tr>
                    {!invoice.isInterstate ? (
                      <>
                        <tr><td>CGST</td><td className="text-right">{formatINR(invoice.cgstAmount)}</td></tr>
                        <tr><td>SGST</td><td className="text-right">{formatINR(invoice.sgstAmount)}</td></tr>
                      </>
                    ) : (
                      <tr><td>IGST</td><td className="text-right">{formatINR(invoice.igstAmount)}</td></tr>
                    )}
                    {invoice.loyaltyDiscountAmount > 0 && (
                      <tr><td>Loyalty Redemption</td><td className="text-right">- {formatINR(invoice.loyaltyDiscountAmount)}</td></tr>
                    )}
                    <tr style={{ fontWeight: "bold", fontSize: "12pt" }}>
                      <td>Grand Total</td>
                      <td className="text-right">{formatINR(invoice.totalAmount)}</td>
                    </tr>
                    {invoice.amountPaid > 0 && invoice.amountPaid < invoice.totalAmount && (
                      <tr><td>Amount Paid</td><td className="text-right">{formatINR(invoice.amountPaid)}</td></tr>
                    )}
                    {invoice.balanceDue > 0 && (
                      <tr style={{ color: "red" }}>
                        <td><strong>Balance Due</strong></td>
                        <td className="text-right"><strong>{formatINR(invoice.balanceDue)}</strong></td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>

        {/* E-Invoice IRN */}
        {invoice.eInvoiceIrn && (
          <div style={{ marginBottom: 8, padding: "4px 8px", border: "1px solid #ccc", fontSize: 9 }}>
            <strong>IRN:</strong> {invoice.eInvoiceIrn}
            {invoice.eInvoiceAckNo && <>&nbsp;&nbsp;<strong>Ack No:</strong> {invoice.eInvoiceAckNo}</>}
          </div>
        )}

        {/* Signature */}
        <table>
          <tbody>
            <tr>
              <td style={{ width: "60%", border: "none" }}></td>
              <td style={{ textAlign: "center", border: "1px solid #000", padding: "40px 20px 8px" }}>
                <div>Authorised Signatory</div>
                <div style={{ fontWeight: "bold", marginTop: 4 }}>{orgName}</div>
              </td>
            </tr>
          </tbody>
        </table>

        <div style={{ textAlign: "center", fontSize: 9, marginTop: 8, color: "#666" }}>
          This is a computer-generated document and does not require a physical signature.
        </div>
      </div>
    </>
  )
}
