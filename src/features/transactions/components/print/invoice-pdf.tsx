/**
 * @react-pdf/renderer PDF Invoice Document
 * Downloads a styled A4 GST Invoice as a PDF file.
 */
"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Download } from "lucide-react"
import { formatINR } from "@/lib/utils"
import type { Invoice } from "../../types"

interface InvoicePDFDownloadProps {
  invoice: Invoice
  orgName?: string
  orgGstin?: string
  orgAddress?: string
}

// Lazy-load @react-pdf/renderer to avoid SSR issues
export function InvoicePDFDownload({
  invoice,
  orgName = "My Business",
  orgGstin = "",
  orgAddress = "",
}: InvoicePDFDownloadProps) {
  const [loading, setLoading] = React.useState(false)

  const handleDownload = async () => {
    setLoading(true)
    try {
      const { pdf, Document, Page, View, Text, StyleSheet } = await import("@react-pdf/renderer")

      const styles = StyleSheet.create({
        page: { padding: 30, fontSize: 10, fontFamily: "Helvetica", color: "#000" },
        header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 16 },
        orgName: { fontSize: 18, fontWeight: "bold" },
        orgSub: { fontSize: 9, color: "#555", marginTop: 2 },
        invTitle: { fontSize: 14, fontWeight: "bold", textAlign: "right" },
        invMeta: { textAlign: "right", fontSize: 9, marginTop: 2 },
        section: { marginBottom: 10 },
        row: { flexDirection: "row", justifyContent: "space-between" },
        label: { fontWeight: "bold" },
        tableHeader: { flexDirection: "row", backgroundColor: "#f0f0f0", borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#000", paddingVertical: 4, paddingHorizontal: 4 },
        tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#ccc", paddingVertical: 3, paddingHorizontal: 4 },
        col1: { width: "35%", fontSize: 9 },
        col2: { width: "10%", textAlign: "right", fontSize: 9 },
        col3: { width: "10%", textAlign: "right", fontSize: 9 },
        col4: { width: "12%", textAlign: "right", fontSize: 9 },
        col5: { width: "10%", textAlign: "right", fontSize: 9 },
        col6: { width: "10%", textAlign: "right", fontSize: 9 },
        col7: { width: "13%", textAlign: "right", fontSize: 9, fontWeight: "bold" },
        totalSection: { marginTop: 10, flexDirection: "row", justifyContent: "flex-end" },
        totalBox: { width: "45%", borderWidth: 1, borderColor: "#000", padding: 6 },
        totalRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
        grandTotal: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: "#000", paddingTop: 4, fontWeight: "bold", fontSize: 12 },
        footer: { marginTop: 20, borderTopWidth: 1, borderColor: "#ccc", paddingTop: 6, fontSize: 8, color: "#777", textAlign: "center" },
        irnBox: { marginTop: 8, padding: 4, borderWidth: 0.5, borderColor: "#ccc", fontSize: 8 },
      })

      const typeLabel: Record<string, string> = {
        sales_invoice: "TAX INVOICE",
        quotation: "QUOTATION",
        delivery_challan: "DELIVERY CHALLAN",
        sales_return: "CREDIT NOTE",
      }

      const MyDoc = (
        <Document title={`${invoice.invoiceNo} - ${orgName}`}>
          <Page size="A4" style={styles.page}>
            {/* Header */}
            <View style={styles.header}>
              <View>
                <Text style={styles.orgName}>{orgName}</Text>
                <Text style={styles.orgSub}>{orgAddress}</Text>
                {orgGstin && <Text style={styles.orgSub}>GSTIN: {orgGstin}</Text>}
              </View>
              <View>
                <Text style={styles.invTitle}>{typeLabel[invoice.invoiceType] ?? "TAX INVOICE"}</Text>
                <Text style={styles.invMeta}>Invoice No: {invoice.invoiceNo}</Text>
                <Text style={styles.invMeta}>
                  Date: {new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}
                </Text>
                {invoice.dueDate && (
                  <Text style={styles.invMeta}>
                    Due: {new Date(invoice.dueDate).toLocaleDateString("en-IN")}
                  </Text>
                )}
              </View>
            </View>

            {/* Party */}
            {invoice.partyName && (
              <View style={styles.section}>
                <Text style={styles.label}>Bill To:</Text>
                <Text>{invoice.partyName}</Text>
                {invoice.partyGstin && <Text style={{ fontSize: 9 }}>GSTIN: {invoice.partyGstin}</Text>}
              </View>
            )}

            {/* Items Table Header */}
            <View style={styles.tableHeader}>
              <Text style={styles.col1}>Item</Text>
              <Text style={styles.col2}>Qty</Text>
              <Text style={styles.col3}>Rate</Text>
              <Text style={styles.col4}>Taxable</Text>
              <Text style={styles.col5}>{invoice.isInterstate ? "IGST" : "CGST"}</Text>
              <Text style={styles.col6}>{invoice.isInterstate ? "" : "SGST"}</Text>
              <Text style={styles.col7}>Total</Text>
            </View>

            {/* Line Items */}
            {(invoice.items ?? []).map((item, idx) => (
              <View key={idx} style={styles.tableRow}>
                <Text style={styles.col1}>
                  {item.itemName}
                  {item.hsnSac ? `\nHSN: ${item.hsnSac}` : ""}
                </Text>
                <Text style={styles.col2}>{item.quantity} {item.unit}</Text>
                <Text style={styles.col3}>{formatINR(item.unitPrice, { hideSymbol: true })}</Text>
                <Text style={styles.col4}>{formatINR(item.taxableAmount, { hideSymbol: true })}</Text>
                <Text style={styles.col5}>
                  {invoice.isInterstate
                    ? `${item.igstRate}%\n${formatINR(item.igstAmount, { hideSymbol: true })}`
                    : `${item.cgstRate}%\n${formatINR(item.cgstAmount, { hideSymbol: true })}`}
                </Text>
                <Text style={styles.col6}>
                  {!invoice.isInterstate
                    ? `${item.sgstRate}%\n${formatINR(item.sgstAmount, { hideSymbol: true })}`
                    : ""}
                </Text>
                <Text style={styles.col7}>{formatINR(item.totalAmount, { hideSymbol: true })}</Text>
              </View>
            ))}

            {/* Totals */}
            <View style={styles.totalSection}>
              <View style={styles.totalBox}>
                <View style={styles.totalRow}>
                  <Text>Subtotal:</Text>
                  <Text>{formatINR(invoice.subtotal)}</Text>
                </View>
                {invoice.discountAmount > 0 && (
                  <View style={styles.totalRow}>
                    <Text>Discount:</Text>
                    <Text>- {formatINR(invoice.discountAmount)}</Text>
                  </View>
                )}
                <View style={styles.totalRow}>
                  <Text>Taxable Amount:</Text>
                  <Text>{formatINR(invoice.taxableAmount)}</Text>
                </View>
                {!invoice.isInterstate ? (
                  <>
                    <View style={styles.totalRow}>
                      <Text>CGST:</Text><Text>{formatINR(invoice.cgstAmount)}</Text>
                    </View>
                    <View style={styles.totalRow}>
                      <Text>SGST:</Text><Text>{formatINR(invoice.sgstAmount)}</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.totalRow}>
                    <Text>IGST:</Text><Text>{formatINR(invoice.igstAmount)}</Text>
                  </View>
                )}
                {invoice.loyaltyDiscountAmount > 0 && (
                  <View style={styles.totalRow}>
                    <Text>Loyalty Discount:</Text>
                    <Text>- {formatINR(invoice.loyaltyDiscountAmount)}</Text>
                  </View>
                )}
                <View style={styles.grandTotal}>
                  <Text>GRAND TOTAL</Text>
                  <Text>{formatINR(invoice.totalAmount)}</Text>
                </View>
                {invoice.balanceDue > 0 && (
                  <View style={[styles.totalRow, { marginTop: 4 }]}>
                    <Text style={{ color: "red" }}>Balance Due:</Text>
                    <Text style={{ color: "red" }}>{formatINR(invoice.balanceDue)}</Text>
                  </View>
                )}
              </View>
            </View>

            {/* IRN */}
            {invoice.eInvoiceIrn && (
              <View style={styles.irnBox}>
                <Text>IRN: {invoice.eInvoiceIrn}</Text>
                {invoice.eInvoiceAckNo && <Text>Ack No: {invoice.eInvoiceAckNo}</Text>}
              </View>
            )}

            {/* Notes */}
            {invoice.notes && (
              <View style={{ marginTop: 10 }}>
                <Text style={{ fontWeight: "bold", fontSize: 9 }}>Notes:</Text>
                <Text style={{ fontSize: 9 }}>{invoice.notes}</Text>
              </View>
            )}

            <View style={styles.footer}>
              <Text>This is a computer-generated document. Powered by myBillBook.</Text>
            </View>
          </Page>
        </Document>
      )

      const blob = await pdf(MyDoc).toBlob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${invoice.invoiceNo}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error("PDF generation failed:", err)
      alert("PDF download failed. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleDownload}
      disabled={loading}
      className="gap-2"
    >
      <Download className="h-4 w-4" />
      {loading ? "Generating PDF…" : "Download PDF"}
    </Button>
  )
}
