import { NextResponse } from "next/server";
import { getStore } from "@/lib/singleton";
import { generateReceptionistReply, type ConversationMessage } from "@/lib/orchestrator";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      callSid?: string;
      businessId?: string;
      callerPhone?: string;
      userText?: string;
      history?: ConversationMessage[];
    };
    const userText = (body.userText ?? "").trim();
    if (!userText) {
      return NextResponse.json({ ok: false, error: "userText is required" }, { status: 400 });
    }
    const store = getStore();
    const callSid = body.callSid || `SIM_${Date.now()}`;
    const business = body.businessId ? store.getBusinessById(body.businessId) : store.getActiveBusiness();
    const callerPhone = body.callerPhone || "+919820001234";

    store.startCall({ callSid, businessId: business.id, callerPhone, channel: "web-simulator" });
    const result = await generateReceptionistReply({
      business,
      store,
      callSid,
      callerPhone,
      history: body.history ?? [],
      userText
    });

    store.appendTurn(
      callSid,
      { role: "caller", text: userText, language: result.detectedLanguage, timestamp: new Date().toISOString() },
      result.detectedLanguage
    );
    store.appendTurn(
      callSid,
      { role: "assistant", text: result.replyText, language: result.detectedLanguage, timestamp: new Date().toISOString() },
      result.detectedLanguage
    );

    return NextResponse.json({
      ok: true,
      callSid,
      replyText: result.replyText,
      detectedLanguage: result.detectedLanguage,
      toolCalls: result.toolCalls,
      dashboard: store.getDashboardSnapshot()
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
