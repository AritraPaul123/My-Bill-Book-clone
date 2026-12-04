"use client"

import * as React from "react"
import { CategoryNode, SecureItem, UserRole } from "../types"
import { ItemsTable } from "./items-table"
import { ItemFormModal } from "./item-form-modal"
import { CategoryManagerModal } from "./category-manager-modal"
import { BulkAddItemsModal } from "./bulk-add-items-modal"
import { BulkEditItemsModal, type BulkEditPatch } from "./bulk-edit-items-modal"
import { ItemFormValues, CategoryFormValues, BulkItemRowValues } from "../schemas"
import {
  saveItemAction,
  saveCategoryAction,
  toggleItemStorefrontAction,
  bulkCreateItemsAction,
  bulkUpdateItemsAction,
  bulkSoftDeleteItemsAction,
} from "../actions"
import { formatINR } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  FolderTree,
  Plus,
  Filter,
  AlertTriangle,
  RotateCcw,
  Layers,
  Edit3,
  Trash2,
  Store,
  EyeOff,
  CheckCircle2,
  X,
} from "lucide-react"

interface ItemsDashboardProps {
  initialItems: SecureItem[]
  categories: CategoryNode[]
  orgId: string
  userRole: UserRole
  showDummyPrice: boolean
}

export function ItemsDashboard({
  initialItems,
  categories,
  orgId,
  userRole,
  showDummyPrice,
}: ItemsDashboardProps) {
  const [items, setItems] = React.useState<SecureItem[]>(initialItems)
  React.useEffect(() => {
    setItems(initialItems)
    setSelectedIds([])
  }, [initialItems])

  const [isCategoryModalOpen, setIsCategoryModalOpen] = React.useState(false)
  const [isItemModalOpen, setIsItemModalOpen] = React.useState(false)
  const [isBulkAddOpen, setIsBulkAddOpen] = React.useState(false)
  const [isBulkEditOpen, setIsBulkEditOpen] = React.useState(false)
  const [selectedItemToEdit, setSelectedItemToEdit] =
    React.useState<SecureItem | null>(null)
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [banner, setBanner] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)

  // Advanced Filtering States
  const [selectedCategory, setSelectedCategory] = React.useState<string>("all")
  const [selectedSubcategory, setSelectedSubcategory] = React.useState<string>("all")
  const [selectedItemCode, setSelectedItemCode] = React.useState<string>("")
  const [storefrontFilter, setStorefrontFilter] = React.useState<"all" | "online" | "hidden">("all")
  const [onlyLowStock, setOnlyLowStock] = React.useState<boolean>(false)

  const isAdmin = userRole === "super_admin" || userRole === "admin"
  const canEditInventory = isAdmin || userRole === "stock_manager"

  const notify = (type: "ok" | "err", text: string) => {
    setBanner({ type, text })
    setTimeout(() => setBanner(null), 4000)
  }

  const activeCategory = categories.find((c) => c.id === selectedCategory)
  const availableSubcategories = activeCategory?.children || []

  const filteredItems = React.useMemo(() => {
    return items.filter((item) => {
      if (selectedCategory !== "all" && item.categoryId !== selectedCategory) return false
      if (selectedSubcategory !== "all" && item.subcategoryId !== selectedSubcategory) return false
      if (
        selectedItemCode.trim() &&
        !item.itemCode.toLowerCase().includes(selectedItemCode.toLowerCase().trim())
      ) {
        return false
      }
      if (storefrontFilter === "online" && !item.isPublicStorefront) return false
      if (storefrontFilter === "hidden" && item.isPublicStorefront) return false
      if (onlyLowStock && item.currentStock > item.lowStockAlert) return false
      return true
    })
  }, [items, selectedCategory, selectedSubcategory, selectedItemCode, storefrontFilter, onlyLowStock])

  const stockStats = React.useMemo(() => {
    const totalItems = filteredItems.length
    const onlineCount = filteredItems.filter((i) => i.isPublicStorefront).length
    const lowStockCount = filteredItems.filter((i) => i.currentStock <= i.lowStockAlert).length
    const totalUnits = filteredItems.reduce((sum, i) => sum + Number(i.currentStock), 0)
    const salesValuation = filteredItems.reduce(
      (sum, i) => sum + Number(i.currentStock) * Number(i.salePrice),
      0
    )
    const purchaseValuation = isAdmin
      ? filteredItems.reduce(
          (sum, i) => sum + Number(i.currentStock) * Number(i.purchasePrice || 0),
          0
        )
      : null

    return {
      totalItems,
      onlineCount,
      lowStockCount,
      totalUnits,
      salesValuation,
      purchaseValuation,
    }
  }, [filteredItems, isAdmin])

  const handleResetFilters = () => {
    setSelectedCategory("all")
    setSelectedSubcategory("all")
    setSelectedItemCode("")
    setStorefrontFilter("all")
    setOnlyLowStock(false)
  }

  const handleToggleSelect = (itemId: string) => {
    setSelectedIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    )
  }

  const handleToggleSelectAll = (allIds: string[]) => {
    setSelectedIds((prev) => {
      const allPresent = allIds.length > 0 && allIds.every((id) => prev.includes(id))
      return allPresent ? [] : allIds
    })
  }

  const handleSaveItem = async (values: ItemFormValues) => {
    const res = await saveItemAction(orgId, values, userRole)
    if (!res.success) {
      notify("err", res.error ?? "Failed to save item.")
      return
    }
    setItems((prev) => {
      if (values.id) {
        return prev.map((item) =>
          item.id === values.id
            ? {
                ...item,
                ...values,
                purchasePrice: isAdmin ? values.purchasePrice : item.purchasePrice,
                packPurchasePrice: isAdmin ? values.packPurchasePrice ?? null : item.packPurchasePrice,
              }
            : item
        )
      }
      const newItem: SecureItem = {
        id: `temp-${Date.now()}`,
        orgId,
        categoryId: values.categoryId || null,
        subcategoryId: values.subcategoryId || null,
        subSubcategoryId: values.subSubcategoryId || null,
        itemCode: values.itemCode,
        name: values.name,
        hsnSac: values.hsnSac || null,
        unit: values.unit,
        purchaseUnit: values.purchaseUnit || null,
        unitsPerPack: values.purchaseUnit ? values.unitsPerPack : 1,
        salePrice: values.salePrice,
        purchasePrice: isAdmin ? values.purchasePrice : null,
        packPurchasePrice: isAdmin && values.purchaseUnit ? values.packPurchasePrice ?? null : null,
        dummyPurchasePrice: values.dummyPurchasePrice || null,
        taxRate: values.taxRate,
        currentStock: values.currentStock,
        lowStockAlert: values.lowStockAlert,
        description: values.description || null,
        imageUrl: values.imageUrl || null,
        isPublicStorefront: values.isPublicStorefront,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      return [newItem, ...prev]
    })
    notify(
      "ok",
      `${values.name} saved (${values.isPublicStorefront ? "Listed on Online Portal" : "Internal ERP Only"}).`
    )
  }

  const handleToggleStorefront = async (item: SecureItem, nextVal: boolean) => {
    const res = await toggleItemStorefrontAction(orgId, item.id, nextVal, userRole)
    if (!res.success) {
      notify("err", res.error ?? "Failed to update storefront visibility.")
      return
    }
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, isPublicStorefront: nextVal } : it))
    )
    notify(
      "ok",
      `"${item.name}" is now ${nextVal ? "visible on the Online E-Commerce Portal" : "hidden from the Online Portal"}.`
    )
  }

  const handleBulkAdd = async (rows: BulkItemRowValues[]) => {
    const res = await bulkCreateItemsAction(orgId, rows, userRole)
    if (!res.success) {
      return { success: false, error: res.error }
    }
    const now = new Date().toISOString()
    const created: SecureItem[] = rows.map((r, idx) => ({
      id: `bulk-${Date.now()}-${idx}`,
      orgId,
      categoryId: null,
      subcategoryId: null,
      subSubcategoryId: null,
      itemCode: r.itemCode.trim(),
      name: r.name.trim(),
      hsnSac: r.hsnSac?.trim() || null,
      unit: r.unit || "PCS",
      purchaseUnit: r.purchaseUnit || null,
      unitsPerPack: r.purchaseUnit ? r.unitsPerPack : 1,
      salePrice: r.salePrice,
      purchasePrice: isAdmin ? r.purchasePrice : null,
      packPurchasePrice: isAdmin && r.purchaseUnit ? r.packPurchasePrice ?? null : null,
      dummyPurchasePrice: null,
      taxRate: r.taxRate,
      currentStock: r.currentStock,
      lowStockAlert: r.lowStockAlert,
      description: null,
      imageUrl: null,
      isPublicStorefront: r.isPublicStorefront,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }))
    setItems((prev) => {
      const incomingCodes = new Set(created.map((c) => c.itemCode.toUpperCase()))
      const remaining = prev.filter((it) => !incomingCodes.has(it.itemCode.toUpperCase()))
      return [...created, ...remaining]
    })
    notify("ok", `Bulk imported ${res.count} product(s) into inventory.`)
    return { success: true }
  }

  const handleBulkEdit = async (patch: BulkEditPatch) => {
    const res = await bulkUpdateItemsAction(orgId, selectedIds, patch, userRole)
    if (!res.success) {
      notify("err", res.error ?? "Bulk edit failed.")
      return
    }
    const idSet = new Set(selectedIds)
    setItems((prev) =>
      prev.map((it) => {
        if (!idSet.has(it.id)) return it
        const nextSale =
          patch.salePriceAdjustPct !== undefined
            ? Math.max(0, Number((it.salePrice * (1 + patch.salePriceAdjustPct / 100)).toFixed(2)))
            : it.salePrice
        return {
          ...it,
          taxRate: patch.taxRate ?? it.taxRate,
          lowStockAlert: patch.lowStockAlert ?? it.lowStockAlert,
          isPublicStorefront: patch.isPublicStorefront ?? it.isPublicStorefront,
          purchaseUnit: patch.purchaseUnit !== undefined ? patch.purchaseUnit : it.purchaseUnit,
          unitsPerPack: patch.unitsPerPack ?? it.unitsPerPack,
          salePrice: nextSale,
        }
      })
    )
    setSelectedIds([])
    notify("ok", `Updated ${res.count} selected item(s).`)
  }

  const handleBulkDelete = async (idsToDelete: string[], label?: string) => {
    if (!isAdmin) {
      notify("err", "Only Admin or Super Admin can delete inventory items.")
      return
    }
    const confirmed = window.confirm(
      `Soft-delete ${label ?? `${idsToDelete.length} selected item(s)`}? They will be removed from active billing & storefront and can be restored from Settings → Recycle Bin.`
    )
    if (!confirmed) return

    const res = await bulkSoftDeleteItemsAction(
      orgId,
      idsToDelete,
      "Deleted from Items & Inventory",
      userRole
    )
    if (!res.success) {
      notify("err", res.error ?? "Delete failed.")
      return
    }
    const delSet = new Set(idsToDelete)
    setItems((prev) => prev.filter((it) => !delSet.has(it.id)))
    setSelectedIds((prev) => prev.filter((id) => !delSet.has(id)))
    notify("ok", `Moved ${res.count} item(s) to Recycle Bin.`)
  }

  const handleSaveCategory = async (values: CategoryFormValues) => {
    await saveCategoryAction(orgId, values)
  }

  return (
    <div className="space-y-6">
      {/* Top Header Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Items &amp; Inventory
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
              Pack-to-Unit + Bulk Ops
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Bulk product import/edit/delete, Online E-Commerce Portal toggle, and Wholesale Pack → Individual Piece stock conversion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsCategoryModalOpen(true)}
            className="gap-1.5 h-9 text-xs"
          >
            <FolderTree className="h-4 w-4 text-blue-500" />
            Categories
          </Button>

          {canEditInventory && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsBulkAddOpen(true)}
              className="gap-1.5 h-9 text-xs"
            >
              <Layers className="h-4 w-4 text-indigo-500" />
              Bulk Add Items
            </Button>
          )}

          {canEditInventory && (
            <Button
              size="sm"
              onClick={() => {
                setSelectedItemToEdit(null)
                setIsItemModalOpen(true)
              }}
              className="gap-1.5 h-9 text-xs"
            >
              <Plus className="h-4 w-4" />
              Add Product / Item
            </Button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-300"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {banner.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Valuation Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground uppercase">
            Total Inventory Items
          </span>
          <div className="text-2xl font-bold text-foreground">
            {stockStats.totalItems}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {stockStats.totalUnits} total base units · {stockStats.onlineCount} online
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground uppercase">
            Sales Valuation
          </span>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatINR(stockStats.salesValuation)}
          </div>
          <p className="text-[11px] text-muted-foreground">Retail worth</p>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground uppercase">
            Purchase Stock Value
          </span>
          <div className="text-2xl font-bold text-foreground">
            {isAdmin ? (
              formatINR(stockStats.purchaseValuation)
            ) : (
              <span className="font-mono text-lg text-muted-foreground tracking-widest">
                ••••••
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {isAdmin ? "Calculated on per-unit cost" : "Protected (Admins Only)"}
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card shadow-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground uppercase">
            Low Stock Alerts
          </span>
          <div className="text-2xl font-bold text-rose-600">
            {stockStats.lowStockCount}
          </div>
          <p className="text-[11px] text-muted-foreground">Requires re-ordering</p>
        </div>
      </div>

      {/* Advanced Filtering Bar */}
      <div className="p-4 rounded-xl border bg-card shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold text-foreground">
              Advanced Filters &amp; Online Portal Filter
            </span>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="h-7 text-xs text-muted-foreground gap-1 hover:text-foreground"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              1. Category
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value)
                setSelectedSubcategory("all")
              }}
              className="w-full h-8 text-xs rounded-md border border-input bg-background px-2"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              2. Subcategory
            </label>
            <select
              disabled={selectedCategory === "all"}
              value={selectedSubcategory}
              onChange={(e) => setSelectedSubcategory(e.target.value)}
              className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 disabled:opacity-50"
            >
              <option value="all">All Subcategories</option>
              {availableSubcategories.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              3. Item Code (SKU)
            </label>
            <Input
              placeholder="e.g. ITM-001..."
              value={selectedItemCode}
              onChange={(e) => setSelectedItemCode(e.target.value)}
              className="h-8 text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              4. E-Commerce Portal
            </label>
            <select
              value={storefrontFilter}
              onChange={(e) =>
                setStorefrontFilter(e.target.value as "all" | "online" | "hidden")
              }
              className="w-full h-8 text-xs rounded-md border border-input bg-background px-2"
            >
              <option value="all">All Items</option>
              <option value="online">Listed on Online Portal</option>
              <option value="hidden">Hidden / ERP Only</option>
            </select>
          </div>

          <div className="space-y-1 flex flex-col justify-end">
            <Button
              type="button"
              variant={onlyLowStock ? "destructive" : "outline"}
              size="sm"
              onClick={() => setOnlyLowStock(!onlyLowStock)}
              className="h-8 text-xs gap-1.5 w-full"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {onlyLowStock ? "Low Stock Only" : "Low Stock Filter"}
            </Button>
          </div>
        </div>
      </div>

      {/* Bulk Selection Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary text-primary-foreground px-2 text-xs">
              {selectedIds.length}
            </span>
            <span>item(s) selected for bulk action</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEditInventory && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setIsBulkEditOpen(true)}
                  className="h-8 text-xs gap-1.5"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Bulk Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkEdit({ isPublicStorefront: true })}
                  className="h-8 text-xs gap-1.5 text-emerald-700 border-emerald-300"
                >
                  <Store className="h-3.5 w-3.5" /> Show Online
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkEdit({ isPublicStorefront: false })}
                  className="h-8 text-xs gap-1.5"
                >
                  <EyeOff className="h-3.5 w-3.5" /> Hide Online
                </Button>
              </>
            )}
            {isAdmin && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => handleBulkDelete(selectedIds)}
                className="h-8 text-xs gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete ({selectedIds.length})
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSelectedIds([])}
              className="h-8 text-xs"
            >
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* Main Items Data Table */}
      <ItemsTable
        data={filteredItems}
        userRole={userRole}
        showDummyPrice={showDummyPrice}
        selectedIds={selectedIds}
        onToggleSelect={handleToggleSelect}
        onToggleSelectAll={handleToggleSelectAll}
        onToggleStorefront={handleToggleStorefront}
        onEditItem={(item) => {
          setSelectedItemToEdit(item)
          setIsItemModalOpen(true)
        }}
        onDeleteItem={(item) => handleBulkDelete([item.id], `"${item.name}"`)}
      />

      {/* Modals */}
      <CategoryManagerModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        categories={categories}
        onSaveCategory={handleSaveCategory}
      />

      <ItemFormModal
        isOpen={isItemModalOpen}
        onClose={() => setIsItemModalOpen(false)}
        categories={categories}
        initialData={selectedItemToEdit}
        isAdmin={isAdmin}
        onSave={handleSaveItem}
      />

      <BulkAddItemsModal
        isOpen={isBulkAddOpen}
        onClose={() => setIsBulkAddOpen(false)}
        isAdmin={isAdmin}
        onBulkAdd={handleBulkAdd}
      />

      <BulkEditItemsModal
        isOpen={isBulkEditOpen}
        selectedCount={selectedIds.length}
        onClose={() => setIsBulkEditOpen(false)}
        onApply={handleBulkEdit}
      />
    </div>
  )
}
