import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const shop = await backendStore.getShopBySlug(slug);
  if (!shop) {
    return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  }

  const printers = await backendStore.getShopPrinters(shop.id);
  const pricingRules = await backendStore.getShopPricing(shop.id);
  const entitlement = await backendStore.checkEntitlement(shop.id, "accept_order");

  const hours = shop.openingHours || {};
  const cashEnabled = hours._cashEnabled !== "false";
  const hasRazorpayKeys = Boolean(hours._razorpayKeyId && hours._razorpayKeySecret) || Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  const onlineEnabled = hours._onlineEnabled === "true" && hasRazorpayKeys;
  const publicHours = Object.fromEntries(Object.entries(hours).filter(([k]) => !k.startsWith("_")));

  return NextResponse.json({
    shop: {
      id: shop.id,
      slug: shop.slug,
      name: shop.name,
      status: shop.status,
      isOpen: shop.isOpen,
      brandColor: shop.brandColor,
      logoUrl: shop.logoUrl,
      address: shop.address,
      city: shop.city,
      phone: shop.phone,
      openingHours: publicHours,
      maxUploadSizeMb: shop.maxUploadSizeMb,
      maxCopiesPerOrder: shop.maxCopiesPerOrder,
      completedRetentionMinutes: shop.completedRetentionMinutes,
    },
    paymentOptions: {
      cashEnabled,
      onlineEnabled,
      razorpayKeyId: onlineEnabled ? (hours._razorpayKeyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || null) : null,
    },
    printers,
    pricingRules,
    acceptingOrders: entitlement.allowed && shop.isOpen,
    unavailableReason: !shop.isOpen
      ? "Shop is currently closed"
      : !entitlement.allowed
      ? entitlement.reason
      : null,
  });
}
