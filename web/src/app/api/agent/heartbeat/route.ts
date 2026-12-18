import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  const deviceId = req.headers.get("x-agent-device-id") || "";
  const token = req.headers.get("x-agent-token") || "";
  const dev = await backendStore.verifyAgentAuth(deviceId, token);
  if (!dev) {
    return NextResponse.json({ error: "Unauthorized or revoked device" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    defaultPrinter?: string;
    printers?: Array<{
      name: string;
      system_name?: string;
      is_online?: boolean;
      supports_color?: boolean;
      supports_duplex?: boolean;
      supported_sizes?: Array<"A4" | "A3" | "A5" | "Legal">;
      spooler_status?: string;
    }>;
  };

  const info = await backendStore.recordAgentHeartbeat(
    dev.id,
    (body.printers || []).map((p) => ({
      name: p.name,
      systemName: p.system_name || p.name,
      isOnline: p.is_online ?? true,
      supportsColor: p.supports_color,
      supportsDuplex: p.supports_duplex,
      supportedSizes: p.supported_sizes,
      spoolerStatus: p.spooler_status || "ready",
      isDefault: body.defaultPrinter ? p.name === body.defaultPrinter : undefined,
    }))
  );

  return NextResponse.json({
    ok: true,
    shopName: info.shopName,
    autoPrintEnabled: info.autoPrintEnabled,
  });
}
