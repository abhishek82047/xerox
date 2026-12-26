import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";
import { safeEqualHex } from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    const {
      orderId,
      customerSessionToken,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      simulateOutcome,
    } = (await req.json()) as {
      orderId?: string;
      customerSessionToken?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
      simulateOutcome?: "success" | "failure";
    };

    if (!orderId || !customerSessionToken || !razorpay_order_id) {
      return NextResponse.json({ error: "Missing required verification fields" }, { status: 400 });
    }

    const order = await backendStore.getOrderById(orderId);
    if (!order || order.customerSessionToken !== customerSessionToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const shop = await backendStore.getShopById(order.shopId);
    const keySecret = shop?.openingHours?._razorpayKeySecret || process.env.RAZORPAY_KEY_SECRET;
    if (keySecret) {
      if (!razorpay_payment_id || !razorpay_signature) {
        return NextResponse.json({ error: "Payment signature missing" }, { status: 400 });
      }
      const expected = crypto
        .createHmac("sha256", keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");
      if (!safeEqualHex(expected, razorpay_signature)) {
        await backendStore.transitionOrderStatus(order.id, "FAILED", "system", undefined, "Invalid Razorpay signature", {
          failureReason: "Payment signature verification failed",
        });
        return NextResponse.json({ error: "Invalid payment signature" }, { status: 400 });
      }
    } else {
      // Local Razorpay Test Simulator mode (only when RAZORPAY_KEY_SECRET is not set)
      if (!razorpay_order_id.startsWith("order_test_")) {
        return NextResponse.json({ error: "Invalid test order ID" }, { status: 400 });
      }
      if (simulateOutcome === "failure") {
        await backendStore.transitionOrderStatus(order.id, "FAILED", "system", undefined, "Simulated payment failure", {
          failureReason: "Payment declined by test simulator",
        });
        return NextResponse.json({ error: "Payment failed (test simulator)" }, { status: 402 });
      }
    }

    const result = await backendStore.markPaymentCaptured({
      orderId: order.id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id || `pay_test_${crypto.randomBytes(6).toString("hex")}`,
      razorpaySignature: razorpay_signature || "test_verified",
      actorType: "system",
    });

    return NextResponse.json({
      verified: true,
      alreadyProcessed: result.alreadyProcessed,
      order: result.order,
      payment: result.payment,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Payment verification error";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
