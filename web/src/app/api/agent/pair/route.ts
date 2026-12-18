import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      pairingCode?: string;
      deviceName?: string;
      machineFingerprint?: string;
      agentVersion?: string;
      osInfo?: string;
    };
    if (!body.pairingCode || !body.machineFingerprint) {
      return NextResponse.json({ error: "pairingCode and machineFingerprint are required" }, { status: 400 });
    }
    const paired = await backendStore.completeAgentPairing({
      pairingCode: body.pairingCode,
      deviceName: body.deviceName || "Windows Print PC",
      machineFingerprint: body.machineFingerprint,
      agentVersion: body.agentVersion,
      osInfo: body.osInfo,
    });
    if (!paired) {
      return NextResponse.json({ error: "Invalid or expired pairing code" }, { status: 401 });
    }
    return NextResponse.json(paired);
  } catch {
    return NextResponse.json({ error: "Pairing failed" }, { status: 500 });
  }
}
