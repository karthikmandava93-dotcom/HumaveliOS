import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  getBackendApiUrl,
  getServerAuthToken,
} from "@/lib/server-auth";

export async function GET() {
  const token = await getServerAuthToken();
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  try {
    const upstream = await fetch(`${getBackendApiUrl()}/auth/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!upstream.ok) {
      const resp = NextResponse.json({ detail: "Session invalid or expired" }, { status: 401 });
      resp.cookies.set(AUTH_COOKIE_NAME, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
      return resp;
    }

    const user = await upstream.json();
    return NextResponse.json({ user }, { status: 200 });
  } catch {
    return NextResponse.json({ detail: "Unable to verify session" }, { status: 502 });
  }
}
