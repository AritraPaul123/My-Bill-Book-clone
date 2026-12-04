"use client"

import * as React from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Edit3, Store, Package } from "lucide-react"

export interface BulkEditPatch {
  taxRate?: number
  lowStockAlert?: number
  isPublicStorefront?: boolean
  salePriceAdjustPct?: number
  purchaseUnit?: string | null
  unitsPerPack?: number
}

interface BulkEditItemsModalProps {
  isOpen: boolean
  selectedCount: number
  onClose: () => void
  onApply: (patch: BulkEditPatch) => Promise<void>
}

export function BulkEditItemsModal({
  isOpen,
  selectedCount,
  onClose,
  onApply,
}: BulkEditItemsModalProps) {
  const [storefrontChoice, setStorefrontChoice] = React.useState<"unchanged" | "show" | "hide">(
    "unchanged"
  )
  const [taxRateChoice, setTaxRateChoice] = React.useState<string>("unchanged")
  const [lowStockAlert, setLowStockAlert] = React.useState<string>("")
  const [saleAdjustPct, setSaleAdjustPct] = React.useState<string>("")
  const [packUnitChoice, setPackUnitChoice] = React.useState<string>("unchanged")
  const [unitsPerPack, setUnitsPerPack] = React.useState<string>("")
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const patch: BulkEditPatch = {}

    if (storefrontChoice === "show") patch.isPublicStorefront = true
    if (storefrontChoice === "hide") patch.isPublicStorefront = false
    if (taxRateChoice !== "unchanged") patch.taxRate = Number(taxRateChoice)
    if (lowStockAlert.trim() !== "") patch.lowStockAlert = Math.max(0, Number(lowStockAlert))
    if (saleAdjustPct.trim() !== "") patch.salePriceAdjustPct = Number(saleAdjustPct)
    if (packUnitChoice !== "unchanged") {
      patch.purchaseUnit = packUnitChoice === "none" ? null : packUnitChoice
      if (packUnitChoice === "none") {
        patch.unitsPerPack = 1
      }
    }
    if (unitsPerPack.trim() !== "" && Number(unitsPerPack) > 0) {
      patch.unitsPerPack = Number(unitsPerPack)
    }

    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    await onApply(patch)
    setSaving(false)
    onClose()
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-primary/10 text-primary">
              <Edit3 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>Bulk Edit {selectedCount} Selected Item(s)</DialogTitle>
              <DialogDescription className="text-xs">
                Only fields you change below will be updated across all selected items.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Online E-Commerce Visibility */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5 text-emerald-600" />
              Online E-Commerce Portal Visibility
            </label>
            <select
              value={storefrontChoice}
              onChange={(e) =>
                setStorefrontChoice(e.target.value as "unchanged" | "show" | "hide")
              }
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="unchanged">— Keep Existing Visibility —</option>
              <option value="show">Show All Selected on Online Storefront</option>
              <option value="hide">Hide All Selected from Online Storefront</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">GST Rate (%)</label>
              <select
                value={taxRateChoice}
                onChange={(e) => setTaxRateChoice(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="unchanged">— Keep Unchanged —</option>
                <option value="0">0% (Exempt)</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
                <option value="28">28%</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Sale Price Adjust (%)</label>
              <Input
                type="number"
                step="0.5"
                min={-90}
                max={500}
                placeholder="e.g. +10 or -5"
                value={saleAdjustPct}
                onChange={(e) => setSaleAdjustPct(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold flex items-center gap-1">
                <Package className="h-3 w-3 text-indigo-600" /> Buy Pack Unit
              </label>
              <select
                value={packUnitChoice}
                onChange={(e) => setPackUnitChoice(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="unchanged">— Unchanged —</option>
                <option value="none">None (Single Unit)</option>
                <option value="BOX">BOX</option>
                <option value="CARTON">CARTON</option>
                <option value="PACK">PACK</option>
                <option value="CASE">CASE</option>
                <option value="DOZEN">DOZEN</option>
                <option value="BAG">BAG</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Units / Pack</label>
              <Input
                type="number"
                min={1}
                placeholder="e.g. 12"
                value={unitsPerPack}
                onChange={(e) => setUnitsPerPack(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Low Stock Alert</label>
              <Input
                type="number"
                min={0}
                placeholder="Keep existing"
                value={lowStockAlert}
                onChange={(e) => setLowStockAlert(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Updating…" : `Apply to ${selectedCount} Item(s)`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
