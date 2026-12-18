import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/backend/store";

export async function GET() {
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  let origin = "";
  try {
    origin = new URL(rawUrl).origin;
  } catch {
    origin = "invalid";
  }
  return NextResponse.json({
    ok: true,
    mode: isSupabaseConfigured() ? "supabase" : "local",
    supabaseOriginValid: origin.startsWith("https://"),
    hasAnonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()),
    hasServiceKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
  });
}
