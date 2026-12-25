import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  try {
    const { orderId, customerSessionToken } = (await req.json()) as {
      orderId?: string;
      customerSessionToken?: string;
    };
    if (!orderId || !customerSessionToken) {
      return NextResponse.json({ error: "orderId and customerSessionToken are required" }, { status: 400 });
    }

    const order = await backendStore.getOrderById(orderId);
    if (!order || order.customerSessionToken !== customerSessionToken) {
      return NextResponse.json({ error: "Order not found or unauthorized" }, { status: 403 });
    }

    const payment = await backendStore.createPaymentRecord({
      orderId: order.id,
      provider: "cash",
      method: "cash_counter",
    });

    // If shop has Auto-Approve Cash (COD) enabled, auto-confirm & queue for immediate auto-print
    const shop = await backendStore.getShopById(order.shopId);
    const autoApproveCash = shop?.openingHours?._autoApproveCash === "true";
    if (autoApproveCash) {
      await backendStore.markPaymentCaptured({
        orderId: order.id,
        actorType: "system",
      });
      await backendStore.transitionOrderStatus(
        order.id,
        "QUEUED",
        "system",
        undefined,
        "Auto-approved Cash (COD) order",
        { cashApprovedAt: new Date().toISOString() }
      );
    }

    return NextResponse.json({
      ok: true,
      autoApproved: autoApproveCash,
      order: await backendStore.getOrderById(order.id),
      payment,
      message: autoApproveCash
        ? "Order queued for automatic printing!"
        : "Cash order created. Please pay at the shop counter for print approval.",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cash order creation failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
