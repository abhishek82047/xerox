-- Scan2Print Multi-Tenant SaaS Database Schema
-- Migration 0001: Core tables, enums, constraints, and indexes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('customer', 'shop_owner', 'shop_staff', 'super_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE shop_status AS ENUM ('pending', 'active', 'suspended', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM (
    'CREATED',
    'UPLOADED',
    'CONFIGURED',
    'PAYMENT_PENDING',
    'PAID',
    'QUEUED',
    'CLAIMED',
    'PRINT_SUBMITTED',
    'COMPLETED',
    'FAILED',
    'CANCELLED',
    'REFUND_PENDING',
    'REFUNDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_method AS ENUM ('razorpay_upi', 'razorpay_card', 'razorpay_netbanking', 'razorpay_online', 'cash_counter');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM ('created', 'authorized', 'captured', 'failed', 'refund_pending', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE subscription_status AS ENUM ('trialing', 'active', 'past_due', 'cancelled', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Users (extends auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role user_role NOT NULL DEFAULT 'shop_owner',
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'hi')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Subscription Plans
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL CHECK (code IN ('free_trial', 'basic', 'pro', 'business')),
  name TEXT NOT NULL,
  description TEXT,
  price_monthly_paise INTEGER NOT NULL DEFAULT 0 CHECK (price_monthly_paise >= 0),
  max_printers INTEGER NOT NULL DEFAULT 1,
  max_monthly_orders INTEGER NOT NULL DEFAULT 200,
  auto_print_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  custom_branding_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  priority_support BOOLEAN NOT NULL DEFAULT FALSE,
  trial_days INTEGER NOT NULL DEFAULT 14,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Shops
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]+$'),
  name TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status shop_status NOT NULL DEFAULT 'pending',
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  logo_url TEXT,
  brand_color TEXT NOT NULL DEFAULT '#0f172a',
  address TEXT,
  city TEXT,
  phone TEXT,
  opening_hours JSONB NOT NULL DEFAULT '{"mon_sat":"09:00-21:00","sun":"10:00-18:00"}'::jsonb,
  auto_print_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  max_upload_size_mb INTEGER NOT NULL DEFAULT 20 CHECK (max_upload_size_mb BETWEEN 1 AND 100),
  max_copies_per_order INTEGER NOT NULL DEFAULT 50 CHECK (max_copies_per_order BETWEEN 1 AND 500),
  completed_retention_minutes INTEGER NOT NULL DEFAULT 0 CHECK (completed_retention_minutes >= 0),
  failed_retention_minutes INTEGER NOT NULL DEFAULT 60 CHECK (failed_retention_minutes >= 5),
  razorpay_account_id TEXT, -- For Razorpay Route / linked merchant settlement
  qr_code_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shops_slug ON public.shops(slug);
CREATE INDEX IF NOT EXISTS idx_shops_owner ON public.shops(owner_id);

-- 4. Shop Members (tenant RBAC)
CREATE TABLE IF NOT EXISTS public.shop_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'operator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_shop_members_user ON public.shop_members(user_id);

-- 5. Subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status subscription_status NOT NULL DEFAULT 'trialing',
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  trial_ends_at TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_shop ON public.subscriptions(shop_id);

-- 6. Print Agent Devices (Windows Local Print Agent)
CREATE TABLE IF NOT EXISTS public.print_agent_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,
  machine_fingerprint TEXT NOT NULL,
  token_hash TEXT NOT NULL, -- SHA-256 of revocable device secret
  pairing_code TEXT,
  pairing_expires_at TIMESTAMPTZ,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  last_heartbeat_at TIMESTAMPTZ,
  agent_version TEXT,
  os_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_devices_shop ON public.print_agent_devices(shop_id);

