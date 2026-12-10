"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useLayoutStore } from "./layout-store"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import {
  LayoutDashboard,
  Users,
  Package,
  ShoppingCart,
  Receipt,
  FileSpreadsheet,
  PlusCircle,
  Calculator,
  UserCheck,
  FileCheck2,
  ExternalLink,
} from "lucide-react"

export function CommandPalette() {
  const router = useRouter()
  const { isCommandPaletteOpen, setCommandPaletteOpen, activeBusiness } = useLayoutStore()

  const navigateTo = (path: string) => {
    setCommandPaletteOpen(false)
    router.push(path)
  }

  if (!isCommandPaletteOpen) return null

  return (
    <CommandDialog
      open={isCommandPaletteOpen}
      onOpenChange={setCommandPaletteOpen}
    >
      <CommandInput placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        <CommandGroup heading="Quick Actions">
          <CommandItem
            onSelect={() => navigateTo("/sales?action=new-invoice")}
            className="cursor-pointer"
          >
            <PlusCircle className="mr-2 h-4 w-4 text-emerald-500" />
            <span>Create Sales Invoice</span>
          </CommandItem>
          <CommandItem
            onSelect={() => navigateTo("/purchases?action=new-bill")}
            className="cursor-pointer"
          >
            <PlusCircle className="mr-2 h-4 w-4 text-amber-500" />
            <span>Create Purchase Bill</span>
          </CommandItem>
          <CommandItem
            onSelect={() => navigateTo("/items?action=new-item")}
            className="cursor-pointer"
          >
            <PlusCircle className="mr-2 h-4 w-4 text-blue-500" />
            <span>Add New Item / Product</span>
          </CommandItem>
          <CommandItem
            onSelect={() => navigateTo("/parties?action=new-party")}
            className="cursor-pointer"
          >
            <PlusCircle className="mr-2 h-4 w-4 text-purple-500" />
            <span>Add Customer / Supplier</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          <CommandItem onSelect={() => navigateTo("/")} className="cursor-pointer">
            <LayoutDashboard className="mr-2 h-4 w-4" />
            <span>Dashboard</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/parties")} className="cursor-pointer">
            <Users className="mr-2 h-4 w-4" />
            <span>Parties (Customers &amp; Suppliers)</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/items")} className="cursor-pointer">
            <Package className="mr-2 h-4 w-4" />
            <span>Items &amp; Inventory</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/sales")} className="cursor-pointer">
            <Receipt className="mr-2 h-4 w-4" />
            <span>Sales &amp; Quotations</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/purchases")} className="cursor-pointer">
            <ShoppingCart className="mr-2 h-4 w-4" />
            <span>Purchases</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/pos")} className="cursor-pointer">
            <Calculator className="mr-2 h-4 w-4" />
            <span>POS Retail Billing</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/reports")} className="cursor-pointer">
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            <span>Reports &amp; GSTR</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/staff")} className="cursor-pointer">
            <UserCheck className="mr-2 h-4 w-4" />
            <span>Staff Attendance &amp; Payroll</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/e-invoicing")} className="cursor-pointer">
            <FileCheck2 className="mr-2 h-4 w-4" />
            <span>E-Invoicing &amp; E-Way Bill</span>
          </CommandItem>
        </CommandGroup>

        {activeBusiness.storefrontSlug && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Storefront">
              <CommandItem
                onSelect={() => {
                  setCommandPaletteOpen(false)
                  window.open(`/store/${activeBusiness.storefrontSlug}`, "_blank")
                }}
                className="cursor-pointer"
              >
                <ExternalLink className="mr-2 h-4 w-4 text-emerald-500" />
                <span>Open Online Storefront (/store/{activeBusiness.storefrontSlug})</span>
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
