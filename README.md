# myBillBook Clone — Production-Grade Indian GST ERP, Billing, POS & Payroll Platform

A full-stack, multi-tenant Indian GST ERP, billing, inventory, retail POS, e-commerce storefront, and geo-fenced payroll web application built with **Next.js 16 (App Router + Turbopack)**, **TypeScript**, **Tailwind CSS v4**, **shadcn/ui**, and **Supabase (PostgreSQL + Row-Level Security + Atomic Stored Procedures)**.

---

## About the Software

**myBillBook Clone** is engineered for Indian SMEs, wholesalers, distributors, and retail stores that need GST-compliant invoicing, accurate multi-unit stock control, customer/supplier ledgers, bank & cash treasury management, online storefront orders, and staff payroll — all inside a fast, mobile-responsive web application.

Unlike simple CRUD billing apps, every critical financial and inventory workflow is protected by:
- **Strict Role-Based Price Masking (Zero Leakage):** Real `purchase_price`, `pack_purchase_price`, and exact profit margins are masked strictly on the server (`SECURITY DEFINER` Postgres RPCs + Server Actions) for non-admin roles (`salesman`, `stock_manager`, `partner`, `delivery_boy`). Optional `dummy_purchase_price` bargaining guides can be toggled per organization.
- **Atomic PostgreSQL RPC Transactions:** Sales invoices, POS checkouts, purchase bills, contra transfers, invoice edits/reversals, and bulk item operations execute inside atomic database transactions with deadlock-free sorted `FOR UPDATE` row locks, race-free `invoice_sequences`, and idempotency keys — eliminating stock drift, negative overselling, and duplicate bill numbers under concurrent checkouts.
- **Zero-Paisa-Drift Indian GST Engine:** Handles intra-state CGST + SGST, inter-state IGST, UTGST, SEZ/LUT supplies, Reverse Charge (RCM), Credit Notes, Debit Notes, and GSP/NIC E-Invoicing IRN/QR payloads.
- **100% Free-Plan Data Safety & PITR:** Append-only immutable audit logs, soft-deletes with Recycle Bin recovery, automated JSON/CSV backup snapshots, and Audit-Log Point-in-Time Recovery (PITR) rollback without requiring paid Supabase Pro add-ons.

---

## Core Modules & Custom Enhancements (17 Integrated Modules)

### 1. Executive Dashboard & Real-Time Analytics
- Live KPI cards (Sales, Purchases, Net Receivables/Payables, Cash & Bank liquidity, Low Stock alerts) with role-aware profit masking.
- Revenue vs. Purchase trend charts (Recharts) and actionable quick-billing shortcuts.

### 2. Items & Inventory (with Bulk Ops, Storefront Toggle & Pack-to-Unit System)
- **3-Level Nested Category Tree:** Category → Subcategory → 3rd-Level Sub-subcategory.
- **Online E-Commerce Portal Toggle:** Dedicated switch during item creation/edit AND inline quick-toggle directly in the Items table to publish or hide any product on the public storefront (`/store/[slug]`).
- **Bulk Product Add:** Multi-row inline quick-add grid **plus** CSV bulk upload with downloadable sample CSV template (atomic `bulk_upsert_items` RPC, up to 500 items per batch).
- **Bulk Edit & Bulk Soft-Delete:** Multi-row checkbox selection with floating Bulk Action Bar to update GST rates, Online Portal visibility, pack ratios, low-stock alerts, or percentage sale price adjustments (`bulk_update_items`), or move selected items to the Recycle Bin (`bulk_soft_delete_items`).
- **Wholesale Pack Purchase → Individual Piece Sale System:** Configure a bulk purchase pack unit (`BOX`, `CARTON`, `PACK`, `CASE`, `DOZEN`, `BAG`) and `units_per_pack` (e.g., `1 CARTON = 24 PCS`). Inventory always tracks stock in individual base units (`PCS`) and displays smart pack breakdowns (e.g., `72 PCS — 3 CARTON × 24 PCS` or `45 PCS — 4 BOX + 5 PCS loose`).

