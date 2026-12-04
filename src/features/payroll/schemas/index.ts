import { z } from "zod"

export const GeoPunchSchema = z.object({
  orgId: z.string().min(1),
  memberId: z.string().min(1),
  action: z.enum(["check_in", "check_out"]),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  officeLat: z.number().min(-90).max(90),
  officeLng: z.number().min(-180).max(180),
  geofenceRadiusMeters: z.number().positive(),
})

export const PayrollDisbursementSchema = z.object({
  memberId: z.string().min(1),
  payrollMonth: z.string().regex(/^\d{4}-\d{2}$/, "Expected YYYY-MM format"),
  paymentMode: z.enum(["Cash", "UPI", "Bank_Transfer", "Card", "Cheque"]),
  accountId: z.string().min(1, "Select payment account"),
})

export type PayrollDisbursementValues = z.infer<typeof PayrollDisbursementSchema>
