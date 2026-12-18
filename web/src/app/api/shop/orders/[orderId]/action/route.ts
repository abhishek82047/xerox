import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user || !user.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orderId } = await context.params;
  const order = await backendStore.getOrderById(orderId);
  if (!order || order.shopId !== user.shopId) {
    return NextResponse.json({ error: "Order not found in your shop" }, { status: 404 });
  }

  const { action, reason } = (await req.json()) as {
    action: "confirm_cash" | "accept" | "reject" | "print_now" | "retry_print" | "mark_completed" | "cancel" | "refund";
    reason?: string;
  };

  try {
    let updated = order;
    switch (action) {
      case "confirm_cash": {
        await backendStore.markPaymentCaptured({
          orderId: order.id,
          actorType: "shopkeeper",
        });
        updated = await backendStore.transitionOrderStatus(
          order.id,
          "QUEUED",
          "shopkeeper",
          user.id,
          "Cash payment confirmed by shopkeeper",
          { cashApprovedBy: user.id, cashApprovedAt: new Date().toISOString() }
        );
        break;
      }
      case "accept":
      case "print_now": {
        if (order.paymentMethod === "cash_counter" && !order.cashApprovedAt) {
          return NextResponse.json({ error: "Confirm cash payment before printing" }, { status: 400 });
        }
        updated = await backendStore.transitionOrderStatus(order.id, "QUEUED", "shopkeeper", user.id, "Queued for print");
        break;
      }
      case "retry_print": {
        updated = await backendStore.transitionOrderStatus(order.id, "QUEUED", "shopkeeper", user.id, "Manual retry by shopkeeper");
        break;
      }
      case "mark_completed": {
        updated = await backendStore.transitionOrderStatus(
          order.id,
          "COMPLETED",
          "shopkeeper",
          user.id,
          "Marked completed; documents purged"
        );
        break;
      }
      case "reject":
      case "cancel": {
        updated = await backendStore.transitionOrderStatus(
          order.id,
          "CANCELLED",
          "shopkeeper",
          user.id,
          reason || "Cancelled by shopkeeper"
        );
        await backendStore.purgeOrderFiles(order.id, "cancelled");
        break;
      }
      case "refund": {
        await backendStore.initiateRefund(order.id, reason || "Refund initiated by shopkeeper", user.id);
        updated = (await backendStore.getOrderById(order.id))!;
        break;
      }
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    return NextResponse.json({ order: { ...updated, customerSessionToken: undefined } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Action failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
