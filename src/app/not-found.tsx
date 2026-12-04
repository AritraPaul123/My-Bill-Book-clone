import Link from "next/link"
import { FileQuestion, Home, Receipt, LogIn } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <div className="min-h-[65vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border bg-card p-8 text-center shadow-sm space-y-4">
        <div className="mx-auto h-14 w-14 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <FileQuestion className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
            Error 404
          </p>
          <h1 className="text-xl font-bold text-foreground">Page not found</h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            The invoice, storefront, or workspace route you requested doesn&apos;t exist or may have moved.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Link href="/">
            <Button size="sm" className="gap-1.5">
              <Home className="h-3.5 w-3.5" />
              Dashboard
            </Button>
          </Link>
          <Link href="/sales">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Receipt className="h-3.5 w-3.5" />
              Sales Invoices
            </Button>
          </Link>
          <Link href="/login">
            <Button variant="ghost" size="sm" className="gap-1.5">
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
