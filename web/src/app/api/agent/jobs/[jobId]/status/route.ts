import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const deviceId = req.headers.get("x-agent-device-id") || "";
  const token = req.headers.get("x-agent-token") || "";
  const dev = await backendStore.verifyAgentAuth(deviceId, token);
  if (!dev) {
    return NextResponse.json({ error: "Unauthorized or revoked device" }, { status: 401 });
  }

  const { jobId } = await context.params;
  const body = (await req.json()) as {
    leaseToken?: string;
    status?: "PRINT_SUBMITTED" | "COMPLETED" | "FAILED";
    spoolerJobId?: string;
    errorMessage?: string;
    note?: string;
  };

  if (!body.leaseToken || !body.status) {
    return NextResponse.json({ error: "leaseToken and status are required" }, { status: 400 });
  }

  try {
    const order = await backendStore.updateAgentJobStatus({
      jobId,
      deviceId: dev.id,
      leaseToken: body.leaseToken,
      status: body.status,
      spoolerJobId: body.spoolerJobId,
      errorMessage: body.errorMessage,
      note: body.note,
    });
    return NextResponse.json({ ok: true, orderStatus: order.status, filesPurgedAt: order.filesPurgedAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update job status";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
