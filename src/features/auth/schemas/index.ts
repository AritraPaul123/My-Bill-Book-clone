import { z } from "zod"

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/

export const LoginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
})

export type LoginFormValues = z.infer<typeof LoginSchema>

export const SignUpSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),
    email: z.string().trim().email("Enter a valid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string(),
    businessName: z.string().trim().optional(),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .refine((v) => !v || GSTIN_REGEX.test(v), {
        message: "GSTIN must be 15 valid alphanumeric characters (e.g. 27AABCU9603R1ZX)",
      }),
    phone: z.string().trim().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  })

export type SignUpFormValues = z.infer<typeof SignUpSchema>

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter the email linked to your account"),
})

export type ForgotPasswordFormValues = z.infer<typeof ForgotPasswordSchema>

export const ResetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  })

export type ResetPasswordFormValues = z.infer<typeof ResetPasswordSchema>

export const CreateBusinessSchema = z.object({
  name: z.string().trim().min(2, "Business name must be at least 2 characters"),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .refine((v) => !v || GSTIN_REGEX.test(v), {
      message: "Enter a valid 15-character GSTIN or leave blank",
    }),
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
})

export type CreateBusinessFormValues = z.infer<typeof CreateBusinessSchema>
