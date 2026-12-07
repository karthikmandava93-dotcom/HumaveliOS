import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  LEGACY_COOKIE_NAME,
  getBackendApiUrl,
  getServerAuthToken,
} from "@/lib/server-auth";

export async function POST() {
  const token = await getServerAuthToken();

  if (token) {
    await fetch(`${getBackendApiUrl()}/auth/logout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    }).catch(() => null);
  }

  const response = NextResponse.json({ message: "Logged out" }, { status: 200 });
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(LEGACY_COOKIE_NAME, "", {
    path: "/",
    maxAge: 0,
    sameSite: "lax",
  });
  return response;
}
