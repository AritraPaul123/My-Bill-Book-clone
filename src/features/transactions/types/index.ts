// =============================================================================
// Transactions Module — Type Definitions
// Covers: Sales (Invoices, Quotations, Delivery Challans, Sales Returns),
//         Purchases (POs, Bills, Returns), Automated Bills, E-Invoicing
// =============================================================================

export type InvoiceType =
  | "sales_invoice"
  | "quotation"
  | "delivery_challan"
  | "sales_return";

export type PurchaseType =
  | "purchase_order"
  | "purchase_bill"
  | "purchase_return";

export type PaymentMode =
  | "Cash"
  | "UPI"
  | "Bank_Transfer"
  | "Card"
  | "Cheque"
  | "Credit";

export type InvoiceStatus =
  | "draft"
  | "sent"
  | "paid"
  | "partially_paid"
  | "overdue"
  | "cancelled";

export type EInvoiceStatus = "pending" | "generated" | "cancelled";

export type RecurringFrequency = "weekly" | "monthly" | "yearly";

export type LedgerEntryType =
  | "sales_invoice"
  | "sales_return"
  | "purchase_bill"
  | "purchase_return"
  | "payment_in"
  | "payment_out"
  | "credit_note"
  | "debit_note"
  | "opening_balance"
  | "loyalty_earned"
  | "loyalty_redeemed";

// ---------------------------------------------------------------------------
// Invoice Line Item
// ---------------------------------------------------------------------------

export interface InvoiceItem {
  id?: string;
  invoiceId?: string;
  itemId?: string | null;
  itemName: string;
  itemCode?: string | null;
  hsnSac?: string | null;
  unit: string;
  quantity: number;
  unitConversionFactor?: number;
  baseQuantity?: number;
  unitPrice: number;
  discountPct: number;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
  totalAmount: number;
  sortOrder?: number;
}

// ---------------------------------------------------------------------------
// Sales Invoice
// ---------------------------------------------------------------------------

export interface Invoice {
  id: string;
  orgId: string;
  invoiceNo: string;
  invoiceType: InvoiceType;
  partyId?: string | null;
  partyName?: string | null; // joined from parties
  partyGstin?: string | null;

  invoiceDate: string;
  dueDate?: string | null;

  status: InvoiceStatus;
  paymentMode?: PaymentMode | null;

  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;

  loyaltyPointsRedeemed: number;
  loyaltyDiscountAmount: number;
  loyaltyPointsEarned: number;

  isInterstate: boolean;
  placeOfSupply?: string | null;
  reverseCharge: boolean;

  eInvoiceStatus: EInvoiceStatus;
  eInvoiceIrn?: string | null;
  eInvoiceQr?: string | null;
  eInvoiceAckNo?: string | null;
  eInvoiceAckDate?: string | null;

  notes?: string | null;
  termsConditions?: string | null;
  referenceNo?: string | null;

  /** Revision & Reversal Audit Metadata */
  revisionNo?: number;
  stockReversed?: boolean;
  cancelledAt?: string | null;
  cancelReason?: string | null;

