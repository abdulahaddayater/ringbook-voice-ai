import { NextResponse } from "next/server";
import { placeOutboundTestCall } from "@/lib/twilioClient";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { to?: string; businessId?: string };
    const to = (body.to ?? "").trim();
    if (!to || !/^\+[1-9]\d{7,14}$/.test(to)) {
      return NextResponse.json(
        { ok: false, error: "Enter a valid E.164 phone number (e.g. +919820123456 or +14155551234)." },
        { status: 400 }
      );
    }

    const origin =
      process.env.PUBLIC_BASE_URL ||
      new URL(req.url).origin;
    const bizQuery = body.businessId ? `?businessId=${encodeURIComponent(body.businessId)}` : "";
    const twimlUrl = `${origin.replace(/\/$/, "")}/api/twiml/incoming${bizQuery}`;

    const result = await placeOutboundTestCall({ to, twimlUrl });
    if (!result.ok) {
      return NextResponse.json(result, { status: 503 });
    }
    return NextResponse.json({ ok: true, callSid: result.callSid, to, twimlUrl });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
