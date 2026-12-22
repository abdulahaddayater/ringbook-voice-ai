import type { WebSocket } from "ws";
import { generateReceptionistReply, type ConversationMessage } from "./orchestrator.js";
import type { RingBookStore } from "./store.js";
import { formatWhatsAppSummary, sendOwnerSummaryMessage } from "./twilioClient.js";
import type { LanguageCode, RelayInboundEvent, RelayOutboundEvent } from "./types.js";

function sendJson(ws: WebSocket, payload: RelayOutboundEvent): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachConversationRelayHandler(ws: WebSocket, store: RingBookStore): void {
  let callSid = `CA_${Date.now()}`;
  let callerPhone = "unknown";
  let businessId = store.getActiveBusiness().id;
  let preferredLanguage: LanguageCode | undefined;
  let activeAbort: AbortController | null = null;
  let summarySent = false;
  const history: ConversationMessage[] = [];

  ws.on("message", async (raw) => {
    let event: RelayInboundEvent;
    try {
      event = JSON.parse(raw.toString()) as RelayInboundEvent;
    } catch {
      return;
    }

    switch (event.type) {
      case "setup": {
        callSid = event.callSid || callSid;
        callerPhone = event.from || callerPhone;
        businessId = event.customParameters?.businessId || store.getActiveBusiness().id;
        store.startCall({
          callSid,
          businessId,
          callerPhone,
          channel: "conversation-relay"
        });
        break;
      }

      case "interrupt": {
        if (activeAbort) {
          activeAbort.abort();
          activeAbort = null;
        }
        store.appendTurn(callSid, {
          role: "system",
          text: `Caller interrupted after: "${event.utteranceUntilInterrupt ?? ""}"`,
          timestamp: new Date().toISOString(),
          interrupted: true
        });
        break;
      }

      case "dtmf": {
        if (event.digit === "1") {
          preferredLanguage = "en-IN";
          sendJson(ws, { type: "language", ttsLanguage: "en-IN", transcriptionLanguage: "en-IN" });
          sendJson(ws, { type: "text", token: "Sure, let's continue in English. How can I help you?", last: true });
        } else if (event.digit === "2") {
          preferredLanguage = "hi-IN";
          sendJson(ws, { type: "language", ttsLanguage: "hi-IN", transcriptionLanguage: "hi-IN" });
          sendJson(ws, { type: "text", token: "Bilkul, hum Hindi mein baat karte hain. Boliye main aapki kya madad kar sakta hoon?", last: true });
        } else if (event.digit === "0") {
          const business = store.getBusinessById(businessId);
          const call = store.startCall({ callSid, businessId, callerPhone, channel: "conversation-relay" });
          const body = formatWhatsAppSummary({
            business,
            call,
            customNote: "Caller pressed 0 requesting a direct callback from the owner."
          });
          const delivery = await sendOwnerSummaryMessage({ body, ownerPhone: business.ownerPhone });
          store.addWhatsAppSummary({
            callSid,
            businessId,
            to: delivery.to,
            channel: delivery.channel,
            deliveryStatus: delivery.deliveryStatus,
            twilioSid: delivery.twilioSid,
            body
          });
          summarySent = true;
          sendJson(ws, {
            type: "text",
            token: `I have sent an urgent callback request to ${business.ownerName} on WhatsApp. They will call you back shortly.`,
            last: true
          });
        }
        break;
      }

      case "prompt": {
        const userText = (event.voicePrompt || "").trim();
        if (!userText) return;

        // Cancel any previous in-flight response before starting the new turn
        if (activeAbort) {
          activeAbort.abort();
        }
        const abortController = new AbortController();
        activeAbort = abortController;

        const business = store.getBusinessById(businessId);
        store.startCall({ callSid, businessId, callerPhone, channel: "conversation-relay" });

        try {
          const result = await generateReceptionistReply({
            business,
            store,
            callSid,
            callerPhone,
            history,
            userText,
            preferredLanguage,
            signal: abortController.signal,
            onToken: (token) => {
              if (!abortController.signal.aborted) {
                sendJson(ws, { type: "text", token, last: false, interruptible: true, preemptible: true });
              }
            }
          });

          store.appendTurn(
            callSid,
            { role: "caller", text: userText, language: result.detectedLanguage, timestamp: new Date().toISOString() },
            result.detectedLanguage
          );

          if (!result.aborted) {
            sendJson(ws, { type: "text", token: "", last: true });
            history.push({ role: "user", content: userText });
            history.push({ role: "assistant", content: result.replyText });
            store.appendTurn(
              callSid,
              {
                role: "assistant",
                text: result.replyText,
                language: result.detectedLanguage,
                timestamp: new Date().toISOString()
              },
              result.detectedLanguage
            );
          }
        } catch (err) {
          if (!abortController.signal.aborted) {
            sendJson(ws, {
              type: "text",
              token: "Sorry, I had a brief connection hiccup. Could you please say that again?",
              last: true
            });
          }
        } finally {
          if (activeAbort === abortController) {
            activeAbort = null;
          }
        }
        break;
      }

      case "error": {
        store.appendTurn(callSid, {
          role: "system",
          text: `Twilio Relay error: ${event.description ?? "unknown"}`,
          timestamp: new Date().toISOString()
        });
        break;
      }
    }
  });

  ws.on("close", async () => {
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    const call = store.finishCall(callSid);
    if (!call || summarySent || call.turns.length === 0) return;

    const business = store.getBusinessById(businessId);
    const booking = call.bookingId
      ? store.lookupBookings(businessId, { bookingId: call.bookingId })[0]
      : undefined;

    // Avoid duplicate summary if booking tool already sent one
    const alreadyHasSummary = store
      .getDashboardSnapshot()
      .summaries.some((s) => s.callSid === callSid);
    if (alreadyHasSummary) return;

    const body = formatWhatsAppSummary({ business, call, booking });
    const delivery = await sendOwnerSummaryMessage({ body, ownerPhone: business.ownerPhone });
    store.addWhatsAppSummary({
      callSid,
      businessId,
      to: delivery.to,
      channel: delivery.channel,
      deliveryStatus: delivery.deliveryStatus,
      twilioSid: delivery.twilioSid,
      body
    });
  });
}
