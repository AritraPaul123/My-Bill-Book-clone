-- =============================================================================
-- Production Fresh-Start Cleanup Script (`clean_production_database.sql`)
-- WARNING: Permanently truncates all transactional, demo, and test rows so
-- your RJ Tech Supabase database starts 100% fresh for production.
-- Safe & Idempotent: Automatically skips any table that does not exist.
-- =============================================================================

BEGIN;

-- Temporarily allow hard deletes during production reset (bypasses soft-delete guard triggers)
SET LOCAL app.allow_hard_delete = 'true';

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'audit_logs',
    'user_activity_logs',
    'subscription_payments',
    'backup_snapshots',
    'backup_schedules',
    'payroll_runs',
    'staff_attendance',
    'attendance_logs',
    'attendance_regularizations',
    'regularization_requests',
    'org_holidays',
    'shift_policies',
    'automated_bills',
    'cheques',
    'bank_transactions',
    'bank_accounts',
    'expenses',
    'ledger_entries',
    'purchase_bill_items',
    'purchase_bills',
    'invoice_items',
    'invoices',
    'online_orders',
    'items',
    'categories',
    'parties',
    'staff_invitations',
    'organization_members',
    'staff_categories',
    'retailer_branches',
    'super_admin_areas',
    'organizations',
    'platform_admins',
    'platform_areas'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('TRUNCATE TABLE %I RESTART IDENTITY CASCADE', tbl);
    END IF;
  END LOOP;

  IF to_regclass('public.platform_settings') IS NOT NULL THEN
    UPDATE platform_settings
    SET
      platform_name = 'RJ Tech',
      platform_tagline = 'Multi-Tenant SaaS Billing, Inventory & Business Management',
      maintenance_mode = FALSE,
      announcement_banner = NULL,
      updated_at = NOW()
    WHERE id = 1;
  END IF;
END $$;

COMMIT;
