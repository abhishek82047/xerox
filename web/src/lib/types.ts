export type UserRole = "customer" | "shop_owner" | "shop_staff" | "super_admin";
export type ShopStatus = "pending" | "active" | "suspended" | "inactive";
export type OrderStatus =
  | "CREATED"
  | "UPLOADED"
  | "CONFIGURED"
  | "PAYMENT_PENDING"
  | "PAID"
  | "QUEUED"
  | "CLAIMED"
  | "PRINT_SUBMITTED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "REFUND_PENDING"
  | "REFUNDED";

export type PaymentMethod =
  | "razorpay_upi"
  | "razorpay_card"
  | "razorpay_netbanking"
  | "razorpay_online"
  | "cash_counter";

export type PaymentStatus = "created" | "authorized" | "captured" | "failed" | "refund_pending" | "refunded";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "cancelled" | "expired";

export type PaperSize = "A4" | "A3" | "A5" | "Legal";
export type ColorMode = "bw" | "color";
export type DuplexMode = "single" | "double";
export type Orientation = "portrait" | "landscape";

export interface PrintConfig {
  paperSize: PaperSize;
  colorMode: ColorMode;
  duplexMode: DuplexMode;
  orientation: Orientation;
  copies: number;
  pageSelection: "all" | "selected" | "custom";
  pageRange?: string;
  pagesPerSheet: 1 | 2 | 4;
  printerId?: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  locale: "en" | "hi";
  passwordHash?: string; // local dev only
  shopId?: string;
  createdAt: string;
}

export interface SubscriptionPlan {
  id: string;
  code: "free_trial" | "basic" | "pro" | "business";
  name: string;
  description: string;
  priceMonthlyPaise: number;
  maxPrinters: number;
  maxMonthlyOrders: number;
  autoPrintEnabled: boolean;
  customBrandingEnabled: boolean;
  prioritySupport: boolean;
  trialDays: number;
  isActive: boolean;
}

export interface Subscription {
  id: string;
  shopId: string;
  planId: string;
  planCode: SubscriptionPlan["code"];
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEndsAt?: string;
  cancelAtPeriodEnd: boolean;
}

export interface Shop {
  id: string;
  slug: string;
  name: string;
  ownerId: string;
  status: ShopStatus;
  isOpen: boolean;
  logoUrl?: string;
  brandColor: string;
  address?: string;
  city?: string;
  phone?: string;
  openingHours: Record<string, string>;
  autoPrintEnabled: boolean;
  maxUploadSizeMb: number;
  maxCopiesPerOrder: number;
  completedRetentionMinutes: number; // 0 = immediate purge on COMPLETED
  failedRetentionMinutes: number;
  razorpayAccountId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Printer {
  id: string;
  shopId: string;
  agentDeviceId?: string;
  name: string;
  systemName: string;
  isDefault: boolean;
  isOnline: boolean;
  supportsColor: boolean;
  supportsDuplex: boolean;
  supportedSizes: PaperSize[];
  spoolerStatus: string;
  lastStatusAt: string;
}

export interface AgentDevice {
  id: string;
  shopId: string;
  deviceName: string;
  machineFingerprint: string;
  tokenHash: string;
  pairingCode?: string;
  pairingExpiresAt?: string;
  isRevoked: boolean;
  isOnline: boolean;
  lastHeartbeatAt?: string;
  agentVersion?: string;
  osInfo?: string;
  createdAt: string;
}

export interface PricingRule {
  id: string;
  shopId: string;
  paperSize: PaperSize;
  colorMode: ColorMode;
  duplexMode: DuplexMode;
  pricePerPagePaise: number;
  bulkThresholdPages?: number;
  bulkPricePerPagePaise?: number;
  isActive: boolean;
}

export interface OrderFile {
  id: string;
  orderId: string;
  shopId: string;
  storageBucket: string;
  storagePath: string;
  fileType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  fileSizeBytes: number;
  pageCount: number;
  checksumSha256: string;
  isPrintReadyPdf: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface PrintOrder {
  id: string;
  orderNumber: string;
  shopId: string;
  printerId?: string;
  customerSessionToken: string;
  customerName?: string;
  customerPhone?: string;
  status: OrderStatus;
  printConfig: PrintConfig;
  totalPages: number;
  copies: number;
  amountPaise: number;
  paymentMethod?: PaymentMethod;
  cashApprovedBy?: string;
  cashApprovedAt?: string;
  consentAcceptedAt: string;
  failureReason?: string;
  filesPurgedAt?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface PrintJob {
  id: string;
  orderId: string;
  shopId: string;
  printerId?: string;
  agentDeviceId?: string;
  idempotencyKey: string;
  status: OrderStatus;
  leaseToken?: string;
  leaseExpiresAt?: string;
  attempts: number;
  spoolerJobId?: string;
  errorMessage?: string;
  claimedAt?: string;
  submittedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobEvent {
  id: string;
  jobId: string;
  orderId: string;
  fromStatus?: OrderStatus;
  toStatus: OrderStatus;
  actorType: "customer" | "shopkeeper" | "agent" | "system" | "webhook";
  actorId?: string;
  note?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  shopId: string;
  provider: "razorpay" | "cash";
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  amountPaise: number;
  currency: "INR";
  method: PaymentMethod;
  status: PaymentStatus;
  webhookEventId?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  orderId: string;
  shopId: string;
  razorpayRefundId?: string;
  amountPaise: number;
  reason?: string;
  status: "pending" | "processed" | "failed";
  initiatedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  shopId?: string;
  actorId?: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}
