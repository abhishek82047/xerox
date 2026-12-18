import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";
import { signToken } from "@/lib/security";

export async function POST(req: NextRequest) {
  const deviceId = req.headers.get("x-agent-device-id") || "";
  const token = req.headers.get("x-agent-token") || "";
  const dev = await backendStore.verifyAgentAuth(deviceId, token);
  if (!dev) {
    return NextResponse.json({ error: "Unauthorized or revoked device" }, { status: 401 });
  }

  const claimed = await backendStore.claimNextPrintJob(dev.shopId, dev.id);
  if (!claimed) {
    return NextResponse.json({ job: null }, { status: 200 });
  }

  const dlToken = signToken({ sub: claimed.file.id, purpose: "download", shopId: dev.shopId }, 120);

  return NextResponse.json({
    job: {
      jobId: claimed.job.id,
      orderId: claimed.order.id,
      orderNumber: claimed.order.orderNumber,
      leaseToken: claimed.job.leaseToken,
      idempotencyKey: claimed.job.idempotencyKey,
      checksumSha256: claimed.file.checksumSha256,
      downloadUrl: `/api/files/${claimed.file.id}?token=${dlToken}`,
      printConfig: claimed.order.printConfig,
      printerName: claimed.printerName,
    },
  });
}
