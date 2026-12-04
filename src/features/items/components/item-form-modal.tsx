"use client"

import * as React from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { CategoryNode, SecureItem } from "../types"
import { ItemFormSchema, ItemFormValues } from "../schemas"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Package, Sparkles, Store, IndianRupee } from "lucide-react"

interface ItemFormModalProps {
  isOpen: boolean
  onClose: () => void
  categories: CategoryNode[]
  initialData?: SecureItem | null
  isAdmin: boolean
  onSave: (values: ItemFormValues) => Promise<void>
}

export function ItemFormModal({
  isOpen,
  onClose,
  categories,
  initialData,
  isAdmin,
  onSave,
}: ItemFormModalProps) {
  const [selectedCatId, setSelectedCatId] = React.useState<string>(
    initialData?.categoryId || ""
  )
  const [selectedSubcatId, setSelectedSubcatId] = React.useState<string>(
    initialData?.subcategoryId || ""
  )

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ItemFormValues>({
    resolver: zodResolver(ItemFormSchema) as unknown as Resolver<ItemFormValues>,
    defaultValues: {
      id: initialData?.id,
      itemCode: initialData?.itemCode || "",
      name: initialData?.name || "",
      hsnSac: initialData?.hsnSac || "",
      unit: initialData?.unit || "PCS",
      purchaseUnit: initialData?.purchaseUnit || "",
      unitsPerPack: initialData?.unitsPerPack ?? 1,
      categoryId: initialData?.categoryId || null,
      subcategoryId: initialData?.subcategoryId || null,
      subSubcategoryId: initialData?.subSubcategoryId || null,
      salePrice: initialData?.salePrice || 0,
      purchasePrice: initialData?.purchasePrice || 0,
      packPurchasePrice: initialData?.packPurchasePrice ?? null,
      dummyPurchasePrice: initialData?.dummyPurchasePrice || 0,
      taxRate: initialData?.taxRate ?? 18,
      currentStock: initialData?.currentStock || 0,
      lowStockAlert: initialData?.lowStockAlert ?? 5,
      description: initialData?.description || "",
      imageUrl: initialData?.imageUrl || "",
      isPublicStorefront: initialData?.isPublicStorefront || false,
    },
  })

  // Synchronize category selectors
  React.useEffect(() => {
    if (initialData) {
      setSelectedCatId(initialData.categoryId || "")
      setSelectedSubcatId(initialData.subcategoryId || "")
      reset({
        id: initialData.id,
        itemCode: initialData.itemCode,
        name: initialData.name,
        hsnSac: initialData.hsnSac || "",
        unit: initialData.unit,
        purchaseUnit: initialData.purchaseUnit || "",
        unitsPerPack: initialData.unitsPerPack ?? 1,
        categoryId: initialData.categoryId,
        subcategoryId: initialData.subcategoryId,
        subSubcategoryId: initialData.subSubcategoryId,
        salePrice: initialData.salePrice,
        purchasePrice: initialData.purchasePrice || 0,
        packPurchasePrice: initialData.packPurchasePrice ?? null,
        dummyPurchasePrice: initialData.dummyPurchasePrice || 0,
        taxRate: initialData.taxRate,
        currentStock: initialData.currentStock,
        lowStockAlert: initialData.lowStockAlert,
        description: initialData.description || "",
        imageUrl: initialData.imageUrl || "",
        isPublicStorefront: initialData.isPublicStorefront,
      })
    } else {
      setSelectedCatId("")
      setSelectedSubcatId("")
      reset({
        itemCode: "",
        name: "",
        hsnSac: "",
        unit: "PCS",
        purchaseUnit: "",
        unitsPerPack: 1,
        categoryId: null,
        subcategoryId: null,
        subSubcategoryId: null,
        salePrice: 0,
        purchasePrice: 0,
        packPurchasePrice: null,
        dummyPurchasePrice: 0,
        taxRate: 18,
        currentStock: 0,
        lowStockAlert: 5,
        description: "",
        imageUrl: "",
        isPublicStorefront: false,
      })
    }
  }, [initialData, reset, isOpen])

  // Derive subcategories based on selected primary category
  const activeCategory = categories.find((c) => c.id === selectedCatId)
  const availableSubcategories = activeCategory?.children || []

  // Derive 3rd-level sub-subcategories
  const activeSubcategory = availableSubcategories.find(
    (sc) => sc.id === selectedSubcatId
  )
  const available3rdLevel = activeSubcategory?.children || []

  const isPublicStorefront = watch("isPublicStorefront")
  const baseUnit = watch("unit") || "PCS"
  const purchaseUnit = watch("purchaseUnit") || ""
  const unitsPerPack = Number(watch("unitsPerPack") || 1)
  const packPurchasePrice = watch("packPurchasePrice")

  const onSubmit = async (data: ItemFormValues) => {
    await onSave(data)
    onClose()
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-primary/10 text-primary">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>
                {initialData ? "Edit Product / Item" : "Create New Item"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Configure item code, nested 3-level categories, GST rates, and price masking.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          {/* General Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Item Name *
              </label>
              <Input
                placeholder="e.g. Dell XPS 15 16GB"
                {...register("name")}
                className="h-9 text-xs"
              />
              {errors.name && (
                <p className="text-[10px] text-destructive">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Item Code (SKU) *
              </label>
              <Input
                placeholder="e.g. ITM-DELL-XPS"
                {...register("itemCode")}
                className="h-9 text-xs font-mono uppercase"
              />
              {errors.itemCode && (
                <p className="text-[10px] text-destructive">
                  {errors.itemCode.message}
                </p>
              )}
            </div>
          </div>

          {/* 3-Level Category Selectors */}
          <div className="border rounded-xl p-3 bg-muted/20 space-y-3">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-semibold text-foreground">
                3-Level Nested Categorization
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Level 1: Category */}
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-medium">
                  1. Category
                </label>
                <select
                  value={selectedCatId}
                  onChange={(e) => {
                    const catId = e.target.value
                    setSelectedCatId(catId)
                    setValue("categoryId", catId || null)
                    setSelectedSubcatId("")
                    setValue("subcategoryId", null)
                    setValue("subSubcategoryId", null)
                  }}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 focus:ring-1 focus:ring-ring"
                >
                  <option value="">Select Category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Level 2: Subcategory */}
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-medium">
                  2. Subcategory
                </label>
                <select
                  disabled={!selectedCatId || availableSubcategories.length === 0}
                  value={selectedSubcatId}
                  onChange={(e) => {
                    const subId = e.target.value
                    setSelectedSubcatId(subId)
                    setValue("subcategoryId", subId || null)
                    setValue("subSubcategoryId", null)
                  }}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 focus:ring-1 focus:ring-ring disabled:opacity-50"
                >
                  <option value="">Select Subcategory</option>
                  {availableSubcategories.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Level 3: 3rd-Level Code / Sub-subcategory */}
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-medium">
                  3. 3rd-Level Code
                </label>
                <select
                  disabled={!selectedSubcatId || available3rdLevel.length === 0}
                  onChange={(e) =>
                    setValue("subSubcategoryId", e.target.value || null)
                  }
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 focus:ring-1 focus:ring-ring disabled:opacity-50"
                >
                  <option value="">Select 3rd-Level</option>
                  {available3rdLevel.map((ssc) => (
                    <option key={ssc.id} value={ssc.id}>
                      {ssc.name} {ssc.code ? `(${ssc.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Pricing & GST Section */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                <IndianRupee className="h-3 w-3" /> Sale Price (₹) *
              </label>
              <Input
                type="number"
                step="0.01"
                {...register("salePrice", { valueAsNumber: true })}
                className="h-9 text-xs"
              />
            </div>

            {/* Real Purchase Price - Admin Only */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                <IndianRupee className="h-3 w-3" /> Real Purchase Price (₹)
              </label>
              <Input
                type="number"
                step="0.01"
                disabled={!isAdmin}
                placeholder={isAdmin ? "0.00" : "•••••• (Restricted)"}
                {...register("purchasePrice", { valueAsNumber: true })}
                className="h-9 text-xs disabled:bg-muted"
              />
              {!isAdmin && (
                <span className="text-[10px] text-muted-foreground block">
                  Hidden for salesman role
                </span>
              )}
            </div>

            {/* Dummy Purchase Price for Bargaining */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                <IndianRupee className="h-3 w-3 text-amber-500" /> Dummy Base Cost (₹)
              </label>
              <Input
                type="number"
                step="0.01"
                placeholder="Optional salesman guideline"
                {...register("dummyPurchasePrice", { valueAsNumber: true })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          {/* Stock, Tax & HSN */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Base Selling Unit
              </label>
              <select
                {...register("unit")}
                className="w-full h-9 text-xs rounded-md border border-input bg-background px-2"
              >
                <option value="PCS">PCS (Piece)</option>
                <option value="BOTTLE">BOTTLE</option>
                <option value="STRIP">STRIP</option>
                <option value="BOX">BOX</option>
                <option value="KG">KG</option>
                <option value="MTR">MTR</option>
                <option value="LTR">LTR</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                GST Rate (%)
              </label>
              <select
                {...register("taxRate", { valueAsNumber: true })}
                className="w-full h-9 text-xs rounded-md border border-input bg-background px-2"
              >
                <option value={0}>0% (Exempt)</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Opening Stock ({baseUnit})
              </label>
              <Input
                type="number"
                {...register("currentStock", { valueAsNumber: true })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Low Stock Alert
              </label>
              <Input
                type="number"
                {...register("lowStockAlert", { valueAsNumber: true })}
                className="h-9 text-xs"
              />
            </div>
          </div>

          {/* Bulk / Pack Purchase -> Individual Unit Sale Configuration */}
          <div className="border rounded-xl p-3.5 bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200/70 dark:border-indigo-900/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-semibold text-foreground">
                  Bulk / Pack Purchase → Individual Unit Sale
                </span>
              </div>
              {purchaseUnit && unitsPerPack > 1 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200">
                  1 {purchaseUnit} = {unitsPerPack} {baseUnit}
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Buy wholesale packs (e.g. Box of 12, Case of 24) and sell individual {baseUnit}s seamlessly. Inventory automatically converts packs into {baseUnit}s on Purchase Bills.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Purchase Pack Unit
                </label>
                <select
                  {...register("purchaseUnit")}
                  onChange={(e) => {
                    const val = e.target.value
                    setValue("purchaseUnit", val || null)
                    if (!val) {
                      setValue("unitsPerPack", 1)
                      setValue("packPurchasePrice", null)
                    } else if (unitsPerPack <= 1) {
                      setValue("unitsPerPack", 12)
                    }
                  }}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2"
                >
                  <option value="">None (Buy &amp; Sell in {baseUnit})</option>
                  <option value="BOX">BOX</option>
                  <option value="CARTON">CARTON</option>
                  <option value="PACK">PACK</option>
                  <option value="CASE">CASE</option>
                  <option value="DOZEN">DOZEN (12)</option>
                  <option value="BAG">BAG</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  {baseUnit} per {purchaseUnit || "Pack"}
                </label>
                <Input
                  type="number"
                  min={1}
                  step="1"
                  disabled={!purchaseUnit}
                  {...register("unitsPerPack", { valueAsNumber: true })}
                  onChange={(e) => {
                    const n = Math.max(1, Number(e.target.value) || 1)
                    setValue("unitsPerPack", n)
                    if (isAdmin && packPurchasePrice && Number(packPurchasePrice) > 0) {
                      setValue("purchasePrice", Number((Number(packPurchasePrice) / n).toFixed(2)))
                    }
                  }}
                  className="h-8 text-xs disabled:opacity-50"
                />
              </div>

              {isAdmin && (
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Pack Purchase Cost (₹/{purchaseUnit || "Pack"})
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!purchaseUnit}
                    placeholder="Auto-calculates per-unit cost"
                    {...register("packPurchasePrice", {
                      setValueAs: (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
                    })}
                    onChange={(e) => {
                      const raw = e.target.value
                      const pCost = raw === "" ? null : Number(raw)
                      setValue("packPurchasePrice", pCost)
                      if (pCost !== null && pCost >= 0 && unitsPerPack > 0) {
                        setValue("purchasePrice", Number((pCost / unitsPerPack).toFixed(2)))
                      }
                    }}
                    className="h-8 text-xs disabled:opacity-50"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Public E-Commerce Portal Toggle */}
          <div
            className={`flex items-center justify-between p-3.5 border rounded-xl transition-colors ${
              isPublicStorefront
                ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800"
                : "bg-card"
            }`}
          >
            <div className="space-y-0.5 pr-3">
              <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
                <Store
                  className={`h-4 w-4 ${
                    isPublicStorefront ? "text-emerald-600" : "text-muted-foreground"
                  }`}
                />
                <span>Show in Online E-Commerce Portal</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                    isPublicStorefront
                      ? "bg-emerald-600 text-white"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {isPublicStorefront ? "Listed Online" : "Hidden / ERP Only"}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {isPublicStorefront
                  ? "Customers can browse and order this item on your public online storefront."
                  : "Item stays internal to your ERP billing & POS and will not appear on the online portal."}
              </p>
            </div>
            <Switch
              checked={isPublicStorefront}
              onCheckedChange={(checked) =>
                setValue("isPublicStorefront", checked)
              }
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Description (Optional)
            </label>
            <Textarea
              placeholder="Detailed product specifications..."
              rows={2}
              {...register("description")}
              className="resize-none text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Save Product"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
