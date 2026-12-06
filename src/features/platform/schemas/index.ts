import { z } from "zod"

export const AreaFormSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2, "Area / Territory name is required"),
  district: z.string().min(2, "District is required"),
  state: z.string().min(2, "State is required"),
  pincodePrefix: z.string().optional().default(""),
  isActive: z.boolean().default(true),
})

export type AreaFormValues = z.infer<typeof AreaFormSchema>

export const SuperAdminFormSchema = z.object({
  id: z.string().optional(),
  fullName: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email address is required"),
  phone: z.string().min(10, "Valid 10-digit phone number is required"),
  loginPassword: z.string().optional(),
  assignedAreaIds: z.array(z.string()).min(1, "Assign at least one Area / Territory"),
  status: z.enum(["active", "suspended"]).default("active"),
  notes: z.string().optional().default(""),
})

export type SuperAdminFormValues = z.infer<typeof SuperAdminFormSchema>

export const OnboardRetailerFormSchema = z.object({
  shopName: z.string().min(2, "Retailer / Shop name is required"),
  ownerName: z.string().min(2, "Shop Owner full name is required"),
  ownerEmail: z.string().email("Owner login email is required"),
  ownerPhone: z.string().min(10, "Valid phone number is required"),
  initialPassword: z.string().min(6, "Initial password must be at least 6 characters").optional(),
  gstin: z.string().optional().default(""),
  address: z.string().min(4, "Shop address is required"),
  areaId: z.string().min(1, "Select an assigned Area"),
  subscriptionPlan: z.enum(["trial", "starter", "growth", "enterprise"]).default("growth"),
  monthlyFeeInr: z.number().min(0).default(999),
})

export type OnboardRetailerFormValues = z.infer<typeof OnboardRetailerFormSchema>

export const SubscriptionPaymentFormSchema = z.object({
  orgId: z.string().min(1, "Select a Retailer"),
  planName: z.enum(["trial", "starter", "growth", "enterprise"]),
  billingCycle: z.enum(["monthly", "quarterly", "yearly"]).default("monthly"),
  amount: z.number().min(0, "Amount must be non-negative"),
  paymentMode: z.enum(["UPI", "Bank_Transfer", "Card", "Cash"]).default("UPI"),
  notes: z.string().optional().default(""),
})

export type SubscriptionPaymentFormValues = z.infer<typeof SubscriptionPaymentFormSchema>

export const BranchFormSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2, "Store / Branch name is required"),
  branchCode: z.string().min(2, "Branch code is required"),
  address: z.string().min(4, "Branch address is required"),
  phone: z.string().min(10, "Phone number is required"),
  managerName: z.string().optional().default(""),
  isMainBranch: z.boolean().default(false),
  isActive: z.boolean().default(true),
})

export type BranchFormValues = z.infer<typeof BranchFormSchema>
