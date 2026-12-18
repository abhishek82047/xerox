-- Scan2Print Migration 0002: Row Level Security, Atomic Job Claiming & Auto-Deletion

-- Helper functions for RLS
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'super_admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_shop_member(target_shop_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.shop_members
    WHERE shop_id = target_shop_id AND user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.shops
    WHERE id = target_shop_id AND owner_id = auth.uid()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Enable RLS on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_agent_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.printers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Users policies
CREATE POLICY users_self_select ON public.users
  FOR SELECT USING (id = auth.uid() OR public.is_super_admin());
CREATE POLICY users_self_update ON public.users
  FOR UPDATE USING (id = auth.uid());

-- Subscription plans: readable by all authenticated & public, writable by super_admin
CREATE POLICY plans_public_read ON public.subscription_plans
  FOR SELECT USING (is_active = TRUE OR public.is_super_admin());
CREATE POLICY plans_admin_all ON public.subscription_plans
  FOR ALL USING (public.is_super_admin());

-- Shops: active shops readable publicly for QR portal; members & admin manage
CREATE POLICY shops_public_read ON public.shops
  FOR SELECT USING (status = 'active' OR public.is_shop_member(id) OR public.is_super_admin());
CREATE POLICY shops_owner_update ON public.shops
  FOR UPDATE USING (owner_id = auth.uid() OR public.is_super_admin());
CREATE POLICY shops_admin_insert ON public.shops
  FOR INSERT WITH CHECK (owner_id = auth.uid() OR public.is_super_admin());

-- Shop members
CREATE POLICY shop_members_tenant ON public.shop_members
  FOR ALL USING (public.is_shop_member(shop_id) OR public.is_super_admin());

-- Subscriptions
CREATE POLICY subscriptions_tenant_read ON public.subscriptions
  FOR SELECT USING (public.is_shop_member(shop_id) OR public.is_super_admin());
CREATE POLICY subscriptions_admin_write ON public.subscriptions
  FOR ALL USING (public.is_super_admin());

-- Print agent devices
CREATE POLICY agent_devices_tenant ON public.print_agent_devices
  FOR ALL USING (public.is_shop_member(shop_id) OR public.is_super_admin());

-- Printers: public read for active shops (customer portal needs capabilities), tenant write
CREATE POLICY printers_public_read ON public.printers
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.status = 'active')
    OR public.is_shop_member(shop_id)
    OR public.is_super_admin()
  );
CREATE POLICY printers_tenant_write ON public.printers
  FOR ALL USING (public.is_shop_member(shop_id));

-- Pricing rules: public read for active shops, tenant write
CREATE POLICY pricing_public_read ON public.pricing_rules
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.status = 'active')
    OR public.is_shop_member(shop_id)
    OR public.is_super_admin()
  );
CREATE POLICY pricing_tenant_write ON public.pricing_rules
  FOR ALL USING (public.is_shop_member(shop_id));

-- Print orders: strict tenant isolation (customers access via server-side signed session API)
CREATE POLICY orders_tenant_all ON public.print_orders
  FOR ALL USING (public.is_shop_member(shop_id) OR public.is_super_admin());

-- Order files: STRICT — even super_admin does NOT have unrestricted access to customer identity documents!
CREATE POLICY order_files_shop_only ON public.order_files
  FOR ALL USING (public.is_shop_member(shop_id));

-- Print jobs & events
CREATE POLICY print_jobs_tenant ON public.print_jobs
  FOR ALL USING (public.is_shop_member(shop_id) OR public.is_super_admin());
CREATE POLICY job_events_tenant ON public.job_events
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.print_orders o WHERE o.id = order_id AND (public.is_shop_member(o.shop_id) OR public.is_super_admin()))
  );

-- Payments & Refunds
CREATE POLICY payments_tenant ON public.payments
  FOR SELECT USING (public.is_shop_member(shop_id) OR public.is_super_admin());
CREATE POLICY refunds_tenant ON public.refunds
  FOR ALL USING (public.is_shop_member(shop_id) OR public.is_super_admin());

-- Audit logs
CREATE POLICY audit_logs_tenant ON public.audit_logs
  FOR SELECT USING ((shop_id IS NOT NULL AND public.is_shop_member(shop_id)) OR public.is_super_admin());

-- Atomic job claiming function for Windows Print Agent (prevents duplicate prints)
CREATE OR REPLACE FUNCTION public.claim_next_print_job(
  p_shop_id UUID,
  p_agent_device_id UUID,
  p_lease_seconds INTEGER DEFAULT 120
)
RETURNS TABLE (
  job_id UUID,
  order_id UUID,
  lease_token UUID,
  printer_id UUID
) AS $$
DECLARE
  v_job public.print_jobs%ROWTYPE;
  v_lease UUID := gen_random_uuid();
BEGIN
  SELECT * INTO v_job
  FROM public.print_jobs pj
  WHERE pj.shop_id = p_shop_id
    AND (
      pj.status = 'QUEUED'
      OR (pj.status = 'CLAIMED' AND pj.lease_expires_at < NOW() AND pj.attempts < 1)
    )
  ORDER BY pj.created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.print_jobs
  SET
    status = 'CLAIMED',
    agent_device_id = p_agent_device_id,
    lease_token = v_lease,
    lease_expires_at = NOW() + make_interval(secs => p_lease_seconds),
    attempts = attempts + 1,
    claimed_at = NOW(),
    updated_at = NOW()
  WHERE id = v_job.id;

  UPDATE public.print_orders
  SET status = 'CLAIMED', updated_at = NOW()
  WHERE id = v_job.order_id;

  INSERT INTO public.job_events(job_id, order_id, from_status, to_status, actor_type, actor_id, note)
  VALUES (v_job.id, v_job.order_id, v_job.status, 'CLAIMED', 'agent', p_agent_device_id::text, 'Atomically claimed with lease');

  RETURN QUERY SELECT v_job.id, v_job.order_id, v_lease, v_job.printer_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Automatic DB deletion trigger when order becomes COMPLETED
-- (Storage object deletion is performed by the backend/edge worker immediately on completion)
CREATE OR REPLACE FUNCTION public.purge_order_files_on_complete()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'COMPLETED' AND OLD.status IS DISTINCT FROM 'COMPLETED' THEN
    DELETE FROM public.order_files WHERE order_id = NEW.id;
    NEW.files_purged_at := NOW();
    NEW.completed_at := COALESCE(NEW.completed_at, NOW());
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_purge_order_files_on_complete ON public.print_orders;
CREATE TRIGGER trg_purge_order_files_on_complete
  BEFORE UPDATE ON public.print_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.purge_order_files_on_complete();

-- Seed default subscription plans
INSERT INTO public.subscription_plans (code, name, description, price_monthly_paise, max_printers, max_monthly_orders, auto_print_enabled, custom_branding_enabled, priority_support, trial_days)
VALUES
  ('free_trial', 'Free Trial', '14-day full-featured trial for new Xerox & print shops', 0, 2, 150, TRUE, FALSE, FALSE, 14),
  ('basic', 'Basic', 'Essential QR printing for single-printer shops', 49900, 1, 1000, TRUE, FALSE, FALSE, 0),
  ('pro', 'Pro', 'Multi-printer auto-print with custom shop branding', 129900, 5, 5000, TRUE, TRUE, TRUE, 0),
  ('business', 'Business', 'High-volume multi-counter print automation', 299900, 20, 25000, TRUE, TRUE, TRUE, 0)
ON CONFLICT (code) DO NOTHING;
