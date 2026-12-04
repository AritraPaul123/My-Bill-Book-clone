"use client"

import * as React from "react"
import Link from "next/link"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, Mail, AlertTriangle, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ForgotPasswordSchema, type ForgotPasswordFormValues } from "../schemas"
import { requestPasswordResetAction } from "../actions"

export function ForgotPasswordForm() {
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [sentTo, setSentTo] = React.useState<string | null>(null)

  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(ForgotPasswordSchema),
    defaultValues: { email: "" },
  })

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    setServerError(null)
    const res = await requestPasswordResetAction(values)
    if (!res.success) {
      setServerError(res.error ?? "Unable to send password reset email.")
      return
    }
    setSentTo(values.email)
  }

  if (sentTo) {
    return (
      <div className="text-center space-y-4 py-3">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Reset link sent</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            If an account exists for <strong className="text-foreground">{sentTo}</strong>, a
            password recovery link has been emailed to you. Open the link to choose a new password.
          </p>
        </div>
        <div className="flex flex-col gap-2 pt-2">
          <Link href="/login">
            <Button className="w-full" size="sm">
              Return to Sign In
            </Button>
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs"
            onClick={() => setSentTo(null)}
          >
            Try a different email
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
      {serverError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="reset-email" className="text-xs font-medium">
          Registered Email Address
        </label>
        <Input
          id="reset-email"
          type="email"
          autoComplete="email"
          placeholder="owner@yourbusiness.in"
          {...form.register("email")}
        />
        {form.formState.errors.email && (
          <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
        )}
      </div>

      <Button type="submit" className="w-full gap-2" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Mail className="h-4 w-4" />
        )}
        {form.formState.isSubmitting ? "Sending reset link…" : "Send Password Reset Link"}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Remembered your password?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Back to Sign In
        </Link>
      </p>
    </form>
  )
}
