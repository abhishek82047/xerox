import { cookies } from "next/headers";
import { signToken, verifyToken } from "./security";
import { backendStore } from "./backend/store";
import type { User } from "./types";

export const SESSION_COOKIE_NAME = "scan2print_session";

export function createUserSessionCookie(user: User): string {
  return signToken(
    {
      sub: user.id,
      purpose: "session",
      role: user.role,
      shopId: user.shopId,
    },
    60 * 60 * 24 * 7
  );
}

export async function getAuthenticatedUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const payload = verifyToken(raw, "session");
  if (!payload) return null;
  return backendStore.getUserById(payload.sub);
}
