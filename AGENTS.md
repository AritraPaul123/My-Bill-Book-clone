# AGENTS.md - Architecture & Engineering Rules for myBillBook Clone

This document governs the engineering standards, security rules, and architectural patterns for this repository. Every agent and contributor must strictly follow these rules for all future prompts and implementations:

---

## 1. Modular Feature-Folder Architecture

All features and modules must reside under:
`src/features/<module>/`

Each module directory should strictly contain:
- `components/` - Module-specific UI components
- `hooks/` - Module-specific React hooks
- `schemas/` - Zod validation schemas
- `actions/` - Server Actions / Data fetching logic
- `types/` - TypeScript interface and type declarations

Shared components (like `<DataTable/>`, UI primitives, layout wrappers) belong in `src/components/`.
Shared utilities belong in `src/lib/`.
Database clients and Supabase server/browser wrappers belong in `src/lib/supabase/`.

---

## 2. Security & Role-Based Price Masking Rules (Zero Leakage)

1. **Role Hierarchy**:
   - `super_admin`: Full access to real purchase price, profits, margins, system settings, staff.
   - `admin`: Full access to business operations, purchase prices, profits.
   - `salesman`, `stock_manager`, `partner`, etc.: Restricted roles.
2. **Never Leak `purchase_price`**:
   - Under no circumstances should real `purchase_price` or derived exact profit margins be transmitted to clients for non-admin roles (`salesman`, `stock_manager`, `partner`).
   - Server-side queries (Server Actions, Supabase queries, API routes) must mask `purchase_price` as `null` or omit it completely when the requesting user is not a verified `admin` or `super_admin`.
   - If organization settings have `show_dummy_purchase_price` enabled, conditionally return `dummy_purchase_price` (or an approximate base margin price) for salesmen to enable bargaining, without revealing the actual invoice cost.
   - Never rely on client-side CSS/React hiding alone. Data masking must be enforced strictly server-side before returning JSON payloads.

---

## 3. Transaction & Inventory Mutation Integrity (Atomic Postgres RPC)

1. **Atomic Execution**:
   - Every financial transaction (Sales Invoices, Purchase Bills, Returns, Cash/Bank transfers) and inventory adjustment must execute atomically via Postgres RPC functions (stored procedures) or strict database transactions.
2. **Zero Drift**:
   - Never update stock balance and financial ledgers via multiple independent client-side mutations.
   - All stock level increments/decrements, customer/vendor balance updates, and journal entries must be written within a single database transaction rollback boundary to prevent ledger or stock drift.

---

## 4. Currency & Number Formatting (INR / Indian Standard)

1. **Standard Currency**:
   - All financial and currency values must format in Indian Rupee (**₹**) using Indian numbering conventions (`en-IN`, e.g., ₹1,00,000.00).
2. **Helper Function**:
   - Always use the centralized utility `formatINR(amount, options)` from `src/lib/utils.ts` or `src/lib/currency.ts`. Never perform ad-hoc `.toLocaleString()` formatting inconsistently.

---

## 5. Reusable Data Table Standard (`<DataTable/>`)

Every tabular list (Invoices, Items, Parties, Transactions, Expenses, Ledgers) must use the standardized, reusable `<DataTable/>` wrapper component built with `@tanstack/react-table`.
Mandatory features in `<DataTable/>`:
- Column sorting (ascending/descending with clear indicators)
- Global search / filter input
- Page-size selector with options: `10`, `25`, `50`, `100` rows per page
- Accessible Previous / Next pagination with current page & total page indicators
- Responsive horizontal scroll container for mobile screens