### 3. Parties (Customers & Suppliers)
- Unified Customer, Supplier, and Both profiles with GSTIN validation, credit limits, opening balances, and statement of ledger modals.
- **Multiple Phone Numbers per Customer:** Store primary phone + unlimited labeled additional numbers (`WhatsApp`, `Alternate`, `Office`, `Accounts`, `Warehouse`, `Mobile`).
- **Customer Soft-Delete:** Admins can safely delete customers/suppliers with balance warnings while preserving historical invoices and ledger entries in the Recycle Bin.
- **Customer Tiers, Custom Pricing & Loyalty Cashback:** VIP / Investor / Regular / One-time tiers, per-item custom price overrides, and atomic loyalty point earning & redemption.

### 4. Sales & GST Invoicing
- Tax Invoices, Quotations, Delivery Challans, and Sales Returns / Credit Notes.
- **Individual Piece or Full-Pack Selling:** Pick pack-purchased items from inventory and bill per individual unit (`PCS`, ×1) by default — or switch to sell a full pack (`CARTON`, ×24) with atomic stock deduction.
- **A4 GST Tax Invoice PDF & 80mm Thermal Receipt Printing** with UPI QR payment codes (`@react-pdf/renderer` + `qrcode`).
- Optimistic Concurrency Control (`expected_revision_no`) preventing silent overwrites during simultaneous admin edits.

### 5. Purchases & Bulk Pack Unpacking
- Purchase Bills, Purchase Orders, and Purchase Returns with prominent **Quick-View Purchase Notes**.
- **Bulk / Pack Purchase Converter:** Purchase wholesale packs (e.g., `5 CARTON × 24 PCS/CARTON = +120 PCS` atomically added to stock) with live per-piece effective cost preview (`₹10,800 / 24 = ₹450.00 / PCS`) and automatic unit-cost sync.

### 6. Retail POS Billing Terminal
- Fast barcode/SKU scanning, category tabs, keyboard shortcuts (`F1`–`F10`), Hold/Resume bills, split Cash/UPI/Card payments, loyalty redemption, and instant 80mm thermal receipts.

### 7. Public Online Storefront (`/store/[slug]`) & `/online-orders` Admin Console
- Unauthenticated public catalog showing only items marked **Show in Online E-Commerce Portal**, with shopping cart, COD/UPI checkout, and WhatsApp order confirmation.
- Admin & Delivery fulfillment console (`/online-orders`) to review, confirm, ship, deliver, cancel, or convert incoming storefront orders into GST Sales Invoices in one click.

### 8. Unlimited Staff, Delivery Boy Role & Custom Staff Category Builder
- **6 Built-in System Roles:** `super_admin`, `admin`, `partner`, `stock_manager`, `salesman`, and **`delivery_boy`** (authorized for order dispatch & delivery updates on `/online-orders`, with purchase prices strictly masked).
- **Custom Staff Category Builder:** Create reusable custom staff categories (e.g., *Delivery Rider*, *POS Counter Cashier*, *Warehouse Supervisor*) with badge colors, base roles, and granular selectable module access checkboxes.
- **Custom Staff Add / Invite System:** Assign either a built-in role or custom staff category AND fine-tune per-staff selectable access checkboxes during staff creation, generating secure `/invite/[token]` onboarding links.

### 9. Staff Attendance (Geo-Fenced) & Payroll Payouts
- Server-side Haversine GPS geofence verification, shift schedules, holidays, anti-spoof checks, and automated monthly/hourly payroll computation.
- **Verified Salary Disbursement:** Live NPCI UPI QR codes, RazorpayX API v1 payouts with HMAC webhook status tracking (`/api/webhooks/razorpayx`), and Bank NEFT bulk CSV export.

### 10. Cash, Bank, Cheques & Contra Transfers
- Multi-account Cash/Bank ledger, Cheque clearance lifecycle (Pending → Cleared / Bounced), and deadlock-free overdraft-safe Contra Transfers.

