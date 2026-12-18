import { NextRequest, NextResponse } from "next/server";
import { createUserSessionCookie, SESSION_COOKIE_NAME } from "@/lib/auth";
import { backendStore, isSupabaseConfigured } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  try {
    const { email, password } = (await req.json()) as { email?: string; password?: string };
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }
    const user = await backendStore.authenticateUser(email, password);
    if (!user) {
      return NextResponse.json(
        { error: `Invalid email or password (mode: ${isSupabaseConfigured() ? "supabase" : "local"})` },
        { status: 401 }
      );
    }
    const token = createUserSessionCookie(user);
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        shopId: user.shopId,
      },
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Login failed";
    return NextResponse.json({ error: msg }, { status: 401 });
  }
}
