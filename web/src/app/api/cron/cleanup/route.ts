import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-cron-secret") || "";
  const expected = process.env.SCAN2PRINT_CRON_SECRET || "dev-cron-secret";
  if (secret !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const purgedCount = await backendStore.cleanupExpiredFiles();
  return NextResponse.json({ ok: true, purgedCount });
}
