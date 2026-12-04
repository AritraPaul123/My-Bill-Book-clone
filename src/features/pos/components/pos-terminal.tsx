"use client"

import * as React from "react"
import {
  ScanBarcode,
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  PlayCircle,
  CreditCard,
  Banknote,
  Smartphone,
  Gift,
  Printer,
  CheckCircle2,
  Keyboard,
  X,
  User,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatINR } from "@/lib/utils"
import { useLayoutStore } from "@/components/layout/layout-store"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import { InvoiceThermalPrint } from "@/features/transactions/components/print/invoice-thermal-print"
import type { Invoice } from "@/features/transactions/types"
import type {
  POSCatalogItem,
  POSCartItem,
  POSCustomer,
  PaymentSplit,
  HeldBill,
} from "../types"
import { usePOSShortcuts } from "../hooks/use-pos-shortcuts"
import { completePOSCheckoutAction } from "../actions"
import { generateIdempotencyKey } from "@/lib/concurrency"

const DEMO_CATALOG: POSCatalogItem[] = [
  { id: "item-1", itemCode: "ACC-GLS-01", barcode: "8901001001", name: "9D Tempered Glass Pro", category: "Accessories", hsnSac: "7007", unit: "Pcs", salePrice: 249, taxRate: 18, currentStock: 84 },
  { id: "item-2", itemCode: "ACC-COV-02", barcode: "8901001002", name: "MagSafe Matte Silicone Cover", category: "Accessories", hsnSac: "3926", unit: "Pcs", salePrice: 599, taxRate: 18, currentStock: 42 },
  { id: "item-3", itemCode: "CHG-GAN-65", barcode: "8901002001", name: "65W GaN Fast Charger Dual USB-C", category: "Chargers", hsnSac: "8504", unit: "Pcs", salePrice: 1899, taxRate: 18, currentStock: 19 },
  { id: "item-4", itemCode: "CHG-CBL-01", barcode: "8901002002", name: "Braided 100W Type-C Cable (2m)", category: "Chargers", hsnSac: "8544", unit: "Pcs", salePrice: 399, taxRate: 18, currentStock: 65 },
  { id: "item-5", itemCode: "AUD-TWS-01", barcode: "8901003001", name: "ANC Wireless Earbuds Pro", category: "Audio", hsnSac: "8518", unit: "Pcs", salePrice: 2499, taxRate: 18, currentStock: 14 },
  { id: "item-6", itemCode: "AUD-NCK-02", barcode: "8901003002", name: "Magnetic Bluetooth Neckband", category: "Audio", hsnSac: "8518", unit: "Pcs", salePrice: 1199, taxRate: 18, currentStock: 28 },
  { id: "item-7", itemCode: "PWR-20K-01", barcode: "8901004001", name: "20000mAh 22.5W Power Bank", category: "Power", hsnSac: "8507", unit: "Pcs", salePrice: 1699, taxRate: 18, currentStock: 22 },
  { id: "item-8", itemCode: "SMT-WTC-01", barcode: "8901005001", name: "AMOLED Calling Smartwatch", category: "Smart Devices", hsnSac: "8517", unit: "Pcs", salePrice: 3299, taxRate: 18, currentStock: 9 },
]

const DEMO_CUSTOMERS: POSCustomer[] = [
  { id: "walk-in", name: "Walk-in Customer", phone: "", customerTier: "One-time", customDiscountPct: 0, loyaltyPoints: 0 },
  { id: "party-001", name: "Rajan Electronics", phone: "9820112233", customerTier: "VIP", customDiscountPct: 5, loyaltyPoints: 480, gstin: "27AABCR1234B1Z5" },
  { id: "party-002", name: "Priya Fashion House", phone: "9819223344", customerTier: "Regular", customDiscountPct: 2, loyaltyPoints: 120 },
  { id: "party-004", name: "Aarav Tech Hub", phone: "9833445566", customerTier: "Investor", customDiscountPct: 8, loyaltyPoints: 850 },
]

const CATEGORIES = ["All", "Accessories", "Chargers", "Audio", "Power", "Smart Devices"]

