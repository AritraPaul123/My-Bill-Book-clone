import { z } from "zod"

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const InvoiceTypeSchema = z.enum([
  "sales_invoice",
  "quotation",
  "delivery_challan",
  "sales_return",
])

export const PurchaseTypeSchema = z.enum([
  "purchase_order",
  "purchase_bill",
  "purchase_return",
])

export const PaymentModeSchema = z.enum([
  "Cash",
  "UPI",
  "Bank_Transfer",
  "Card",
  "Cheque",
  "Credit",
])

// ---------------------------------------------------------------------------
// Line Item Schema (shared for Sales & Purchase forms)
// ---------------------------------------------------------------------------

export const InvoiceItemFormSchema = z.object({
  itemId: z.string().optional(),
  itemName: z.string().min(1, "Item name is required"),
  itemCode: z.string().optional(),
  hsnSac: z.string().optional(),
  unit: z.string().min(1, "Unit is required").default("PCS"),
  baseUnit: z.string().optional(),
  unitConversionFactor: z.number().positive("Units per pack must be > 0").default(1),
  quantity: z.number({ error: "Quantity must be a number" }).positive("Must be > 0"),
  unitPrice: z.number({ error: "Price must be a number" }).min(0),
  discountPct: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).max(100).default(18), // total GST %
})

export type InvoiceItemFormValues = z.infer<typeof InvoiceItemFormSchema>

// ---------------------------------------------------------------------------
// Sales Invoice Form Schema
// ---------------------------------------------------------------------------

export const InvoiceFormSchema = z.object({
  partyId: z.string().optional(),
  invoiceType: InvoiceTypeSchema.default("sales_invoice"),
  invoiceDate: z.string().min(1, "Invoice date is required"),
  dueDate: z.string().optional(),
  paymentMode: PaymentModeSchema.optional(),
  isInterstate: z.boolean().default(false),
  placeOfSupply: z.string().optional(),
  reverseCharge: z.boolean().default(false),
  loyaltyPointsRedeemed: z.number().min(0).default(0),
  notes: z.string().optional(),
  termsConditions: z.string().optional(),
  referenceNo: z.string().optional(),
  items: z
    .array(InvoiceItemFormSchema)
    .min(1, "At least one item is required"),
})

export type InvoiceFormValues = z.infer<typeof InvoiceFormSchema>

// ---------------------------------------------------------------------------
// Purchase Bill Form Schema
// ---------------------------------------------------------------------------

export const PurchaseBillFormSchema = z.object({
  partyId: z.string().optional(),
  purchaseType: PurchaseTypeSchema.default("purchase_bill"),
  billDate: z.string().min(1, "Bill date is required"),
  dueDate: z.string().optional(),
  supplierInvoiceNo: z.string().optional(),
  paymentMode: PaymentModeSchema.optional(),
  isInterstate: z.boolean().default(false),
  placeOfSupply: z.string().optional(),
  summaryNote: z.string().max(255, "Max 255 chars").optional(),
  notes: z.string().optional(),
  referenceNo: z.string().optional(),
  items: z
    .array(InvoiceItemFormSchema)
    .min(1, "At least one item is required"),
})

export type PurchaseBillFormValues = z.infer<typeof PurchaseBillFormSchema>

// ---------------------------------------------------------------------------
// Automated Bill Form Schema
// ---------------------------------------------------------------------------

export const AutomatedBillFormSchema = z.object({
  partyId: z.string().optional(),
  name: z.string().min(1, "Name is required"),
  frequency: z.enum(["weekly", "monthly", "yearly"]).default("monthly"),
  startDate: z.string().min(1, "Start date is required"),
  maxRuns: z.number().int().positive().optional(),
  notes: z.string().optional(),
  // Template invoice details
  templateItems: z.array(InvoiceItemFormSchema).min(1, "At least one item"),
  templateNotes: z.string().optional(),
  templatePaymentMode: PaymentModeSchema.optional(),
})

export type AutomatedBillFormValues = z.infer<typeof AutomatedBillFormSchema>
