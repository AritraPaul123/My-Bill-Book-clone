"use client"

import * as React from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Party, PartyType, CustomerTier, CustomPriceOverride, PartyPhoneEntry } from "../types"
import { PartyFormSchema, PartyFormValues } from "../schemas"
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
import { Badge } from "@/components/ui/badge"
import {
  User,
  Building,
  Phone,
  Mail,
  FileText,
  CreditCard,
  Crown,
  Percent,
  Plus,
  Trash2,
  Tag,
  CheckCircle2,
} from "lucide-react"

interface PartyFormModalProps {
  isOpen: boolean
  onClose: () => void
  initialData?: Party | null
  onSave: (values: PartyFormValues) => Promise<void>
}

// Mock available items for custom pricing overrides
const AVAILABLE_ITEMS_MOCK = [
  { id: "itm-1", name: "MacBook Pro 16 M3 Max", code: "ITM-MBP-16M3", standardPrice: 349900 },
  { id: "itm-2", name: "Dell XPS 15 OLED", code: "ITM-XPS-15", standardPrice: 224990 },
  { id: "itm-3", name: "LG UltraFine 32 4K", code: "ITM-LG-4K32", standardPrice: 58900 },
  { id: "itm-4", name: "Logitech MX Master 3S", code: "ITM-MXM-3S", standardPrice: 9495 },
]

