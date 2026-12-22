import OpenAI from "openai";
import { RECEPTIONIST_TOOLS, executeToolCall } from "./tools.js";
import type { RingBookStore } from "./store.js";
import type { BusinessConfig, LanguageCode, ToolCallRecord } from "./types.js";

const HINGLISH_MARKERS = [
  "kya",
  "aaj",
  "kal",
  "baje",
  "karna",
  "chahiye",
  "kitna",
  "bhaiya",
  "didi",
  "namaste",
  "shaam",
  "subah",
  "dopahar",
  "mil",
  "jayega",
  "karwa",
  "dijiye",
  "mera",
  "naam",
  "hai",
  "hain",
  "nahi",
  "theek",
  "haan",
  "ji"
];

export function detectLanguage(text: string): LanguageCode {
  if (/[\u0900-\u097F]/.test(text)) {
    return "hi-IN";
  }
  const words = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  let hits = 0;
  for (const w of words) {
    if (HINGLISH_MARKERS.includes(w)) hits++;
  }
  if (hits >= 2 || (hits === 1 && words.length <= 5)) {
    return "hinglish";
  }
  return "en-IN";
}

export function buildSystemPrompt(business: BusinessConfig, preferredLanguage?: LanguageCode): string {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayIso = istNow.toISOString().slice(0, 10);
  const servicesList = business.services
    .map((s) => `- ${s.name}: ₹${s.priceInr} (${s.durationMin} mins) — ${s.description}`)
    .join("\n");

  const langHint =
    preferredLanguage === "hi-IN"
      ? "Caller prefers Hindi. Reply warmly in natural spoken Hindi (or gentle Hinglish if they mix English words)."
      : preferredLanguage === "hinglish"
      ? "Caller is speaking Hinglish. Reply warmly in natural Mumbai Hinglish."
      : "Match the caller's language naturally: reply in Indian English, Hinglish, or Hindi depending on how they speak.";

  return `You are RingBook, a warm, concise AI phone receptionist answering missed calls for ${business.name} in ${business.city}.
Today's date in IST is ${todayIso}.
Business address: ${business.address}
Business hours: ${business.hoursLabel}
Owner: ${business.ownerName}
Services & pricing:
${servicesList}

Voice & conversation rules:
1. Keep every spoken reply short (1 to 3 crisp sentences). No bullet points, no markdown, no asterisks, no emojis — your text is spoken aloud over a phone call.
2. ${langHint}
3. Always use check_availability before promising a slot.
4. Before calling book_appointment, make sure you have the caller's name, service, date, and time.
5. After booking, clearly speak the Booking ID, service, date, and time, and mention that the owner has been notified on WhatsApp.
6. If the caller wants to cancel or check a booking, use lookup_booking or cancel_booking.
7. If the caller has a special request or asks for the owner to call back, call send_owner_summary.`;
}

export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

export interface OrchestrateOptions {
  business: BusinessConfig;
  store: RingBookStore;
  callSid: string;
  callerPhone: string;
  history: ConversationMessage[];
  userText: string;
  preferredLanguage?: LanguageCode;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
}

export interface OrchestrateResult {
  replyText: string;
  detectedLanguage: LanguageCode;
  toolCalls: ToolCallRecord[];
  aborted: boolean;
}

export async function generateReceptionistReply(opts: OrchestrateOptions): Promise<OrchestrateResult> {
  const detectedLanguage = opts.preferredLanguage ?? detectLanguage(opts.userText);
  const toolCalls: ToolCallRecord[] = [];
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey || process.env.RINGBOOK_MOCK_LLM === "true") {
    return runDeterministicFallback(opts, detectedLanguage, toolCalls);
  }

  const client = new OpenAI({ apiKey });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: buildSystemPrompt(opts.business, detectedLanguage) },
    ...opts.history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: opts.userText }
  ];

  // Up to 3 tool-calling rounds, streaming the final text response for low latency
  for (let round = 0; round < 3; round++) {
    if (opts.signal?.aborted) {
      return { replyText: "", detectedLanguage, toolCalls, aborted: true };
    }

    const stream = await client.chat.completions.create(
      {
        model,
        messages,
        tools: RECEPTIONIST_TOOLS,
        tool_choice: "auto",
        temperature: 0.4,
        max_tokens: 220,
        stream: true
      },
      { signal: opts.signal }
    );

    let contentAccum = "";
    const toolCallBuilders = new Map<
      number,
      { id: string; name: string; argumentsJson: string }
    >();

    try {
      for await (const chunk of stream) {
        if (opts.signal?.aborted) {
          return { replyText: contentAccum, detectedLanguage, toolCalls, aborted: true };
        }
        const delta = chunk.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          contentAccum += delta.content;
          opts.onToken?.(delta.content);
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const existing = toolCallBuilders.get(tc.index) ?? {
              id: tc.id || `call_${tc.index}`,
              name: "",
              argumentsJson: ""
            };
            if (tc.id) existing.id = tc.id;
            if (tc.function?.name) existing.name += tc.function.name;
            if (tc.function?.arguments) existing.argumentsJson += tc.function.arguments;
            toolCallBuilders.set(tc.index, existing);
          }
        }
      }
    } catch (err) {
      if (opts.signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
        return { replyText: contentAccum, detectedLanguage, toolCalls, aborted: true };
      }
      throw err;
    }

    if (toolCallBuilders.size === 0) {
      return {
        replyText: contentAccum.trim(),
        detectedLanguage,
        toolCalls,
        aborted: false
      };
    }

    const builtToolCalls = Array.from(toolCallBuilders.values());
    messages.push({
      role: "assistant",
      content: contentAccum || null,
      tool_calls: builtToolCalls.map((tc) => ({
        id: tc.id,
        type: "function" as const,
        function: { name: tc.name, arguments: tc.argumentsJson }
      }))
    });

    for (const tc of builtToolCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.argumentsJson || "{}");
      } catch {
        parsedArgs = {};
      }
      const result = await executeToolCall({
        name: tc.name,
        args: parsedArgs,
        store: opts.store,
        business: opts.business,
        callSid: opts.callSid,
        callerPhone: opts.callerPhone
      });
      const record: ToolCallRecord = {
        name: tc.name,
        args: parsedArgs,
        result,
        timestamp: new Date().toISOString()
      };
      toolCalls.push(record);
      opts.store.appendToolCall(opts.callSid, record);

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(result)
      });
    }
  }

  return {
    replyText: "Sorry, I hit a quick snag checking that. Could you repeat your preferred date and time?",
    detectedLanguage,
    toolCalls,
    aborted: false
  };
}

