"use client"

import { create } from "zustand"
import type {
  BankAccount,
  BankTransaction,
  ChequeEntry,
  ChequeStatus,
} from "../types"
import type { ExpenseEntry } from "@/features/expenses/types"
import type { HeldBill, PaymentSplit } from "@/features/pos/types"

const INITIAL_ACCOUNTS: BankAccount[] = [
  {
    id: "acc-cash-1",
    orgId: "org-1",
    accountName: "Cash-in-Hand (Counter Drawer)",
    accountType: "cash",
    openingBalance: 35000,
    currentBalance: 48250,
    isDefault: true,
    isActive: true,
    createdAt: "2024-04-01T00:00:00Z",
  },
  {
    id: "acc-bank-1",
    orgId: "org-1",
    accountName: "HDFC Bank Current A/C",
    accountType: "bank",
    bankName: "HDFC Bank",
    accountNumber: "50200048291034",
    ifscCode: "HDFC0000240",
    upiId: "techmatrix.hdfc@okhdfcbank",
    openingBalance: 250000,
    currentBalance: 384620,
    isDefault: true,
    isActive: true,
    createdAt: "2024-04-01T00:00:00Z",
  },
  {
    id: "acc-bank-2",
    orgId: "org-1",
    accountName: "ICICI Business Savings",
    accountType: "bank",
    bankName: "ICICI Bank",
    accountNumber: "001805019283",
    ifscCode: "ICIC0000018",
    upiId: "techmatrix@icici",
    openingBalance: 100000,
    currentBalance: 142500,
    isDefault: false,
    isActive: true,
    createdAt: "2024-04-01T00:00:00Z",
  },
]

const INITIAL_TRANSACTIONS: BankTransaction[] = [
  {
    id: "btxn-1",
    orgId: "org-1",
    accountId: "acc-cash-1",
    accountName: "Cash-in-Hand (Counter Drawer)",
    txnType: "pos_sale",
    direction: "in",
    amount: 4850,
    runningBalance: 48250,
    paymentMode: "Cash",
    referenceNo: "POS-2411-0041",
    description: "POS Retail Checkout — Walk-in Customer",
    txnDate: "2024-11-21",
    createdAt: "2024-11-21T16:40:00Z",
  },
  {
    id: "btxn-2",
    orgId: "org-1",
    accountId: "acc-bank-1",
    accountName: "HDFC Bank Current A/C",
    txnType: "pos_sale",
    direction: "in",
    amount: 11210,
    runningBalance: 384620,
    paymentMode: "UPI",
    referenceNo: "INV-2411-0001",
    description: "UPI Settlement — Rajan Electronics",
    txnDate: "2024-11-20",
    createdAt: "2024-11-20T12:15:00Z",
  },
  {
    id: "btxn-3",
    orgId: "org-1",
    accountId: "acc-bank-1",
    accountName: "HDFC Bank Current A/C",
    txnType: "expense",
    direction: "out",
    amount: 29500,
    runningBalance: 373410,
    paymentMode: "Bank_Transfer",
    referenceNo: "EXP-2411-0001",
    description: "Rent: November Shop & Warehouse Rent",
    txnDate: "2024-11-05",
    createdAt: "2024-11-05T10:00:00Z",
  },
  {
    id: "btxn-4",
    orgId: "org-1",
    accountId: "acc-cash-1",
    accountName: "Cash-in-Hand (Counter Drawer)",
    txnType: "contra_out",
    direction: "out",
    amount: 20000,
    runningBalance: 43400,
    paymentMode: "Cash",
    referenceNo: "CNT-241118-01",
    description: "Cash deposited to HDFC Bank Current A/C",
    txnDate: "2024-11-18",
    createdAt: "2024-11-18T17:30:00Z",
  },
  {
    id: "btxn-5",
    orgId: "org-1",
    accountId: "acc-bank-1",
    accountName: "HDFC Bank Current A/C",
    txnType: "contra_in",
    direction: "in",
    amount: 20000,
    runningBalance: 393410,
    paymentMode: "Bank_Transfer",
    referenceNo: "CNT-241118-01",
    description: "Cash deposit from Counter Drawer",
    txnDate: "2024-11-18",
    createdAt: "2024-11-18T17:30:00Z",
  },
]

