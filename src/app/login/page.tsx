import * as React from "react"
import type { Metadata } from "next"
import { AuthShell } from "@/features/auth/components/auth-shell"
import { LoginForm } from "@/features/auth/components/login-form"

export const metadata: Metadata = {
  title: "Sign In | myBillBook",
  description: "Sign in to your myBillBook GST billing, inventory, and payroll workspace.",
}

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access your invoices, inventory, POS, and team payroll."
    >
      <React.Suspense fallback={<div className="h-56 animate-pulse rounded-lg bg-muted/50" />}>
        <LoginForm />
      </React.Suspense>
    </AuthShell>
  )
}
