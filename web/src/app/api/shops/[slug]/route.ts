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
      openingHours: shop.openingHours,
      maxUploadSizeMb: shop.maxUploadSizeMb,
      maxCopiesPerOrder: shop.maxCopiesPerOrder,
      completedRetentionMinutes: shop.completedRetentionMinutes,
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
