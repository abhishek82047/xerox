import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import Razorpay from "razorpay";
import { backendStore } from "@/lib/backend/store";
import type { PaymentMethod } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const { orderId, customerSessionToken, method } = (await req.json()) as {
      orderId?: string;
      customerSessionToken?: string;
      method?: PaymentMethod;
    };
    if (!orderId || !customerSessionToken) {
      return NextResponse.json({ error: "orderId and customerSessionToken are required" }, { status: 400 });
    }

    const order = await backendStore.getOrderById(orderId);
    if (!order || order.customerSessionToken !== customerSessionToken) {
      return NextResponse.json({ error: "Order not found or unauthorized" }, { status: 403 });
    }

    const shop = await backendStore.getShopById(order.shopId);
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const hours = shop.openingHours || {};
    const keyId = hours._razorpayKeyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    const keySecret = hours._razorpayKeySecret || process.env.RAZORPAY_KEY_SECRET;
    let razorpayOrderId: string;
    let mode: "razorpay" | "simulated_test" = "simulated_test";

    if (keyId && keySecret) {
      const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const rzpPayload: Record<string, unknown> = {
        amount: order.amountPaise,
        currency: "INR",
        receipt: order.orderNumber,
        notes: {
          scan2print_order_id: order.id,
          shop_id: shop.id,
        },
      };
      // Compliant multi-shop merchant settlement via Razorpay Route linked account
      if (shop.razorpayAccountId) {
        rzpPayload.transfers = [
          {
            account: shop.razorpayAccountId,
            amount: Math.max(0, Math.round(order.amountPaise * 0.97)),
            currency: "INR",
            on_hold: 0,
          },
        ];
      }
      const created = await rzp.orders.create(rzpPayload as never);
      razorpayOrderId = created.id;
      mode = "razorpay";
    } else {
      razorpayOrderId = `order_test_${crypto.randomBytes(6).toString("hex")}`;
    }

    const payment = await backendStore.createPaymentRecord({
      orderId: order.id,
      provider: "razorpay",
      method: method || "razorpay_online",
      razorpayOrderId,
    });

    return NextResponse.json({
      mode,
      keyId: keyId || "rzp_test_local_simulator",
      razorpayOrderId,
      amountPaise: order.amountPaise,
      currency: "INR",
      paymentId: payment.id,
      shopName: shop.name,
      orderNumber: order.orderNumber,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create Razorpay order";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
