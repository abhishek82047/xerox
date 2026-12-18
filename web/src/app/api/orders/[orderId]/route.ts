import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";
import { signToken } from "@/lib/security";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params;
  const order = await backendStore.getOrderById(orderId);
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const sessionParam = req.nextUrl.searchParams.get("session");
  const user = await getAuthenticatedUser();

  const isCustomerOwner = Boolean(sessionParam && sessionParam === order.customerSessionToken);
  const isShopMember = Boolean(user && (user.shopId === order.shopId || user.role === "super_admin"));

  if (!isCustomerOwner && !isShopMember) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const files = await backendStore.getOrderFiles(orderId);
  const events = await backendStore.getOrderEvents(orderId);
  const payment = await backendStore.getOrderPayment(orderId);
  const shop = await backendStore.getShopById(order.shopId);

  // Super admin cannot download customer identity documents
  const canDownloadFiles = isCustomerOwner || (user && user.shopId === order.shopId);

  return NextResponse.json({
    order: {
      ...order,
      customerSessionToken: undefined,
    },
    shopName: shop?.name,
    files: canDownloadFiles
      ? files.map((f) => ({
          id: f.id,
          fileType: f.fileType,
          fileSizeBytes: f.fileSizeBytes,
          pageCount: f.pageCount,
          expiresAt: f.expiresAt,
          downloadUrl: `/api/files/${f.id}?token=${signToken({ sub: f.id, purpose: "download", shopId: order.shopId }, 120)}`,
        }))
      : [],
    filesCount: files.length,
    events,
    payment,
  });
}
