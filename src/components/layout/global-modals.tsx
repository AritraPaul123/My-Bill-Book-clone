"use client"

import * as React from "react"
import { useLayoutStore } from "./layout-store"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Bell,
  MessageSquare,
  Gift,
  Send,
  CheckCircle2,
  Copy,
  Sparkles,
} from "lucide-react"
import { SupportChatSheet } from "@/features/support/components/support-chat-sheet"
import { PwaManagerModal } from "./pwa-manager"

export function GlobalModals() {
  const {
    activeBusiness,
    activeRole,
    isAnnouncementsOpen,
    setAnnouncementsOpen,
    isFeedbackModalOpen,
    setFeedbackModalOpen,
    isReferFriendModalOpen,
    setReferFriendModalOpen,
  } = useLayoutStore()

  const [feedbackText, setFeedbackText] = React.useState("")
  const [feedbackSent, setFeedbackSent] = React.useState(false)
  const [copiedReferral, setCopiedReferral] = React.useState(false)

  const referralLink = "https://mybillbook.app/referral?code=BILL-VIP-99"

  const handleCopyReferral = () => {
    navigator.clipboard.writeText(referralLink)
    setCopiedReferral(true)
    setTimeout(() => setCopiedReferral(false), 2000)
  }

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!feedbackText.trim()) return
    try {
      await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "feedback",
          orgId: activeBusiness.id,
          userName: `${activeBusiness.name} (${activeRole})`,
          message: feedbackText,
        }),
      })
    } catch {
      // non-blocking
    }
    setFeedbackSent(true)
    setTimeout(() => {
      setFeedbackSent(false)
      setFeedbackText("")
      setFeedbackModalOpen(false)
    }, 1500)
  }

  return (
    <>
      {/* 1. Announcements Drawer / Sheet */}
      <Sheet open={isAnnouncementsOpen} onOpenChange={setAnnouncementsOpen}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-amber-500/10 text-amber-600 rounded-md">
                <Bell className="h-5 w-5" />
              </div>
              <SheetTitle>Platform Announcements</SheetTitle>
            </div>
            <SheetDescription>
              Latest updates, compliance changes, and releases.
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4 py-6">
            <div className="p-4 border rounded-xl bg-card hover:border-primary/50 transition-colors space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-primary">New Feature</span>
                <span className="text-muted-foreground">Today</span>
              </div>
              <h4 className="font-semibold text-sm">Geo-Location Attendance Active</h4>
              <p className="text-xs text-muted-foreground">
                Staff can now punch-in only within the designated 100-meter office geofence. Check the Staff module to review logs.
              </p>
            </div>

            <div className="p-4 border rounded-xl bg-card hover:border-primary/50 transition-colors space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-600">Compliance</span>
                <span className="text-muted-foreground">Yesterday</span>
              </div>
              <h4 className="font-semibold text-sm">E-Invoicing GST Formats Updated</h4>
              <p className="text-xs text-muted-foreground">
                All B2B invoices now support automated IRN &amp; QR code generation compliant with GST v1.04 guidelines.
              </p>
            </div>

            <div className="p-4 border rounded-xl bg-card hover:border-primary/50 transition-colors space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-blue-600">Custom Enhancement</span>
                <span className="text-muted-foreground">3 days ago</span>
              </div>
              <h4 className="font-semibold text-sm">Role-Based Purchase Price Masking</h4>
              <p className="text-xs text-muted-foreground">
                Purchase price is now strictly masked for salesmen. Enable dummy bargaining pricing from organization settings.
              </p>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* 2. Share a Suggestion / Feedback Modal */}
      <Dialog open={isFeedbackModalOpen} onOpenChange={setFeedbackModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-primary/10 text-primary rounded-md">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle>Share a Suggestion</DialogTitle>
                <DialogDescription className="text-xs">
                  Help us shape the future of myBillBook. Your feedback goes directly to our engineers.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {feedbackSent ? (
            <div className="flex flex-col items-center justify-center py-8 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 animate-in zoom-in" />
              <h3 className="font-semibold text-base">Thank You!</h3>
              <p className="text-xs text-muted-foreground">
                Your suggestion has been logged and queued for product review.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSendFeedback} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  What would you like to see improved?
                </label>
                <Textarea
                  placeholder="e.g. Add thermal printer bluetooth pairing directly from POS screen..."
                  rows={4}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  className="resize-none"
                  required
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFeedbackModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="gap-1.5">
                  <Send className="h-4 w-4" />
                  Submit Feedback
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* 3. Refer a Friend Modal */}
      <Dialog open={isReferFriendModalOpen} onOpenChange={setReferFriendModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-purple-500/10 text-purple-600 rounded-md">
                <Gift className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle>Refer a Business &amp; Earn</DialogTitle>
                <DialogDescription className="text-xs">
                  Give ₹500 off to fellow business owners, earn ₹500 billing credit upon their subscription.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="p-4 rounded-xl border bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-950/20 dark:to-indigo-950/20 text-center space-y-1">
              <Sparkles className="h-6 w-6 text-purple-600 mx-auto" />
              <h4 className="font-semibold text-sm">Unlimited Referral Bonus</h4>
              <p className="text-xs text-muted-foreground">
                No limit on referrals. Earn credits for every registered GST business.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Your Exclusive Referral Link:
              </label>
              <div className="flex items-center gap-2">
                <Input readOnly value={referralLink} className="font-mono text-xs" />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopyReferral}
                  className="shrink-0 gap-1"
                >
                  {copiedReferral ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 4. Real-Time Persisted Support Chat & Tickets Drawer */}
      <SupportChatSheet />

      {/* 5. PWA Service Worker Manager & Install Diagnostics Modal */}
      <PwaManagerModal />
    </>
  )
}