-- 7. Printers
CREATE TABLE IF NOT EXISTS public.printers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  agent_device_id UUID REFERENCES public.print_agent_devices(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  system_name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_online BOOLEAN NOT NULL DEFAULT TRUE,
  supports_color BOOLEAN NOT NULL DEFAULT FALSE,
  supports_duplex BOOLEAN NOT NULL DEFAULT TRUE,
  supported_sizes TEXT[] NOT NULL DEFAULT ARRAY['A4', 'A5', 'Legal'],
  spooler_status TEXT NOT NULL DEFAULT 'ready',
  last_status_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_printers_shop ON public.printers(shop_id);

-- 8. Pricing Rules (per shop)
CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  paper_size TEXT NOT NULL CHECK (paper_size IN ('A4', 'A3', 'A5', 'Legal')),
  color_mode TEXT NOT NULL CHECK (color_mode IN ('bw', 'color')),
  duplex_mode TEXT NOT NULL CHECK (duplex_mode IN ('single', 'double')),
  price_per_page_paise INTEGER NOT NULL CHECK (price_per_page_paise >= 0),
  bulk_threshold_pages INTEGER DEFAULT 20,
  bulk_price_per_page_paise INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, paper_size, color_mode, duplex_mode)
);

CREATE INDEX IF NOT EXISTS idx_pricing_rules_shop ON public.pricing_rules(shop_id);

-- 9. Print Orders
CREATE TABLE IF NOT EXISTS public.print_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  printer_id UUID REFERENCES public.printers(id) ON DELETE SET NULL,
  customer_session_token TEXT NOT NULL, -- anonymous customer tracking token
  customer_name TEXT,
  customer_phone TEXT,
  status order_status NOT NULL DEFAULT 'CREATED',
  print_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_pages INTEGER NOT NULL DEFAULT 1 CHECK (total_pages >= 1),
  copies INTEGER NOT NULL DEFAULT 1 CHECK (copies >= 1),
  amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_paise >= 0),
  payment_method payment_method,
  cash_approved_by UUID REFERENCES public.users(id),
  cash_approved_at TIMESTAMPTZ,
  consent_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  failure_reason TEXT,
  files_purged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_print_orders_shop_status ON public.print_orders(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_print_orders_session ON public.print_orders(customer_session_token);

-- 10. Order Files (purged automatically from Storage & DB when order is COMPLETED)
CREATE TABLE IF NOT EXISTS public.order_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.print_orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  storage_bucket TEXT NOT NULL DEFAULT 'print-documents',
  storage_path TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  page_count INTEGER NOT NULL DEFAULT 1 CHECK (page_count >= 1),
  checksum_sha256 TEXT NOT NULL,
  is_print_ready_pdf BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_files_order ON public.order_files(order_id);
CREATE INDEX IF NOT EXISTS idx_order_files_expires ON public.order_files(expires_at);

-- 11. Print Jobs (Atomic queue for Windows Print Agent)
CREATE TABLE IF NOT EXISTS public.print_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE NOT NULL REFERENCES public.print_orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  printer_id UUID REFERENCES public.printers(id) ON DELETE SET NULL,
  agent_device_id UUID REFERENCES public.print_agent_devices(id) ON DELETE SET NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  status order_status NOT NULL DEFAULT 'QUEUED',
  lease_token UUID,
  lease_expires_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  spooler_job_id TEXT,
  error_message TEXT,
  claimed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_print_jobs_queue ON public.print_jobs(shop_id, status, created_at);

-- 12. Job Events (State transition log)
CREATE TABLE IF NOT EXISTS public.job_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.print_jobs(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.print_orders(id) ON DELETE CASCADE,
  from_status order_status,
  to_status order_status NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'shopkeeper', 'agent', 'system', 'webhook')),
  actor_id TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_events_order ON public.job_events(order_id, created_at);

-- 13. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.print_orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay', 'cash')),
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  razorpay_signature TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  method payment_method NOT NULL,
  status payment_status NOT NULL DEFAULT 'created',
  webhook_event_id TEXT UNIQUE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_shop ON public.payments(shop_id);

-- 14. Refunds
CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.print_orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  razorpay_refund_id TEXT UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  initiated_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Audit Logs (Never store PII/Aadhaar/PAN/document images)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_shop ON public.audit_logs(shop_id, created_at DESC);
