"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useLayoutStore } from "./layout-store"
import { usePlatformStore } from "@/features/platform/hooks/use-platform-store"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Building2,
  Check,
  ChevronDown,
  PlusCircle,
  LogOut,
  LogIn,
  Loader2,
  UserCheck,
} from "lucide-react"
import { createBusinessAction, signOutAction } from "@/features/auth/actions"

export function BusinessProfileSwitcher() {
  const router = useRouter()
  const {
    authUser,
    businesses,
    activeBusiness,
    setActiveBusiness,
    addBusiness,
    activeRole,
    activeSuperAdminId,
    setAuthSession,
  } = useLayoutStore()

  const { superAdmins, retailers } = usePlatformStore()

  const visibleBusinesses = React.useMemo(() => {
    if (activeRole !== "super_admin") return businesses
    const sa = superAdmins.find((s) => s.id === activeSuperAdminId) ?? superAdmins[0]
    if (!sa) return businesses
    const areaSet = new Set(sa.assignedAreaIds)
    const allowedIds = new Set(
      retailers
        .filter((r) => r.onboardedBySuperAdminId === sa.id || areaSet.has(r.areaId))
        .map((r) => r.id)
    )
    const filtered = businesses.filter((b) => allowedIds.has(b.id))
    return filtered.length > 0 ? filtered : businesses
  }, [activeRole, activeSuperAdminId, businesses, retailers, superAdmins])

  const [createOpen, setCreateOpen] = React.useState(false)
  const [bizName, setBizName] = React.useState("")
  const [bizGstin, setBizGstin] = React.useState("")
  const [bizPhone, setBizPhone] = React.useState("")
  const [bizError, setBizError] = React.useState<string | null>(null)
  const [creating, setCreating] = React.useState(false)
  const [signingOut, setSigningOut] = React.useState(false)

  const handleSignOut = async () => {
    setSigningOut(true)
    await signOutAction()
    setAuthSession(null, [])
    setSigningOut(false)
    router.push("/login?message=You+have+been+signed+out+safely.")
    router.refresh()
  }

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault()
    setBizError(null)
    setCreating(true)
    const res = await createBusinessAction({
      name: bizName,
      gstin: bizGstin || undefined,
      phone: bizPhone || undefined,
    })
    setCreating(false)

    if (!res.success || !res.data) {
      setBizError(res.error ?? "Failed to create business profile.")
      return
    }

    addBusiness(res.data)
    setBizName("")
    setBizGstin("")
    setBizPhone("")
    setCreateOpen(false)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex items-center gap-2 h-9 px-2.5 rounded-md border border-border/80 bg-background hover:bg-muted/80 text-xs font-medium max-w-[210px] transition-colors focus:outline-none focus:ring-1 focus:ring-ring">
          <div className="h-6 w-6 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0 font-bold text-xs">
            {activeBusiness.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="flex flex-col text-left truncate leading-tight">
            <span className="text-xs font-semibold truncate text-foreground">
              {activeBusiness.name}
            </span>
            <span className="text-[10px] text-muted-foreground capitalize truncate">
              {activeRole.replace(/_/g, " ")}
            </span>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground ml-auto shrink-0" />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-68 p-2">
          {/* Active Auth User Status */}
          {authUser ? (
            <div className="px-2 py-1.5 mb-1 rounded-md bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center gap-2">
              <div className="h-7 w-7 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                {authUser.avatarInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate flex items-center gap-1">
                  {authUser.fullName}
                  <UserCheck className="h-3 w-3 text-emerald-600 shrink-0" />
                </div>
                <div className="text-[10px] text-muted-foreground truncate">
                  {authUser.email}
                </div>
              </div>
            </div>
          ) : (
            <div className="px-2 py-1.5 mb-1 rounded-md bg-muted/50 flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">Not signed in</span>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="text-[11px] font-semibold text-primary hover:underline"
              >
                Sign In →
              </button>
            </div>
          )}

          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
              {activeRole === "super_admin" ? "My Territory Retailers" : "Switch Retailer"}
            </DropdownMenuLabel>
            {visibleBusinesses.map((biz) => (
              <DropdownMenuItem
                key={biz.id}
                onClick={() => setActiveBusiness(biz)}
                className="flex items-center justify-between cursor-pointer py-2"
              >
                <div className="flex items-center gap-2 truncate">
                  <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex flex-col truncate">
                    <span className="text-xs font-medium truncate">{biz.name}</span>
                    {biz.gstin && (
                      <span className="text-[10px] text-muted-foreground font-mono">
                        GST: {biz.gstin}
                      </span>
                    )}
                  </div>
                </div>
                {biz.id === activeBusiness.id && (
                  <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                )}
              </DropdownMenuItem>
            ))}

            <DropdownMenuItem
              onClick={() => setCreateOpen(true)}
              className="text-xs text-primary cursor-pointer gap-2 py-2"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Create New Business</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>

          <DropdownMenuSeparator className="my-1" />

          {authUser ? (
            <DropdownMenuItem
              onClick={handleSignOut}
              disabled={signingOut}
              className="text-xs text-destructive cursor-pointer gap-2 py-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{signingOut ? "Signing out…" : "Sign Out"}</span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => router.push("/login")}
              className="text-xs text-primary cursor-pointer gap-2 py-1.5"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In / Create Account</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Portal-rendered Create Business Modal (escapes TopHeader backdrop-blur clipping) */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-primary" />
              Create New Business
            </DialogTitle>
            <DialogDescription className="text-xs">
              Register your business workspace to start billing, inventory, and staff management.
            </DialogDescription>
          </DialogHeader>

          {!authUser ? (
            <div className="space-y-3 pt-1">
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                Please sign in or create an account first to register a new business profile.
              </div>
              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setCreateOpen(false)
                    router.push("/signup")
                  }}
                >
                  Create Account / Sign In
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleCreateBusiness} className="space-y-3 pt-1">
              {bizError && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                  {bizError}
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs font-medium">Business Legal Name *</label>
                <Input
                  required
                  placeholder="e.g. Bharat Electronics Pvt Ltd"
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">GSTIN (Optional)</label>
                  <Input
                    placeholder="27AABCU9603R1ZX"
                    className="uppercase font-mono text-xs"
                    value={bizGstin}
                    onChange={(e) => setBizGstin(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Phone (Optional)</label>
                  <Input
                    placeholder="+91 98200 12345"
                    value={bizPhone}
                    onChange={(e) => setBizPhone(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={creating} className="gap-1.5">
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {creating ? "Creating…" : "Create Business"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
