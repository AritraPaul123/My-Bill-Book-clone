"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Eye,
  EyeOff,
  Loader2,
  UserPlus,
  AlertTriangle,
  MailCheck,
  Building2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SignUpSchema, type SignUpFormValues } from "../schemas"
import { signUpAction } from "../actions"

export function SignUpForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = searchParams.get("next")
  const prefillEmail = searchParams.get("email") ?? ""
  const isInviteFlow = Boolean(nextPath?.startsWith("/invite/"))

  const [showPassword, setShowPassword] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [confirmationEmail, setConfirmationEmail] = React.useState<string | null>(null)

  const form = useForm<SignUpFormValues>({
    resolver: zodResolver(SignUpSchema),
    defaultValues: {
      fullName: "",
      email: prefillEmail,
      password: "",
      confirmPassword: "",
      businessName: "",
      gstin: "",
      phone: "",
    },
  })

  const onSubmit = async (values: SignUpFormValues) => {
    setServerError(null)
    if (!isInviteFlow && !values.businessName?.trim()) {
      form.setError("businessName", {
        type: "manual",
        message: "Enter your business name to set up your organization",
      })
      return
    }

    const res = await signUpAction(values, {
      skipOrgBootstrap: isInviteFlow,
      nextPath: nextPath ?? undefined,
    })

    if (!res.success) {
      setServerError(res.error ?? "Unable to create account.")
      return
    }

    if (res.needsEmailConfirmation) {
      setConfirmationEmail(values.email)
      return
    }

    const target = nextPath && nextPath.startsWith("/") ? nextPath : "/"
    router.push(target)
    router.refresh()
  }

  if (confirmationEmail) {
    return (
      <div className="text-center space-y-4 py-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
          <MailCheck className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Verify your email address</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            We sent a confirmation link to <strong className="text-foreground">{confirmationEmail}</strong>.
            Click the link in your inbox to activate your account
            {isInviteFlow ? " and finish joining the organization." : " and launch your GST dashboard."}
          </p>
        </div>
        <div className="pt-2 flex flex-col gap-2">
          <Link
            href={
              nextPath
                ? `/login?next=${encodeURIComponent(nextPath)}&email=${encodeURIComponent(confirmationEmail)}`
                : `/login?email=${encodeURIComponent(confirmationEmail)}`
            }
          >
            <Button className="w-full" size="sm">
              Go to Sign In
            </Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
      {isInviteFlow && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-800 p-3 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
          <Building2 className="h-4 w-4 shrink-0 text-blue-600" />
          <span>Creating your staff account to accept your organization invitation.</span>
        </div>
      )}

      {serverError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">Full Name *</label>
          <Input placeholder="e.g. Aritra Paul" {...form.register("fullName")} />
          {form.formState.errors.fullName && (
            <p className="text-xs text-destructive">{form.formState.errors.fullName.message}</p>
          )}
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Phone (Optional)</label>
          <Input placeholder="+91 98200 12345" {...form.register("phone")} />
        </div>
      </div>

      {!isInviteFlow && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">Business Name *</label>
            <Input placeholder="e.g. Bharat Traders" {...form.register("businessName")} />
            {form.formState.errors.businessName && (
              <p className="text-xs text-destructive">{form.formState.errors.businessName.message}</p>
            )}
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">GSTIN (Optional)</label>
            <Input
              placeholder="27AABCU9603R1ZX"
              className="uppercase font-mono text-xs"
              {...form.register("gstin")}
            />
            {form.formState.errors.gstin && (
              <p className="text-xs text-destructive">{form.formState.errors.gstin.message}</p>
            )}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <label className="text-xs font-medium">Work Email *</label>
        <Input
          type="email"
          autoComplete="email"
          placeholder="owner@yourbusiness.in"
          {...form.register("email")}
        />
        {form.formState.errors.email && (
          <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">Password *</label>
          <div className="relative">
            <Input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="8+ chars, 1 upper, 1 num"
              className="pr-9"
              {...form.register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {form.formState.errors.password && (
            <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium">Confirm Password *</label>
          <Input
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter password"
            {...form.register("confirmPassword")}
          />
          {form.formState.errors.confirmPassword && (
            <p className="text-xs text-destructive">
              {form.formState.errors.confirmPassword.message}
            </p>
          )}
        </div>
      </div>

      <Button type="submit" className="w-full gap-2" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <UserPlus className="h-4 w-4" />
        )}
        {form.formState.isSubmitting
          ? "Creating account…"
          : isInviteFlow
            ? "Create Account & Continue"
            : "Create Business Account"}
      </Button>

      <p className="text-center text-xs text-muted-foreground pt-1">
        Already have an account?{" "}
        <Link
          href={
            nextPath
              ? `/login?next=${encodeURIComponent(nextPath)}${prefillEmail ? `&email=${encodeURIComponent(prefillEmail)}` : ""}`
              : "/login"
          }
          className="font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
  )
}
