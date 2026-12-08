import { NextResponse } from "next/server";
import { z } from "zod";

const demoRequestSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(120),
  workEmail: z.string().trim().email("Please enter a valid work email.").max(180),
  company: z.string().trim().min(1, "Please enter your company name.").max(160),
  teamSize: z.enum(["1-25", "26-100", "101-250", "251-1000", "1000+"]),
  message: z.string().trim().max(1500).optional().default(""),
  consent: z.boolean().refine((val) => val === true, {
    message: "Please confirm consent so we can follow up.",
  }),
  website: z.string().max(200).optional().default(""),
});

async function sendEmailIfConfigured(payload: {
  name: string;
  workEmail: string;
  company: string;
  teamSize: string;
  message: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const notifyTo = process.env.DEMO_NOTIFY_EMAIL || "hello@humavelios.cv";
  const fromAddress = process.env.DEMO_FROM_EMAIL || "HumaveliOS <hello@humavelios.cv>";

  if (!apiKey) {
    return {
      sent: false as const,
      reason: "Email provider not configured (set RESEND_API_KEY, DEMO_FROM_EMAIL, and DEMO_NOTIFY_EMAIL).",
    };
  }

  const teamSummary = [
    `Name: ${payload.name}`,
    `Work Email: ${payload.workEmail}`,
    `Company: ${payload.company}`,
    `Team Size: ${payload.teamSize}`,
    `Message: ${payload.message || "(none)"}`,
  ].join("\n");

  const teamRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [notifyTo],
      reply_to: payload.workEmail,
      subject: `New HumaveliOS demo request: ${payload.company} (${payload.teamSize})`,
      text: teamSummary,
    }),
  });

  if (!teamRes.ok) {
    return { sent: false as const, reason: "Team notification email failed to send." };
  }

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [payload.workEmail],
      subject: "We received your HumaveliOS demo request",
      text: `Hi ${payload.name},\n\nThanks for reaching out about HumaveliOS for ${payload.company}. Our team has received your request and will follow up shortly.\n\n— HumaveliOS`,
    }),
  });

  return { sent: true as const };
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.json();

    if (typeof rawBody?.website === "string" && rawBody.website.trim().length > 0) {
      return NextResponse.json({ ok: true, id: "queued" }, { status: 200 });
    }

    const parsed = demoRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || "Please check your form details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const record = {
      id: `demo_${Date.now()}`,
      submittedAt: new Date().toISOString(),
      name: parsed.data.name,
      workEmail: parsed.data.workEmail,
      company: parsed.data.company,
      teamSize: parsed.data.teamSize,
      message: parsed.data.message,
    };

    console.info("[HumaveliOS Demo Request]", JSON.stringify(record));

    const emailStatus = await sendEmailIfConfigured(record);

    return NextResponse.json(
      {
        ok: true,
        id: record.id,
        emailDispatched: emailStatus.sent,
        configNotice: emailStatus.sent ? undefined : emailStatus.reason,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to submit demo request right now. Please try again." },
      { status: 500 }
    );
  }
}