### 11. Expenses, Automated Recurring Bills, E-Invoicing, Marketing, Accounting & Reports
- GST/non-GST expense tracking, automated recurring billing templates, NIC/GSP E-Invoice IRN & QR generation, SMS/WhatsApp marketing campaigns, Double-Entry Accounting (Trial Balance, P&L, Balance Sheet), GSTR-1/GSTR-3B/Daybook/Party/Item reports with CSV/Excel/PDF exports, and built-in GST/Profit/EMI business calculators.

---

## Security, Concurrency & Observability

- **Authentication & Multi-Tenancy:** Supabase SSR Auth (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`, `/auth/callback`) with multi-business switching and Postgres Row-Level Security (`org_id IN (SELECT get_user_org_ids())`).
- **Defense-in-Depth Input & RBAC Guardrails:** Sliding-window rate limiting on auth & API routes (`src/proxy.ts`), DB-verified `verifyServerOrgRole()` on every Server Action, storage-level `CHECK` constraints, and DB trigger discount caps (`salesman <= 25%`, `partner <= 50%`, `admin/super_admin <= 100%`).
- **Observability & Health:** Startup environment validation (`src/lib/env.ts` + `src/instrumentation.ts`), redacted structured error logging (`system_error_logs` + `/api/telemetry/error`), live `/api/health` endpoint, HSTS/CSP security headers, and PWA offline support.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| Framework | Next.js 16.4 (App Router, Turbopack), React 19, TypeScript (strict) |
| Styling & UI | Tailwind CSS v4, shadcn/ui (Base UI), Lucide Icons |
| Tables & Forms | `@tanstack/react-table` v8, `react-hook-form`, Zod v4 |
| State & Data | Zustand, `@tanstack/react-query`, `@supabase/ssr` |
| Visualization & Docs | Recharts, `@react-pdf/renderer`, `qrcode` |
| Database | PostgreSQL (Supabase) — 20 idempotent SQL migrations (`001`–`020`) |

---

## Project Structure (Modular Feature-Folder Architecture)

```text
src/
├── app/                   # Next.js App Router routes (36 routes + API endpoints)
├── components/            # Shared UI primitives, <DataTable/>, AppShell, Sidebar
├── features/              # Feature-scoped modules (components, hooks, schemas, actions, types)
│   ├── accounting/        ├── auth/              ├── backups/
│   ├── banking/           ├── dashboard/         ├── e-invoicing/
│   ├── expenses/          ├── items/             ├── marketing/
│   ├── online-orders/     ├── parties/           ├── payroll/
│   ├── pos/               ├── reports/           ├── settings/
│   ├── support/           ├── tools/             └── transactions/
└── lib/                   # Supabase SSR clients, formatINR(), security guards, observability
supabase/
└── migrations/            # 001_core_schema.sql through 020_delivery_custom_staff_bulk_pack_units.sql
```

---

## Getting Started

### 1. Prerequisites
- Node.js 20+
- A [Supabase](https://supabase.com/) project (Free tier is fully supported)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
```bash
cp .env.example .env.local
```

Required variables:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```
Optional integrations (see [DEPLOYMENT.md](./DEPLOYMENT.md)): RazorpayX payouts, Twilio SMS/WhatsApp, NIC/GSP E-Invoicing, and Cron backup secret.

### 4. Apply Database Migrations
Run the SQL migrations in `supabase/migrations/` in numerical order (`001` through `020`) via the Supabase SQL Editor or Supabase CLI:
```bash
supabase db push
```

### 5. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). You can browse immediately in Demo Mode (with role switcher in the top-right profile menu) or sign up to create a live multi-tenant organization.

### 6. Build & Production Deployment
```bash
npx tsc --noEmit
npx eslint src/ --quiet
npm run build
```
For full Vercel deployment, custom domain/SSL setup, cron backups, and observability details, see [DEPLOYMENT.md](./DEPLOYMENT.md).
