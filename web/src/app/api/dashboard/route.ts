import { NextResponse } from "next/server";
import { getStore } from "@/lib/singleton";
import { isTwilioConfigured } from "@/lib/twilioClient";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = getStore();
  return NextResponse.json({
    ...store.getDashboardSnapshot(),
    twilioConfigured: isTwilioConfigured(),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY)
  });
}
