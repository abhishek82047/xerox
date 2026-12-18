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

    return NextResponse.json({
      ok: true,
      order: await backendStore.getOrderById(order.id),
      payment,
      message: "Cash order created. Please pay at the shop counter for print approval.",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cash order creation failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
