import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user || !user.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { deviceName } = (await req.json().catch(() => ({}))) as { deviceName?: string };
  const result = await backendStore.createPairingCode(user.shopId, deviceName || "Shop Counter PC");
  return NextResponse.json(result);
}
