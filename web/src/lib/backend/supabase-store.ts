import crypto from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AgentDevice,
  AuditLog,
  JobEvent,
  OrderFile,
  OrderStatus,
  Payment,
  PaymentMethod,
  PrintConfig,
  PrintJob,
  PrintOrder,
  Printer,
  PricingRule,
  Refund,
  Shop,
  ShopStatus,
  Subscription,
  SubscriptionPlan,
  User,
} from "../types";
import { calculateOrderPrice } from "../pricing";
import { sha256Hex } from "../security";

function normalizeSupabaseUrl(raw: string | undefined): string {
  const cleaned = (raw || "").trim().replace(/^["']|["']$/g, "");
  try {
    return new URL(cleaned).origin;
  } catch {
    return cleaned.replace(/\/+$/, "");
  }
}

function cleanEnv(raw: string | undefined): string {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}

function getAdmin(): SupabaseClient {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function getAnon(): SupabaseClient {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) || cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Snake_case DB row -> CamelCase TS mappers
function mapShop(r: Record<string, unknown>): Shop {
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    ownerId: String(r.owner_id),
    status: r.status as ShopStatus,
    isOpen: Boolean(r.is_open),
    logoUrl: (r.logo_url as string) || undefined,
    brandColor: String(r.brand_color || "#2563eb"),
    address: (r.address as string) || undefined,
    city: (r.city as string) || undefined,
    phone: (r.phone as string) || undefined,
    openingHours: (r.opening_hours as Record<string, string>) || {},
    autoPrintEnabled: Boolean(r.auto_print_enabled),
    maxUploadSizeMb: Number(r.max_upload_size_mb || 20),
    maxCopiesPerOrder: Number(r.max_copies_per_order || 50),
    completedRetentionMinutes: Number(r.completed_retention_minutes || 0),
    failedRetentionMinutes: Number(r.failed_retention_minutes || 60),
    razorpayAccountId: (r.razorpay_account_id as string) || undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapPrinter(r: Record<string, unknown>): Printer {
  return {
    id: String(r.id),
    shopId: String(r.shop_id),
    agentDeviceId: (r.agent_device_id as string) || undefined,
    name: String(r.name),
    systemName: String(r.system_name),
    isDefault: Boolean(r.is_default),
    isOnline: Boolean(r.is_online),
    supportsColor: Boolean(r.supports_color),
    supportsDuplex: Boolean(r.supports_duplex),
    supportedSizes: (r.supported_sizes as Printer["supportedSizes"]) || ["A4"],
    spoolerStatus: String(r.spooler_status || "ready"),
    lastStatusAt: String(r.last_status_at),
  };
}

function mapPricingRule(r: Record<string, unknown>): PricingRule {
  return {
    id: String(r.id),
    shopId: String(r.shop_id),
    paperSize: r.paper_size as PricingRule["paperSize"],
    colorMode: r.color_mode as PricingRule["colorMode"],
    duplexMode: r.duplex_mode as PricingRule["duplexMode"],
    pricePerPagePaise: Number(r.price_per_page_paise),
    bulkThresholdPages: r.bulk_threshold_pages ? Number(r.bulk_threshold_pages) : undefined,
    bulkPricePerPagePaise: r.bulk_price_per_page_paise ? Number(r.bulk_price_per_page_paise) : undefined,
    isActive: Boolean(r.is_active),
  };
}

function mapOrder(r: Record<string, unknown>): PrintOrder {
  return {
    id: String(r.id),
    orderNumber: String(r.order_number),
    shopId: String(r.shop_id),
    printerId: (r.printer_id as string) || undefined,
    customerSessionToken: String(r.customer_session_token),
    customerName: (r.customer_name as string) || undefined,
    customerPhone: (r.customer_phone as string) || undefined,
    status: r.status as OrderStatus,
    printConfig: (r.print_config as PrintConfig) || ({} as PrintConfig),
    totalPages: Number(r.total_pages),
    copies: Number(r.copies),
    amountPaise: Number(r.amount_paise),
    paymentMethod: (r.payment_method as PaymentMethod) || undefined,
    cashApprovedBy: (r.cash_approved_by as string) || undefined,
    cashApprovedAt: (r.cash_approved_at as string) || undefined,
    consentAcceptedAt: String(r.consent_accepted_at),
    failureReason: (r.failure_reason as string) || undefined,
    filesPurgedAt: (r.files_purged_at as string) || undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    completedAt: (r.completed_at as string) || undefined,
  };
}

function mapOrderFile(r: Record<string, unknown>): OrderFile {
  return {
    id: String(r.id),
    orderId: String(r.order_id),
    shopId: String(r.shop_id),
    storageBucket: String(r.storage_bucket),
    storagePath: String(r.storage_path),
    fileType: r.file_type as OrderFile["fileType"],
    fileSizeBytes: Number(r.file_size_bytes),
    pageCount: Number(r.page_count),
    checksumSha256: String(r.checksum_sha256),
    isPrintReadyPdf: Boolean(r.is_print_ready_pdf),
    expiresAt: String(r.expires_at),
    createdAt: String(r.created_at),
  };
}

function mapPayment(r: Record<string, unknown>): Payment {
  return {
    id: String(r.id),
    orderId: String(r.order_id),
    shopId: String(r.shop_id),
    provider: r.provider as Payment["provider"],
    razorpayOrderId: (r.razorpay_order_id as string) || undefined,
    razorpayPaymentId: (r.razorpay_payment_id as string) || undefined,
    razorpaySignature: (r.razorpay_signature as string) || undefined,
    amountPaise: Number(r.amount_paise),
    currency: "INR",
    method: r.method as PaymentMethod,
    status: r.status as Payment["status"],
    webhookEventId: (r.webhook_event_id as string) || undefined,
    verifiedAt: (r.verified_at as string) || undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapPlan(r: Record<string, unknown>): SubscriptionPlan {
  return {
    id: String(r.id),
    code: r.code as SubscriptionPlan["code"],
    name: String(r.name),
    description: String(r.description || ""),
    priceMonthlyPaise: Number(r.price_monthly_paise),
    maxPrinters: Number(r.max_printers),
    maxMonthlyOrders: Number(r.max_monthly_orders),
    autoPrintEnabled: Boolean(r.auto_print_enabled),
    customBrandingEnabled: Boolean(r.custom_branding_enabled),
    prioritySupport: Boolean(r.priority_support),
    trialDays: Number(r.trial_days),
    isActive: Boolean(r.is_active),
  };
}

function mapSubscription(r: Record<string, unknown>, planCode: SubscriptionPlan["code"] = "free_trial"): Subscription {
  return {
    id: String(r.id),
    shopId: String(r.shop_id),
    planId: String(r.plan_id),
    planCode,
    status: r.status as Subscription["status"],
    currentPeriodStart: String(r.current_period_start),
    currentPeriodEnd: String(r.current_period_end),
    trialEndsAt: (r.trial_ends_at as string) || undefined,
    cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
  };
}

function mapAgent(r: Record<string, unknown>): AgentDevice {
  return {
    id: String(r.id),
    shopId: String(r.shop_id),
    deviceName: String(r.device_name),
    machineFingerprint: String(r.machine_fingerprint),
    tokenHash: String(r.token_hash),
    pairingCode: (r.pairing_code as string) || undefined,
    pairingExpiresAt: (r.pairing_expires_at as string) || undefined,
    isRevoked: Boolean(r.is_revoked),
    isOnline: Boolean(r.is_online),
    lastHeartbeatAt: (r.last_heartbeat_at as string) || undefined,
    agentVersion: (r.agent_version as string) || undefined,
    osInfo: (r.os_info as string) || undefined,
    createdAt: String(r.created_at),
  };
}

export const supabaseStore = {
  /**
   * Idempotent demo data seeder for Supabase if shops table is empty.
   */
  async ensureSeeded(): Promise<void> {
    // Production Supabase should not auto-create demo shops or demo users.
    return;
    const db = getAdmin();
    const { count } = await db.from("shops").select("id", { count: "exact", head: true });
    if ((count ?? 0) > 0) return;

    const ensureAuthUser = async (email: string, password: string, fullName: string, role: User["role"]) => {
      const { data: listData } = await db.auth.admin.listUsers();
      let authUser = listData?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
      if (!authUser) {
        const { data: created, error } = await db.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
        });
        if (error) throw error;
        authUser = created.user;
      }
      await db.from("users").upsert({
        id: authUser.id,
        email,
        full_name: fullName,
        role,
        locale: "en",
      });
      return authUser.id;
    };

    const adminId = await ensureAuthUser("admin@scan2print.dev", "DemoAdmin123!", "Platform Super Admin", "super_admin");
    const sharmaOwnerId = await ensureAuthUser("sharma@scan2print.dev", "DemoShop123!", "Rajesh Sharma", "shop_owner");
    const campusOwnerId = await ensureAuthUser("campus@scan2print.dev", "DemoShop123!", "Ananya Verma", "shop_owner");
    void adminId;

    const { data: plans } = await db.from("subscription_plans").select("*");
    const proPlan = plans?.find((p) => p.code === "pro") || plans?.[0];
    const basicPlan = plans?.find((p) => p.code === "basic") || plans?.[0];

    const { data: s1 } = await db
      .from("shops")
      .insert({
        slug: "sharma-xerox",
        name: "Sharma Digital Xerox & Print",
        owner_id: sharmaOwnerId,
        status: "active",
        is_open: true,
        brand_color: "#2563eb",
        address: "Shop 12, Sector 18 Market, Noida",
        city: "Noida",
        phone: "+91 9876543210",
        auto_print_enabled: true,
        max_upload_size_mb: 25,
        max_copies_per_order: 50,
        completed_retention_minutes: 0,
        failed_retention_minutes: 60,
      })
      .select()
      .single();

    const { data: s2 } = await db
      .from("shops")
      .insert({
        slug: "campus-print-hub",
        name: "Campus Print Hub",
        owner_id: campusOwnerId,
        status: "active",
        is_open: true,
        brand_color: "#059669",
        address: "Gate 2, University Road, Pune",
        city: "Pune",
        phone: "+91 9123456780",
        auto_print_enabled: true,
        max_upload_size_mb: 20,
        max_copies_per_order: 30,
        completed_retention_minutes: 0,
        failed_retention_minutes: 30,
      })
      .select()
      .single();

    if (s1) {
      await db.from("shop_members").insert({ shop_id: s1.id, user_id: sharmaOwnerId, role: "owner" });
      if (proPlan) {
        await db.from("subscriptions").insert({ shop_id: s1.id, plan_id: proPlan.id, status: "active" });
      }
      await db.from("printers").insert([
        {
          shop_id: s1.id,
          name: "Canon imageRUNNER 2625i (Main)",
          system_name: "Canon imageRUNNER 2625i",
          is_default: true,
          is_online: true,
          supports_color: false,
          supports_duplex: true,
          supported_sizes: ["A4", "A3", "A5", "Legal"],
        },
        {
          shop_id: s1.id,
          name: "Epson EcoTank L8050 (Color & Photo)",
          system_name: "Epson EcoTank L8050",
          is_default: false,
          is_online: true,
          supports_color: true,
          supports_duplex: false,
          supported_sizes: ["A4", "A5"],
        },
      ]);
      await db.from("pricing_rules").insert([
        { shop_id: s1.id, paper_size: "A4", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 200, bulk_threshold_pages: 25, bulk_price_per_page_paise: 150 },
        { shop_id: s1.id, paper_size: "A4", color_mode: "bw", duplex_mode: "double", price_per_page_paise: 150, bulk_threshold_pages: 25, bulk_price_per_page_paise: 120 },
        { shop_id: s1.id, paper_size: "A4", color_mode: "color", duplex_mode: "single", price_per_page_paise: 1000, bulk_threshold_pages: 20, bulk_price_per_page_paise: 800 },
        { shop_id: s1.id, paper_size: "A3", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 500 },
        { shop_id: s1.id, paper_size: "Legal", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 300 },
      ]);
    }

    if (s2) {
      await db.from("shop_members").insert({ shop_id: s2.id, user_id: campusOwnerId, role: "owner" });
      if (basicPlan) {
        await db.from("subscriptions").insert({ shop_id: s2.id, plan_id: basicPlan.id, status: "active" });
      }
      await db.from("printers").insert({
        shop_id: s2.id,
        name: "HP LaserJet Pro M404dn",
        system_name: "HP LaserJet Pro M404dn",
        is_default: true,
        is_online: true,
        supports_color: true,
        supports_duplex: true,
        supported_sizes: ["A4", "Legal"],
      });
      await db.from("pricing_rules").insert([
        { shop_id: s2.id, paper_size: "A4", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 150, bulk_threshold_pages: 30, bulk_price_per_page_paise: 100 },
        { shop_id: s2.id, paper_size: "A4", color_mode: "color", duplex_mode: "single", price_per_page_paise: 800 },
      ]);
    }
  },

  async authenticateUser(email: string, password: string): Promise<User | null> {
    await this.ensureSeeded();
    const anon = getAnon();
    let res = await anon.auth.signInWithPassword({ email: email.trim(), password });
    if (res.error && /api key/i.test(res.error.message)) {
      res = await getAdmin().auth.signInWithPassword({ email: email.trim(), password });
    }
    if (res.error || !res.data.user) {
      throw new Error(`SupabaseAuth: ${res.error?.message || "No user returned"}`);
    }
    const profile = await this.getUserById(res.data.user.id);
    if (!profile) {
      throw new Error(`ProfileMissing: user ${res.data.user.id} not found in public.users`);
    }
    return profile;
  },

  async registerShopkeeper(params: {
    fullName: string;
    email: string;
    password: string;
    shopName: string;
    city?: string;
    phone?: string;
  }): Promise<User> {
    await this.ensureSeeded();
    const db = getAdmin();
    const cleanEmail = params.email.trim().toLowerCase();

    const { data: createdAuth, error: authErr } = await db.auth.admin.createUser({
      email: cleanEmail,
      password: params.password,
      email_confirm: true,
    });
    if (authErr || !createdAuth.user) {
      throw new Error(authErr?.message || "Email is already registered or invalid");
    }

    const userId = createdAuth.user.id;
    await db.from("users").insert({
      id: userId,
      email: cleanEmail,
      full_name: params.fullName.trim(),
      phone: params.phone?.trim() || null,
      role: "shop_owner",
      locale: "en",
    });

    const baseSlug = params.shopName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "print-shop";
    const { data: existingSlug } = await db.from("shops").select("id").eq("slug", baseSlug).maybeSingle();
    const slug = existingSlug ? `${baseSlug}-${crypto.randomBytes(2).toString("hex")}` : baseSlug;

    const { data: shopRow, error: shopErr } = await db
      .from("shops")
      .insert({
        slug,
        name: params.shopName.trim(),
        owner_id: userId,
        status: "active",
        is_open: true,
        city: params.city?.trim() || null,
        phone: params.phone?.trim() || null,
        auto_print_enabled: true,
      })
      .select()
      .single();
    if (shopErr || !shopRow) throw new Error(shopErr?.message || "Failed to create shop");

    await db.from("shop_members").insert({ shop_id: shopRow.id, user_id: userId, role: "owner" });

    const { data: trialPlan } = await db.from("subscription_plans").select("*").eq("code", "free_trial").maybeSingle();
    if (trialPlan) {
      await db.from("subscriptions").insert({
        shop_id: shopRow.id,
        plan_id: trialPlan.id,
        status: "trialing",
      });
    }

    await db.from("printers").insert({
      shop_id: shopRow.id,
      name: "Main Shop Printer",
      system_name: "Scan2Print Virtual Simulator",
      is_default: true,
      is_online: true,
      supports_color: true,
      supports_duplex: true,
      supported_sizes: ["A4", "A3", "A5", "Legal"],
    });

    await db.from("pricing_rules").insert([
      { shop_id: shopRow.id, paper_size: "A4", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 200, bulk_threshold_pages: 25, bulk_price_per_page_paise: 150 },
      { shop_id: shopRow.id, paper_size: "A4", color_mode: "bw", duplex_mode: "double", price_per_page_paise: 150 },
      { shop_id: shopRow.id, paper_size: "A4", color_mode: "color", duplex_mode: "single", price_per_page_paise: 1000 },
      { shop_id: shopRow.id, paper_size: "A3", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 500 },
      { shop_id: shopRow.id, paper_size: "Legal", color_mode: "bw", duplex_mode: "single", price_per_page_paise: 300 },
    ]);

    return (await this.getUserById(userId))!;
  },

  async getUserById(id: string): Promise<User | null> {
    const db = getAdmin();
    const { data: u } = await db.from("users").select("id, email, full_name, phone, role, locale, created_at").eq("id", id).single();
    if (!u) return null;
    let shopId: string | undefined;
    if (u.role !== "super_admin") {
      const { data: membership } = await db.from("shop_members").select("shop_id").eq("user_id", id).limit(1).maybeSingle();
      shopId = membership?.shop_id || undefined;
    }
    return {
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      phone: u.phone || undefined,
      role: u.role,
      locale: u.locale,
      shopId,
      createdAt: u.created_at,
    };
  },

  async getShopBySlug(slug: string): Promise<Shop | null> {
    await this.ensureSeeded();
    const { data } = await getAdmin().from("shops").select("*").eq("slug", slug).maybeSingle();
    return data ? mapShop(data) : null;
  },

  async getShopById(id: string): Promise<Shop | null> {
    const { data } = await getAdmin().from("shops").select("*").eq("id", id).maybeSingle();
    return data ? mapShop(data) : null;
  },

  async getShopPrinters(shopId: string): Promise<Printer[]> {
    const { data } = await getAdmin().from("printers").select("*").eq("shop_id", shopId);
    return (data || []).map(mapPrinter);
  },

  async getShopPricing(shopId: string): Promise<PricingRule[]> {
    const { data } = await getAdmin().from("pricing_rules").select("*").eq("shop_id", shopId).eq("is_active", true);
    return (data || []).map(mapPricingRule);
  },

  async getShopSubscription(shopId: string): Promise<{ subscription: Subscription | null; plan: SubscriptionPlan | null }> {
    const db = getAdmin();
    const { data: sub } = await db.from("subscriptions").select("*").eq("shop_id", shopId).maybeSingle();
    if (!sub) return { subscription: null, plan: null };
    const { data: planRow } = await db.from("subscription_plans").select("*").eq("id", sub.plan_id).maybeSingle();
    const plan = planRow ? mapPlan(planRow) : null;
    return { subscription: mapSubscription(sub, plan?.code || "free_trial"), plan };
  },

  async checkEntitlement(shopId: string, action: "accept_order" | "auto_print" | "add_printer"): Promise<{ allowed: boolean; reason?: string }> {
    const shop = await this.getShopById(shopId);
    if (!shop) return { allowed: false, reason: "Shop not found" };
    if (shop.status !== "active") return { allowed: false, reason: `Shop is currently ${shop.status}` };

    const { subscription, plan } = await this.getShopSubscription(shopId);
    if (!subscription || (subscription.status !== "active" && subscription.status !== "trialing")) {
      return { allowed: false, reason: "Shop subscription is inactive or expired" };
    }
    if (!plan) return { allowed: false, reason: "Subscription plan not found" };

    if (action === "accept_order") {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const { count } = await getAdmin()
        .from("print_orders")
        .select("id", { count: "exact", head: true })
        .eq("shop_id", shopId)
        .gte("created_at", monthStart.toISOString());
      if ((count || 0) >= plan.maxMonthlyOrders) {
        return { allowed: false, reason: `Monthly order limit (${plan.maxMonthlyOrders}) reached` };
      }
    }
    return { allowed: true };
  },

  async updateShopSettings(shopId: string, patch: Partial<Shop>, actorId?: string): Promise<Shop | null> {
    const db = getAdmin();
    const updateRow: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) updateRow.name = patch.name;
    if (patch.address !== undefined) updateRow.address = patch.address;
    if (patch.city !== undefined) updateRow.city = patch.city;
    if (patch.phone !== undefined) updateRow.phone = patch.phone;
    if (patch.logoUrl !== undefined) updateRow.logo_url = patch.logoUrl;
    if (patch.isOpen !== undefined) updateRow.is_open = patch.isOpen;
    if (patch.autoPrintEnabled !== undefined) updateRow.auto_print_enabled = patch.autoPrintEnabled;
    if (patch.maxUploadSizeMb !== undefined) updateRow.max_upload_size_mb = patch.maxUploadSizeMb;
    if (patch.maxCopiesPerOrder !== undefined) updateRow.max_copies_per_order = patch.maxCopiesPerOrder;
    if (patch.failedRetentionMinutes !== undefined) updateRow.failed_retention_minutes = patch.failedRetentionMinutes;
    if (patch.brandColor !== undefined) updateRow.brand_color = patch.brandColor;
    if (patch.openingHours !== undefined) updateRow.opening_hours = patch.openingHours;

    const { data } = await db.from("shops").update(updateRow).eq("id", shopId).select().single();
    await db.from("audit_logs").insert({
      shop_id: shopId,
      actor_id: actorId,
      actor_role: "shop_owner",
      action: "shop.settings.updated",
      resource_type: "shop",
      resource_id: shopId,
      metadata: { fields: Object.keys(patch) },
    });
    return data ? mapShop(data) : null;
  },

  async updatePricingRules(shopId: string, rules: PricingRule[]): Promise<PricingRule[]> {
    const db = getAdmin();
    await db.from("pricing_rules").delete().eq("shop_id", shopId);
    await db.from("pricing_rules").insert(
      rules.map((r) => ({
        shop_id: shopId,
        paper_size: r.paperSize,
        color_mode: r.colorMode,
        duplex_mode: r.duplexMode,
        price_per_page_paise: r.pricePerPagePaise,
        bulk_threshold_pages: r.bulkThresholdPages,
        bulk_price_per_page_paise: r.bulkPricePerPagePaise,
        is_active: r.isActive,
      }))
    );
    return this.getShopPricing(shopId);
  },

  async readPrivateFile(storagePath: string): Promise<Buffer | null> {
    const { data, error } = await getAdmin().storage.from("print-documents").download(storagePath);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  },

  async purgeOrderFiles(orderId: string, reason: string = "completed"): Promise<number> {
    const db = getAdmin();
    const { data: files } = await db.from("order_files").select("*").eq("order_id", orderId);
    if (!files || files.length === 0) return 0;

    const paths = files.map((f) => String(f.storage_path));
    await db.storage.from("print-documents").remove(paths);
    await db.from("order_files").delete().eq("order_id", orderId);
    await db
      .from("print_orders")
      .update({ files_purged_at: new Date().toISOString() })
      .eq("id", orderId);
    await db.from("audit_logs").insert({
      shop_id: files[0].shop_id,
      actor_role: "system",
      action: "order_files.purged",
      resource_type: "print_order",
      resource_id: orderId,
      metadata: { purgedCount: paths.length, reason },
    });
    return paths.length;
  },

  async cleanupExpiredFiles(): Promise<number> {
    const db = getAdmin();
    const { data: expired } = await db
      .from("order_files")
      .select("id, storage_path")
      .lt("expires_at", new Date().toISOString());
    if (!expired || expired.length === 0) return 0;
    await db.storage.from("print-documents").remove(expired.map((e) => String(e.storage_path)));
    await db.from("order_files").delete().in("id", expired.map((e) => e.id));
    return expired.length;
  },

  async createOrderWithFile(params: {
    shopId: string;
    customerSessionToken: string;
    customerName?: string;
    customerPhone?: string;
    printConfig: PrintConfig;
    fileBuffer: Buffer;
    fileType: OrderFile["fileType"];
    pageCount: number;
    isPrintReadyPdf: boolean;
  }): Promise<{ order: PrintOrder; file: OrderFile }> {
    const db = getAdmin();
    const shop = await this.getShopById(params.shopId);
    if (!shop) throw new Error("Shop not found");
    const ent = await this.checkEntitlement(params.shopId, "accept_order");
    if (!ent.allowed) throw new Error(ent.reason || "Shop cannot accept orders");

    const rules = await this.getShopPricing(params.shopId);
    const copies = Math.min(Math.max(1, params.printConfig.copies || 1), shop.maxCopiesPerOrder);
    const normalizedConfig: PrintConfig = { ...params.printConfig, copies };
    const price = calculateOrderPrice(rules, normalizedConfig, params.pageCount);
    const printers = await this.getShopPrinters(params.shopId);
    const defaultPrinterId = normalizedConfig.printerId || printers.find((p) => p.isDefault)?.id;

    const orderNumber = `S2P-${Date.now().toString(36).toUpperCase().slice(-5)}-${Math.floor(100 + Math.random() * 900)}`;
    const { data: ordRow, error: ordErr } = await db
      .from("print_orders")
      .insert({
        order_number: orderNumber,
        shop_id: params.shopId,
        printer_id: defaultPrinterId || null,
        customer_session_token: params.customerSessionToken,
        customer_name: params.customerName || null,
        customer_phone: params.customerPhone || null,
        status: "CONFIGURED",
        print_config: normalizedConfig,
        total_pages: params.pageCount,
        copies,
        amount_paise: price.totalPaise,
      })
      .select()
      .single();
    if (ordErr || !ordRow) throw new Error(ordErr?.message || "Failed to create order");

    const ext = params.fileType === "application/pdf" ? "pdf" : params.fileType.split("/")[1];
    const storagePath = `${params.shopId}/${ordRow.id}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await db.storage
      .from("print-documents")
      .upload(storagePath, params.fileBuffer, { contentType: params.fileType, upsert: false });
    if (upErr) throw new Error(`Storage upload failed: ${upErr.message}`);

    const expiresAt = new Date(Date.now() + (shop.failedRetentionMinutes || 15) * 60_000).toISOString();
    const { data: fileRow, error: fileErr } = await db
      .from("order_files")
      .insert({
        order_id: ordRow.id,
        shop_id: params.shopId,
        storage_bucket: "print-documents",
        storage_path: storagePath,
        file_type: params.fileType,
        file_size_bytes: params.fileBuffer.length,
        page_count: params.pageCount,
        checksum_sha256: sha256Hex(params.fileBuffer),
        is_print_ready_pdf: params.isPrintReadyPdf,
        expires_at: expiresAt,
      })
      .select()
      .single();
    if (fileErr || !fileRow) throw new Error(fileErr?.message || "Failed to save file metadata");

    return { order: mapOrder(ordRow), file: mapOrderFile(fileRow) };
  },

  async getOrderById(orderId: string): Promise<PrintOrder | null> {
    const { data } = await getAdmin().from("print_orders").select("*").eq("id", orderId).maybeSingle();
    return data ? mapOrder(data) : null;
  },

  async getOrderFiles(orderId: string): Promise<OrderFile[]> {
    const { data } = await getAdmin().from("order_files").select("*").eq("order_id", orderId);
    return (data || []).map(mapOrderFile);
  },

  async getOrderFileById(fileId: string): Promise<OrderFile | null> {
    const { data } = await getAdmin().from("order_files").select("*").eq("id", fileId).maybeSingle();
    return data ? mapOrderFile(data) : null;
  },

  async listShopOrderFiles(shopId: string): Promise<OrderFile[]> {
    const { data } = await getAdmin().from("order_files").select("*").eq("shop_id", shopId);
    return (data || []).map(mapOrderFile);
  },

  async getOrderEvents(orderId: string): Promise<JobEvent[]> {
    const { data } = await getAdmin().from("job_events").select("*").eq("order_id", orderId).order("created_at", { ascending: true });
    return (data || []).map((r) => ({
      id: r.id,
      jobId: r.job_id,
      orderId: r.order_id,
      fromStatus: r.from_status,
      toStatus: r.to_status,
      actorType: r.actor_type,
      actorId: r.actor_id,
      note: r.note,
      createdAt: r.created_at,
    }));
  },

  async getOrderPayment(orderId: string): Promise<Payment | null> {
    const { data } = await getAdmin().from("payments").select("*").eq("order_id", orderId).maybeSingle();
    return data ? mapPayment(data) : null;
  },

  async listShopOrders(shopId: string): Promise<PrintOrder[]> {
    const { data } = await getAdmin()
      .from("print_orders")
      .select("*")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false });
    return (data || []).map(mapOrder);
  },

  async transitionOrderStatus(
    orderId: string,
    toStatus: OrderStatus,
    actorType: JobEvent["actorType"],
    actorId?: string,
    note?: string,
    extra?: Partial<PrintOrder>
  ): Promise<PrintOrder> {
    const db = getAdmin();
    const current = await this.getOrderById(orderId);
    if (!current) throw new Error("Order not found");

    const now = new Date().toISOString();
    const updateRow: Record<string, unknown> = { status: toStatus, updated_at: now };
    if (toStatus === "COMPLETED") updateRow.completed_at = now;
    if (extra?.cashApprovedBy) updateRow.cash_approved_by = extra.cashApprovedBy;
    if (extra?.cashApprovedAt) updateRow.cash_approved_at = extra.cashApprovedAt;
    if (extra?.failureReason) updateRow.failure_reason = extra.failureReason;

    const { data: updated, error } = await db
      .from("print_orders")
      .update(updateRow)
      .eq("id", orderId)
      .select()
      .single();
    if (error || !updated) throw new Error(error?.message || "Failed to update order");

    let { data: job } = await db.from("print_jobs").select("*").eq("order_id", orderId).maybeSingle();
    if (toStatus === "QUEUED" && !job) {
      const { data: newJob } = await db
        .from("print_jobs")
        .insert({
          order_id: orderId,
          shop_id: current.shopId,
          printer_id: current.printerId || null,
          idempotency_key: `job-${orderId}`,
          status: "QUEUED",
        })
        .select()
        .single();
      job = newJob;
    } else if (job) {
      await db
        .from("print_jobs")
        .update({ status: toStatus, updated_at: now, ...(toStatus === "COMPLETED" ? { completed_at: now } : {}) })
        .eq("id", job.id);
    }

    if (job) {
      await db.from("job_events").insert({
        job_id: job.id,
        order_id: orderId,
        from_status: current.status,
        to_status: toStatus,
        actor_type: actorType,
        actor_id: actorId || null,
        note: note || null,
      });
    }

    if (toStatus === "COMPLETED") {
      await this.purgeOrderFiles(orderId, "order_completed");
    }

    return (await this.getOrderById(orderId))!;
  },

  async createPaymentRecord(params: {
    orderId: string;
    provider: "razorpay" | "cash";
    method: PaymentMethod;
    razorpayOrderId?: string;
  }): Promise<Payment> {
    const db = getAdmin();
    const order = await this.getOrderById(params.orderId);
    if (!order) throw new Error("Order not found");

    const { data: existing } = await db.from("payments").select("*").eq("order_id", params.orderId).maybeSingle();
    if (existing) return mapPayment(existing);

    const { data: created, error } = await db
      .from("payments")
      .insert({
        order_id: order.id,
        shop_id: order.shopId,
        provider: params.provider,
        razorpay_order_id: params.razorpayOrderId || null,
        amount_paise: order.amountPaise,
        currency: "INR",
        method: params.method,
        status: "created",
      })
      .select()
      .single();
    if (error || !created) throw new Error(error?.message || "Payment creation failed");

    await db
      .from("print_orders")
      .update({
        payment_method: params.method,
        status: order.status === "CONFIGURED" ? "PAYMENT_PENDING" : order.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    return mapPayment(created);
  },

  async markPaymentCaptured(params: {
    orderId: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    webhookEventId?: string;
    actorType: "webhook" | "shopkeeper" | "system";
  }): Promise<{ payment: Payment; order: PrintOrder; alreadyProcessed: boolean }> {
    const db = getAdmin();
    if (params.webhookEventId) {
      const { data: replay } = await db
        .from("payments")
        .select("*")
        .eq("webhook_event_id", params.webhookEventId)
        .maybeSingle();
      if (replay) {
        return { payment: mapPayment(replay), order: (await this.getOrderById(replay.order_id))!, alreadyProcessed: true };
      }
    }

    const { data: payRow } = await db.from("payments").select("*").eq("order_id", params.orderId).maybeSingle();
    if (!payRow) throw new Error("Payment record not found");
    if (payRow.status === "captured") {
      return { payment: mapPayment(payRow), order: (await this.getOrderById(payRow.order_id))!, alreadyProcessed: true };
    }

    const now = new Date().toISOString();
    const { data: updatedPay } = await db
      .from("payments")
      .update({
        status: "captured",
        razorpay_payment_id: params.razorpayPaymentId || payRow.razorpay_payment_id,
        razorpay_signature: params.razorpaySignature || payRow.razorpay_signature,
        webhook_event_id: params.webhookEventId || payRow.webhook_event_id,
        verified_at: now,
        updated_at: now,
      })
      .eq("id", payRow.id)
      .select()
      .single();

    await this.transitionOrderStatus(payRow.order_id, "PAID", params.actorType, undefined, "Payment verified");
    const queued = await this.transitionOrderStatus(payRow.order_id, "QUEUED", "system", undefined, "Queued for print");
    return { payment: mapPayment(updatedPay!), order: queued, alreadyProcessed: false };
  },

  async initiateRefund(orderId: string, reason: string, actorId?: string): Promise<Refund> {
    const db = getAdmin();
    const order = await this.getOrderById(orderId);
    const payment = await this.getOrderPayment(orderId);
    if (!order || !payment) throw new Error("Captured payment not found");

    const { data: refRow } = await db
      .from("refunds")
      .insert({
        payment_id: payment.id,
        order_id: orderId,
        shop_id: order.shopId,
        razorpay_refund_id: `rfnd_${crypto.randomBytes(6).toString("hex")}`,
        amount_paise: payment.amountPaise,
        reason,
        status: "processed",
        initiated_by: actorId || null,
      })
      .select()
      .single();

    await db.from("payments").update({ status: "refunded", updated_at: new Date().toISOString() }).eq("id", payment.id);
    await this.transitionOrderStatus(orderId, "REFUND_PENDING", "shopkeeper", actorId, reason);
    await this.transitionOrderStatus(orderId, "REFUNDED", "system", actorId, "Refund processed");
    await this.purgeOrderFiles(orderId, "refunded");

    return {
      id: refRow.id,
      paymentId: refRow.payment_id,
      orderId: refRow.order_id,
      shopId: refRow.shop_id,
      razorpayRefundId: refRow.razorpay_refund_id,
      amountPaise: refRow.amount_paise,
      reason: refRow.reason,
      status: refRow.status,
      initiatedBy: refRow.initiated_by,
      createdAt: refRow.created_at,
      updatedAt: refRow.updated_at,
    };
  },

  async createPairingCode(shopId: string, deviceName: string): Promise<{ deviceId: string; pairingCode: string; expiresAt: string }> {
    const pairingCode = crypto.randomBytes(3).toString("hex").toUpperCase();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    const { data } = await getAdmin()
      .from("print_agent_devices")
      .insert({
        shop_id: shopId,
        device_name: deviceName,
        machine_fingerprint: "pending",
        token_hash: "",
        pairing_code: pairingCode,
        pairing_expires_at: expiresAt,
      })
      .select()
      .single();
    return { deviceId: data.id, pairingCode, expiresAt };
  },

  async completeAgentPairing(params: {
    pairingCode: string;
    deviceName: string;
    machineFingerprint: string;
    agentVersion?: string;
    osInfo?: string;
  }) {
    const db = getAdmin();
    const { data: dev } = await db
      .from("print_agent_devices")
      .select("*")
      .eq("pairing_code", params.pairingCode.trim().toUpperCase())
      .eq("is_revoked", false)
      .gt("pairing_expires_at", new Date().toISOString())
      .maybeSingle();
    if (!dev) return null;

    const rawToken = crypto.randomBytes(32).toString("hex");
    await db
      .from("print_agent_devices")
      .update({
        device_name: params.deviceName || dev.device_name,
        machine_fingerprint: params.machineFingerprint,
        token_hash: sha256Hex(rawToken),
        pairing_code: null,
        pairing_expires_at: null,
        is_online: true,
        last_heartbeat_at: new Date().toISOString(),
        agent_version: params.agentVersion || null,
        os_info: params.osInfo || null,
      })
      .eq("id", dev.id);

    const shop = await this.getShopById(dev.shop_id);
    return { deviceId: dev.id, shopId: dev.shop_id, shopName: shop?.name || "Scan2Print Shop", deviceToken: rawToken };
  },

  async verifyAgentAuth(deviceId: string, deviceToken: string): Promise<AgentDevice | null> {
    if (!deviceId || !deviceToken) return null;
    const { data } = await getAdmin()
      .from("print_agent_devices")
      .select("*")
      .eq("id", deviceId)
      .eq("is_revoked", false)
      .maybeSingle();
    if (!data || data.token_hash !== sha256Hex(deviceToken)) return null;
    return mapAgent(data);
  },

  async listShopAgents(shopId: string): Promise<AgentDevice[]> {
    const { data } = await getAdmin().from("print_agent_devices").select("*").eq("shop_id", shopId);
    return (data || []).map(mapAgent);
  },

  async revokeAgent(deviceId: string, shopId?: string): Promise<boolean> {
    const db = getAdmin();
    let q = db.from("print_agent_devices").update({ is_revoked: true, is_online: false }).eq("id", deviceId);
    if (shopId) q = q.eq("shop_id", shopId);
    const { error } = await q;
    return !error;
  },

  async recordAgentHeartbeat(deviceId: string, printers: Array<Partial<Printer> & { name: string; system_name?: string }>) {
    const db = getAdmin();
    const now = new Date().toISOString();
    const { data: dev } = await db
      .from("print_agent_devices")
      .update({ is_online: true, last_heartbeat_at: now })
      .eq("id", deviceId)
      .select()
      .single();
    for (const rp of printers) {
      const sysName = rp.systemName || rp.system_name || rp.name;
      const { data: existing } = await db
        .from("printers")
        .select("id")
        .eq("shop_id", dev.shop_id)
        .eq("system_name", sysName)
        .maybeSingle();

      if (existing) {
        await db
          .from("printers")
          .update({
            agent_device_id: deviceId,
            is_online: rp.isOnline ?? true,
            ...(rp.supportsColor !== undefined ? { supports_color: rp.supportsColor } : {}),
            ...(rp.supportsDuplex !== undefined ? { supports_duplex: rp.supportsDuplex } : {}),
            spooler_status: rp.spoolerStatus || "ready",
            last_status_at: now,
          })
          .eq("id", existing.id);
      } else if (rp.isDefault && sysName !== "SCAN2PRINT_VIRTUAL_SIM") {
        // Replace initial placeholder printer with the real default Windows printer
        const { data: placeholder } = await db
          .from("printers")
          .select("id")
          .eq("shop_id", dev.shop_id)
          .eq("system_name", "Scan2Print Virtual Simulator")
          .maybeSingle();
        if (placeholder) {
          await db
            .from("printers")
            .update({
              agent_device_id: deviceId,
              name: rp.name,
              system_name: sysName,
              is_online: rp.isOnline ?? true,
              supports_color: rp.supportsColor ?? false,
              supports_duplex: rp.supportsDuplex ?? false,
              spooler_status: rp.spoolerStatus || "ready",
              last_status_at: now,
            })
            .eq("id", placeholder.id);
        }
      }
    }
    const shop = await this.getShopById(dev.shop_id);
    return { shopName: shop?.name || "Shop", autoPrintEnabled: shop?.autoPrintEnabled ?? true };
  },

  async updatePrinter(
    shopId: string,
    printerId: string,
    patch: { supportsColor?: boolean; supportsDuplex?: boolean; isOnline?: boolean; supportedSizes?: Printer["supportedSizes"] }
  ): Promise<Printer | null> {
    const db = getAdmin();
    const updateRow: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.supportsColor !== undefined) updateRow.supports_color = patch.supportsColor;
    if (patch.supportsDuplex !== undefined) updateRow.supports_duplex = patch.supportsDuplex;
    if (patch.isOnline !== undefined) updateRow.is_online = patch.isOnline;
    if (patch.supportedSizes !== undefined) updateRow.supported_sizes = patch.supportedSizes;

    const { data } = await db
      .from("printers")
      .update(updateRow)
      .eq("id", printerId)
      .eq("shop_id", shopId)
      .select()
      .maybeSingle();
    return data ? mapPrinter(data) : null;
  },

  async claimNextPrintJob(shopId: string, agentDeviceId: string): Promise<{
    job: PrintJob;
    order: PrintOrder;
    file: OrderFile;
    printerName?: string;
  } | null> {
    const db = getAdmin();
    const shop = await this.getShopById(shopId);
    if (!shop || !shop.autoPrintEnabled) return null;

    const { data: rows } = await db.rpc("claim_next_print_job", {
      p_shop_id: shopId,
      p_agent_device_id: agentDeviceId,
      p_lease_seconds: 120,
    });
    const claimed = Array.isArray(rows) ? rows[0] : rows;
    if (!claimed) return null;

    const { data: jobRow } = await db.from("print_jobs").select("*").eq("id", claimed.job_id).single();
    const order = await this.getOrderById(claimed.order_id);
    const files = await this.getOrderFiles(claimed.order_id);
    if (!jobRow || !order || !files[0]) return null;

    const { data: printer } = claimed.printer_id
      ? await db.from("printers").select("system_name").eq("id", claimed.printer_id).maybeSingle()
      : { data: null };

    return {
      job: {
        id: jobRow.id,
        orderId: jobRow.order_id,
        shopId: jobRow.shop_id,
        printerId: jobRow.printer_id || undefined,
        agentDeviceId: jobRow.agent_device_id || undefined,
        idempotencyKey: jobRow.idempotency_key,
        status: jobRow.status,
        leaseToken: jobRow.lease_token || undefined,
        leaseExpiresAt: jobRow.lease_expires_at || undefined,
        attempts: jobRow.attempts,
        createdAt: jobRow.created_at,
        updatedAt: jobRow.updated_at,
      },
      order,
      file: files[0],
      printerName: printer?.system_name || undefined,
    };
  },

  async updateAgentJobStatus(params: {
    jobId: string;
    deviceId: string;
    leaseToken: string;
    status: "PRINT_SUBMITTED" | "COMPLETED" | "FAILED";
    spoolerJobId?: string;
    errorMessage?: string;
    note?: string;
  }): Promise<PrintOrder> {
    const db = getAdmin();
    const { data: job } = await db
      .from("print_jobs")
      .select("*")
      .eq("id", params.jobId)
      .eq("agent_device_id", params.deviceId)
      .maybeSingle();
    if (!job) throw new Error("Print job not found");
    if (job.lease_token !== params.leaseToken) throw new Error("Invalid job lease token");

    await db
      .from("print_jobs")
      .update({
        spooler_job_id: params.spoolerJobId || job.spooler_job_id,
        error_message: params.errorMessage || null,
        ...(params.status === "PRINT_SUBMITTED" ? { submitted_at: new Date().toISOString() } : {}),
      })
      .eq("id", job.id);

    return this.transitionOrderStatus(
      job.order_id,
      params.status,
      "agent",
      params.deviceId,
      params.note || params.errorMessage,
      params.errorMessage ? { failureReason: params.errorMessage } : undefined
    );
  },

  async getAdminOverview() {
    const db = getAdmin();
    const [{ data: shops }, { data: plans }, { data: subs }, { data: orders }, { data: devices }, { data: payments }, { data: auditLogs }] =
      await Promise.all([
        db.from("shops").select("id, slug, name, owner_id, status, is_open, brand_color, city, created_at, updated_at"),
        db.from("subscription_plans").select("id, code, name, description, price_monthly_paise, max_printers, max_monthly_orders, auto_print_enabled, custom_branding_enabled, priority_support, trial_days, is_active"),
        db.from("subscriptions").select("id, shop_id, plan_id, status, current_period_start, current_period_end, cancel_at_period_end"),
        db.from("print_orders").select("id, shop_id").limit(5000),
        db.from("print_agent_devices").select("id, shop_id, device_name, is_online, is_revoked, last_heartbeat_at, created_at"),
        db.from("payments").select("id, order_id, shop_id, provider, amount_paise, method, status, created_at, updated_at").order("created_at", { ascending: false }).limit(25),
        db.from("audit_logs").select("id, shop_id, actor_id, actor_role, action, resource_type, resource_id, metadata, created_at").order("created_at", { ascending: false }).limit(30),
      ]);

    const mappedPlans = (plans || []).map(mapPlan);
    const plansById = new Map(mappedPlans.map((p) => [p.id, p]));
    const mappedShops = (shops || []).map(mapShop);

    const mrrPaise = (subs || [])
      .filter((s) => s.status === "active")
      .reduce((sum, s) => sum + (plansById.get(s.plan_id)?.priceMonthlyPaise || 0), 0);

    const platformRevenuePaise = (payments || [])
      .filter((p) => p.status === "captured")
      .reduce((sum, p) => sum + Number(p.amount_paise), 0);

    return {
      totalShops: mappedShops.length,
      activeShops: mappedShops.filter((s) => s.status === "active").length,
      inactiveShops: mappedShops.filter((s) => s.status !== "active").length,
      totalOrders: (orders || []).length,
      platformRevenuePaise,
      mrrPaise,
      shops: mappedShops.map((s) => {
        const sub = (subs || []).find((sb) => sb.shop_id === s.id);
        const plan = sub ? plansById.get(sub.plan_id) : undefined;
        const ordersCount = (orders || []).filter((o) => o.shop_id === s.id).length;
        return {
          ...s,
          subscription: sub ? mapSubscription(sub, plan?.code || "free_trial") : undefined,
          plan,
          ordersCount,
        };
      }),
      plans: mappedPlans,
      devices: (devices || []).map((d) => ({
        ...mapAgent(d),
        tokenHash: "***redacted***",
        shopName: mappedShops.find((s) => s.id === d.shop_id)?.name || d.shop_id,
      })),
      payments: (payments || []).map(mapPayment),
      auditLogs: (auditLogs || []).map((l) => ({
        id: l.id,
        shopId: l.shop_id,
        actorId: l.actor_id,
        actorRole: l.actor_role,
        action: l.action,
        resourceType: l.resource_type,
        resourceId: l.resource_id,
        metadata: l.metadata,
        createdAt: l.created_at,
      })) as AuditLog[],
    };
  },

  async adminUpdateShop(
    shopId: string,
    patch: {
      status?: ShopStatus;
      planCode?: SubscriptionPlan["code"];
      subscriptionStatus?: Subscription["status"];
      extendDays?: number;
      autoPrintEnabled?: boolean;
    },
    actorId?: string
  ) {
    const db = getAdmin();
    const shopUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status) shopUpdate.status = patch.status;
    if (patch.autoPrintEnabled !== undefined) shopUpdate.auto_print_enabled = patch.autoPrintEnabled;
    if (patch.status || patch.autoPrintEnabled !== undefined) {
      await db.from("shops").update(shopUpdate).eq("id", shopId);
    }

    if (patch.planCode || patch.subscriptionStatus || patch.extendDays) {
      const { data: existing } = await db.from("subscriptions").select("*").eq("shop_id", shopId).maybeSingle();
      let planId = existing?.plan_id;
      let defaultStatus = existing?.status || "active";

      if (patch.planCode) {
        const { data: plan } = await db.from("subscription_plans").select("*").eq("code", patch.planCode).single();
        if (plan) {
          planId = plan.id;
          defaultStatus = plan.code === "free_trial" ? "trialing" : "active";
        }
      }

      const nextStatus = patch.subscriptionStatus || defaultStatus;
      const baseEnd = existing?.current_period_end ? new Date(existing.current_period_end).getTime() : Date.now();
      const nextEnd = patch.extendDays
        ? new Date(Math.max(Date.now(), baseEnd) + patch.extendDays * 86400_000).toISOString()
        : existing?.current_period_end || new Date(Date.now() + 30 * 86400_000).toISOString();

      if (existing) {
        await db
          .from("subscriptions")
          .update({ plan_id: planId, status: nextStatus, current_period_end: nextEnd, updated_at: new Date().toISOString() })
          .eq("id", existing.id);
      } else if (planId) {
        await db
          .from("subscriptions")
          .insert({ shop_id: shopId, plan_id: planId, status: nextStatus, current_period_end: nextEnd });
      }
    }

    await db.from("audit_logs").insert({
      shop_id: shopId,
      actor_id: actorId || null,
      actor_role: "super_admin",
      action: "admin.shop.updated",
      resource_type: "shop",
      resource_id: shopId,
      metadata: patch,
    });
    return this.getShopById(shopId);
  },

  async adminDeleteShop(shopId: string, actorId?: string) {
    const db = getAdmin();
    await db.from("shops").delete().eq("id", shopId);
    await db.from("audit_logs").insert({
      actor_id: actorId || null,
      actor_role: "super_admin",
      action: "admin.shop.deleted",
      resource_type: "shop",
      resource_id: shopId,
      metadata: {},
    });
    return true;
  },

  async adminUpdatePlan(
    planId: string,
    patch: { priceMonthlyPaise?: number; maxPrinters?: number; maxMonthlyOrders?: number; trialDays?: number },
    actorId?: string
  ) {
    const db = getAdmin();
    const updateRow: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.priceMonthlyPaise !== undefined) updateRow.price_monthly_paise = patch.priceMonthlyPaise;
    if (patch.maxPrinters !== undefined) updateRow.max_printers = patch.maxPrinters;
    if (patch.maxMonthlyOrders !== undefined) updateRow.max_monthly_orders = patch.maxMonthlyOrders;
    if (patch.trialDays !== undefined) updateRow.trial_days = patch.trialDays;
    const { data } = await db.from("subscription_plans").update(updateRow).eq("id", planId).select().single();
    await db.from("audit_logs").insert({
      actor_id: actorId || null,
      actor_role: "super_admin",
      action: "admin.plan.updated",
      resource_type: "subscription_plan",
      resource_id: planId,
      metadata: patch,
    });
    return data ? mapPlan(data) : null;
  },
};
