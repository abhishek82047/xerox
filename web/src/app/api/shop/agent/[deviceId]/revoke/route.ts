import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ deviceId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user || !user.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { deviceId } = await context.params;
  const ok = await backendStore.revokeAgent(deviceId, user.shopId);
  if (!ok) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
