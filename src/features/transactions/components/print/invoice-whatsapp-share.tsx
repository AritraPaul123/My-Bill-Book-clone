/**
 * WhatsApp Invoice Sharing
 * Composes a formatted text summary with line items + totals
 * and opens wa.me with the pre-filled message.
 */
"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import type { Invoice } from "../../types"

interface WhatsAppShareProps {
  invoice: Invoice
  orgName?: string
  orgPhone?: string
  recipientPhone?: string
}

function composeWhatsAppMessage(invoice: Invoice, orgName: string): string {
  const lines: string[] = []
  const typeLabel: Record<string, string> = {
    sales_invoice: "INVOICE", quotation: "QUOTATION",
    delivery_challan: "DELIVERY CHALLAN", sales_return: "CREDIT NOTE",
  }

  lines.push(`*${typeLabel[invoice.invoiceType] ?? "INVOICE"} from ${orgName}*`)
  lines.push(`📄 *${invoice.invoiceNo}*`)
  lines.push(`📅 Date: ${new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}`)
  if (invoice.partyName) lines.push(`👤 To: ${invoice.partyName}`)
  lines.push("")
  lines.push("*Items:*")
  lines.push("─────────────────────────")

  for (const item of invoice.items ?? []) {
    lines.push(`• ${item.itemName}`)
    lines.push(
      `  ${item.quantity} ${item.unit} × ${formatINR(item.unitPrice)}` +
      (item.discountPct > 0 ? ` (-${item.discountPct}%)` : "") +
      ` = *${formatINR(item.totalAmount)}*`
    )
  }

  lines.push("─────────────────────────")
  lines.push(`Subtotal: ${formatINR(invoice.subtotal)}`)
  if (invoice.discountAmount > 0) {
    lines.push(`Discount: - ${formatINR(invoice.discountAmount)}`)
  }
  lines.push(`Taxable: ${formatINR(invoice.taxableAmount)}`)
  if (!invoice.isInterstate) {
    lines.push(`CGST: ${formatINR(invoice.cgstAmount)}`)
    lines.push(`SGST: ${formatINR(invoice.sgstAmount)}`)
  } else {
    lines.push(`IGST: ${formatINR(invoice.igstAmount)}`)
  }
  if (invoice.loyaltyDiscountAmount > 0) {
    lines.push(`🎁 Loyalty Discount: - ${formatINR(invoice.loyaltyDiscountAmount)}`)
  }
  lines.push(`\n*💰 TOTAL: ${formatINR(invoice.totalAmount)}*`)

  if (invoice.amountPaid > 0 && invoice.balanceDue > 0) {
    lines.push(`Paid: ${formatINR(invoice.amountPaid)}`)
    lines.push(`⚠️ *Balance Due: ${formatINR(invoice.balanceDue)}*`)
  } else if (invoice.amountPaid >= invoice.totalAmount) {
    lines.push(`✅ *PAID*`)
  }

  if (invoice.paymentMode && invoice.paymentMode !== "Credit") {
    lines.push(`Payment: ${invoice.paymentMode.replace("_", " ")}`)
  }

  if (invoice.loyaltyPointsEarned > 0) {
    lines.push(`\n🎁 You earned *${invoice.loyaltyPointsEarned}* loyalty points!`)
  }

  if (invoice.notes) {
    lines.push(`\n📝 ${invoice.notes}`)
  }
  if (invoice.termsConditions) {
    lines.push(`📋 ${invoice.termsConditions}`)
  }

  lines.push(`\n_Powered by myBillBook_`)
  return lines.join("\n")
}

export function WhatsAppShare({ invoice, orgName = "My Business", orgPhone, recipientPhone }: WhatsAppShareProps) {
  const [preview, setPreview] = React.useState(false)
  const message = composeWhatsAppMessage(invoice, orgName)

  const handleShare = () => {
    const phone = recipientPhone?.replace(/\D/g, "")
    const encoded = encodeURIComponent(message)
    const url = phone
      ? `https://wa.me/${phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`
    window.open(url, "_blank", "noopener,noreferrer")
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="default"
          size="sm"
          onClick={handleShare}
          className="gap-2 bg-green-600 hover:bg-green-700 text-white"
        >
          {/* WhatsApp SVG Icon */}
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
          </svg>
          Share on WhatsApp
        </Button>
        <Button variant="outline" size="sm" onClick={() => setPreview(!preview)}>
          {preview ? "Hide" : "Preview"} Message
        </Button>
      </div>

      {preview && (
        <div className="rounded-lg border bg-muted/40 p-4">
          <p className="text-xs font-medium text-muted-foreground mb-2">WhatsApp Message Preview:</p>
          <pre className="text-xs whitespace-pre-wrap font-mono text-foreground leading-relaxed">
            {message}
          </pre>
        </div>
      )}
    </div>
  )
}
