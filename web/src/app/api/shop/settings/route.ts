import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";
import type { PricingRule } from "@/lib/types";

export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user || !user.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    name?: string;
    isOpen?: boolean;
    autoPrintEnabled?: boolean;
    brandColor?: string;
    address?: string;
    city?: string;
    phone?: string;
    openingHours?: Record<string, string>;
    maxUploadSizeMb?: number;
    maxCopiesPerOrder?: number;
    completedRetentionMinutes?: number;
    failedRetentionMinutes?: number;
    pricingRules?: PricingRule[];
  };

  const { pricingRules, ...shopPatch } = body;
  const updatedShop = await backendStore.updateShopSettings(user.shopId, shopPatch, user.id);
  let updatedRules = await backendStore.getShopPricing(user.shopId);
  if (Array.isArray(pricingRules) && pricingRules.length > 0) {
    updatedRules = await backendStore.updatePricingRules(user.shopId, pricingRules);
  }

  return NextResponse.json({ shop: updatedShop, pricingRules: updatedRules });
}
