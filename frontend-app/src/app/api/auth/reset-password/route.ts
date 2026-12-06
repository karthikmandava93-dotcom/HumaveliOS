import { NextResponse } from "next/server";
import { getBackendApiUrl } from "@/lib/server-auth";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const upstream = await fetch(`${getBackendApiUrl()}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await upstream.json().catch(() => ({ detail: "Reset failed." }));
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json({ detail: "Recovery service unavailable." }, { status: 502 });
  }
}
