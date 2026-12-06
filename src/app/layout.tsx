import type { Metadata, Viewport } from "next"
import "./globals.css"
import { Providers } from "@/components/providers"
import { AppShell } from "@/components/layout"
import * as React from "react"

export const viewport: Viewport = {
  themeColor: "#2563eb",
  width: "device-width",
  initialScale: 1,
}

export const metadata: Metadata = {
  title: "RJ Tech — Multi-Tenant SaaS Billing, Inventory & Business Platform",
  description:
    "Hierarchical SaaS Billing, Inventory, Multi-Branch Retailer & Territory Management Platform",
  applicationName: "RJ Tech",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "RJ Tech",
  },
  icons: {
    icon: "/icons/icon-192.svg",
    apple: "/icons/icon-192.svg",
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased min-h-screen bg-background text-foreground">
        <Providers>
          <React.Suspense fallback={<div className="min-h-screen bg-background" />}>
            <AppShell>{children}</AppShell>
          </React.Suspense>
        </Providers>
      </body>
    </html>
  )
}
