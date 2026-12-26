import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";
import type { ShopStatus, Subscription, SubscriptionPlan } from "@/lib/types";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ shopId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user || user.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }
  const { shopId } = await context.params;
  const body = (await req.json()) as {
    status?: ShopStatus;
    planCode?: SubscriptionPlan["code"];
    subscriptionStatus?: Subscription["status"];
    extendDays?: number;
    autoPrintEnabled?: boolean;
  };
  try {
    const shop = await backendStore.adminUpdateShop(shopId, body, user.id);
    return NextResponse.json({ shop });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Update failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ shopId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user || user.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }
  const { shopId } = await context.params;
  await backendStore.adminDeleteShop(shopId, user.id);
  return NextResponse.json({ ok: true });
}
