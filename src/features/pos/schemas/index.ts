import { z } from "zod"

export const PaymentSplitSchema = z.object({
  mode: z.enum(["Cash", "UPI", "Bank_Transfer", "Card", "Cheque"]),
  accountId: z.string().min(1, "Select an account"),
  accountName: z.string(),
  amount: z.number().min(0, "Amount cannot be negative"),
})

export const POSCheckoutSchema = z.object({
  partyId: z.string().optional(),
  loyaltyPointsRedeemed: z.number().min(0).default(0),
  paymentSplits: z.array(PaymentSplitSchema).min(1, "Add at least one payment mode"),
  notes: z.string().optional(),
})

export type POSCheckoutFormValues = z.infer<typeof POSCheckoutSchema>
