import { z } from "zod"
import { EXPENSE_CATEGORIES } from "../types"

export const ExpenseFormSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().min(2, "Description is required"),
  vendorName: z.string().optional(),
  vendorGstin: z
    .string()
    .optional()
    .refine(
      (val) => !val || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(val.toUpperCase()),
      "Invalid 15-character Indian GSTIN"
    ),
  baseAmount: z.number({ error: "Enter valid amount" }).positive("Amount must be greater than 0"),
  hasGstItc: z.boolean().default(false),
  gstRate: z.number().min(0).max(28).default(18),
  paymentMode: z.enum(["Cash", "UPI", "Bank_Transfer", "Card", "Cheque"]),
  accountId: z.string().min(1, "Select payment account"),
  expenseDate: z.string().min(1, "Date is required"),
  receiptRef: z.string().optional(),
  notes: z.string().optional(),
})

export type ExpenseFormValues = z.infer<typeof ExpenseFormSchema>
