import type { Metadata } from "next"
import { AuthShell } from "@/features/auth/components/auth-shell"
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form"

export const metadata: Metadata = {
  title: "Forgot Password | myBillBook",
  description: "Request a secure password reset link for your myBillBook account.",
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your registered email and we'll send you a secure recovery link."
    >
      <ForgotPasswordForm />
    </AuthShell>
  )
}
