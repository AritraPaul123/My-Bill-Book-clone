import { z } from "zod"

export const OrganizationSettingsSchema = z.object({
  name: z.string().min(2, "Business name is required"),
  gstin: z
    .string()
    .optional()
    .refine(
      (v) => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v.toUpperCase()),
      "Invalid 15-character Indian GSTIN"
    ),
  phone: z.string().min(10, "Valid phone number required"),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  address: z.string().min(4, "Address is required"),
  stateCode: z.string().min(2).max(2),
  storefrontSlug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers & hyphens only"),
  storefrontEnabled: z.boolean(),
  showDummyPurchasePrice: z.boolean(),
  bankName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankIfsc: z.string().optional(),
  upiId: z.string().optional(),
  officeLat: z.number().min(-90).max(90),
  officeLng: z.number().min(-180).max(180),
  geofenceRadiusMeters: z.number().min(20).max(5000),
})

export const InviteStaffSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email is required"),
  phone: z.string().min(10, "Phone number required"),
  role: z.enum([
    "main_super_admin",
    "super_admin",
    "admin",
    "partner",
    "store_manager",
    "stock_manager",
    "salesman",
    "delivery_boy",
  ]),
  staffCategoryId: z.string().optional().nullable(),
  baseSalary: z.number().min(0).default(0),
  hourlyRate: z.number().min(0).default(0),
  canViewSuperAdmin: z.boolean().optional(),
  isActive: z.boolean().optional(),
})

export type InviteStaffFormValues = z.infer<typeof InviteStaffSchema>
