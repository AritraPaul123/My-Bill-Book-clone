"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Eye, EyeOff, KeyRound, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResetPasswordSchema, type ResetPasswordFormValues } from "../schemas"
import { updatePasswordAction } from "../actions"

export function ResetPasswordForm() {
  const router = useRouter()
  const [showPassword, setShowPassword] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [done, setDone] = React.useState(false)

  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(ResetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  })

  const passwordVal = form.watch("password") ?? ""
  const strengthScore =
    (passwordVal.length >= 8 ? 1 : 0) +
    (/[A-Z]/.test(passwordVal) ? 1 : 0) +
    (/[0-9]/.test(passwordVal) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(passwordVal) ? 1 : 0)

  const onSubmit = async (values: ResetPasswordFormValues) => {
    setServerError(null)
    const res = await updatePasswordAction(values)
    if (!res.success) {
      setServerError(res.error ?? "Failed to update password.")
      return
    }
    setDone(true)
    setTimeout(() => {
      router.push("/")
      router.refresh()
    }, 1500)
  }

  if (done) {
    return (
      <div className="text-center space-y-3 py-4">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold">Password updated</h2>
        <p className="text-xs text-muted-foreground">
          Redirecting you to your dashboard…
        </p>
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
        <label className="text-xs font-medium">New Password</label>
        <div className="relative">
          <Input
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Min 8 chars, 1 uppercase, 1 number"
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
        {passwordVal.length > 0 && (
          <div className="flex gap-1 pt-1">
            {[1, 2, 3, 4].map((idx) => (
              <span
                key={idx}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  strengthScore >= idx
                    ? strengthScore >= 3
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                    : "bg-muted"
                }`}
              />
            ))}
          </div>
        )}
        {form.formState.errors.password && (
          <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium">Confirm New Password</label>
        <Input
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          {...form.register("confirmPassword")}
        />
        {form.formState.errors.confirmPassword && (
          <p className="text-xs text-destructive">
            {form.formState.errors.confirmPassword.message}
          </p>
        )}
      </div>

      <Button type="submit" className="w-full gap-2" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <KeyRound className="h-4 w-4" />
        )}
        {form.formState.isSubmitting ? "Updating password…" : "Save New Password"}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Need a fresh link?{" "}
        <Link href="/forgot-password" className="font-semibold text-primary hover:underline">
          Request another reset email
        </Link>
      </p>
    </form>
  )
}
