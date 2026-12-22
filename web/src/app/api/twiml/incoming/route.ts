import { NextResponse } from "next/server";
import { getStore } from "@/lib/singleton";
import { buildConversationRelayTwiML } from "@/lib/twiml";

export const dynamic = "force-dynamic";

function handleTwiml(req: Request) {
  const url = new URL(req.url);
  const businessId = url.searchParams.get("businessId");
  const store = getStore();
  const business = businessId ? store.getBusinessById(businessId) : store.getActiveBusiness();

  const wsUrl =
    process.env.PUBLIC_WS_URL ||
    "wss://your-ringbook-voice-server.example.com/ws/conversation-relay";

  const xml = buildConversationRelayTwiML({ wsUrl, business });
  return new NextResponse(xml, {
    status: 200,
    headers: { "content-type": "text/xml; charset=utf-8" }
  });
}

export async function POST(req: Request) {
  return handleTwiml(req);
}

export async function GET(req: Request) {
  return handleTwiml(req);
}
