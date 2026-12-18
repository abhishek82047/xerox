import { NextRequest, NextResponse } from "next/server";
import { createUserSessionCookie, SESSION_COOKIE_NAME } from "@/lib/auth";
import { backendStore } from "@/lib/backend/store";

export async function POST(req: NextRequest) {
  try {
    const { fullName, email, password, shopName, city, phone } = (await req.json()) as {
      fullName?: string;
      email?: string;
      password?: string;
      shopName?: string;
      city?: string;
      phone?: string;
    };

    if (!fullName?.trim() || !email?.trim() || !password || !shopName?.trim()) {
      return NextResponse.json(
        { error: "Full name, shop name, email, and password are required" },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
    }

    const user = await backendStore.registerShopkeeper({
      fullName,
      email,
      password,
      shopName,
      city,
      phone,
    });

    const token = createUserSessionCookie(user);
    const res = NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          shopId: user.shopId,
        },
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Registration failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
