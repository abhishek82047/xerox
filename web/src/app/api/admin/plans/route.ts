import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";

export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user || user.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }
  const body = (await req.json()) as {
    planId?: string;
    priceMonthlyPaise?: number;
    maxPrinters?: number;
    maxMonthlyOrders?: number;
    trialDays?: number;
  };
  if (!body.planId) {
    return NextResponse.json({ error: "planId is required" }, { status: 400 });
  }
  const plan = await backendStore.adminUpdatePlan(body.planId, body, user.id);
  return NextResponse.json({ plan });
}