  items?: InvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceReversalReceipt {
  success: boolean;
  action: "edited" | "cancelled" | "deleted";
  invoiceNo?: string;
  revisionNo?: number;
  totalAmount?: number;
  alreadyReversed?: boolean;
  balanceDelta?: number;
  loyaltyDelta?: number;
  stockDeltas?: Array<{ itemName: string; qtyDelta: number }>;
  summary?: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Purchase Bill
// ---------------------------------------------------------------------------

export interface PurchaseBillItem extends Omit<InvoiceItem, "invoiceId"> {
  billId?: string;
}

export interface PurchaseBill {
  id: string;
  orgId: string;
  billNo: string;
  purchaseType: PurchaseType;
  partyId?: string | null;
  partyName?: string | null;

  /** Quick-View Purchase Notes — visible in list table */
  summaryNote?: string | null;

  billDate: string;
  dueDate?: string | null;
  supplierInvoiceNo?: string | null;

  status: InvoiceStatus;
  paymentMode?: PaymentMode | null;

  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;

  isInterstate: boolean;
  placeOfSupply?: string | null;
  reverseCharge: boolean;

  notes?: string | null;
  referenceNo?: string | null;

  items?: PurchaseBillItem[];
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Ledger Entry
// ---------------------------------------------------------------------------

export interface TransactionLedgerEntry {
  id: string;
  orgId: string;
  partyId: string;
  partyName?: string | null;
  invoiceId?: string | null;
  purchaseBillId?: string | null;
  entryType: LedgerEntryType;
  entryDate: string;
  debit: number;
  credit: number;
  runningBalance: number;
  paymentMode?: PaymentMode | null;
  referenceNo?: string | null;
  notes?: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Automated Bill (Recurring Scheduler)
// ---------------------------------------------------------------------------

export interface AutomatedBill {
  id: string;
  orgId: string;
  partyId?: string | null;
  partyName?: string | null;
  name: string;
  frequency: RecurringFrequency;
  startDate: string;
  nextRunDate?: string | null;
  lastRunDate?: string | null;
  templateInvoiceData: Partial<InvoiceFormPayload>;
  isActive: boolean;
  totalRuns: number;
  maxRuns?: number | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// E-Invoice Payload (GST IRN structure)
// ---------------------------------------------------------------------------

export interface EInvoicePayload {
  version: string;
  tranDtls: {
    taxSch: "GST";
    supTyp: "B2B" | "B2C" | "EXPWP" | "EXPWOP";
    regRev: "Y" | "N";
    ecmGstin?: string;
    igstOnIntra: "N" | "Y";
  };
  docDtls: {
    typ: "INV" | "CRN" | "DBN";
    no: string;
    dt: string; // DD/MM/YYYY
  };
  sellerDtls: {
    gstin: string;
    trdNm: string;
    addr1: string;
    loc: string;
    pin: number;
    stcd: string;
  };
  buyerDtls: {
    gstin: string;
    trdNm: string;
    addr1: string;
    loc: string;
    pin: number;
    stcd: string;
    pos: string;
  };
  itemList: Array<{
    slNo: string;
    prdDesc: string;
    isServc: "Y" | "N";
    hsnCd: string;
    qty: number;
    unit: string;
    unitPrice: number;
    totAmt: number;
    discount: number;
    assAmt: number;
    gstRt: number;
    igstAmt: number;
    cgstAmt: number;
    sgstAmt: number;
    totItemVal: number;
  }>;
  valDtls: {
    assVal: number;
    cgstVal: number;
    sgstVal: number;
    igstVal: number;
    totInvVal: number;
    rndOffAmt: number;
  };
}

// ---------------------------------------------------------------------------
// Form Payloads (passed to RPCs)
// ---------------------------------------------------------------------------

export interface InvoiceItemPayload {
  itemId?: string;
  itemName: string;
  itemCode?: string;
  hsnSac?: string;
  unit: string;
  quantity: number;
  unitConversionFactor?: number;
  unitPrice: number;
  discountPct: number;
  taxRate: number; // total GST %, RPC splits CGST/SGST/IGST
}

export interface InvoiceFormPayload {
  orgId: string;
  partyId?: string;
  invoiceType: InvoiceType;
  invoiceDate: string;
  dueDate?: string;
  paymentMode?: PaymentMode;
  isInterstate: boolean;
  placeOfSupply?: string;
  reverseCharge?: boolean;
  loyaltyPointsRedeemed?: number;
  notes?: string;
  termsConditions?: string;
  referenceNo?: string;
  items: InvoiceItemPayload[];
}

export interface PurchaseBillFormPayload {
  orgId: string;
  partyId?: string;
  purchaseType: PurchaseType;
  billDate: string;
  dueDate?: string;
  supplierInvoiceNo?: string;
  paymentMode?: PaymentMode;
  isInterstate: boolean;
  placeOfSupply?: string;
  summaryNote?: string;
  notes?: string;
  referenceNo?: string;
  items: InvoiceItemPayload[];
}

// ---------------------------------------------------------------------------
// Summary / Stats
// ---------------------------------------------------------------------------

export interface SalesSummaryStats {
  totalInvoices: number;
  totalAmount: number;
  totalPaid: number;
  totalDue: number;
  overdueCount: number;
}

export interface PurchaseSummaryStats {
  totalBills: number;
  totalAmount: number;
  totalPaid: number;
  totalDue: number;
}
