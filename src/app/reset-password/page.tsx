import type { Metadata } from "next"
import { AuthShell } from "@/features/auth/components/auth-shell"
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form"

export const metadata: Metadata = {
  title: "Choose New Password | myBillBook",
  description: "Set a new password for your myBillBook account.",
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Pick a strong password to secure your business billing & ledger data."
    >
      <ResetPasswordForm />
    </AuthShell>
  )
}
