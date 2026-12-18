import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";
import type { PaperSize } from "@/lib/types";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ printerId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user || !user.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { printerId } = await context.params;
  const body = (await req.json()) as {
    supportsColor?: boolean;
    supportsDuplex?: boolean;
    isOnline?: boolean;
    supportedSizes?: PaperSize[];
  };
  const updated = await backendStore.updatePrinter(user.shopId, printerId, body);
  if (!updated) {
    return NextResponse.json({ error: "Printer not found" }, { status: 404 });
  }
  return NextResponse.json({ printer: updated });
}
