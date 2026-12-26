import crypto from "crypto";
import fs from "fs";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseStore } from "./supabase-store";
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

interface LocalDbSchema {
  users: User[];
  subscriptionPlans: SubscriptionPlan[];
  shops: Shop[];
  subscriptions: Subscription[];
  agentDevices: AgentDevice[];
  printers: Printer[];
  pricingRules: PricingRule[];
  printOrders: PrintOrder[];
  orderFiles: OrderFile[];
  printJobs: PrintJob[];
  jobEvents: JobEvent[];
  payments: Payment[];
  refunds: Refund[];
  auditLogs: AuditLog[];
}

const DATA_ROOT = path.join(process.cwd(), ".local-data");
const DB_FILE = path.join(DATA_ROOT, "db.json");
const STORAGE_ROOT = path.join(DATA_ROOT, "storage");

export function isSupabaseConfigured(): boolean {
  const mode = process.env.SCAN2PRINT_DATA_MODE || "auto";
  if (mode === "local") return false;
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL.startsWith("http")
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function ensureLocalDirs() {
  if (!fs.existsSync(DATA_ROOT)) fs.mkdirSync(DATA_ROOT, { recursive: true });
  if (!fs.existsSync(STORAGE_ROOT)) fs.mkdirSync(STORAGE_ROOT, { recursive: true });
}

function createInitialSeed(): LocalDbSchema {
  const now = new Date().toISOString();
  const in30Days = new Date(Date.now() + 30 * 86400_000).toISOString();

  const plans: SubscriptionPlan[] = [
    {
      id: "plan-trial",
      code: "free_trial",
      name: "Free Trial",
      description: "14-day full-featured trial for new Xerox & print shops",
      priceMonthlyPaise: 0,
      maxPrinters: 2,
      maxMonthlyOrders: 150,
      autoPrintEnabled: true,
      customBrandingEnabled: false,
      prioritySupport: false,
      trialDays: 14,
      isActive: true,
    },
    {
      id: "plan-basic",
      code: "basic",
      name: "Basic",
      description: "Essential QR printing for single-printer shops",
      priceMonthlyPaise: 49900,
      maxPrinters: 1,
      maxMonthlyOrders: 1000,
      autoPrintEnabled: true,
      customBrandingEnabled: false,
      prioritySupport: false,
      trialDays: 0,
      isActive: true,
    },
    {
      id: "plan-pro",
      code: "pro",
      name: "Pro",
      description: "Multi-printer auto-print with custom shop branding",
      priceMonthlyPaise: 129900,
      maxPrinters: 5,
      maxMonthlyOrders: 5000,
      autoPrintEnabled: true,
      customBrandingEnabled: true,
      prioritySupport: true,
      trialDays: 0,
      isActive: true,
    },
    {
      id: "plan-business",
      code: "business",
      name: "Business",
      description: "High-volume multi-counter print automation",
      priceMonthlyPaise: 299900,
      maxPrinters: 20,
      maxMonthlyOrders: 25000,
      autoPrintEnabled: true,
      customBrandingEnabled: true,
      prioritySupport: true,
      trialDays: 0,
      isActive: true,
    },
  ];

  const users: User[] = [
    {
      id: "user-admin-1",
      email: "admin@scan2print.dev",
      fullName: "Platform Super Admin",
      role: "super_admin",
      locale: "en",
      passwordHash: sha256Hex("DemoAdmin123!"),
      createdAt: now,
    },
    {
      id: "user-shop-1",
      email: "sharma@scan2print.dev",
      fullName: "Rajesh Sharma",
      phone: "+91 9876543210",
      role: "shop_owner",
      locale: "en",
      shopId: "shop-sharma",
      passwordHash: sha256Hex("DemoShop123!"),
      createdAt: now,
    },
    {
      id: "user-shop-2",
      email: "campus@scan2print.dev",
      fullName: "Ananya Verma",
      phone: "+91 9123456780",
      role: "shop_owner",
      locale: "en",
      shopId: "shop-campus",
      passwordHash: sha256Hex("DemoShop123!"),
      createdAt: now,
    },
  ];

  const shops: Shop[] = [
    {
      id: "shop-sharma",
      slug: "sharma-xerox",
      name: "Sharma Digital Xerox & Print",
      ownerId: "user-shop-1",
      status: "active",
      isOpen: true,
      brandColor: "#2563eb",
      address: "Shop 12, Sector 18 Market, Noida",
      city: "Noida",
      phone: "+91 9876543210",
      openingHours: { mon_sat: "08:30 - 21:30", sun: "10:00 - 18:00" },
      autoPrintEnabled: true,
      maxUploadSizeMb: 25,
      maxCopiesPerOrder: 50,
      completedRetentionMinutes: 0,
      failedRetentionMinutes: 60,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "shop-campus",
      slug: "campus-print-hub",
      name: "Campus Print Hub",
      ownerId: "user-shop-2",
      status: "active",
      isOpen: true,
      brandColor: "#059669",
      address: "Gate 2, University Road, Pune",
      city: "Pune",
      phone: "+91 9123456780",
      openingHours: { mon_sat: "08:00 - 20:00", sun: "Closed" },
      autoPrintEnabled: true,
      maxUploadSizeMb: 20,
      maxCopiesPerOrder: 30,
      completedRetentionMinutes: 0,
      failedRetentionMinutes: 30,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const subscriptions: Subscription[] = [
    {
      id: "sub-sharma",
      shopId: "shop-sharma",
      planId: "plan-pro",
      planCode: "pro",
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: in30Days,
      cancelAtPeriodEnd: false,
    },
    {
      id: "sub-campus",
      shopId: "shop-campus",
      planId: "plan-basic",
      planCode: "basic",
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: in30Days,
      cancelAtPeriodEnd: false,
    },
  ];

  const printers: Printer[] = [
    {
      id: "prn-sharma-1",
      shopId: "shop-sharma",
      name: "Canon imageRUNNER 2625i (Main)",
      systemName: "Canon imageRUNNER 2625i",
      isDefault: true,
      isOnline: true,
      supportsColor: false,
      supportsDuplex: true,
      supportedSizes: ["A4", "A3", "A5", "Legal"],
      spoolerStatus: "ready",
      lastStatusAt: now,
    },
    {
      id: "prn-sharma-2",
      shopId: "shop-sharma",
      name: "Epson EcoTank L8050 (Color & Photo)",
      systemName: "Epson EcoTank L8050",
      isDefault: false,
      isOnline: true,
      supportsColor: true,
      supportsDuplex: false,
      supportedSizes: ["A4", "A5"],
      spoolerStatus: "ready",
      lastStatusAt: now,
    },
    {
      id: "prn-campus-1",
      shopId: "shop-campus",
      name: "HP LaserJet Pro M404dn",
      systemName: "HP LaserJet Pro M404dn",
      isDefault: true,
      isOnline: true,
      supportsColor: true,
      supportsDuplex: true,
      supportedSizes: ["A4", "Legal"],
      spoolerStatus: "ready",
      lastStatusAt: now,
    },
  ];

  const pricingRules: PricingRule[] = [
    // Sharma Xerox
    { id: "pr-s-1", shopId: "shop-sharma", paperSize: "A4", colorMode: "bw", duplexMode: "single", pricePerPagePaise: 200, bulkThresholdPages: 25, bulkPricePerPagePaise: 150, isActive: true },
    { id: "pr-s-2", shopId: "shop-sharma", paperSize: "A4", colorMode: "bw", duplexMode: "double", pricePerPagePaise: 150, bulkThresholdPages: 25, bulkPricePerPagePaise: 120, isActive: true },
    { id: "pr-s-3", shopId: "shop-sharma", paperSize: "A4", colorMode: "color", duplexMode: "single", pricePerPagePaise: 1000, bulkThresholdPages: 20, bulkPricePerPagePaise: 800, isActive: true },
    { id: "pr-s-4", shopId: "shop-sharma", paperSize: "A4", colorMode: "color", duplexMode: "double", pricePerPagePaise: 900, bulkThresholdPages: 20, bulkPricePerPagePaise: 750, isActive: true },
    { id: "pr-s-5", shopId: "shop-sharma", paperSize: "A3", colorMode: "bw", duplexMode: "single", pricePerPagePaise: 500, isActive: true },
    { id: "pr-s-6", shopId: "shop-sharma", paperSize: "A3", colorMode: "color", duplexMode: "single", pricePerPagePaise: 2000, isActive: true },
    { id: "pr-s-7", shopId: "shop-sharma", paperSize: "Legal", colorMode: "bw", duplexMode: "single", pricePerPagePaise: 300, isActive: true },
    { id: "pr-s-8", shopId: "shop-sharma", paperSize: "A5", colorMode: "bw", duplexMode: "single", pricePerPagePaise: 150, isActive: true },
    // Campus Print Hub
    { id: "pr-c-1", shopId: "shop-campus", paperSize: "A4", colorMode: "bw", duplexMode: "single", pricePerPagePaise: 150, bulkThresholdPages: 30, bulkPricePerPagePaise: 100, isActive: true },
    { id: "pr-c-2", shopId: "shop-campus", paperSize: "A4", colorMode: "bw", duplexMode: "double", pricePerPagePaise: 120, isActive: true },
    { id: "pr-c-3", shopId: "shop-campus", paperSize: "A4", colorMode: "color", duplexMode: "single", pricePerPagePaise: 800, isActive: true },
  ];

  return {
    users,
    subscriptionPlans: plans,
    shops,
    subscriptions,
    agentDevices: [],
    printers,
    pricingRules,
    printOrders: [],
    orderFiles: [],
    printJobs: [],
    jobEvents: [],
    payments: [],
    refunds: [],
    auditLogs: [],
  };
}

function readDb(): LocalDbSchema {
  ensureLocalDirs();
  if (!fs.existsSync(DB_FILE)) {
    const seed = createInitialSeed();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8")) as LocalDbSchema;
}

function writeDb(db: LocalDbSchema): void {
  ensureLocalDirs();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

function addAudit(
  db: LocalDbSchema,
  entry: Omit<AuditLog, "id" | "createdAt">
) {
  db.auditLogs.unshift({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (db.auditLogs.length > 500) db.auditLogs = db.auditLogs.slice(0, 500);
}

// Allowed state machine transitions
const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  CREATED: ["UPLOADED", "CANCELLED"],
  UPLOADED: ["CONFIGURED", "PAYMENT_PENDING", "CANCELLED"],
  CONFIGURED: ["PAYMENT_PENDING", "CANCELLED"],
  PAYMENT_PENDING: ["PAID", "QUEUED", "FAILED", "CANCELLED"],
  PAID: ["QUEUED", "REFUND_PENDING", "CANCELLED"],
  QUEUED: ["CLAIMED", "PRINT_SUBMITTED", "COMPLETED", "FAILED", "CANCELLED", "REFUND_PENDING"],
  CLAIMED: ["PRINT_SUBMITTED", "COMPLETED", "FAILED"],
  PRINT_SUBMITTED: ["COMPLETED", "FAILED"],
  COMPLETED: [],
  FAILED: ["QUEUED", "REFUND_PENDING", "CANCELLED"],
  CANCELLED: [],
  REFUND_PENDING: ["REFUNDED"],
  REFUNDED: [],
};

export const localStore = {
  // --- Auth ---
  authenticateUser(email: string, password: string): User | null {
    const db = readDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.passwordHash !== sha256Hex(password)) return null;
    return user;
  },

  registerShopkeeper(params: {
    fullName: string;
    email: string;
    password: string;
    shopName: string;
    city?: string;
    phone?: string;
  }): User {
    const db = readDb();
    const cleanEmail = params.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error("Email is already registered");
    }
    const now = new Date().toISOString();
    const userId = crypto.randomUUID();
    const shopId = crypto.randomUUID();
    const baseSlug = params.shopName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "print-shop";
    const slug = db.shops.some((s) => s.slug === baseSlug) ? `${baseSlug}-${crypto.randomBytes(2).toString("hex")}` : baseSlug;

    const user: User = {
      id: userId,
      email: cleanEmail,
      fullName: params.fullName.trim(),
      phone: params.phone?.trim(),
      role: "shop_owner",
      locale: "en",
      passwordHash: sha256Hex(params.password),
      shopId,
      createdAt: now,
    };
    db.users.push(user);

    db.shops.push({
      id: shopId,
      slug,
      name: params.shopName.trim(),
      ownerId: userId,
      status: "active",
      isOpen: true,
      brandColor: "#2563eb",
      city: params.city?.trim(),
      phone: params.phone?.trim(),
      openingHours: { mon_sat: "09:00 - 21:00" },
      autoPrintEnabled: true,
      maxUploadSizeMb: 20,
      maxCopiesPerOrder: 50,
      completedRetentionMinutes: 0,
      failedRetentionMinutes: 60,
      createdAt: now,
      updatedAt: now,
    });

    const trialPlan = db.subscriptionPlans.find((p) => p.code === "free_trial") || db.subscriptionPlans[0];
    if (trialPlan) {
      db.subscriptions.push({
        id: crypto.randomUUID(),
        shopId,
        planId: trialPlan.id,
        planCode: trialPlan.code,
        status: "trialing",
        currentPeriodStart: now,
        currentPeriodEnd: new Date(Date.now() + 14 * 86400_000).toISOString(),
        cancelAtPeriodEnd: false,
      });
    }

    db.printers.push({
      id: crypto.randomUUID(),
      shopId,
      name: "Main Shop Printer",
      systemName: "Scan2Print Virtual Simulator",
      isDefault: true,
      isOnline: true,
      supportsColor: true,
      supportsDuplex: true,
      supportedSizes: ["A4", "A3", "A5", "Legal"],
      spoolerStatus: "ready",
      lastStatusAt: now,
    });

    db.pricingRules.push(
      { id: crypto.randomUUID(), shopId, paperSize: "A4", colorMode: "bw", duplexMode: "single", pricePerPagePaise: 200, bulkThresholdPages: 25, bulkPricePerPagePaise: 150, isActive: true },
      { id: crypto.randomUUID(), shopId, paperSize: "A4", colorMode: "bw", duplexMode: "double", pricePerPagePaise: 150, isActive: true },
      { id: crypto.randomUUID(), shopId, paperSize: "A4", colorMode: "color", duplexMode: "single", pricePerPagePaise: 1000, isActive: true }
    );

    writeDb(db);
    return user;
  },

  getUserById(id: string): User | null {
    return readDb().users.find((u) => u.id === id) || null;
  },

  // --- Shops & Entitlements ---
  getShopBySlug(slug: string): Shop | null {
    return readDb().shops.find((s) => s.slug === slug) || null;
  },

  getShopById(id: string): Shop | null {
    return readDb().shops.find((s) => s.id === id) || null;
  },

  listShops(): Shop[] {
    return readDb().shops;
  },

  getShopPrinters(shopId: string): Printer[] {
    return readDb().printers.filter((p) => p.shopId === shopId);
  },

  getShopPricing(shopId: string): PricingRule[] {
    return readDb().pricingRules.filter((r) => r.shopId === shopId && r.isActive);
  },

  getShopSubscription(shopId: string): { subscription: Subscription | null; plan: SubscriptionPlan | null } {
    const db = readDb();
    const sub = db.subscriptions.find((s) => s.shopId === shopId) || null;
    const plan = sub ? db.subscriptionPlans.find((p) => p.id === sub.planId) || null : null;
    return { subscription: sub, plan };
  },

  checkEntitlement(shopId: string, action: "accept_order" | "auto_print" | "add_printer"): { allowed: boolean; reason?: string } {
    const db = readDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop) return { allowed: false, reason: "Shop not found" };
    if (shop.status !== "active") return { allowed: false, reason: `Shop is currently ${shop.status}` };

    const sub = db.subscriptions.find((s) => s.shopId === shopId);
    if (!sub || (sub.status !== "active" && sub.status !== "trialing")) {
      return { allowed: false, reason: "Shop subscription is inactive or expired" };
    }
    const plan = db.subscriptionPlans.find((p) => p.id === sub.planId);
    if (!plan) return { allowed: false, reason: "Subscription plan not found" };

    if (action === "accept_order") {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const monthlyCount = db.printOrders.filter(
        (o) => o.shopId === shopId && new Date(o.createdAt) >= monthStart
      ).length;
      if (monthlyCount >= plan.maxMonthlyOrders) {
        return { allowed: false, reason: `Monthly order limit (${plan.maxMonthlyOrders}) reached for ${plan.name} plan` };
      }
    }

    if (action === "auto_print" && !plan.autoPrintEnabled) {
      return { allowed: false, reason: "Auto-print is not enabled on current plan" };
    }

    if (action === "add_printer") {
      const count = db.printers.filter((p) => p.shopId === shopId).length;
      if (count >= plan.maxPrinters) {
        return { allowed: false, reason: `Printer limit (${plan.maxPrinters}) reached for ${plan.name} plan` };
      }
    }

    return { allowed: true };
  },

  updateShopSettings(shopId: string, patch: Partial<Shop>, actorId?: string): Shop | null {
    const db = readDb();
    const idx = db.shops.findIndex((s) => s.id === shopId);
    if (idx === -1) return null;
    db.shops[idx] = {
      ...db.shops[idx],
      ...patch,
      id: db.shops[idx].id,
      slug: db.shops[idx].slug,
      updatedAt: new Date().toISOString(),
    };
    addAudit(db, {
      shopId,
      actorId,
      actorRole: "shop_owner",
      action: "shop.settings.updated",
      resourceType: "shop",
      resourceId: shopId,
      metadata: { fields: Object.keys(patch) },
    });
    writeDb(db);
    return db.shops[idx];
  },

  updatePricingRules(shopId: string, rules: PricingRule[]): PricingRule[] {
    const db = readDb();
    db.pricingRules = db.pricingRules.filter((r) => r.shopId !== shopId).concat(
      rules.map((r) => ({ ...r, shopId }))
    );
    writeDb(db);
    return db.pricingRules.filter((r) => r.shopId === shopId);
  },

  // --- Private Storage Helpers ---
  savePrivateFile(shopId: string, orderId: string, ext: string, buffer: Buffer): string {
    ensureLocalDirs();
    const dir = path.join(STORAGE_ROOT, shopId, orderId);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `${crypto.randomUUID()}.${ext}`;
    const relPath = path.posix.join(shopId, orderId, fileName);
    fs.writeFileSync(path.join(STORAGE_ROOT, relPath), buffer);
    return relPath;
  },

  readPrivateFile(storagePath: string): Buffer | null {
    const abs = path.join(STORAGE_ROOT, storagePath);
    if (!abs.startsWith(STORAGE_ROOT) || !fs.existsSync(abs)) return null;
    return fs.readFileSync(abs);
  },

  deletePrivateFile(storagePath: string): boolean {
    const abs = path.join(STORAGE_ROOT, storagePath);
    if (abs.startsWith(STORAGE_ROOT) && fs.existsSync(abs)) {
      fs.unlinkSync(abs);
      return true;
    }
    return false;
  },

  /**
   * Immediately purges all uploaded files for an order from BOTH private storage AND database.
   * Ensures zero leftover customer documents and prevents storage bloat.
   */
  purgeOrderFiles(orderId: string, reason: string = "completed"): number {
    const db = readDb();
    const files = db.orderFiles.filter((f) => f.orderId === orderId);
    let purged = 0;
    for (const f of files) {
      this.deletePrivateFile(f.storagePath);
      purged++;
    }
    if (files.length > 0) {
      db.orderFiles = db.orderFiles.filter((f) => f.orderId !== orderId);
      const orderIdx = db.printOrders.findIndex((o) => o.id === orderId);
      if (orderIdx !== -1) {
        db.printOrders[orderIdx].filesPurgedAt = new Date().toISOString();
      }
      addAudit(db, {
        shopId: db.printOrders[orderIdx]?.shopId,
        actorRole: "system",
        action: "order_files.purged",
        resourceType: "print_order",
        resourceId: orderId,
        metadata: { purgedCount: purged, reason },
      });
      writeDb(db);
    }
    return purged;
  },

  cleanupExpiredFiles(): number {
    const db = readDb();
    const now = Date.now();
    const expired = db.orderFiles.filter((f) => new Date(f.expiresAt).getTime() <= now);
    if (expired.length === 0) return 0;
    for (const f of expired) {
      this.deletePrivateFile(f.storagePath);
    }
    const expiredIds = new Set(expired.map((e) => e.id));
    db.orderFiles = db.orderFiles.filter((f) => !expiredIds.has(f.id));
    writeDb(db);
    return expired.length;
  },

  // --- Orders & State Machine ---
  createOrderWithFile(params: {
    shopId: string;
    customerSessionToken: string;
    customerName?: string;
    customerPhone?: string;
    printConfig: PrintConfig;
    fileBuffer: Buffer;
    fileType: OrderFile["fileType"];
    pageCount: number;
    isPrintReadyPdf: boolean;
  }): { order: PrintOrder; file: OrderFile } {
    const db = readDb();
    const shop = db.shops.find((s) => s.id === params.shopId);
    if (!shop) throw new Error("Shop not found");

    const entitlement = this.checkEntitlement(params.shopId, "accept_order");
    if (!entitlement.allowed) throw new Error(entitlement.reason || "Shop cannot accept orders");

    const rules = db.pricingRules.filter((r) => r.shopId === params.shopId && r.isActive);
    const copies = Math.min(Math.max(1, params.printConfig.copies || 1), shop.maxCopiesPerOrder);
    const normalizedConfig: PrintConfig = { ...params.printConfig, copies };
    const price = calculateOrderPrice(rules, normalizedConfig, params.pageCount);

    const orderId = crypto.randomUUID();
    const orderNumber = `S2P-${Date.now().toString(36).toUpperCase().slice(-5)}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date().toISOString();
    const ext = params.fileType === "application/pdf" ? "pdf" : params.fileType.split("/")[1];
    const storagePath = this.savePrivateFile(params.shopId, orderId, ext, params.fileBuffer);
    const checksum = sha256Hex(params.fileBuffer);

    const order: PrintOrder = {
      id: orderId,
      orderNumber,
      shopId: params.shopId,
      printerId: normalizedConfig.printerId || db.printers.find((p) => p.shopId === params.shopId && p.isDefault)?.id,
      customerSessionToken: params.customerSessionToken,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      status: "CONFIGURED",
      printConfig: normalizedConfig,
      totalPages: params.pageCount,
      copies,
      amountPaise: price.totalPaise,
      consentAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const expiresAt = new Date(Date.now() + (shop.failedRetentionMinutes || 15) * 60_000).toISOString();
    const file: OrderFile = {
      id: crypto.randomUUID(),
      orderId,
      shopId: params.shopId,
      storageBucket: "print-documents",
      storagePath,
      fileType: params.fileType,
      fileSizeBytes: params.fileBuffer.length,
      pageCount: params.pageCount,
      checksumSha256: checksum,
      isPrintReadyPdf: params.isPrintReadyPdf,
      expiresAt,
      createdAt: now,
    };

    db.printOrders.unshift(order);
    db.orderFiles.push(file);
    writeDb(db);
    return { order, file };
  },

  getOrderById(orderId: string): PrintOrder | null {
    return readDb().printOrders.find((o) => o.id === orderId) || null;
  },

  getOrderFiles(orderId: string): OrderFile[] {
    return readDb().orderFiles.filter((f) => f.orderId === orderId);
  },

  getOrderFileById(fileId: string): OrderFile | null {
    return readDb().orderFiles.find((f) => f.id === fileId) || null;
  },

  listShopOrderFiles(shopId: string): OrderFile[] {
    return readDb().orderFiles.filter((f) => f.shopId === shopId);
  },

  getOrderEvents(orderId: string): JobEvent[] {
    return readDb().jobEvents.filter((e) => e.orderId === orderId);
  },

  getOrderPayment(orderId: string): Payment | null {
    return readDb().payments.find((p) => p.orderId === orderId) || null;
  },

  listShopOrders(shopId: string): PrintOrder[] {
    return readDb().printOrders.filter((o) => o.shopId === shopId);
  },

  transitionOrderStatus(
    orderId: string,
    toStatus: OrderStatus,
    actorType: JobEvent["actorType"],
    actorId?: string,
    note?: string,
    extra?: Partial<PrintOrder>
  ): PrintOrder {
    const db = readDb();
    const idx = db.printOrders.findIndex((o) => o.id === orderId);
    if (idx === -1) throw new Error("Order not found");
    const order = db.printOrders[idx];
    const allowed = VALID_TRANSITIONS[order.status] || [];
    if (order.status !== toStatus && !allowed.includes(toStatus)) {
      throw new Error(`Invalid state transition: ${order.status} -> ${toStatus}`);
    }

    const now = new Date().toISOString();
    const updated: PrintOrder = {
      ...order,
      ...extra,
      status: toStatus,
      updatedAt: now,
      completedAt: toStatus === "COMPLETED" ? now : order.completedAt,
    };
    db.printOrders[idx] = updated;

    // Ensure print job exists when entering QUEUED
    let job = db.printJobs.find((j) => j.orderId === orderId);
    if (toStatus === "QUEUED" && !job) {
      job = {
        id: crypto.randomUUID(),
        orderId,
        shopId: order.shopId,
        printerId: order.printerId,
        idempotencyKey: `job-${orderId}`,
        status: "QUEUED",
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      };
      db.printJobs.push(job);
    } else if (job) {
      job.status = toStatus;
      job.updatedAt = now;
      if (toStatus === "COMPLETED") job.completedAt = now;
    }

    if (job) {
      db.jobEvents.push({
        id: crypto.randomUUID(),
        jobId: job.id,
        orderId,
        fromStatus: order.status,
        toStatus,
        actorType,
        actorId,
        note,
        createdAt: now,
      });
    }

    writeDb(db);

    // Automatic storage & DB purge as soon as order is COMPLETED!
    if (toStatus === "COMPLETED") {
      this.purgeOrderFiles(orderId, "order_completed");
    }

    return this.getOrderById(orderId)!;
  },

  // --- Payments & Refunds ---
  createPaymentRecord(params: {
    orderId: string;
    provider: "razorpay" | "cash";
    method: PaymentMethod;
    razorpayOrderId?: string;
  }): Payment {
    const db = readDb();
    const order = db.printOrders.find((o) => o.id === params.orderId);
    if (!order) throw new Error("Order not found");

    const existing = db.payments.find(
      (p) => p.orderId === params.orderId && (p.status === "captured" || p.razorpayOrderId === params.razorpayOrderId)
    );
    if (existing) return existing;

    const now = new Date().toISOString();
    const payment: Payment = {
      id: crypto.randomUUID(),
      orderId: order.id,
      shopId: order.shopId,
      provider: params.provider,
      razorpayOrderId: params.razorpayOrderId,
      amountPaise: order.amountPaise,
      currency: "INR",
      method: params.method,
      status: "created",
      createdAt: now,
      updatedAt: now,
    };
    db.payments.unshift(payment);
    order.paymentMethod = params.method;
    if (order.status === "CONFIGURED") {
      order.status = "PAYMENT_PENDING";
      order.updatedAt = now;
    }
    writeDb(db);
    return payment;
  },

  markPaymentCaptured(params: {
    orderId: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
    webhookEventId?: string;
    actorType: "webhook" | "shopkeeper" | "system";
  }): { payment: Payment; order: PrintOrder; alreadyProcessed: boolean } {
    const db = readDb();
    if (params.webhookEventId) {
      const replay = db.payments.find((p) => p.webhookEventId === params.webhookEventId);
      if (replay) {
        const ord = db.printOrders.find((o) => o.id === replay.orderId)!;
        return { payment: replay, order: ord, alreadyProcessed: true };
      }
    }

    const pIdx = db.payments.findIndex(
      (p) =>
        p.orderId === params.orderId ||
        (params.razorpayOrderId && p.razorpayOrderId === params.razorpayOrderId)
    );
    if (pIdx === -1) throw new Error("Payment record not found");

    const payment = db.payments[pIdx];
    if (payment.status === "captured") {
      const ord = db.printOrders.find((o) => o.id === payment.orderId)!;
      return { payment, order: ord, alreadyProcessed: true };
    }

    const now = new Date().toISOString();
    payment.status = "captured";
    payment.razorpayPaymentId = params.razorpayPaymentId || payment.razorpayPaymentId;
    payment.razorpaySignature = params.razorpaySignature || payment.razorpaySignature;
    payment.webhookEventId = params.webhookEventId || payment.webhookEventId;
    payment.verifiedAt = now;
    payment.updatedAt = now;
    writeDb(db);

    const paidOrder = this.transitionOrderStatus(
      payment.orderId,
      "PAID",
      params.actorType,
      undefined,
      "Payment verified"
    );
    const queuedOrder = this.transitionOrderStatus(
      payment.orderId,
      "QUEUED",
      "system",
      undefined,
      "Queued for printing after verified payment"
    );
    return { payment, order: queuedOrder || paidOrder, alreadyProcessed: false };
  },

  initiateRefund(orderId: string, reason: string, actorId?: string): Refund {
    const db = readDb();
    const order = db.printOrders.find((o) => o.id === orderId);
    const payment = db.payments.find((p) => p.orderId === orderId && p.status === "captured");
    if (!order || !payment) throw new Error("Captured payment not found for order");

    const now = new Date().toISOString();
    const refund: Refund = {
      id: crypto.randomUUID(),
      paymentId: payment.id,
      orderId,
      shopId: order.shopId,
      razorpayRefundId: `rfnd_sim_${crypto.randomUUID().slice(0, 8)}`,
      amountPaise: payment.amountPaise,
      reason,
      status: "processed",
      initiatedBy: actorId,
      createdAt: now,
      updatedAt: now,
    };
    payment.status = "refunded";
    payment.updatedAt = now;
    db.refunds.unshift(refund);
    writeDb(db);

    this.transitionOrderStatus(orderId, "REFUND_PENDING", "shopkeeper", actorId, reason);
    this.transitionOrderStatus(orderId, "REFUNDED", "system", actorId, "Refund processed");
    this.purgeOrderFiles(orderId, "refunded");
    return refund;
  },

  // --- Windows Print Agent ---
  createPairingCode(shopId: string, deviceName: string): { deviceId: string; pairingCode: string; expiresAt: string } {
    const db = readDb();
    const pairingCode = crypto.randomBytes(3).toString("hex").toUpperCase();
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    const device: AgentDevice = {
      id: crypto.randomUUID(),
      shopId,
      deviceName,
      machineFingerprint: "pending",
      tokenHash: "",
      pairingCode,
      pairingExpiresAt: expiresAt,
      isRevoked: false,
      isOnline: false,
      createdAt: new Date().toISOString(),
    };
    db.agentDevices.push(device);
    writeDb(db);
    return { deviceId: device.id, pairingCode, expiresAt };
  },

  completeAgentPairing(params: {
    pairingCode: string;
    deviceName: string;
    machineFingerprint: string;
    agentVersion?: string;
    osInfo?: string;
  }): { deviceId: string; shopId: string; shopName: string; deviceToken: string } | null {
    const db = readDb();
    const idx = db.agentDevices.findIndex(
      (d) =>
        d.pairingCode === params.pairingCode.trim().toUpperCase() &&
        !d.isRevoked &&
        d.pairingExpiresAt &&
        new Date(d.pairingExpiresAt).getTime() > Date.now()
    );
    if (idx === -1) return null;

    const rawToken = crypto.randomBytes(32).toString("hex");
    const dev = db.agentDevices[idx];
    dev.deviceName = params.deviceName || dev.deviceName;
    dev.machineFingerprint = params.machineFingerprint;
    dev.tokenHash = sha256Hex(rawToken);
    dev.pairingCode = undefined;
    dev.pairingExpiresAt = undefined;
    dev.isOnline = true;
    dev.lastHeartbeatAt = new Date().toISOString();
    dev.agentVersion = params.agentVersion;
    dev.osInfo = params.osInfo;

    const shop = db.shops.find((s) => s.id === dev.shopId);
    writeDb(db);
    return {
      deviceId: dev.id,
      shopId: dev.shopId,
      shopName: shop?.name || "Scan2Print Shop",
      deviceToken: rawToken,
    };
  },

  verifyAgentAuth(deviceId: string, deviceToken: string): AgentDevice | null {
    if (!deviceId || !deviceToken) return null;
    const db = readDb();
    const dev = db.agentDevices.find((d) => d.id === deviceId && !d.isRevoked);
    if (!dev || dev.tokenHash !== sha256Hex(deviceToken)) return null;
    return dev;
  },

  listShopAgents(shopId: string): AgentDevice[] {
    return readDb().agentDevices.filter((d) => d.shopId === shopId);
  },

  revokeAgent(deviceId: string, shopId?: string): boolean {
    const db = readDb();
    const dev = db.agentDevices.find((d) => d.id === deviceId && (!shopId || d.shopId === shopId));
    if (!dev) return false;
    dev.isRevoked = true;
    dev.isOnline = false;
    writeDb(db);
    return true;
  },

  recordAgentHeartbeat(deviceId: string, printers: Array<Partial<Printer> & { name: string; system_name?: string }>): { shopName: string; autoPrintEnabled: boolean } {
    const db = readDb();
    const dev = db.agentDevices.find((d) => d.id === deviceId)!;
    const now = new Date().toISOString();
    dev.isOnline = true;
    dev.lastHeartbeatAt = now;

    // Sync reported printers for this shop/device
    for (const rp of printers) {
      const sysName = rp.systemName || rp.system_name || rp.name;
      const existing = db.printers.find((p) => p.shopId === dev.shopId && p.systemName === sysName);
      if (existing) {
        existing.agentDeviceId = dev.id;
        existing.isOnline = rp.isOnline ?? true;
        if (rp.supportsColor !== undefined) existing.supportsColor = rp.supportsColor;
        if (rp.supportsDuplex !== undefined) existing.supportsDuplex = rp.supportsDuplex;
        existing.spoolerStatus = rp.spoolerStatus || "ready";
        existing.lastStatusAt = now;
      }
    }

    const shop = db.shops.find((s) => s.id === dev.shopId)!;
    writeDb(db);
    return { shopName: shop.name, autoPrintEnabled: shop.autoPrintEnabled };
  },

  updatePrinter(
    shopId: string,
    printerId: string,
    patch: { supportsColor?: boolean; supportsDuplex?: boolean; isOnline?: boolean; supportedSizes?: Printer["supportedSizes"] }
  ): Printer | null {
    const db = readDb();
    const pr = db.printers.find((p) => p.id === printerId && p.shopId === shopId);
    if (!pr) return null;
    if (patch.supportsColor !== undefined) pr.supportsColor = patch.supportsColor;
    if (patch.supportsDuplex !== undefined) pr.supportsDuplex = patch.supportsDuplex;
    if (patch.isOnline !== undefined) pr.isOnline = patch.isOnline;
    if (patch.supportedSizes !== undefined) pr.supportedSizes = patch.supportedSizes;
    pr.lastStatusAt = new Date().toISOString();
    writeDb(db);
    return pr;
  },

  claimNextPrintJob(shopId: string, agentDeviceId: string): {
    job: PrintJob;
    order: PrintOrder;
    file: OrderFile;
    printerName?: string;
  } | null {
    const db = readDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop || !shop.autoPrintEnabled) return null;

    const nowMs = Date.now();
    const job = db.printJobs.find(
      (j) =>
        j.shopId === shopId &&
        (j.status === "QUEUED" ||
          (j.status === "CLAIMED" && j.leaseExpiresAt && new Date(j.leaseExpiresAt).getTime() < nowMs && j.attempts < 1))
    );
    if (!job) return null;

    const order = db.printOrders.find((o) => o.id === job.orderId);
    const file = db.orderFiles.find((f) => f.orderId === job.orderId);
    if (!order || !file) return null;

    // Only auto-print verified PAID/QUEUED orders or cash orders approved by shopkeeper
    if (order.paymentMethod === "cash_counter" && !order.cashApprovedAt) return null;

    const leaseToken = crypto.randomUUID();
    const now = new Date().toISOString();
    job.status = "CLAIMED";
    job.agentDeviceId = agentDeviceId;
    job.leaseToken = leaseToken;
    job.leaseExpiresAt = new Date(nowMs + 120_000).toISOString();
    job.attempts += 1;
    job.claimedAt = now;
    job.updatedAt = now;

    order.status = "CLAIMED";
    order.updatedAt = now;

    db.jobEvents.push({
      id: crypto.randomUUID(),
      jobId: job.id,
      orderId: order.id,
      fromStatus: "QUEUED",
      toStatus: "CLAIMED",
      actorType: "agent",
      actorId: agentDeviceId,
      note: "Atomically claimed by Windows Print Agent",
      createdAt: now,
    });
    writeDb(db);

    const printer = db.printers.find((p) => p.id === (job.printerId || order.printerId));
    return { job, order, file, printerName: printer?.systemName };
  },

  updateAgentJobStatus(params: {
    jobId: string;
    deviceId: string;
    leaseToken: string;
    status: "PRINT_SUBMITTED" | "COMPLETED" | "FAILED";
    spoolerJobId?: string;
    errorMessage?: string;
    note?: string;
  }): PrintOrder {
    const db = readDb();
    const job = db.printJobs.find((j) => j.id === params.jobId && j.agentDeviceId === params.deviceId);
    if (!job) throw new Error("Print job not found for this agent");
    if (job.leaseToken !== params.leaseToken) throw new Error("Invalid or expired job lease token");

    if (params.spoolerJobId) job.spoolerJobId = params.spoolerJobId;
    if (params.errorMessage) job.errorMessage = params.errorMessage;
    if (params.status === "PRINT_SUBMITTED") job.submittedAt = new Date().toISOString();
    writeDb(db);

    return this.transitionOrderStatus(
      job.orderId,
      params.status,
      "agent",
      params.deviceId,
      params.note || params.errorMessage,
      params.errorMessage ? { failureReason: params.errorMessage } : undefined
    );
  },

  // --- Super Admin ---
  getAdminOverview() {
    const db = readDb();
    const plansById = new Map(db.subscriptionPlans.map((p) => [p.id, p]));
    const mrrPaise = db.subscriptions
      .filter((s) => s.status === "active")
      .reduce((sum, s) => sum + (plansById.get(s.planId)?.priceMonthlyPaise || 0), 0);

    const platformRevenuePaise = db.payments
      .filter((p) => p.status === "captured")
      .reduce((sum, p) => sum + p.amountPaise, 0);

    return {
      totalShops: db.shops.length,
      activeShops: db.shops.filter((s) => s.status === "active").length,
      inactiveShops: db.shops.filter((s) => s.status !== "active").length,
      totalOrders: db.printOrders.length,
      platformRevenuePaise,
      mrrPaise,
      shops: db.shops.map((s) => {
        const sub = db.subscriptions.find((sb) => sb.shopId === s.id);
        const plan = sub ? plansById.get(sub.planId) : undefined;
        const ordersCount = db.printOrders.filter((o) => o.shopId === s.id).length;
        return { ...s, subscription: sub, plan, ordersCount };
      }),
      plans: db.subscriptionPlans,
      devices: db.agentDevices.map((d) => ({
        ...d,
        tokenHash: "***redacted***",
        shopName: db.shops.find((s) => s.id === d.shopId)?.name || d.shopId,
      })),
      payments: db.payments,
      auditLogs: db.auditLogs.slice(0, 100),
    };
  },

  adminUpdateShop(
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
    const db = readDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop) throw new Error("Shop not found");
    if (patch.status) {
      shop.status = patch.status;
      shop.updatedAt = new Date().toISOString();
    }
    if (patch.autoPrintEnabled !== undefined) {
      shop.autoPrintEnabled = patch.autoPrintEnabled;
    }
    if (patch.planCode || patch.subscriptionStatus || patch.extendDays) {
      let sub = db.subscriptions.find((s) => s.shopId === shopId);
      const plan = patch.planCode
        ? db.subscriptionPlans.find((p) => p.code === patch.planCode)
        : sub
        ? db.subscriptionPlans.find((p) => p.id === sub!.planId)
        : db.subscriptionPlans[0];
      if (plan) {
        const baseEnd = sub?.currentPeriodEnd ? new Date(sub.currentPeriodEnd).getTime() : Date.now();
        const nextEnd = patch.extendDays
          ? new Date(Math.max(Date.now(), baseEnd) + patch.extendDays * 86400_000).toISOString()
          : sub?.currentPeriodEnd || new Date(Date.now() + 30 * 86400_000).toISOString();
        if (!sub) {
          sub = {
            id: crypto.randomUUID(),
            shopId,
            planId: plan.id,
            planCode: plan.code,
            status: patch.subscriptionStatus || (plan.code === "free_trial" ? "trialing" : "active"),
            currentPeriodStart: new Date().toISOString(),
            currentPeriodEnd: nextEnd,
            cancelAtPeriodEnd: false,
          };
          db.subscriptions.push(sub);
        } else {
          sub.planId = plan.id;
          sub.planCode = plan.code;
          sub.status = patch.subscriptionStatus || (plan.code === "free_trial" ? "trialing" : "active");
          sub.currentPeriodEnd = nextEnd;
        }
      }
    }
    addAudit(db, {
      shopId,
      actorId,
      actorRole: "super_admin",
      action: "admin.shop.updated",
      resourceType: "shop",
      resourceId: shopId,
      metadata: patch,
    });
    writeDb(db);
    return shop;
  },

  adminDeleteShop(shopId: string, actorId?: string) {
    const db = readDb();
    db.shops = db.shops.filter((s) => s.id !== shopId);
    db.subscriptions = db.subscriptions.filter((s) => s.shopId !== shopId);
    addAudit(db, {
      actorId,
      actorRole: "super_admin",
      action: "admin.shop.deleted",
      resourceType: "shop",
      resourceId: shopId,
      metadata: {},
    });
    writeDb(db);
    return true;
  },

  adminUpdatePlan(
    planId: string,
    patch: { priceMonthlyPaise?: number; maxPrinters?: number; maxMonthlyOrders?: number; trialDays?: number },
    actorId?: string
  ) {
    const db = readDb();
    const p = db.subscriptionPlans.find((pl) => pl.id === planId);
    if (!p) return null;
    if (patch.priceMonthlyPaise !== undefined) p.priceMonthlyPaise = patch.priceMonthlyPaise;
    if (patch.maxPrinters !== undefined) p.maxPrinters = patch.maxPrinters;
    if (patch.maxMonthlyOrders !== undefined) p.maxMonthlyOrders = patch.maxMonthlyOrders;
    if (patch.trialDays !== undefined) p.trialDays = patch.trialDays;
    addAudit(db, {
      actorId,
      actorRole: "super_admin",
      action: "admin.plan.updated",
      resourceType: "subscription_plan",
      resourceId: planId,
      metadata: patch,
    });
    writeDb(db);
    return p;
  },
};

export const backendStore = {
  authenticateUser: async (email: string, password: string) =>
    isSupabaseConfigured() ? supabaseStore.authenticateUser(email, password) : localStore.authenticateUser(email, password),

  registerShopkeeper: async (params: Parameters<typeof localStore.registerShopkeeper>[0]) =>
    isSupabaseConfigured() ? supabaseStore.registerShopkeeper(params) : localStore.registerShopkeeper(params),

  getUserById: async (id: string) =>
    isSupabaseConfigured() ? supabaseStore.getUserById(id) : localStore.getUserById(id),

  getShopBySlug: async (slug: string) =>
    isSupabaseConfigured() ? supabaseStore.getShopBySlug(slug) : localStore.getShopBySlug(slug),

  getShopById: async (id: string) =>
    isSupabaseConfigured() ? supabaseStore.getShopById(id) : localStore.getShopById(id),

  getShopPrinters: async (shopId: string) =>
    isSupabaseConfigured() ? supabaseStore.getShopPrinters(shopId) : localStore.getShopPrinters(shopId),

  getShopPricing: async (shopId: string) =>
    isSupabaseConfigured() ? supabaseStore.getShopPricing(shopId) : localStore.getShopPricing(shopId),

  getShopSubscription: async (shopId: string) =>
    isSupabaseConfigured() ? supabaseStore.getShopSubscription(shopId) : localStore.getShopSubscription(shopId),

  checkEntitlement: async (shopId: string, action: "accept_order" | "auto_print" | "add_printer") =>
    isSupabaseConfigured() ? supabaseStore.checkEntitlement(shopId, action) : localStore.checkEntitlement(shopId, action),

  updateShopSettings: async (shopId: string, patch: Partial<Shop>, actorId?: string) =>
    isSupabaseConfigured() ? supabaseStore.updateShopSettings(shopId, patch, actorId) : localStore.updateShopSettings(shopId, patch, actorId),

  updatePricingRules: async (shopId: string, rules: PricingRule[]) =>
    isSupabaseConfigured() ? supabaseStore.updatePricingRules(shopId, rules) : localStore.updatePricingRules(shopId, rules),

  readPrivateFile: async (storagePath: string) =>
    isSupabaseConfigured() ? supabaseStore.readPrivateFile(storagePath) : localStore.readPrivateFile(storagePath),

  purgeOrderFiles: async (orderId: string, reason?: string) =>
    isSupabaseConfigured() ? supabaseStore.purgeOrderFiles(orderId, reason) : localStore.purgeOrderFiles(orderId, reason),

  cleanupExpiredFiles: async () =>
    isSupabaseConfigured() ? supabaseStore.cleanupExpiredFiles() : localStore.cleanupExpiredFiles(),

  createOrderWithFile: async (params: Parameters<typeof localStore.createOrderWithFile>[0]) =>
    isSupabaseConfigured() ? supabaseStore.createOrderWithFile(params) : localStore.createOrderWithFile(params),

  getOrderById: async (orderId: string) =>
    isSupabaseConfigured() ? supabaseStore.getOrderById(orderId) : localStore.getOrderById(orderId),

  getOrderFiles: async (orderId: string) =>
    isSupabaseConfigured() ? supabaseStore.getOrderFiles(orderId) : localStore.getOrderFiles(orderId),

  getOrderFileById: async (fileId: string) =>
    isSupabaseConfigured() ? supabaseStore.getOrderFileById(fileId) : localStore.getOrderFileById(fileId),

  listShopOrderFiles: async (shopId: string) =>
    isSupabaseConfigured() ? supabaseStore.listShopOrderFiles(shopId) : localStore.listShopOrderFiles(shopId),

  getOrderEvents: async (orderId: string) =>
    isSupabaseConfigured() ? supabaseStore.getOrderEvents(orderId) : localStore.getOrderEvents(orderId),

  getOrderPayment: async (orderId: string) =>
    isSupabaseConfigured() ? supabaseStore.getOrderPayment(orderId) : localStore.getOrderPayment(orderId),

  listShopOrders: async (shopId: string) =>
    isSupabaseConfigured() ? supabaseStore.listShopOrders(shopId) : localStore.listShopOrders(shopId),

  transitionOrderStatus: async (
    orderId: string,
    toStatus: OrderStatus,
    actorType: JobEvent["actorType"],
    actorId?: string,
    note?: string,
    extra?: Partial<PrintOrder>
  ) =>
    isSupabaseConfigured()
      ? supabaseStore.transitionOrderStatus(orderId, toStatus, actorType, actorId, note, extra)
      : localStore.transitionOrderStatus(orderId, toStatus, actorType, actorId, note, extra),

  createPaymentRecord: async (params: Parameters<typeof localStore.createPaymentRecord>[0]) =>
    isSupabaseConfigured() ? supabaseStore.createPaymentRecord(params) : localStore.createPaymentRecord(params),

  markPaymentCaptured: async (params: Parameters<typeof localStore.markPaymentCaptured>[0]) =>
    isSupabaseConfigured() ? supabaseStore.markPaymentCaptured(params) : localStore.markPaymentCaptured(params),

  initiateRefund: async (orderId: string, reason: string, actorId?: string) =>
    isSupabaseConfigured() ? supabaseStore.initiateRefund(orderId, reason, actorId) : localStore.initiateRefund(orderId, reason, actorId),

  createPairingCode: async (shopId: string, deviceName: string) =>
    isSupabaseConfigured() ? supabaseStore.createPairingCode(shopId, deviceName) : localStore.createPairingCode(shopId, deviceName),

  completeAgentPairing: async (params: Parameters<typeof localStore.completeAgentPairing>[0]) =>
    isSupabaseConfigured() ? supabaseStore.completeAgentPairing(params) : localStore.completeAgentPairing(params),

  verifyAgentAuth: async (deviceId: string, deviceToken: string) =>
    isSupabaseConfigured() ? supabaseStore.verifyAgentAuth(deviceId, deviceToken) : localStore.verifyAgentAuth(deviceId, deviceToken),

  listShopAgents: async (shopId: string) =>
    isSupabaseConfigured() ? supabaseStore.listShopAgents(shopId) : localStore.listShopAgents(shopId),

  revokeAgent: async (deviceId: string, shopId?: string) =>
    isSupabaseConfigured() ? supabaseStore.revokeAgent(deviceId, shopId) : localStore.revokeAgent(deviceId, shopId),

  recordAgentHeartbeat: async (deviceId: string, printers: Parameters<typeof localStore.recordAgentHeartbeat>[1]) =>
    isSupabaseConfigured() ? supabaseStore.recordAgentHeartbeat(deviceId, printers) : localStore.recordAgentHeartbeat(deviceId, printers),

  updatePrinter: async (
    shopId: string,
    printerId: string,
    patch: { supportsColor?: boolean; supportsDuplex?: boolean; isOnline?: boolean; supportedSizes?: Printer["supportedSizes"] }
  ) =>
    isSupabaseConfigured()
      ? supabaseStore.updatePrinter(shopId, printerId, patch)
      : localStore.updatePrinter(shopId, printerId, patch),

  claimNextPrintJob: async (shopId: string, agentDeviceId: string) =>
    isSupabaseConfigured() ? supabaseStore.claimNextPrintJob(shopId, agentDeviceId) : localStore.claimNextPrintJob(shopId, agentDeviceId),

  updateAgentJobStatus: async (params: Parameters<typeof localStore.updateAgentJobStatus>[0]) =>
    isSupabaseConfigured() ? supabaseStore.updateAgentJobStatus(params) : localStore.updateAgentJobStatus(params),

  getAdminOverview: async () =>
    isSupabaseConfigured() ? supabaseStore.getAdminOverview() : localStore.getAdminOverview(),

  adminUpdateShop: async (
    shopId: string,
    patch: {
      status?: ShopStatus;
      planCode?: SubscriptionPlan["code"];
      subscriptionStatus?: Subscription["status"];
      extendDays?: number;
      autoPrintEnabled?: boolean;
    },
    actorId?: string
  ) =>
    isSupabaseConfigured() ? supabaseStore.adminUpdateShop(shopId, patch, actorId) : localStore.adminUpdateShop(shopId, patch, actorId),

  adminDeleteShop: async (shopId: string, actorId?: string) =>
    isSupabaseConfigured() ? supabaseStore.adminDeleteShop(shopId, actorId) : localStore.adminDeleteShop(shopId, actorId),

  adminUpdatePlan: async (
    planId: string,
    patch: { priceMonthlyPaise?: number; maxPrinters?: number; maxMonthlyOrders?: number; trialDays?: number },
    actorId?: string
  ) =>
    isSupabaseConfigured() ? supabaseStore.adminUpdatePlan(planId, patch, actorId) : localStore.adminUpdatePlan(planId, patch, actorId),
};
