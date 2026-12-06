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

const INITIAL_ACCOUNTS: BankAccount[] = []

const INITIAL_TRANSACTIONS: BankTransaction[] = []

const INITIAL_CHEQUES: ChequeEntry[] = []

const INITIAL_EXPENSES: ExpenseEntry[] = []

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
  softDeleteExpense: (expenseId: string) => ExpenseEntry | null
  restoreExpense: (expense: ExpenseEntry) => void
  softDeleteCheque: (chequeId: string) => ChequeEntry | null
  restoreCheque: (cheque: ChequeEntry) => void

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

  softDeleteExpense: (expenseId) => {
    const { expenses, accounts, transactions } = get()
    const target = expenses.find((e) => e.id === expenseId)
    if (!target) return null

    const updatedAccounts = target.accountId
      ? accounts.map((a) =>
          a.id === target.accountId
            ? { ...a, currentBalance: a.currentBalance + target.totalAmount }
            : a
        )
      : accounts

    set({
      accounts: updatedAccounts,
      expenses: expenses.filter((e) => e.id !== expenseId),
      transactions: transactions.filter(
        (t) => !(t.txnType === "expense" && t.referenceNo === target.expenseNo)
      ),
    })
    return target
  },

  restoreExpense: (expense) => {
    const { expenses, accounts, transactions } = get()
    if (expenses.some((e) => e.id === expense.id)) return

    const acc = accounts.find((a) => a.id === expense.accountId)
    let updatedAccounts = accounts
    const restoredTxns: BankTransaction[] = []

    if (acc) {
      const nextBal = acc.currentBalance - expense.totalAmount
      updatedAccounts = accounts.map((a) =>
        a.id === acc.id ? { ...a, currentBalance: nextBal } : a
      )
      restoredTxns.push({
        id: `btxn-exp-restored-${Date.now()}`,
        orgId: expense.orgId,
        accountId: acc.id,
        accountName: acc.accountName,
        txnType: "expense",
        direction: "out",
        amount: expense.totalAmount,
        runningBalance: nextBal,
        paymentMode: expense.paymentMode,
        referenceNo: expense.expenseNo,
        description: `${expense.category}: ${expense.description} (Restored)`,
        txnDate: expense.expenseDate,
        createdAt: new Date().toISOString(),
      })
    }

    set({
      accounts: updatedAccounts,
      transactions: [...restoredTxns, ...transactions],
      expenses: [
        { ...expense, accountName: expense.accountName ?? acc?.accountName ?? null },
        ...expenses,
      ],
    })
  },

  softDeleteCheque: (chequeId) => {
    const { cheques, accounts } = get()
    const target = cheques.find((c) => c.id === chequeId)
    if (!target) return null

    let updatedAccounts = accounts
    if (target.status === "cleared" && target.bankAccountId) {
      const reverseDelta = target.direction === "received" ? -target.amount : target.amount
      updatedAccounts = accounts.map((a) =>
        a.id === target.bankAccountId
          ? { ...a, currentBalance: a.currentBalance + reverseDelta }
          : a
      )
    }

    set({
      accounts: updatedAccounts,
      cheques: cheques.filter((c) => c.id !== chequeId),
    })
    return target
  },

  restoreCheque: (cheque) => {
    const { cheques, accounts } = get()
    if (cheques.some((c) => c.id === cheque.id)) return

    let updatedAccounts = accounts
    if (cheque.status === "cleared" && cheque.bankAccountId) {
      const applyDelta = cheque.direction === "received" ? cheque.amount : -cheque.amount
      updatedAccounts = accounts.map((a) =>
        a.id === cheque.bankAccountId
          ? { ...a, currentBalance: a.currentBalance + applyDelta }
          : a
      )
    }

    set({
      accounts: updatedAccounts,
      cheques: [cheque, ...cheques],
    })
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
