import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";
import { signToken } from "@/lib/security";

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user || !user.shopId) {
    return NextResponse.json({ error: "Shopkeeper authentication required" }, { status: 401 });
  }

  const shop = await backendStore.getShopById(user.shopId);
  if (!shop) {
    return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  }

  const [orders, printers, pricingRules, agents, { subscription, plan }, shopFiles] = await Promise.all([
    backendStore.listShopOrders(shop.id),
    backendStore.getShopPrinters(shop.id),
    backendStore.getShopPricing(shop.id),
    backendStore.listShopAgents(shop.id),
    backendStore.getShopSubscription(shop.id),
    backendStore.listShopOrderFiles(shop.id),
  ]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const todayOrdersList = orders.filter((o) => o.createdAt.startsWith(todayStr));
  const monthOrdersList = orders.filter((o) => o.createdAt.startsWith(monthPrefix));

  const isPaidLike = (status: string) =>
    ["PAID", "QUEUED", "CLAIMED", "PRINT_SUBMITTED", "COMPLETED"].includes(status);

  const metrics = {
    todayOrders: todayOrdersList.length,
    pendingOrders: orders.filter((o) => ["CREATED", "UPLOADED", "CONFIGURED", "PAYMENT_PENDING"].includes(o.status)).length,
    paidOrders: orders.filter((o) => o.status === "PAID" || o.status === "QUEUED").length,
    printingOrders: orders.filter((o) => ["CLAIMED", "PRINT_SUBMITTED"].includes(o.status)).length,
    completedOrders: orders.filter((o) => o.status === "COMPLETED").length,
    failedOrders: orders.filter((o) => o.status === "FAILED").length,
    todayRevenuePaise: todayOrdersList.filter((o) => isPaidLike(o.status)).reduce((s, o) => s + o.amountPaise, 0),
    monthlyRevenuePaise: monthOrdersList.filter((o) => isPaidLike(o.status)).reduce((s, o) => s + o.amountPaise, 0),
    totalPagesPrinted: orders
      .filter((o) => o.status === "COMPLETED")
      .reduce((s, o) => s + o.totalPages * o.copies, 0),
  };

  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
  const requestOrigin = host ? `${proto}://${host}` : null;
  const envUrl = process.env.NEXT_PUBLIC_APP_URL;
  const safeEnvUrl = envUrl && !envUrl.includes("supabase.co") ? envUrl.replace(/\/+$/, "") : null;
  const appUrl = requestOrigin || safeEnvUrl || "http://localhost:3000";
  const shopPortalUrl = `${appUrl}/shop/${shop.slug}`;
  const qrDataUrl = await QRCode.toDataURL(shopPortalUrl, { width: 400, margin: 2 });

  const filesByOrder = new Map<string, typeof shopFiles>();
  for (const f of shopFiles) {
    const arr = filesByOrder.get(f.orderId) || [];
    arr.push(f);
    filesByOrder.set(f.orderId, arr);
  }

  const enrichedOrders = orders.map((o) => {
    const files = filesByOrder.get(o.id) || [];
    return {
      ...o,
      customerSessionToken: undefined,
      filesCount: files.length,
      previewUrl: files[0]
        ? `/api/files/${files[0].id}?token=${signToken({ sub: files[0].id, purpose: "download", shopId: shop.id }, 300)}`
        : null,
    };
  });

  return NextResponse.json({
    shop,
    subscription,
    plan,
    printers,
    pricingRules,
    agents: agents.map((a) => ({ ...a, tokenHash: undefined })),
    metrics,
    orders: enrichedOrders,
    shopPortalUrl,
    qrDataUrl,
  });
}