const INITIAL_CHEQUES: ChequeEntry[] = [
  {
    id: "chq-1",
    orgId: "org-1",
    chequeNo: "482910",
    direction: "received",
    partyName: "Priya Fashion House",
    bankAccountId: "acc-bank-1",
    bankAccountName: "HDFC Bank Current A/C",
    drawerBank: "SBI Mumbai Main",
    amount: 19500,
    chequeDate: "2024-11-20",
    status: "pending",
    notes: "Against INV-2411-0002 balance",
  },
  {
    id: "chq-2",
    orgId: "org-1",
    chequeNo: "109244",
    direction: "issued",
    partyName: "Sharma Electronics Wholesale",
    bankAccountId: "acc-bank-1",
    bankAccountName: "HDFC Bank Current A/C",
    drawerBank: "HDFC Bank",
    amount: 25000,
    chequeDate: "2024-11-19",
    status: "pending",
    notes: "Part payment for PB-2411-0002",
  },
  {
    id: "chq-3",
    orgId: "org-1",
    chequeNo: "773120",
    direction: "received",
    partyName: "MK Traders",
    bankAccountId: "acc-bank-2",
    bankAccountName: "ICICI Business Savings",
    drawerBank: "Axis Bank Pune",
    amount: 14200,
    chequeDate: "2024-11-12",
    clearingDate: "2024-11-14",
    status: "cleared",
    notes: "Cleared on schedule",
  },
]

const INITIAL_EXPENSES: ExpenseEntry[] = [
  {
    id: "exp-1",
    orgId: "org-1",
    expenseNo: "EXP-2411-0001",
    category: "Rent",
    description: "November Shop & Warehouse Rent",
    vendorName: "Kulkarni Properties LLP",
    vendorGstin: "27AABCK8812R1Z4",
    baseAmount: 25000,
    hasGstItc: true,
    gstRate: 18,
    gstAmount: 4500,
    totalAmount: 29500,
    paymentMode: "Bank_Transfer",
    accountId: "acc-bank-1",
    accountName: "HDFC Bank Current A/C",
    expenseDate: "2024-11-05",
    receiptRef: "RENT-NOV-24",
    createdAt: "2024-11-05T10:00:00Z",
  },
  {
    id: "exp-2",
    orgId: "org-1",
    expenseNo: "EXP-2411-0002",
    category: "Electricity",
    description: "Adani Electricity Commercial Meter Bill",
    vendorName: "Adani Electricity Mumbai",
    baseAmount: 6420,
    hasGstItc: false,
    gstRate: 0,
    gstAmount: 0,
    totalAmount: 6420,
    paymentMode: "UPI",
    accountId: "acc-bank-1",
    accountName: "HDFC Bank Current A/C",
    expenseDate: "2024-11-10",
    receiptRef: "AEML-99281",
    createdAt: "2024-11-10T11:30:00Z",
  },
  {
    id: "exp-3",
    orgId: "org-1",
    expenseNo: "EXP-2411-0003",
    category: "Packaging",
    description: "Corrugated Boxes, Bubble Wrap & Thermal Paper Rolls",
    vendorName: "PackRight India Pvt Ltd",
    vendorGstin: "27AABCP4412M1Z9",
    baseAmount: 4200,
    hasGstItc: true,
    gstRate: 12,
    gstAmount: 504,
    totalAmount: 4704,
    paymentMode: "Cash",
    accountId: "acc-cash-1",
    accountName: "Cash-in-Hand (Counter Drawer)",
    expenseDate: "2024-11-14",
    receiptRef: "PR-8821",
    createdAt: "2024-11-14T15:20:00Z",
  },
  {
    id: "exp-4",
    orgId: "org-1",
    expenseNo: "EXP-2411-0004",
    category: "Salaries",
    description: "Staff Mid-Month Advance — Store Counter & Stock Team",
    vendorName: "Internal Payroll",
    baseAmount: 32000,
    hasGstItc: false,
    gstRate: 0,
    gstAmount: 0,
    totalAmount: 32000,
    paymentMode: "Bank_Transfer",
    accountId: "acc-bank-2",
    accountName: "ICICI Business Savings",
    expenseDate: "2024-11-15",
    receiptRef: "SAL-NOV-ADV",
    createdAt: "2024-11-15T18:00:00Z",
  },
]

interface OperationsState {
  hydratedOrgId: string | null
  accounts: BankAccount[]
  transactions: BankTransaction[]
  cheques: ChequeEntry[]
  expenses: ExpenseEntry[]
  heldBills: HeldBill[]

  // Multi-tenant hydration
  hydrateOrgOperations: (
    orgId: string,
    payload: {
      accounts: BankAccount[]
      transactions: BankTransaction[]
      cheques: ChequeEntry[]
      expenses: ExpenseEntry[]
    }
  ) => void
  resetToDemoOperations: () => void

  // Banking mutations
  addAccount: (account: Omit<BankAccount, "id" | "createdAt">) => void
  recordContraTransfer: (params: {
    fromAccountId: string
    toAccountId: string
    amount: number
    txnDate: string
    referenceNo?: string
    notes?: string
  }) => { referenceNo: string }
  addCheque: (cheque: Omit<ChequeEntry, "id" | "status" | "bankAccountName">) => void
  updateChequeStatus: (chequeId: string, status: ChequeStatus) => void

