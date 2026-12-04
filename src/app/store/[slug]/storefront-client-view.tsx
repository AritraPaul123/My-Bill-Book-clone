"use client"

import * as React from "react"
import {
  StorefrontOrg,
  StorefrontItem,
  StorefrontCategoryFilter,
  OnlineOrderItem,
} from "@/features/online-orders/types"
import { submitOnlineOrderAction } from "@/features/online-orders/actions"
import { formatINR } from "@/lib/utils"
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
import { Badge } from "@/components/ui/badge"
import {
  Store,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Phone,
  MapPin,
  CheckCircle2,
  AlertCircle,
  PackageCheck,
  Send,
  MessageCircle,
  Sparkles,
  ShieldCheck,
} from "lucide-react"

interface StorefrontClientViewProps {
  org: StorefrontOrg
  initialItems: StorefrontItem[]
  categories: StorefrontCategoryFilter[]
}

interface CartItem extends StorefrontItem {
  cartQuantity: number
}

export function StorefrontClientView({
  org,
  initialItems,
  categories,
}: StorefrontClientViewProps) {
  const [items] = React.useState<StorefrontItem[]>(initialItems)
  const [searchQuery, setSearchQuery] = React.useState("")
  const [selectedCatId, setSelectedCatId] = React.useState<string>("all")
  const [selectedSubcatId, setSelectedSubcatId] = React.useState<string>("all")

  // Cart State
  const [cart, setCart] = React.useState<CartItem[]>([])
  const [isCartOpen, setIsCartOpen] = React.useState(false)

  // Checkout Form State
  const [customerName, setCustomerName] = React.useState("")
  const [customerPhone, setCustomerPhone] = React.useState("")
  const [customerEmail, setCustomerEmail] = React.useState("")
  const [deliveryAddress, setDeliveryAddress] = React.useState("")
  const [customerNotes, setCustomerNotes] = React.useState("")
  const [paymentMethod, setPaymentMethod] = React.useState<
    "COD" | "UPI" | "WhatsApp Inquiry"
  >("WhatsApp Inquiry")

  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [placedOrderId, setPlacedOrderId] = React.useState<string | null>(null)

  // Filter items
  const filteredItems = React.useMemo(() => {
    return items.filter((item) => {
      // Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase()
        const matchesName = item.name.toLowerCase().includes(query)
        const matchesCode = item.itemCode.toLowerCase().includes(query)
        const matchesDesc = item.description?.toLowerCase().includes(query) || false
        if (!matchesName && !matchesCode && !matchesDesc) return false
      }

      // Category Pill
      if (selectedCatId !== "all" && item.categoryId !== selectedCatId) {
        return false
      }

      // Subcategory Pill
      if (selectedSubcatId !== "all" && item.subcategoryId !== selectedSubcatId) {
        return false
      }

      return true
    })
  }, [items, searchQuery, selectedCatId, selectedSubcatId])

  // Get active subcategories for the selected category
  const activeCategory = categories.find((c) => c.id === selectedCatId)
  const availableSubcategories = activeCategory?.subcategories || []

  // Cart Calculations
  const cartItemCount = cart.reduce((sum, item) => sum + item.cartQuantity, 0)
  const cartSubtotal = cart.reduce(
    (sum, item) => sum + item.salePrice * item.cartQuantity,
    0
  )
  const cartEstimatedGST = cart.reduce((sum, item) => {
    const itemTotal = item.salePrice * item.cartQuantity
    const taxAmount = (itemTotal * item.taxRate) / 100
    return sum + taxAmount
  }, 0)
  const cartGrandTotal = cartSubtotal + cartEstimatedGST

  // Cart Handlers
  const handleAddToCart = (item: StorefrontItem) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === item.id)
      if (existing) {
        return prev.map((i) =>
          i.id === item.id ? { ...i, cartQuantity: i.cartQuantity + 1 } : i
        )
      } else {
        return [...prev, { ...item, cartQuantity: 1 }]
      }
    })
    setIsCartOpen(true)
  }

  const handleUpdateQuantity = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === itemId) {
            const newQty = item.cartQuantity + delta
            return newQty > 0 ? { ...item, cartQuantity: newQty } : null
          }
          return item
        })
        .filter(Boolean) as CartItem[]
    )
  }

  const handleRemoveFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== itemId))
  }

  // Submit Online Order / WhatsApp Inquiry
  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim()) {
      alert("Please fill in your name, contact phone, and delivery address.")
      return
    }

    setIsSubmitting(true)

    const orderPayloadItems: OnlineOrderItem[] = cart.map((i) => ({
      itemId: i.id,
      name: i.name,
      itemCode: i.itemCode,
      unitPrice: i.salePrice,
      quantity: i.cartQuantity,
      taxRate: i.taxRate,
      subtotal: i.salePrice * i.cartQuantity,
    }))

    try {
      const res = await submitOnlineOrderAction({
        orgId: org.id,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        deliveryAddress: deliveryAddress.trim(),
        customerNotes: customerNotes.trim() || undefined,
        paymentMethod,
        items: orderPayloadItems,
        totalAmount: cartGrandTotal,
      })

      if (res.success && res.orderId) {
        setPlacedOrderId(res.orderId)

        // If WhatsApp option chosen, compose friendly pre-filled WhatsApp message
        if (paymentMethod === "WhatsApp Inquiry" && org.phone) {
          const cleanPhone = org.phone.replace(/[^0-9]/g, "")
          const phoneWithCountry = cleanPhone.startsWith("91")
            ? cleanPhone
            : `91${cleanPhone}`

          const orderLines = cart
            .map(
              (i) =>
                `• ${i.name} (${i.itemCode}) x ${i.cartQuantity} = ₹${i.salePrice * i.cartQuantity}`
            )
            .join("%0A")

          const waMsg =
            `*New Order Inquiry - #${res.orderId}*%0A%0A` +
            `*Customer:* ${customerName}%0A` +
            `*Phone:* ${customerPhone}%0A` +
            `*Delivery Address:* ${deliveryAddress}%0A%0A` +
            `*Ordered Items:*%0A${orderLines}%0A%0A` +
            `*Total Estimated Value:* ₹${cartGrandTotal.toFixed(2)} (incl. GST)%0A%0A` +
            `_Sent via ${org.name} Online Storefront_`

          const waUrl = `https://wa.me/${phoneWithCountry}?text=${waMsg}`
          window.open(waUrl, "_blank")
        }

        setCart([])
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-foreground flex flex-col">
      {/* 1. STOREFRONT BRAND HEADER */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-lg shadow-sm shrink-0">
              {org.name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-base md:text-lg leading-tight text-foreground">
                  {org.name}
                </h1>
                <Badge
                  variant="outline"
                  className="hidden sm:inline-flex text-[10px] py-0 px-1.5 border-emerald-500/40 text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                >
                  <ShieldCheck className="h-3 w-3 mr-0.5" /> Verified Business
                </Badge>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                {org.gstin && (
                  <span className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded">
                    GSTIN: {org.gstin}
                  </span>
                )}
                {org.phone && (
                  <span className="hidden md:flex items-center gap-1">
                    <Phone className="h-3 w-3" /> {org.phone}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Cart Drawer Trigger */}
          <Button
            onClick={() => setIsCartOpen(true)}
            className="relative gap-2 h-9 px-3.5 bg-primary text-primary-foreground shadow-sm"
          >
            <ShoppingCart className="h-4 w-4" />
            <span className="hidden sm:inline font-medium text-xs">My Order</span>
            {cartItemCount > 0 && (
              <span className="h-5 min-w-[20px] px-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center justify-center">
                {cartItemCount}
              </span>
            )}
          </Button>
        </div>
      </header>

      {/* 2. STORE BANNER & SEARCH */}
      <section className="bg-gradient-to-b from-blue-50/60 to-transparent dark:from-blue-950/20 dark:to-transparent border-b py-6 px-4">
        <div className="max-w-4xl mx-auto space-y-4 text-center">
          <div>
            <h2 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">
              Official Online Catalog &amp; Direct Ordering
            </h2>
            <p className="text-xs md:text-sm text-muted-foreground mt-1">
              Browse products, check live warehouse stock availability, and place direct orders.
            </p>
          </div>

          {/* Search Bar */}
          <div className="relative max-w-xl mx-auto">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search products by title, model code, or specification..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 h-10 rounded-full bg-white dark:bg-card shadow-sm text-xs md:text-sm border-muted-foreground/20 focus-visible:ring-primary"
            />
          </div>
        </div>
      </section>

      {/* 3. CATEGORY & SUBCATEGORY FILTER PILLS */}
      <section className="max-w-6xl mx-auto px-4 pt-4 w-full space-y-2">
        {/* Top-Level Categories */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
          <button
            type="button"
            onClick={() => {
              setSelectedCatId("all")
              setSelectedSubcatId("all")
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
              selectedCatId === "all"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-white dark:bg-card border text-muted-foreground hover:bg-muted/80"
            }`}
          >
            All Products ({items.length})
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCatId(cat.id)
                setSelectedSubcatId("all")
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                selectedCatId === cat.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-white dark:bg-card border text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Subcategories (if selected) */}
        {selectedCatId !== "all" && availableSubcategories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 animate-in fade-in-50 duration-200">
            <span className="text-[11px] text-muted-foreground font-medium shrink-0 mr-1">
              Subcategory:
            </span>
            <button
              type="button"
              onClick={() => setSelectedSubcatId("all")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-all ${
                selectedSubcatId === "all"
                  ? "bg-muted font-bold text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All
            </button>
            {availableSubcategories.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setSelectedSubcatId(sc.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-all ${
                  selectedSubcatId === sc.id
                    ? "bg-primary/10 text-primary font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {sc.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 4. PRODUCT GRID */}
      <main className="max-w-6xl mx-auto px-4 py-6 w-full flex-1">
        {filteredItems.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredItems.map((item) => {
              const isOutOfStock = item.currentStock <= 0
              const isLowStock = item.currentStock > 0 && item.currentStock <= 3
              const cartItem = cart.find((i) => i.id === item.id)

              // GST Calculations
              const taxAmount = (item.salePrice * item.taxRate) / 100
              const gstInclusivePrice = item.salePrice + taxAmount

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border bg-card p-4 shadow-sm hover:shadow-md transition-shadow relative group"
                >
                  <div className="space-y-2">
                    {/* Stock Status Badge */}
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                        {item.itemCode}
                      </span>
                      {isOutOfStock ? (
                        <Badge
                          variant="destructive"
                          className="text-[10px] py-0 px-1.5"
                        >
                          Out of Stock
                        </Badge>
                      ) : isLowStock ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 px-1.5 border-amber-500 text-amber-600 bg-amber-50 dark:bg-amber-950/40"
                        >
                          Only {item.currentStock} left
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 px-1.5 border-emerald-500 text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                        >
                          In Stock
                        </Badge>
                      )}
                    </div>

                    {/* Product Name */}
                    <h3 className="font-semibold text-sm line-clamp-2 text-foreground group-hover:text-primary transition-colors">
                      {item.name}
                    </h3>

                    {/* Description */}
                    {item.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    {/* Category Label */}
                    <div className="text-[10px] text-muted-foreground">
                      <span>{item.categoryName || "General"}</span>
                      {item.subcategoryName && <span> &bull; {item.subcategoryName}</span>}
                    </div>
                  </div>

                  {/* Pricing and Add-to-cart */}
                  <div className="mt-4 pt-3 border-t space-y-3">
                    <div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-lg font-bold text-foreground">
                          {formatINR(gstInclusivePrice)}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          (incl. {item.taxRate}% GST)
                        </span>
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Base: {formatINR(item.salePrice)} + GST {formatINR(taxAmount)}
                      </div>
                    </div>

                    {/* Add to Cart Actions */}
                    {isOutOfStock ? (
                      <Button
                        disabled
                        variant="secondary"
                        size="sm"
                        className="w-full text-xs h-8 opacity-60"
                      >
                        Unavailable
                      </Button>
                    ) : cartItem ? (
                      <div className="flex items-center justify-between border rounded-lg p-1 bg-muted/40">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleUpdateQuantity(item.id, -1)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="text-xs font-bold text-foreground">
                          {cartItem.cartQuantity} {item.unit}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleUpdateQuantity(item.id, 1)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => handleAddToCart(item)}
                        className="w-full text-xs h-8 gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add to Order
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="text-center py-16 border rounded-xl bg-card space-y-2">
            <Store className="h-10 w-10 text-muted-foreground mx-auto" />
            <h3 className="font-semibold text-base">No items found</h3>
            <p className="text-xs text-muted-foreground">
              Try adjusting your search query or switching category filters.
            </p>
          </div>
        )}
      </main>

      {/* 5. SHOPPING CART & ORDER PLACEMENT DRAWER */}
      <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
        <SheetContent className="sm:max-w-lg flex flex-col h-full overflow-y-auto">
          <SheetHeader className="border-b pb-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-md bg-primary/10 text-primary">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div>
                <SheetTitle className="text-base font-bold">Your Order Cart</SheetTitle>
                <SheetDescription className="text-xs">
                  {org.name} Storefront &bull; {cartItemCount} items selected
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          {placedOrderId ? (
            /* Order Placed Success View */
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4">
              <div className="h-14 w-14 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-lg text-foreground">Order Successfully Placed!</h3>
                <p className="text-xs text-muted-foreground">
                  Order Reference: <span className="font-mono font-bold text-primary">#{placedOrderId}</span>
                </p>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto pt-2">
                  We have logged your order directly in our billing system. Our team will verify stock and contact you shortly.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPlacedOrderId(null)
                  setIsCartOpen(false)
                }}
                className="text-xs"
              >
                Continue Browsing
              </Button>
            </div>
          ) : cart.length > 0 ? (
            /* Active Cart Items & Checkout Form */
            <div className="flex-1 flex flex-col justify-between py-4 space-y-6">
              {/* Itemized List */}
              <div className="space-y-3">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  Items in Cart
                </span>
                <div className="divide-y divide-border border rounded-xl bg-card overflow-hidden">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 flex-1 truncate">
                        <span className="font-semibold text-foreground block truncate">
                          {item.name}
                        </span>
                        <div className="text-[10px] text-muted-foreground">
                          {formatINR(item.salePrice)} &times; {item.cartQuantity} {item.unit}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center border rounded-md">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, -1)}
                            className="p-1 text-muted-foreground hover:text-foreground"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-2 font-bold text-foreground">
                            {item.cartQuantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, 1)}
                            className="p-1 text-muted-foreground hover:text-foreground"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <span className="font-bold text-foreground w-20 text-right">
                          {formatINR(item.salePrice * item.cartQuantity)}
                        </span>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveFromCart(item.id)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Order Cost Breakdown */}
              <div className="p-3 rounded-xl border bg-muted/30 space-y-1.5 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span>{formatINR(cartSubtotal)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Estimated GST</span>
                  <span>{formatINR(cartEstimatedGST)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-foreground pt-1.5 border-t">
                  <span>Grand Total</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {formatINR(cartGrandTotal)}
                  </span>
                </div>
              </div>

              {/* Checkout & Delivery Details Form */}
              <form onSubmit={handlePlaceOrder} className="space-y-3 pt-2 border-t">
                <span className="text-xs font-semibold text-foreground block">
                  Delivery &amp; Customer Details
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-foreground">
                      Full Name *
                    </label>
                    <Input
                      placeholder="e.g. Rahul Verma"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-foreground">
                      Phone Number *
                    </label>
                    <Input
                      placeholder="e.g. 9820012345"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      required
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-foreground">
                    Complete Delivery Address *
                  </label>
                  <Textarea
                    placeholder="Flat/House no, street, landmark, city, pin code..."
                    rows={2}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    required
                    className="text-xs resize-none"
                  />
                </div>

                {/* Ordering & Payment Mode */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-foreground">
                    Order Submission Mode
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("WhatsApp Inquiry")}
                      className={`p-2 rounded-lg border text-left text-xs transition-colors flex items-center gap-2 ${
                        paymentMethod === "WhatsApp Inquiry"
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold"
                          : "hover:bg-muted text-muted-foreground"
                      }`}
                    >
                      <MessageCircle className="h-4 w-4 text-emerald-500 shrink-0" />
                      <span>WhatsApp Order</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentMethod("COD")}
                      className={`p-2 rounded-lg border text-left text-xs transition-colors flex items-center gap-2 ${
                        paymentMethod === "COD"
                          ? "border-primary bg-primary/10 text-primary font-semibold"
                          : "hover:bg-muted text-muted-foreground"
                      }`}
                    >
                      <PackageCheck className="h-4 w-4 text-primary shrink-0" />
                      <span>Cash on Delivery</span>
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-10 text-xs font-semibold gap-2 bg-emerald-600 hover:bg-emerald-700 text-white mt-2"
                >
                  {paymentMethod === "WhatsApp Inquiry" ? (
                    <>
                      <MessageCircle className="h-4 w-4" />
                      {isSubmitting ? "Submitting..." : "Send Order Inquiry via WhatsApp"}
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      {isSubmitting ? "Placing Order..." : "Place Online Order (COD)"}
                    </>
                  )}
                </Button>
              </form>
            </div>
          ) : (
            /* Empty Cart */
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
              <ShoppingCart className="h-10 w-10 text-muted-foreground/60" />
              <h3 className="font-semibold text-sm">Your cart is empty</h3>
              <p className="text-xs text-muted-foreground">
                Add products from the catalog to prepare your order.
              </p>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* 6. STOREFRONT FOOTER */}
      <footer className="bg-white dark:bg-slate-900 border-t py-6 px-4 mt-auto">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <div className="space-y-1 text-center sm:text-left">
            <p className="font-semibold text-foreground">{org.name}</p>
            {org.address && <p>{org.address}</p>}
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
            <span>Powered by</span>
            <span className="font-bold text-primary">myBillBook Online Storefront</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
