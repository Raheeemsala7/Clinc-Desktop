"use server";

import { cache } from "react";
import { decode } from "next-auth/jwt";
import { cookies } from "next/headers";

const DEFAULT_COOKIE_NAMES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
] as const;

const FALLBACK_NEXTAUTH_SECRET =
  "204a49bce159670a0bba3850cac547dc8d8dfb04ef7402b6cbb5eac7986c5545";

const readDecodedTokenCached = cache(async () => {
  try {
    const cookiesStore = await cookies();
    const envCookieName = process.env.NEXT_AUTH_SESSION_COOKIE_NAME?.trim();
    const candidateNames = envCookieName
      ? [envCookieName, ...DEFAULT_COOKIE_NAMES.filter((n) => n !== envCookieName)]
      : [...DEFAULT_COOKIE_NAMES];

    let token: string | undefined;
    for (const cookieName of candidateNames) {
      const value = cookiesStore.get(cookieName)?.value;
      if (value) {
        token = value;
        break;
      }
    }

    if (!token) return null;

    const secret = process.env.NEXTAUTH_SECRET?.trim() || FALLBACK_NEXTAUTH_SECRET;
    const jwt = await decode({
      token,
      secret,
    });
    return jwt;
  } catch {
    return null;
  }
});

export async function getNextAuthToken() {
  return readDecodedTokenCached();
}
