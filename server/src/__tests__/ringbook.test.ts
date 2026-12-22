import { describe, it, expect, beforeEach, afterEach } from "vitest";
import WebSocket from "ws";
import { buildServer } from "../index.js";
import { buildConversationRelayTwiML, buildMediaStreamTwiML, escapeXml } from "../twiml.js";
import { detectLanguage, buildSystemPrompt } from "../orchestrator.js";
import { executeToolCall } from "../tools.js";
import { RingBookStore } from "../store.js";
import { BUSINESS_PRESETS } from "../presets.js";
import { formatWhatsAppSummary } from "../twilioClient.js";

describe("TwiML Generation", () => {
  it("generates valid Twilio ConversationRelay TwiML with escaped XML and attributes", () => {
    const biz = BUSINESS_PRESETS[0];
    const xml = buildConversationRelayTwiML({
      wsUrl: "wss://example.com/ws/conversation-relay?a=1&b=2",
      business: biz
    });
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("<ConversationRelay");
    expect(xml).toContain('url="wss://example.com/ws/conversation-relay?a=1&amp;b=2"');
    expect(xml).toContain('dtmfDetection="true"');
    expect(xml).toContain('interruptible="any"');
    expect(xml).toContain(`<Parameter name="businessId" value="${biz.id}" />`);
  });

  it("generates valid Twilio Media Streams fallback TwiML", () => {
    const biz = BUSINESS_PRESETS[1];
    const xml = buildMediaStreamTwiML("wss://example.com/ws/media-stream", biz);
    expect(xml).toContain('<Stream url="wss://example.com/ws/media-stream">');
    expect(xml).toContain('<Say voice="Polly.Aditi">');
  });

  it("escapes XML special characters safely", () => {
    expect(escapeXml(`A & B <C> "D" 'E'`)).toBe("A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
  });
});

describe("Hindi / Hinglish / English Language Detection & Prompts", () => {
  it("detects Devanagari Hindi", () => {
    expect(detectLanguage("नमस्ते, आज शाम 5 बजे अपॉइंटमेंट मिल सकता है?")).toBe("hi-IN");
  });

  it("detects Hinglish", () => {
    expect(detectLanguage("Bhaiya aaj shaam 5 baje haircut ka slot mil jayega kya?")).toBe("hinglish");
  });

  it("detects Indian English", () => {
    expect(detectLanguage("Hi, I would like to book a dental checkup for tomorrow afternoon.")).toBe("en-IN");
  });

  it("builds a voice-ready system prompt containing business services and rules", () => {
    const prompt = buildSystemPrompt(BUSINESS_PRESETS[0], "hinglish");
    expect(prompt).toContain("Bandra Glow Salon & Studio");
    expect(prompt).toContain("Haircut & Styling");
    expect(prompt).toContain("check_availability");
    expect(prompt).toContain("Hinglish");
  });
});

describe("Appointment Tools & WhatsApp Summary Formatting", () => {
  let store: RingBookStore;

  beforeEach(() => {
    store = new RingBookStore(null);
  });

  it("checks availability, books an appointment, rejects double-booking, looks up, and cancels", async () => {
    const biz = store.getActiveBusiness();
    const targetDate = "2027-01-14"; // Thursday (open)

    const avail = (await executeToolCall({
      name: "check_availability",
      args: { date: targetDate },
      store,
      business: biz,
      callSid: "CA_TEST_TOOLS",
      callerPhone: "+919820999888"
    })) as { isClosed: boolean; availableSlots: string[] };

    expect(avail.isClosed).toBe(false);
    expect(avail.availableSlots).toContain("15:00");

    store.startCall({
      callSid: "CA_TEST_TOOLS",
      businessId: biz.id,
      callerPhone: "+919820999888",
      channel: "conversation-relay"
    });

    const booked = (await executeToolCall({
      name: "book_appointment",
      args: {
        customerName: "Kabir Desai",
        serviceName: "Haircut & Styling",
        date: targetDate,
        time: "15:00"
      },
      store,
      business: biz,
      callSid: "CA_TEST_TOOLS",
      callerPhone: "+919820999888"
    })) as { ok: boolean; booking: { id: string; time: string } };

    expect(booked.ok).toBe(true);
    expect(booked.booking.id).toMatch(/^RB-/);
    expect(booked.booking.time).toBe("15:00");

    // Double booking same slot should fail with suggestions
    const duplicate = (await executeToolCall({
      name: "book_appointment",
      args: {
        customerName: "Other Caller",
        serviceName: "Haircut & Styling",
        date: targetDate,
        time: "15:00"
      },
      store,
      business: biz,
      callSid: "CA_TEST_TOOLS_2",
      callerPhone: "+919820111222"
    })) as { ok: boolean; suggestedSlots: string[] };

    expect(duplicate.ok).toBe(false);
    expect(duplicate.suggestedSlots.length).toBeGreaterThan(0);

    // Lookup by bookingId
    const lookup = (await executeToolCall({
      name: "lookup_booking",
      args: { bookingId: booked.booking.id },
      store,
      business: biz,
      callSid: "CA_TEST_TOOLS",
      callerPhone: "+919820999888"
    })) as { count: number };
    expect(lookup.count).toBe(1);

    // Cancel booking
    const cancelled = (await executeToolCall({
      name: "cancel_booking",
      args: { bookingId: booked.booking.id },
      store,
      business: biz,
      callSid: "CA_TEST_TOOLS",
      callerPhone: "+919820999888"
    })) as { ok: boolean; booking: { status: string } };
    expect(cancelled.ok).toBe(true);
    expect(cancelled.booking.status).toBe("cancelled");
  });

  it("formats WhatsApp owner summary cleanly", () => {
    const biz = store.getActiveBusiness();
    const call = store.startCall({
      callSid: "CA_FMT_1",
      businessId: biz.id,
      callerPhone: "+919820777666",
      channel: "conversation-relay"
    });
    call.detectedLanguage = "hinglish";
    const summary = formatWhatsAppSummary({
      business: biz,
      call,
      booking: {
        id: "RB-5555",
        businessId: biz.id,
        customerName: "Ananya Rao",
        customerPhone: "+919820777666",
        serviceName: "Express Cleanup Facial",
        priceInr: 1299,
        date: "2027-01-15",
        time: "17:00",
        status: "confirmed",
        createdAt: new Date().toISOString()
      }
    });
    expect(summary).toContain("Bandra Glow Salon & Studio");
    expect(summary).toContain("Ananya Rao");
    expect(summary).toContain("Hinglish");
    expect(summary).toContain("₹1299");
    expect(summary).toContain("RB-5555");
  });
});

describe("ConversationRelay WebSocket Protocol & HTTP Endpoints", () => {
  let prevMock: string | undefined;
  let baseUrl: string;
  let wsUrl: string;
  let closeServer: () => Promise<void>;

  beforeEach(async () => {
    prevMock = process.env.RINGBOOK_MOCK_LLM;
    process.env.RINGBOOK_MOCK_LLM = "true";
    const { app } = await buildServer({ storePath: null, logger: false });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    baseUrl = address;
    wsUrl = address.replace(/^http/, "ws") + "/ws/conversation-relay";
    closeServer = () => app.close();
  });

  afterEach(async () => {
    await closeServer();
    if (prevMock === undefined) delete process.env.RINGBOOK_MOCK_LLM;
    else process.env.RINGBOOK_MOCK_LLM = prevMock;
  });

  it("serves valid TwiML on POST /twiml/incoming and switches presets on /api/business-config", async () => {
    const res = await fetch(`${baseUrl}/twiml/incoming`, { method: "POST" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/xml");
    const xml = await res.text();
    expect(xml).toContain("<ConversationRelay");
    expect(xml).toContain("ws/conversation-relay");

    const switchRes = await fetch(`${baseUrl}/api/business-config`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ businessId: "smilecraft-dental" })
    });
    const switchJson = (await switchRes.json()) as { ok: boolean; activeBusiness: { id: string } };
    expect(switchJson.ok).toBe(true);
    expect(switchJson.activeBusiness.id).toBe("smilecraft-dental");
  });

  it("handles ConversationRelay setup, prompt streaming, dtmf, and interrupt over WebSocket", async () => {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });

    const received: Array<{ type: string; token?: string; last?: boolean; ttsLanguage?: string }> = [];
    ws.on("message", (data) => {
      received.push(JSON.parse(data.toString()));
    });

    // 1. Setup event
    ws.send(
      JSON.stringify({
        type: "setup",
        callSid: "CA_WS_TEST_01",
        from: "+919820334455",
        to: "+14155550100",
        customParameters: { businessId: "bandra-glow-salon" }
      })
    );

    // 2. DTMF 2 -> Hindi language switch
    ws.send(JSON.stringify({ type: "dtmf", digit: "2" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(received.some((m) => m.type === "language" && m.ttsLanguage === "hi-IN")).toBe(true);

    // 3. Prompt -> streamed tokens ending with last: true
    const beforeCount = received.length;
    ws.send(
      JSON.stringify({
        type: "prompt",
        voicePrompt: "Kal 4 baje haircut book kar dijiye, mera naam Rohan Verma hai"
      })
    );

    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error("Timed out waiting for last:true")), 5000);
      const interval = setInterval(() => {
        const newMsgs = received.slice(beforeCount);
        if (newMsgs.some((m) => m.type === "text" && m.last === true)) {
          clearInterval(interval);
          clearTimeout(deadline);
          resolve();
        }
      }, 20);
    });

    const promptMsgs = received.slice(beforeCount).filter((m) => m.type === "text");
    const fullText = promptMsgs.map((m) => m.token ?? "").join("");
    expect(promptMsgs.length).toBeGreaterThan(2);
    expect(fullText).toContain("RB-");

    // 4. Prompt followed immediately by interrupt -> aborts cleanly
    const interruptIdx = received.length;
    ws.send(JSON.stringify({ type: "prompt", voicePrompt: "What slots are available tomorrow?" }));
    await new Promise((r) => setTimeout(r, 15));
    ws.send(JSON.stringify({ type: "interrupt", utteranceUntilInterrupt: "We have slots" }));
    await new Promise((r) => setTimeout(r, 150));

    const afterInterrupt = received.slice(interruptIdx).filter((m) => m.type === "text" && m.last === true);
    expect(afterInterrupt.length).toBe(0);

    ws.close();
    await new Promise((r) => setTimeout(r, 50));

    // Verify call & booking recorded in dashboard API
    const dashRes = await fetch(`${baseUrl}/api/dashboard`);
    const dash = (await dashRes.json()) as {
      calls: Array<{ callSid: string; turns: Array<{ interrupted?: boolean }> }>;
      bookings: Array<{ customerName: string }>;
    };
    const loggedCall = dash.calls.find((c) => c.callSid === "CA_WS_TEST_01");
    expect(loggedCall).toBeDefined();
    expect(loggedCall?.turns.some((t) => t.interrupted === true)).toBe(true);
    expect(dash.bookings.some((b) => b.customerName === "Rohan Verma")).toBe(true);
  });

  it("handles POST /api/simulate-turn end to end", async () => {
    const res = await fetch(`${baseUrl}/api/simulate-turn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        userText: "Hi, do you have slots tomorrow for a haircut?"
      })
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      replyText: string;
      detectedLanguage: string;
      toolCalls: Array<{ name: string }>;
    };
    expect(json.ok).toBe(true);
    expect(json.detectedLanguage).toBe("en-IN");
    expect(json.toolCalls.some((t) => t.name === "check_availability")).toBe(true);
    expect(json.replyText.length).toBeGreaterThan(10);
  });
});