export function POSTerminal() {
  const { activeBusiness } = useLayoutStore()
  const {
    accounts,
    heldBills,
    holdPOSBill,
    removeHeldBill,
    recordPOSCheckoutSplits,
  } = useOperationsStore()

  const scanInputRef = React.useRef<HTMLInputElement>(null)
  const [scanQuery, setScanQuery] = React.useState("")
  const [activeCategory, setActiveCategory] = React.useState("All")
  const [cart, setCart] = React.useState<POSCartItem[]>([])
  const [customer, setCustomer] = React.useState<POSCustomer>(DEMO_CUSTOMERS[0])
  const [loyaltyRedeemed, setLoyaltyRedeemed] = React.useState(0)
  const [billNotes, setBillNotes] = React.useState("")
  const [scanToast, setScanToast] = React.useState<string | null>(null)

  // Modals
  const [showHeldDrawer, setShowHeldDrawer] = React.useState(false)
  const [showCheckoutModal, setShowCheckoutModal] = React.useState(false)
  const [completedInvoice, setCompletedInvoice] = React.useState<Invoice | null>(null)
  const [checkingOut, setCheckingOut] = React.useState(false)
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null)
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = React.useState<string>("")

  // Split payments state
  const defaultCashAcc = accounts.find((a) => a.accountType === "cash") ?? accounts[0]
  const defaultBankAcc = accounts.find((a) => a.accountType === "bank") ?? accounts[0]
  const [splits, setSplits] = React.useState<PaymentSplit[]>([])

  // Totals
  const totals = React.useMemo(() => {
    let subtotal = 0
    let discountAmount = 0
    let taxableAmount = 0
    let totalTax = 0

    for (const item of cart) {
      const lineSub = item.quantity * item.unitPrice
      const disc = lineSub * (item.discountPct / 100)
      const taxable = lineSub - disc
      const tax = Math.round(taxable * item.taxRate) / 100
      subtotal += lineSub
      discountAmount += disc
      taxableAmount += taxable
      totalTax += tax
    }

    const beforeLoyalty = taxableAmount + totalTax
    const appliedLoyalty = Math.min(loyaltyRedeemed, beforeLoyalty)
    const grandTotal = Math.max(0, Math.round((beforeLoyalty - appliedLoyalty) * 100) / 100)
    const cgst = Math.round((totalTax / 2) * 100) / 100
    const sgst = Math.round((totalTax - cgst) * 100) / 100

    return {
      subtotal,
      discountAmount,
      taxableAmount,
      cgst,
      sgst,
      totalTax,
      appliedLoyalty,
      grandTotal,
      loyaltyEarned: Math.floor(grandTotal * 0.01),
    }
  }, [cart, loyaltyRedeemed])

  const filteredCatalog = React.useMemo(() => {
    const q = scanQuery.trim().toLowerCase()
    return DEMO_CATALOG.filter((item) => {
      const matchesCat = activeCategory === "All" || item.category === activeCategory
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.itemCode.toLowerCase().includes(q) ||
        item.barcode.includes(q)
      return matchesCat && matchesQuery
    })
  }, [activeCategory, scanQuery])

  const addItemToCart = React.useCallback(
    (item: POSCatalogItem) => {
      setCart((prev) => {
        const existing = prev.find((c) => c.itemId === item.id)
        if (existing) {
          return prev.map((c) =>
            c.itemId === item.id ? { ...c, quantity: c.quantity + 1 } : c
          )
        }
        return [
          ...prev,
          {
            itemId: item.id,
            itemCode: item.itemCode,
            name: item.name,
            hsnSac: item.hsnSac,
            unit: item.unit,
            quantity: 1,
            unitPrice: item.salePrice,
            discountPct: customer.customDiscountPct,
            taxRate: item.taxRate,
          },
        ]
      })
      setScanToast(`Added: ${item.name}`)
      setTimeout(() => setScanToast(null), 1600)
    },
    [customer.customDiscountPct]
  )

  const handleScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return
    e.preventDefault()
    const q = scanQuery.trim().toLowerCase()
    if (!q) return
    const exact = DEMO_CATALOG.find(
      (i) => i.barcode.toLowerCase() === q || i.itemCode.toLowerCase() === q
    )
    const match = exact ?? filteredCatalog[0]
    if (match) {
      addItemToCart(match)
      setScanQuery("")
    }
  }

  const updateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.itemId === itemId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    )
  }

  const handleCustomerChange = (customerId: string) => {
    const found = DEMO_CUSTOMERS.find((c) => c.id === customerId) ?? DEMO_CUSTOMERS[0]
    setCustomer(found)
    setLoyaltyRedeemed(0)
    setCart((prev) => prev.map((c) => ({ ...c, discountPct: found.customDiscountPct })))
  }

  const handleHoldCurrentBill = React.useCallback(() => {
    if (cart.length === 0) return
    holdPOSBill({
      label: `${customer.name} (${cart.length} items)`,
      customer,
      items: cart,
      loyaltyRedeemed,
      notes: billNotes,
    })
    setCart([])
    setLoyaltyRedeemed(0)
    setBillNotes("")
    setScanToast("Bill placed on hold (F4)")
    setTimeout(() => setScanToast(null), 2000)
  }, [cart, customer, loyaltyRedeemed, billNotes, holdPOSBill])

  const handleResumeHeldBill = (held: HeldBill) => {
    setCart(held.items)
    if (held.customer) setCustomer(held.customer)
    setLoyaltyRedeemed(held.loyaltyRedeemed)
    setBillNotes(held.notes)
    removeHeldBill(held.id)
    setShowHeldDrawer(false)
  }

  const openCheckout = React.useCallback(() => {
    if (cart.length === 0) return
    setSplits([
      {
        mode: "Cash",
        accountId: defaultCashAcc?.id ?? "acc-cash-1",
        accountName: defaultCashAcc?.accountName ?? "Cash-in-Hand",
        amount: totals.grandTotal,
      },
    ])
    setCheckoutError(null)
    setCheckoutIdempotencyKey(generateIdempotencyKey("pos"))
    setShowCheckoutModal(true)
  }, [cart.length, defaultCashAcc, totals.grandTotal])

  const handleClearCart = React.useCallback(() => {
    if (cart.length === 0) return
    setCart([])
    setLoyaltyRedeemed(0)
    setBillNotes("")
  }, [cart.length])

  usePOSShortcuts({
    onFocusScan: () => scanInputRef.current?.focus(),
    onHoldBill: handleHoldCurrentBill,
    onOpenCheckout: openCheckout,
    onClearCart: handleClearCart,
    onEscape: () => {
      setShowCheckoutModal(false)
      setShowHeldDrawer(false)
      setCompletedInvoice(null)
    },
  })

  const totalPaidInSplits = splits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0)
  const splitRemaining = Math.round((totals.grandTotal - totalPaidInSplits) * 100) / 100

  const addSplitRow = (mode: "UPI" | "Card" | "Cash") => {
    const acc = mode === "Cash" ? defaultCashAcc : defaultBankAcc
    setSplits((prev) => [
      ...prev,
      {
        mode,
        accountId: acc?.id ?? "acc-bank-1",
        accountName: acc?.accountName ?? "Bank Account",
        amount: Math.max(0, splitRemaining),
      },
    ])
  }

  const handleCompleteSale = async () => {
    if (splitRemaining > 0.01 || checkingOut) return
    setCheckingOut(true)
    setCheckoutError(null)
    const today = new Date().toISOString().split("T")[0]
    const result = await completePOSCheckoutAction({
      orgId: activeBusiness.id,
      partyId: customer.id === "walk-in" ? undefined : customer.id,
      partyName: customer.name,
      items: cart,
      loyaltyPointsRedeemed: totals.appliedLoyalty,
      paymentSplits: splits,
      notes: billNotes || undefined,
      idempotencyKey: checkoutIdempotencyKey || generateIdempotencyKey("pos"),
    })

    if (!result.success) {
      setCheckoutError(
        result.error ?? "Checkout blocked due to a stock or concurrency conflict. Please review cart."
      )
      setCheckingOut(false)
      return
    }

    // Sync split payments into live Cash & Bank store
    recordPOSCheckoutSplits({
      invoiceNo: result.invoiceNo,
      customerName: customer.name,
      splits,
      date: today,
    })

    // Build printable thermal invoice object
    const thermalInvoice: Invoice = {
      id: `pos-${Date.now()}`,
      orgId: activeBusiness.id,
      invoiceNo: result.invoiceNo,
      invoiceType: "sales_invoice",
      partyId: customer.id,
      partyName: customer.name,
      partyGstin: customer.gstin ?? null,
      invoiceDate: today,
      status: "paid",
      paymentMode: splits[0]?.mode ?? "Cash",
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxableAmount: totals.taxableAmount,
      cgstAmount: totals.cgst,
      sgstAmount: totals.sgst,
      igstAmount: 0,
      totalTaxAmount: totals.totalTax,
      totalAmount: totals.grandTotal,
      amountPaid: totalPaidInSplits,
      balanceDue: 0,
      loyaltyPointsRedeemed: totals.appliedLoyalty,
      loyaltyDiscountAmount: totals.appliedLoyalty,
      loyaltyPointsEarned: result.loyaltyEarned,
      isInterstate: false,
      placeOfSupply: "27",
      reverseCharge: false,
      eInvoiceStatus: "pending",
      notes:
        splits.length > 1
          ? `Split Paid: ${splits.map((s) => `${s.mode} ${formatINR(s.amount)}`).join(" + ")}`
          : billNotes || null,
      items: cart.map((c) => {
        const lineSub = c.quantity * c.unitPrice
        const taxable = lineSub * (1 - c.discountPct / 100)
        const halfRate = c.taxRate / 2
        const cgstAmt = Math.round(taxable * halfRate) / 100
        return {
          itemId: c.itemId,
          itemName: c.name,
          itemCode: c.itemCode,
          hsnSac: c.hsnSac,
          unit: c.unit,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          discountPct: c.discountPct,
          taxableAmount: taxable,
          cgstRate: halfRate,
          sgstRate: halfRate,
          igstRate: 0,
          cgstAmount: cgstAmt,
          sgstAmount: cgstAmt,
          igstAmount: 0,
          totalTaxAmount: cgstAmt * 2,
          totalAmount: taxable + cgstAmt * 2,
        }
      }),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    setCheckingOut(false)
    setShowCheckoutModal(false)
    setCompletedInvoice(thermalInvoice)
    setCart([])
    setLoyaltyRedeemed(0)
    setBillNotes("")
  }

  return (
    <div className="p-4 md:p-5 max-w-[1600px] mx-auto space-y-4">
      {/* Top Bar with Keyboard Hotkey Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ScanBarcode className="h-6 w-6 text-primary" />
            POS Retail Terminal
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Keyboard className="h-3.5 w-3.5" /> Hotkeys:
            </span>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[11px]">F2 Scan</kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[11px]">F4 Hold</kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[11px]">F8 Pay</kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[11px]">F9 Clear</kbd>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {scanToast && (
            <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              {scanToast}
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowHeldDrawer(true)}
            className="gap-1.5"
          >
            <PauseCircle className="h-4 w-4 text-amber-600" />
            Held Bills
            {heldBills.length > 0 && (
              <Badge className="ml-1 h-5 px-1.5 text-[10px]">{heldBills.length}</Badge>
            )}
          </Button>
        </div>
      </div>

      {/* Main Split Layout: Catalog (Left) + Active Cart (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT: Barcode Scan + Category Tabs + Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Instant Barcode / Item Code Scanner Input */}
          <div className="relative">
            <ScanBarcode className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-primary" />
            <Input
              ref={scanInputRef}
              value={scanQuery}
              onChange={(e) => setScanQuery(e.target.value)}
              onKeyDown={handleScanKeyDown}
              placeholder="Scan barcode or type item code (e.g. 8901001001, CHG-GAN-65) and press Enter… [F2]"
              className="pl-10 h-11 text-sm font-medium shadow-sm"
              autoFocus
            />
            {scanQuery && (
              <button
                onClick={() => setScanQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Category Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeCategory === cat
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredCatalog.map((item) => (
              <button
                key={item.id}
                onClick={() => addItemToCart(item)}
                className="text-left rounded-xl border bg-card hover:border-primary hover:shadow-md transition-all p-3 flex flex-col justify-between gap-2 group"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {item.itemCode}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] px-1.5 py-0 ${
                        item.currentStock <= 10
                          ? "text-amber-600 border-amber-300"
                          : "text-emerald-600 border-emerald-300"
                      }`}
                    >
                      {item.currentStock} {item.unit}
                    </Badge>
                  </div>
                  <div className="font-semibold text-sm leading-snug group-hover:text-primary line-clamp-2">
                    {item.name}
                  </div>
                </div>
                <div className="flex items-end justify-between pt-2 border-t">
                  <div>
                    <div className="font-bold text-base tabular-nums">
                      {formatINR(item.salePrice)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      +{item.taxRate}% GST
                    </div>
                  </div>
                  <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    <Plus className="h-4 w-4" />
                  </div>
                </div>
              </button>
            ))}
            {filteredCatalog.length === 0 && (
              <div className="col-span-full py-12 text-center text-muted-foreground border rounded-xl border-dashed">
                <Search className="h-8 w-8 mx-auto mb-2 opacity-40" />
                No items match &ldquo;{scanQuery}&rdquo;
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Active POS Cart & Checkout */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-xl border bg-card shadow-sm flex flex-col overflow-hidden">
          {/* Customer Selector */}
          <div className="p-3.5 border-b bg-muted/30 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-primary" /> Customer
              </label>
              {customer.customDiscountPct > 0 && (
                <Badge variant="secondary" className="text-[10px] text-emerald-700 bg-emerald-100">
                  {customer.customerTier} • {customer.customDiscountPct}% Off
                </Badge>
              )}
            </div>
            <select
              value={customer.id}
              onChange={(e) => handleCustomerChange(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {DEMO_CUSTOMERS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.loyaltyPoints > 0 ? `(${c.loyaltyPoints} pts)` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Cart Items */}
          <div className="flex-1 max-h-[340px] overflow-y-auto divide-y">
            {cart.length === 0 ? (
              <div className="p-10 text-center text-muted-foreground">
                <ShoppingBag className="h-9 w-9 mx-auto mb-2 opacity-30" />
                <p className="text-sm font-medium">Cart is empty</p>
                <p className="text-xs mt-0.5">Scan a barcode or click any item to begin</p>
              </div>
            ) : (
              cart.map((item) => {
                const lineTotal =
                  item.quantity * item.unitPrice * (1 - item.discountPct / 100) * (1 + item.taxRate / 100)
                return (
                  <div key={item.itemId} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{item.name}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {formatINR(item.unitPrice)} × {item.quantity}
                        {item.discountPct > 0 && ` (-${item.discountPct}%)`} • {item.taxRate}% GST
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => updateQty(item.itemId, -1)}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-6 text-center text-sm font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => updateQty(item.itemId, 1)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <div className="text-right min-w-[74px]">
                      <div className="text-sm font-semibold tabular-nums">{formatINR(lineTotal)}</div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Loyalty Redemption Strip */}
          {customer.loyaltyPoints > 0 && cart.length > 0 && (
            <div className="px-3.5 py-2.5 border-t bg-amber-50/70 dark:bg-amber-950/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                <Gift className="h-3.5 w-3.5" />
                <span>Redeem Pts ({customer.loyaltyPoints} avail)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  max={customer.loyaltyPoints}
                  value={loyaltyRedeemed}
                  onChange={(e) =>
                    setLoyaltyRedeemed(
                      Math.min(customer.loyaltyPoints, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="h-7 w-20 text-xs text-right bg-background"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px] px-2"
                  onClick={() => setLoyaltyRedeemed(customer.loyaltyPoints)}
                >
                  Max
                </Button>
              </div>
            </div>
          )}

          {/* Totals Summary */}
          <div className="p-3.5 border-t bg-muted/20 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums font-medium">{formatINR(totals.subtotal)}</span>
            </div>
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Tier Discount</span>
                <span className="tabular-nums">- {formatINR(totals.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-muted-foreground">
              <span>CGST + SGST</span>
              <span className="tabular-nums">{formatINR(totals.totalTax)}</span>
            </div>
            {totals.appliedLoyalty > 0 && (
              <div className="flex justify-between text-amber-600">
                <span>Loyalty Redeemed</span>
                <span className="tabular-nums">- {formatINR(totals.appliedLoyalty)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t text-base font-bold">
              <span>Payable Total</span>
              <span className="text-primary tabular-nums">{formatINR(totals.grandTotal)}</span>
            </div>
          </div>

          {/* Primary Action Buttons */}
          <div className="p-3.5 border-t grid grid-cols-3 gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={cart.length === 0}
              onClick={handleHoldCurrentBill}
              className="gap-1 text-xs"
            >
              <PauseCircle className="h-3.5 w-3.5" /> Hold (F4)
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={cart.length === 0}
              onClick={handleClearCart}
              className="gap-1 text-xs text-destructive hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear (F9)
            </Button>
            <Button
              size="sm"
              disabled={cart.length === 0}
              onClick={openCheckout}
              className="gap-1 text-xs font-semibold"
            >
              <CreditCard className="h-3.5 w-3.5" /> Pay (F8)
            </Button>
          </div>
        </div>
      </div>

      {/* ===================== HELD BILLS MODAL ===================== */}
      {showHeldDrawer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <PauseCircle className="h-5 w-5 text-amber-600" />
                Held Bills ({heldBills.length})
              </h2>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setShowHeldDrawer(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            {heldBills.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No bills on hold. Press F4 while items are in cart to park a bill.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {heldBills.map((hb) => (
                  <div
                    key={hb.id}
                    className="rounded-lg border p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-sm">{hb.label}</div>
                      <div className="text-xs text-muted-foreground">
                        Held at {hb.heldAt} • {hb.items.reduce((s, i) => s + i.quantity, 0)} units
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" className="h-8 gap-1 text-xs" onClick={() => handleResumeHeldBill(hb)}>
                        <PlayCircle className="h-3.5 w-3.5" /> Resume
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-destructive"
                        onClick={() => removeHeldBill(hb.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== SPLIT PAYMENT CHECKOUT MODAL ===================== */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-semibold">Split Payment Checkout</h2>
                <p className="text-xs text-muted-foreground">
                  Split across Cash, UPI & Card — settles directly into Cash & Bank
                </p>
              </div>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setShowCheckoutModal(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="rounded-lg bg-primary/5 border border-primary/20 p-3 flex items-center justify-between">
              <span className="text-sm font-medium">Total Payable</span>
              <span className="text-2xl font-bold text-primary tabular-nums">
                {formatINR(totals.grandTotal)}
              </span>
            </div>

            <div className="space-y-2.5">
              {splits.map((sp, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-3">
                    <select
                      value={sp.mode}
                      onChange={(e) => {
                        const mode = e.target.value as PaymentSplit["mode"]
                        const targetAcc = mode === "Cash" ? defaultCashAcc : defaultBankAcc
                        setSplits((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  mode,
                                  accountId: targetAcc?.id ?? row.accountId,
                                  accountName: targetAcc?.accountName ?? row.accountName,
                                }
                              : row
                          )
                        )
                      }}
                      className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Card">Card</option>
                      <option value="Bank_Transfer">Bank</option>
                    </select>
                  </div>
                  <div className="col-span-5">
                    <select
                      value={sp.accountId}
                      onChange={(e) => {
                        const acc = accounts.find((a) => a.id === e.target.value)
                        setSplits((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  accountId: e.target.value,
                                  accountName: acc?.accountName ?? row.accountName,
                                }
                              : row
                          )
                        )
                      }}
                      className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.accountName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number"
                      min={0}
                      step={0.01}
                      value={sp.amount}
                      onChange={(e) =>
                        setSplits((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, amount: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      className="h-9 text-right text-sm font-medium"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={splits.length === 1}
                      onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => addSplitRow("UPI")}>
                  <Smartphone className="h-3 w-3" /> + Add UPI Split
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => addSplitRow("Card")}>
                  <CreditCard className="h-3 w-3" /> + Add Card Split
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => addSplitRow("Cash")}>
                  <Banknote className="h-3 w-3" /> + Add Cash Split
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm border-t pt-3">
              <span className="text-muted-foreground">
                {splitRemaining > 0.01
                  ? "Balance Remaining"
                  : splitRemaining < -0.01
                    ? "Change to Return"
                    : "Fully Settled"}
              </span>
              <span
                className={`font-bold tabular-nums ${
                  splitRemaining > 0.01 ? "text-destructive" : "text-emerald-600"
                }`}
              >
                {formatINR(Math.abs(splitRemaining))}
              </span>
            </div>

            {checkoutError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive font-medium">
                {checkoutError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowCheckoutModal(false)}>
                Cancel
              </Button>
              <Button
                disabled={checkingOut || splitRemaining > 0.01}
                onClick={handleCompleteSale}
                className="gap-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                {checkingOut ? "Processing…" : "Complete & Print Receipt"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== INSTANT 80MM THERMAL RECEIPT MODAL ===================== */}
      {completedInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 no-print">
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="h-5 w-5" />
                Sale Complete — {completedInvoice.invoiceNo}
              </div>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setCompletedInvoice(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto border rounded-lg bg-white p-2">
              <InvoiceThermalPrint
                invoice={completedInvoice}
                orgName={activeBusiness.name}
                orgGstin={activeBusiness.gstin}
              />
            </div>

            <div className="flex justify-end gap-2 no-print">
              <Button variant="outline" onClick={() => setCompletedInvoice(null)}>
                New Bill
              </Button>
              <Button onClick={() => window.print()} className="gap-2">
                <Printer className="h-4 w-4" /> Print 80mm Receipt
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
