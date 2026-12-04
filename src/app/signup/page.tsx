import * as React from "react"
import type { Metadata } from "next"
import { AuthShell } from "@/features/auth/components/auth-shell"
import { SignUpForm } from "@/features/auth/components/signup-form"

export const metadata: Metadata = {
  title: "Create Account | myBillBook",
  description: "Create your Indian GST billing, inventory, and multi-user business account.",
}

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your business account"
      subtitle="Set up your GST workspace in seconds — unlimited staff seats included."
    >
      <React.Suspense fallback={<div className="h-72 animate-pulse rounded-lg bg-muted/50" />}>
        <SignUpForm />
      </React.Suspense>
    </AuthShell>
  )
}
