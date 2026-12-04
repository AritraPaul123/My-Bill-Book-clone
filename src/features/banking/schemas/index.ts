import { z } from "zod"

export const BankAccountFormSchema = z.object({
  accountName: z.string().min(2, "Account name is required"),
  accountType: z.enum(["cash", "bank"]),
  bankName: z.string().optional(),
  accountNumber: z.string().optional(),
  ifscCode: z.string().optional(),
  upiId: z.string().optional(),
  openingBalance: z.number({ error: "Enter valid opening balance" }),
  isDefault: z.boolean().default(false),
})

export type BankAccountFormValues = z.infer<typeof BankAccountFormSchema>

export const ContraTransferSchema = z
  .object({
    fromAccountId: z.string().min(1, "Select source account"),
    toAccountId: z.string().min(1, "Select destination account"),
    amount: z.number({ error: "Enter valid amount" }).positive("Amount must be greater than 0"),
    txnDate: z.string().min(1, "Date is required"),
    referenceNo: z.string().optional(),
    notes: z.string().optional(),
  })
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: "Source and destination accounts must be different",
    path: ["toAccountId"],
  })

export type ContraTransferFormValues = z.infer<typeof ContraTransferSchema>

export const ChequeFormSchema = z.object({
  chequeNo: z.string().min(4, "Cheque number must be at least 4 characters"),
  direction: z.enum(["received", "issued"]),
  partyName: z.string().min(2, "Party name is required"),
  bankAccountId: z.string().min(1, "Select target bank account"),
  drawerBank: z.string().optional(),
  amount: z.number({ error: "Enter valid amount" }).positive("Amount must be greater than 0"),
  chequeDate: z.string().min(1, "Cheque date is required"),
  notes: z.string().optional(),
})

export type ChequeFormValues = z.infer<typeof ChequeFormSchema>