export function PartyFormModal({
  isOpen,
  onClose,
  initialData,
  onSave,
}: PartyFormModalProps) {
  const [activeTab, setActiveTab] = React.useState<"basic" | "pricing" | "tax">("basic")
  const [customOverrides, setCustomOverrides] = React.useState<CustomPriceOverride[]>(
    initialData?.customPriceOverrides || []
  )
  const [additionalPhones, setAdditionalPhones] = React.useState<PartyPhoneEntry[]>(
    initialData?.additionalPhones || []
  )
  const [newPhoneLabel, setNewPhoneLabel] = React.useState("WhatsApp")
  const [newPhoneNumber, setNewPhoneNumber] = React.useState("")
  const [selectedItemId, setSelectedItemId] = React.useState("")
  const [overridePrice, setOverridePrice] = React.useState<number | "">("")

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PartyFormValues>({
    resolver: zodResolver(PartyFormSchema) as unknown as Resolver<PartyFormValues>,
    defaultValues: {
      id: initialData?.id,
      name: initialData?.name || "",
      type: initialData?.type || "customer",
      phone: initialData?.phone || "",
      additionalPhones: initialData?.additionalPhones || [],
      email: initialData?.email || "",
      gstin: initialData?.gstin || "",
      billingAddress: initialData?.billingAddress || "",
      shippingAddress: initialData?.shippingAddress || "",
      creditLimit: initialData?.creditLimit ?? 0,
      customerTier: initialData?.customerTier || "Regular",
      customDiscountPct: initialData?.customDiscountPct ?? 0,
      openingBalance: initialData?.openingBalance ?? 0,
      customPriceOverrides: initialData?.customPriceOverrides || [],
    },
  })

  const currentType = watch("type")
  const currentTier = watch("customerTier")

  React.useEffect(() => {
    if (initialData) {
      reset({
        id: initialData.id,
        name: initialData.name,
        type: initialData.type,
        phone: initialData.phone || "",
        additionalPhones: initialData.additionalPhones || [],
        email: initialData.email || "",
        gstin: initialData.gstin || "",
        billingAddress: initialData.billingAddress || "",
        shippingAddress: initialData.shippingAddress || "",
        creditLimit: initialData.creditLimit ?? 0,
        customerTier: initialData.customerTier || "Regular",
        customDiscountPct: initialData.customDiscountPct ?? 0,
        openingBalance: initialData.openingBalance ?? 0,
        customPriceOverrides: initialData.customPriceOverrides || [],
      })
      setCustomOverrides(initialData.customPriceOverrides || [])
      setAdditionalPhones(initialData.additionalPhones || [])
    } else {
      reset({
        name: "",
        type: "customer",
        phone: "",
        additionalPhones: [],
        email: "",
        gstin: "",
        billingAddress: "",
        shippingAddress: "",
        creditLimit: 0,
        customerTier: "Regular",
        customDiscountPct: 0,
        openingBalance: 0,
        customPriceOverrides: [],
      })
      setCustomOverrides([])
      setAdditionalPhones([])
    }
    setNewPhoneNumber("")
  }, [initialData, reset, isOpen])

  const handleAddPhone = () => {
    const cleaned = newPhoneNumber.trim()
    if (!cleaned || additionalPhones.length >= 10) return
    const updated = [...additionalPhones, { label: newPhoneLabel, number: cleaned }]
    setAdditionalPhones(updated)
    setValue("additionalPhones", updated)
    setNewPhoneNumber("")
  }

  const handleRemovePhone = (idx: number) => {
    const updated = additionalPhones.filter((_, i) => i !== idx)
    setAdditionalPhones(updated)
    setValue("additionalPhones", updated)
  }

  // Automatic tier discount suggestion
  const handleTierChange = (tier: CustomerTier) => {
    setValue("customerTier", tier)
    if (tier === "VIP") setValue("customDiscountPct", 10)
    else if (tier === "Investor") setValue("customDiscountPct", 15)
    else if (tier === "Regular") setValue("customDiscountPct", 2)
    else if (tier === "One-time") setValue("customDiscountPct", 0)
  }

  const handleAddOverride = () => {
    if (!selectedItemId || overridePrice === "" || overridePrice < 0) return
    const item = AVAILABLE_ITEMS_MOCK.find((i) => i.id === selectedItemId)
    if (!item) return

    const existingIdx = customOverrides.findIndex((o) => o.itemId === selectedItemId)
    let updated: CustomPriceOverride[]

    if (existingIdx >= 0) {
      updated = [...customOverrides]
      updated[existingIdx].customPrice = Number(overridePrice)
    } else {
      updated = [
        ...customOverrides,
        {
          itemId: item.id,
          itemName: item.name,
          itemCode: item.code,
          customPrice: Number(overridePrice),
        },
      ]
    }

    setCustomOverrides(updated)
    setValue("customPriceOverrides", updated)
    setSelectedItemId("")
    setOverridePrice("")
  }

  const handleRemoveOverride = (itemId: string) => {
    const updated = customOverrides.filter((o) => o.itemId !== itemId)
    setCustomOverrides(updated)
    setValue("customPriceOverrides", updated)
  }

  const onSubmit = async (values: PartyFormValues) => {
    await onSave({
      ...values,
      additionalPhones,
      customPriceOverrides: customOverrides,
    })
    onClose()
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="sm:max-w-3xl w-[95vw] max-h-[90vh] overflow-y-auto p-6"
        style={{ maxWidth: "780px", width: "95vw" }}
      >
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-primary/10 text-primary">
              <User className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>
                {initialData ? "Edit Party Profile" : "Add New Customer / Supplier"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Configure GSTIN, credit limits, customer tier, and exclusive custom pricing.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b pb-2">
          <Button
            type="button"
            variant={activeTab === "basic" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("basic")}
            className="text-xs h-8"
          >
            Basic Info
          </Button>
          <Button
            type="button"
            variant={activeTab === "pricing" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("pricing")}
            className="text-xs h-8"
          >
            Tier &amp; Custom Pricing
          </Button>
          <Button
            type="button"
            variant={activeTab === "tax" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveTab("tax")}
            className="text-xs h-8"
          >
            GST, Address &amp; Credit
          </Button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-1">
          {/* TAB 1: BASIC INFORMATION */}
          {activeTab === "basic" && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Party Type *
                  </label>
                  <select
                    {...register("type")}
                    className="w-full h-9 text-xs rounded-md border border-input bg-background px-2"
                  >
                    <option value="customer">Customer</option>
                    <option value="supplier">Supplier</option>
                    <option value="both">Both (Customer &amp; Supplier)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Party / Business Name *
                  </label>
                  <Input
                    placeholder="e.g. Ramesh Trading Co. / Rajesh Sharma"
                    {...register("name")}
                    className="h-9 text-xs"
                  />
                  {errors.name && (
                    <p className="text-[10px] text-destructive">{errors.name.message}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Phone className="h-3 w-3 text-muted-foreground" /> Primary Contact Phone
                  </label>
                  <Input
                    placeholder="e.g. 9876543210"
                    {...register("phone")}
                    className="h-9 text-xs"
                  />
                  {errors.phone && (
                    <p className="text-[10px] text-destructive">{errors.phone.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Mail className="h-3 w-3 text-muted-foreground" /> Email Address
                  </label>
                  <Input
                    placeholder="e.g. accounts@ramesh.com"
                    {...register("email")}
                    className="h-9 text-xs"
                  />
                  {errors.email && (
                    <p className="text-[10px] text-destructive">{errors.email.message}</p>
                  )}
                </div>
              </div>

              {/* Additional Phone Numbers */}
              <div className="rounded-xl border bg-muted/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-primary" />
                    Additional Phone Numbers ({additionalPhones.length})
                  </label>
                  <span className="text-[10px] text-muted-foreground">
                    Add WhatsApp, Alternate, Office, or Accounts contacts
                  </span>
                </div>

                {additionalPhones.length > 0 && (
                  <div className="space-y-1.5">
                    {additionalPhones.map((entry, idx) => (
                      <div
                        key={`${entry.number}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="secondary" className="text-[10px] shrink-0">
                            {entry.label}
                          </Badge>
                          <span className="font-mono font-medium truncate">{entry.number}</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemovePhone(idx)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                          title="Remove phone number"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={newPhoneLabel}
                    onChange={(e) => setNewPhoneLabel(e.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs sm:w-32"
                  >
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Alternate">Alternate</option>
                    <option value="Office">Office</option>
                    <option value="Accounts">Accounts</option>
                    <option value="Warehouse">Warehouse</option>
                    <option value="Mobile">Mobile</option>
                  </select>
                  <Input
                    value={newPhoneNumber}
                    onChange={(e) => setNewPhoneNumber(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        handleAddPhone()
                      }
                    }}
                    placeholder="e.g. 9820112233 or +919820112233"
                    className="h-8 text-xs flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddPhone}
                    disabled={!newPhoneNumber.trim() || additionalPhones.length >= 10}
                    className="h-8 text-xs gap-1 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Number
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Opening Balance (₹)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    {...register("openingBalance", { valueAsNumber: true })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Positive: Party owes you | Negative: You owe party
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Credit Limit (₹)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 100000"
                    {...register("creditLimit", { valueAsNumber: true })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Max credit balance allowed on outstanding invoices
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TIER CATEGORIZATION & CUSTOM PRICING */}
          {activeTab === "pricing" && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              {currentType !== "supplier" ? (
                <>
                  {/* Customer Tier Badges */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                      <Crown className="h-3.5 w-3.5 text-amber-500" /> Customer Category / Tier
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(["VIP", "Regular", "Investor", "One-time"] as CustomerTier[]).map(
                        (tier) => {
                          const isSelected = currentTier === tier
                          return (
                            <button
                              key={tier}
                              type="button"
                              onClick={() => handleTierChange(tier)}
                              className={`p-3 rounded-lg border text-left transition-all ${
                                isSelected
                                  ? "border-primary bg-primary/10 text-primary font-semibold ring-1 ring-primary"
                                  : "hover:bg-muted/60 bg-card text-muted-foreground"
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span>{tier}</span>
                                {isSelected && <CheckCircle2 className="h-3.5 w-3.5" />}
                              </div>
                              <span className="text-[10px] block opacity-80 mt-1">
                                {tier === "VIP" && "10% Default Off"}
                                {tier === "Investor" && "15% Special Off"}
                                {tier === "Regular" && "2% Base Off"}
                                {tier === "One-time" && "Standard Pricing"}
                              </span>
                            </button>
                          )
                        }
                      )}
                    </div>
                  </div>

                  {/* Default Percentage Discount */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                      <Percent className="h-3 w-3 text-primary" /> Default Invoice Discount (%)
                    </label>
                    <Input
                      type="number"
                      step="0.1"
                      {...register("customDiscountPct", { valueAsNumber: true })}
                      className="h-9 text-xs max-w-[200px]"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Applied automatically to invoices generated for this customer.
                    </p>
                  </div>

                  {/* Specific Item Custom Price Overrides */}
                  <div className="border rounded-xl p-3 bg-muted/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-emerald-500" />
                        <span className="text-xs font-semibold text-foreground">
                          Custom Product Rate Overrides
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        Fixed rate for this customer
                      </span>
                    </div>

                    {/* Add Override Form */}
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <select
                        value={selectedItemId}
                        onChange={(e) => setSelectedItemId(e.target.value)}
                        className="w-full sm:flex-1 h-8 text-xs rounded-md border border-input bg-background px-2"
                      >
                        <option value="">Select product to override price...</option>
                        {AVAILABLE_ITEMS_MOCK.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.code}) - Standard: ₹{item.standardPrice}
                          </option>
                        ))}
                      </select>

                      <Input
                        type="number"
                        placeholder="Custom Rate ₹"
                        value={overridePrice}
                        onChange={(e) =>
                          setOverridePrice(e.target.value ? Number(e.target.value) : "")
                        }
                        className="w-full sm:w-32 h-8 text-xs"
                      />

                      <Button
                        type="button"
                        size="sm"
                        onClick={handleAddOverride}
                        disabled={!selectedItemId || overridePrice === ""}
                        className="h-8 text-xs shrink-0 gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" /> Set Rate
                      </Button>
                    </div>

                    {/* List of active custom overrides */}
                    {customOverrides.length > 0 ? (
                      <div className="divide-y divide-border border rounded-lg bg-card overflow-hidden">
                        {customOverrides.map((override) => (
                          <div
                            key={override.itemId}
                            className="flex items-center justify-between p-2.5 text-xs"
                          >
                            <div>
                              <span className="font-semibold block text-foreground">
                                {override.itemName}
                              </span>
                              <span className="text-[10px] font-mono text-muted-foreground">
                                {override.itemCode}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                Special Rate: ₹{override.customPrice}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRemoveOverride(override.itemId)}
                                className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-3 text-xs text-muted-foreground border border-dashed rounded-lg">
                        No custom item rate overrides added yet.
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  Tier categorization and custom customer pricing apply to Customers and Both only.
                </div>
              )}
            </div>
          )}

          {/* TAB 3: GSTIN & ADDRESS */}
          {activeTab === "tax" && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <FileText className="h-3 w-3 text-muted-foreground" /> GSTIN (GST Number)
                </label>
                <Input
                  placeholder="e.g. 27AABCU9603R1ZX"
                  {...register("gstin")}
                  className="h-9 text-xs font-mono uppercase"
                />
                {errors.gstin && (
                  <p className="text-[10px] text-destructive">{errors.gstin.message}</p>
                )}
                <p className="text-[10px] text-muted-foreground">
                  15-character valid Indian GST Identification Number
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Billing Address
                  </label>
                  <Textarea
                    placeholder="Complete billing street address, city, state, pin..."
                    rows={3}
                    {...register("billingAddress")}
                    className="text-xs resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Shipping Address (Optional)
                  </label>
                  <Textarea
                    placeholder="Warehouse or delivery destination..."
                    rows={3}
                    {...register("shippingAddress")}
                    className="text-xs resize-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {isSubmitting ? "Saving Party..." : "Save Party"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
