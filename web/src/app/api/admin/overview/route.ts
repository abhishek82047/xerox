import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user || user.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required" }, { status: 403 });
  }
  return NextResponse.json(await backendStore.getAdminOverview());
}
