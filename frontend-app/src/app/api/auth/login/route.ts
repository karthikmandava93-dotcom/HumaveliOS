import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  LEGACY_COOKIE_NAME,
  getAuthCookieOptions,
  getBackendApiUrl,
} from "@/lib/server-auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      identifier?: string;
      email?: string;
      employee_id?: string;
      portal?: string;
      mfa_code?: string;
      password?: string;
    };

    const identifier = (body.identifier || body.email || body.employee_id || "").trim();
    const portal = (body.portal || "workspace").trim().toLowerCase();
    const mfaCode = (body.mfa_code || "").trim();
    const password = body.password || "";

    if (!identifier || !password) {
      return NextResponse.json(
        { detail: "Employee ID or email and password are required." },
        { status: 400 }
      );
    }

    const upstream = await fetch(`${getBackendApiUrl()}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        identifier,
        email: identifier,
        employee_id: identifier,
        portal,
        ...(mfaCode ? { mfa_code: mfaCode } : {}),
        password,
      }),
      cache: "no-store",
    });

    const data = await upstream.json().catch(() => null);

    if (!upstream.ok || !data?.access_token) {
      return NextResponse.json(
        {
          detail:
            data && typeof data === "object" && "detail" in data
              ? String(data.detail)
              : "Invalid credentials.",
        },
        { status: upstream.status || 401 }
      );
    }

    const ttl = typeof data.expires_in === "number" ? data.expires_in : 28800;

    // Never return raw access_token to browser JavaScript (HV-02)
    const response = NextResponse.json(
      {
        user: data.user,
        expires_in: ttl,
      },
      { status: 200 }
    );

    response.cookies.set(AUTH_COOKIE_NAME, String(data.access_token), getAuthCookieOptions(ttl));
    response.cookies.set(LEGACY_COOKIE_NAME, "", {
      path: "/",
      maxAge: 0,
      sameSite: "lax",
    });

    return response;
  } catch {
    return NextResponse.json(
      { detail: "Authentication service unavailable. Please try again." },
      { status: 502 }
    );
  }
}