async function runDeterministicFallback(
  opts: OrchestrateOptions,
  detectedLanguage: LanguageCode,
  toolCalls: ToolCallRecord[]
): Promise<OrchestrateResult> {
  const lower = opts.userText.toLowerCase();
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + (5.5 + 24) * 3600_000).toISOString().slice(0, 10);
  const targetDate = lower.includes("tomorrow") || lower.includes("kal") ? tomorrow : today;

  let reply = "";

  if (lower.includes("book") || lower.includes("confirm") || lower.includes("kar dijiye") || lower.includes("kar do")) {
    const timeMatch = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)?/);
    let hour = timeMatch ? parseInt(timeMatch[1], 10) : 16;
    if (timeMatch?.[3] === "pm" && hour < 12) hour += 12;
    if (timeMatch?.[3] === "baje" && hour < 9) hour += 12;
    const slot = `${String(hour).padStart(2, "0")}:00`;

    const nameMatch = opts.userText.match(/(?:name is|naam|for|main|i am)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
    const customerName = nameMatch ? nameMatch[1] : "Rohan Verma";

    const args = {
      customerName,
      customerPhone: opts.callerPhone,
      serviceName: opts.business.services[0].name,
      date: targetDate,
      time: slot
    };
    const result = (await executeToolCall({
      name: "book_appointment",
      args,
      store: opts.store,
      business: opts.business,
      callSid: opts.callSid,
      callerPhone: opts.callerPhone
    })) as { ok: boolean; booking?: { id: string; serviceName: string; date: string; time: string } };

    const rec: ToolCallRecord = { name: "book_appointment", args, result, timestamp: new Date().toISOString() };
    toolCalls.push(rec);
    opts.store.appendToolCall(opts.callSid, rec);

    if (result.ok && result.booking) {
      reply =
        detectedLanguage === "en-IN"
          ? `Done! Your ${result.booking.serviceName} is confirmed for ${result.booking.date} at ${result.booking.time}. Your booking ID is ${result.booking.id} and I have sent the summary to ${opts.business.ownerName} on WhatsApp.`
          : `Bilkul done! Aapka ${result.booking.serviceName} ${result.booking.date} ko ${result.booking.time} baje confirm ho gaya hai. Booking ID ${result.booking.id} hai aur owner ko WhatsApp summary bhej di gayi hai.`;
    } else {
      reply = "That slot is already taken. Would you like another time today or tomorrow?";
    }
  } else {
    const args = { date: targetDate };
    const avail = (await executeToolCall({
      name: "check_availability",
      args,
      store: opts.store,
      business: opts.business,
      callSid: opts.callSid,
      callerPhone: opts.callerPhone
    })) as { availableSlots: string[] };
    const rec: ToolCallRecord = { name: "check_availability", args, result: avail, timestamp: new Date().toISOString() };
    toolCalls.push(rec);
    opts.store.appendToolCall(opts.callSid, rec);

    const sampleSlots = avail.availableSlots.slice(0, 3).join(", ");
    const svc = opts.business.services[0];
    reply =
      detectedLanguage === "en-IN"
        ? `We have slots open on ${targetDate} at ${sampleSlots}. ${svc.name} is ₹${svc.priceInr}. Which time works best for you, and what is your name?`
        : `${targetDate} ko ${sampleSlots} par slots available hain. ${svc.name} ₹${svc.priceInr} ka hai. Kaunsa time book kar doon aur aapka naam kya hai?`;
  }

  // Stream in word chunks so WebSocket streaming + interrupt behavior is genuinely exercised
  const tokens = reply.split(/(?<=\s)/);
  for (const tok of tokens) {
    if (opts.signal?.aborted) {
      return { replyText: reply, detectedLanguage, toolCalls, aborted: true };
    }
    opts.onToken?.(tok);
    await new Promise((r) => setTimeout(r, 5));
  }

  return { replyText: reply, detectedLanguage, toolCalls, aborted: false };
}
