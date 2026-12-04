import { z } from "zod"

/**
 * Standard Indian GSTIN Regex:
 * 2 digits (State code) + 10 alphanumeric (PAN) + 1 digit (entity number) + 'Z' + 1 checksum character
 */
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/

export const CustomPriceOverrideSchema = z.object({
  itemId: z.string().min(1, "Item is required"),
  itemName: z.string().min(1),
  itemCode: z.string().min(1),
  customPrice: z.number().min(0, "Custom price cannot be negative"),
})

export const PartyPhoneEntrySchema = z.object({
  label: z.string().min(1, "Label required").max(40).default("Alternate"),
  number: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$|^\+?[\d\s-]{7,15}$/, "Enter a valid phone number"),
})

export const PartyFormSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, "Party name is required").max(200),
  type: z.enum(["customer", "supplier", "both"]),
  phone: z
    .string()
    .regex(/^$|^(\+91)?[6-9]\d{9}$/, "Please enter a valid 10-digit Indian phone number")
    .optional()
    .nullable()
    .or(z.literal("")),
  additionalPhones: z.array(PartyPhoneEntrySchema).max(10).optional().default([]),
  email: z.string().email("Invalid email address").optional().nullable().or(z.literal("")),
  gstin: z
    .string()
    .regex(
      /^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
      "Invalid GSTIN format (e.g. 27AAAAA0000A1Z5)"
    )
    .optional()
    .nullable()
    .or(z.literal("")),
  billingAddress: z.string().max(500).optional().nullable(),
  shippingAddress: z.string().max(500).optional().nullable(),
  creditLimit: z.number().min(0, "Credit limit must be 0 or positive").optional().nullable(),
  customerTier: z.enum(["VIP", "Regular", "Investor", "One-time"]).optional().nullable(),
  customDiscountPct: z
    .number()
    .min(0, "Discount cannot be negative")
    .max(100, "Discount cannot exceed 100%")
    .default(0),
  openingBalance: z.number().default(0),
  customPriceOverrides: z.array(CustomPriceOverrideSchema).optional().default([]),
})

export type PartyFormValues = z.infer<typeof PartyFormSchema>

export const LoyaltyAdjustmentSchema = z.object({
  partyId: z.string().uuid(),
  type: z.enum(["earned", "redeemed", "manual_adjustment"]),
  points: z.number().refine((val) => val !== 0, "Points amount cannot be zero"),
  note: z.string().max(200).optional(),
})

export type LoyaltyAdjustmentValues = z.infer<typeof LoyaltyAdjustmentSchema>
