import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";
import { safeEqualHex } from "@/lib/security";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const sig = req.headers.get("x-razorpay-signature") || "";
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.SCAN2PRINT_SIGNING_SECRET || "";

    if (!sig || !webhookSecret) {
      return NextResponse.json({ error: "Missing webhook signature or secret" }, { status: 401 });
    }

    const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    if (!safeEqualHex(expected, sig)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }

    const event = JSON.parse(rawBody) as {
      id?: string;
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            notes?: { scan2print_order_id?: string };
          };
        };
      };
    };

    const eventId = req.headers.get("x-razorpay-event-id") || event.id;
    const entity = event.payload?.payment?.entity;
    if (event.event === "payment.captured" && entity?.order_id) {
      const orderId = entity.notes?.scan2print_order_id || "";
      const result = await backendStore.markPaymentCaptured({
        orderId,
        razorpayOrderId: entity.order_id,
        razorpayPaymentId: entity.id,
        webhookEventId: eventId,
        actorType: "webhook",
      });
      return NextResponse.json({ ok: true, alreadyProcessed: result.alreadyProcessed });
    }

    return NextResponse.json({ ok: true, ignored: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Webhook processing error";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