  // Expense mutations (debits linked Cash/Bank account)
  addExpense: (expense: Omit<ExpenseEntry, "id" | "expenseNo" | "createdAt" | "accountName">) => ExpenseEntry

  // POS mutations (credits split Cash/Bank accounts)
  recordPOSCheckoutSplits: (params: {
    invoiceNo: string
    customerName: string
    splits: PaymentSplit[]
    date: string
  }) => void
  holdPOSBill: (bill: Omit<HeldBill, "id" | "heldAt">) => void
  removeHeldBill: (id: string) => void
}

export const useOperationsStore = create<OperationsState>((set, get) => ({
  hydratedOrgId: null,
  accounts: INITIAL_ACCOUNTS,
  transactions: INITIAL_TRANSACTIONS,
  cheques: INITIAL_CHEQUES,
  expenses: INITIAL_EXPENSES,
  heldBills: [],

  hydrateOrgOperations: (orgId, payload) =>
    set({
      hydratedOrgId: orgId,
      accounts: payload.accounts,
      transactions: payload.transactions,
      cheques: payload.cheques,
      expenses: payload.expenses,
    }),

  resetToDemoOperations: () =>
    set({
      hydratedOrgId: null,
      accounts: INITIAL_ACCOUNTS,
      transactions: INITIAL_TRANSACTIONS,
      cheques: INITIAL_CHEQUES,
      expenses: INITIAL_EXPENSES,
    }),

  addAccount: (account) => {
    const newAcc: BankAccount = {
      ...account,
      id: `acc-${Date.now()}`,
      createdAt: new Date().toISOString(),
    }
    set((s) => ({ accounts: [...s.accounts, newAcc] }))
  },

  recordContraTransfer: ({ fromAccountId, toAccountId, amount, txnDate, referenceNo, notes }) => {
    const refNo = referenceNo?.trim() || `CNT-${Date.now().toString().slice(-6)}`
    const { accounts } = get()
    const fromAcc = accounts.find((a) => a.id === fromAccountId)
    const toAcc = accounts.find((a) => a.id === toAccountId)
    if (!fromAcc || !toAcc) return { referenceNo: refNo }

    const nextFromBal = fromAcc.currentBalance - amount
    const nextToBal = toAcc.currentBalance + amount

    const outTxn: BankTransaction = {
      id: `btxn-${Date.now()}-out`,
      orgId: fromAcc.orgId,
      accountId: fromAcc.id,
      accountName: fromAcc.accountName,
      txnType: "contra_out",
      direction: "out",
      amount,
      runningBalance: nextFromBal,
      paymentMode: fromAcc.accountType === "cash" ? "Cash" : "Bank_Transfer",
      referenceNo: refNo,
      description: notes || `Contra transfer to ${toAcc.accountName}`,
      txnDate,
      createdAt: new Date().toISOString(),
    }

    const inTxn: BankTransaction = {
      id: `btxn-${Date.now()}-in`,
      orgId: toAcc.orgId,
      accountId: toAcc.id,
      accountName: toAcc.accountName,
      txnType: "contra_in",
      direction: "in",
      amount,
      runningBalance: nextToBal,
      paymentMode: toAcc.accountType === "cash" ? "Cash" : "Bank_Transfer",
      referenceNo: refNo,
      description: notes || `Contra transfer from ${fromAcc.accountName}`,
      txnDate,
      createdAt: new Date().toISOString(),
    }

    set((s) => ({
      accounts: s.accounts.map((a) =>
        a.id === fromAccountId
          ? { ...a, currentBalance: nextFromBal }
          : a.id === toAccountId
            ? { ...a, currentBalance: nextToBal }
            : a
      ),
      transactions: [inTxn, outTxn, ...s.transactions],
    }))

    return { referenceNo: refNo }
  },

  addCheque: (cheque) => {
    const acc = get().accounts.find((a) => a.id === cheque.bankAccountId)
    const newChq: ChequeEntry = {
      ...cheque,
      id: `chq-${Date.now()}`,
      bankAccountName: acc?.accountName ?? "Bank Account",
      status: "pending",
    }
    set((s) => ({ cheques: [newChq, ...s.cheques] }))
  },

  updateChequeStatus: (chequeId, status) => {
    const { cheques, accounts } = get()
    const chq = cheques.find((c) => c.id === chequeId)
    if (!chq || chq.status === "cleared") return

    let newTxns: BankTransaction[] = []
    let updatedAccounts = accounts

    if (status === "cleared") {
      const targetAcc = accounts.find((a) => a.id === chq.bankAccountId)
      if (targetAcc) {
        const delta = chq.direction === "received" ? chq.amount : -chq.amount
        const newBal = targetAcc.currentBalance + delta
        updatedAccounts = accounts.map((a) =>
          a.id === targetAcc.id ? { ...a, currentBalance: newBal } : a
        )
        newTxns = [
          {
            id: `btxn-chq-${Date.now()}`,
            orgId: chq.orgId,
            accountId: targetAcc.id,
            accountName: targetAcc.accountName,
            txnType: chq.direction === "received" ? "cheque_in" : "cheque_out",
            direction: chq.direction === "received" ? "in" : "out",
            amount: chq.amount,
            runningBalance: newBal,
            paymentMode: "Cheque",
            referenceNo: `CHQ-${chq.chequeNo}`,
            description: `Cheque ${chq.direction === "received" ? "cleared from" : "paid to"} ${chq.partyName}`,
            txnDate: new Date().toISOString().split("T")[0],
            createdAt: new Date().toISOString(),
          },
        ]
      }
    }

    set((s) => ({
      accounts: updatedAccounts,
      transactions: [...newTxns, ...s.transactions],
      cheques: s.cheques.map((c) =>
        c.id === chequeId
          ? {
              ...c,
              status,
              clearingDate:
                status === "cleared" ? new Date().toISOString().split("T")[0] : c.clearingDate,
            }
          : c
      ),
    }))
  },

  addExpense: (expense) => {
    const { accounts, expenses } = get()
    const acc = accounts.find((a) => a.id === expense.accountId)
    const expNo = `EXP-2411-${String(expenses.length + 1).padStart(4, "0")}`
    const entry: ExpenseEntry = {
      ...expense,
      id: `exp-${Date.now()}`,
      expenseNo: expNo,
      accountName: acc?.accountName ?? null,
      createdAt: new Date().toISOString(),
    }

    let updatedAccounts = accounts
    const newTxns: BankTransaction[] = []

    if (acc) {
      const nextBal = acc.currentBalance - entry.totalAmount
      updatedAccounts = accounts.map((a) =>
        a.id === acc.id ? { ...a, currentBalance: nextBal } : a
      )
      newTxns.push({
        id: `btxn-exp-${Date.now()}`,
        orgId: entry.orgId,
        accountId: acc.id,
        accountName: acc.accountName,
        txnType: "expense",
        direction: "out",
        amount: entry.totalAmount,
        runningBalance: nextBal,
        paymentMode: entry.paymentMode,
        referenceNo: expNo,
        description: `${entry.category}: ${entry.description}`,
        txnDate: entry.expenseDate,
        createdAt: new Date().toISOString(),
      })
    }

    set((s) => ({
      accounts: updatedAccounts,
      transactions: [...newTxns, ...s.transactions],
      expenses: [entry, ...s.expenses],
    }))

    return entry
  },

  recordPOSCheckoutSplits: ({ invoiceNo, customerName, splits, date }) => {
    const { accounts } = get()
    const updatedAccounts = [...accounts]
    const newTxns: BankTransaction[] = []

    splits.forEach((split, idx) => {
      if (split.amount <= 0) return
      const accIdx = updatedAccounts.findIndex((a) => a.id === split.accountId)
      if (accIdx === -1) return
      const nextBal = updatedAccounts[accIdx].currentBalance + split.amount
      updatedAccounts[accIdx] = {
        ...updatedAccounts[accIdx],
        currentBalance: nextBal,
      }
      newTxns.push({
        id: `btxn-pos-${Date.now()}-${idx}`,
        orgId: updatedAccounts[accIdx].orgId,
        accountId: updatedAccounts[accIdx].id,
        accountName: updatedAccounts[accIdx].accountName,
        txnType: "pos_sale",
        direction: "in",
        amount: split.amount,
        runningBalance: nextBal,
        paymentMode: split.mode,
        referenceNo: invoiceNo,
        description: `POS Sale (${split.mode.replace("_", " ")}) — ${customerName}`,
        txnDate: date,
        createdAt: new Date().toISOString(),
      })
    })

    set((s) => ({
      accounts: updatedAccounts,
      transactions: [...newTxns, ...s.transactions],
    }))
  },

  holdPOSBill: (bill) => {
    const entry: HeldBill = {
      ...bill,
      id: `hold-${Date.now()}`,
      heldAt: new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    }
    set((s) => ({ heldBills: [entry, ...s.heldBills] }))
  },

  removeHeldBill: (id) => {
    set((s) => ({ heldBills: s.heldBills.filter((b) => b.id !== id) }))
  },
}))
