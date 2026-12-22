import "dotenv/config";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import formbody from "@fastify/formbody";
import websocket from "@fastify/websocket";
import { RingBookStore } from "./store.js";
import { buildConversationRelayTwiML, buildMediaStreamTwiML } from "./twiml.js";
import { attachConversationRelayHandler } from "./relay.js";
import { generateReceptionistReply, type ConversationMessage } from "./orchestrator.js";
import { isTwilioConfigured, placeOutboundTestCall } from "./twilioClient.js";

export interface ServerOptions {
  storePath?: string | null;
  logger?: boolean;
}

export async function buildServer(opts: ServerOptions = {}): Promise<{
  app: FastifyInstance;
  store: RingBookStore;
}> {
  const app = Fastify({ logger: opts.logger ?? false });
  const store = new RingBookStore(
    opts.storePath !== undefined ? opts.storePath : process.env.STORE_PATH || "./data/store.json"
  );

  await app.register(cors, { origin: true });
  await app.register(formbody);
  await app.register(websocket);

  const resolveWsUrl = (hostHeader: string | undefined, pathSuffix: string): string => {
    if (process.env.PUBLIC_WS_URL && pathSuffix === "/ws/conversation-relay") {
      return process.env.PUBLIC_WS_URL;
    }
    if (process.env.PUBLIC_BASE_URL) {
      return process.env.PUBLIC_BASE_URL.replace(/^http/, "ws").replace(/\/$/, "") + pathSuffix;
    }
    const host = hostHeader || `localhost:${process.env.PORT || 8080}`;
    const proto = host.includes("localhost") || host.startsWith("127.") ? "ws" : "wss";
    return `${proto}://${host}${pathSuffix}`;
  };

  app.get("/health", async () => ({
    ok: true,
    service: "ringbook-voice-server",
    twilioConfigured: isTwilioConfigured(),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
    activeBusinessId: store.getActiveBusiness().id
  }));

  // Primary Twilio ConversationRelay webhook
  const handleIncomingTwiml = async (
    request: { headers: { host?: string }; query: unknown; body: unknown },
    reply: { type: (t: string) => { send: (b: string) => unknown } }
  ) => {
    const query = (request.query ?? {}) as Record<string, string>;
    const business = query.businessId
      ? store.getBusinessById(query.businessId)
      : store.getActiveBusiness();
    const wsUrl = resolveWsUrl(request.headers.host, "/ws/conversation-relay");
    const xml = buildConversationRelayTwiML({ wsUrl, business });
    return reply.type("text/xml").send(xml);
  };

  app.post("/twiml/incoming", handleIncomingTwiml);
  app.get("/twiml/incoming", handleIncomingTwiml);

  // Secondary Twilio Media Streams fallback webhook
  app.post("/twiml/media-stream", async (request, reply) => {
    const business = store.getActiveBusiness();
    const wsUrl = resolveWsUrl(request.headers.host, "/ws/media-stream");
    const xml = buildMediaStreamTwiML(wsUrl, business);
    return reply.type("text/xml").send(xml);
  });

  // WebSocket endpoint for Twilio ConversationRelay
  app.get("/ws/conversation-relay", { websocket: true }, (socket) => {
    attachConversationRelayHandler(socket, store);
  });

  // WebSocket endpoint for Twilio Media Streams fallback (receives μ-law audio frames)
  app.get("/ws/media-stream", { websocket: true }, (socket) => {
    let callSid = `MS_${Date.now()}`;
    socket.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { event?: string; start?: { callSid?: string; customParameters?: Record<string, string> } };
        if (msg.event === "start" && msg.start?.callSid) {
          callSid = msg.start.callSid;
          store.startCall({
            callSid,
            businessId: msg.start.customParameters?.businessId || store.getActiveBusiness().id,
            callerPhone: "media-stream-caller",
            channel: "media-stream"
          });
        } else if (msg.event === "stop") {
          store.finishCall(callSid, "Media Streams session completed.");
        }
      } catch {
        // ignore non-JSON frames
      }
    });
  });

  // Dashboard API
  app.get("/api/dashboard", async () => ({
    ...store.getDashboardSnapshot(),
    twilioConfigured: isTwilioConfigured(),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY)
  }));

  app.post("/api/business-config", async (request, reply) => {
    const body = (request.body ?? {}) as { businessId?: string; greeting?: string; ownerPhone?: string };
    if (!body.businessId) {
      return reply.code(400).send({ ok: false, error: "businessId is required" });
    }
    try {
      const updated = store.setActiveBusiness(body.businessId, {
        ...(body.greeting ? { greeting: body.greeting } : {}),
        ...(body.ownerPhone ? { ownerPhone: body.ownerPhone } : {})
      });
      return { ok: true, activeBusiness: updated };
    } catch (err) {
      return reply.code(404).send({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/simulate-turn", async (request, reply) => {
    const body = (request.body ?? {}) as {
      callSid?: string;
      businessId?: string;
      callerPhone?: string;
      userText?: string;
      history?: ConversationMessage[];
    };
    const userText = (body.userText ?? "").trim();
    if (!userText) {
      return reply.code(400).send({ ok: false, error: "userText is required" });
    }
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

    return {
      ok: true,
      callSid,
      replyText: result.replyText,
      detectedLanguage: result.detectedLanguage,
      toolCalls: result.toolCalls,
      dashboard: store.getDashboardSnapshot()
    };
  });

  app.post("/api/outbound-call", async (request, reply) => {
    const body = (request.body ?? {}) as { to?: string; businessId?: string };
    const to = (body.to ?? "").trim();
    if (!to || !/^\+[1-9]\d{7,14}$/.test(to)) {
      return reply.code(400).send({
        ok: false,
        error: "Please provide a valid E.164 phone number (e.g. +919820123456 or +14155551234)."
      });
    }
    const baseUrl =
      process.env.PUBLIC_BASE_URL || `https://${request.headers.host || "localhost:8080"}`;
    const businessParam = body.businessId ? `?businessId=${encodeURIComponent(body.businessId)}` : "";
    const twimlUrl = `${baseUrl.replace(/\/$/, "")}/twiml/incoming${businessParam}`;
    const result = await placeOutboundTestCall({ to, twimlUrl });
    if (!result.ok) {
      return reply.code(503).send(result);
    }
    return { ok: true, callSid: result.callSid, to, twimlUrl };
  });

  return { app, store };
}

// Start server only when executed directly
const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const { app } = await buildServer({ logger: true });
  await app.listen({ port, host: "0.0.0.0" });
  console.log(`RingBook Voice Server listening on http://0.0.0.0:${port}`);
}
