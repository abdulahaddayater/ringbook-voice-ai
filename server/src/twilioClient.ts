import twilio from "twilio";
import type { Booking, BusinessConfig, CallLog } from "./types.js";

export function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER
  );
}

export function formatWhatsAppSummary(input: {
  business: BusinessConfig;
  call: CallLog;
  booking?: Booking;
  customNote?: string;
}): string {
  const { business, call, booking, customNote } = input;
  const langLabel =
    call.detectedLanguage === "hi-IN"
      ? "Hindi"
      : call.detectedLanguage === "hinglish"
      ? "Hinglish"
      : "English (India)";

  const lines = [
    `📞 RingBook Missed-Call Summary — ${business.name}`,
    `• Caller: ${booking?.customerName ? `${booking.customerName} (${call.callerPhone})` : call.callerPhone}`,
    `• Language: ${langLabel}`
  ];

  if (booking) {
    lines.push(
      `• Outcome: Booked ${booking.serviceName} (₹${booking.priceInr})`,
      `• Slot: ${booking.date} at ${booking.time} IST`,
      `• Booking ID: ${booking.id}`
    );
  } else if (customNote) {
    lines.push(`• Summary: ${customNote}`);
  } else {
    const lastCaller = [...call.turns].reverse().find((t) => t.role === "caller");
    lines.push(`• Inquiry: ${lastCaller ? lastCaller.text.slice(0, 140) : "Caller hung up before booking"}`);
  }

  return lines.join("\n");
}

export async function sendOwnerSummaryMessage(input: {
  body: string;
  ownerPhone: string;
}): Promise<{
  channel: "whatsapp" | "sms" | "preview";
  deliveryStatus: "sent" | "simulated" | "failed";
  to: string;
  twilioSid?: string;
  error?: string;
}> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const whatsappFrom = process.env.TWILIO_WHATSAPP_FROM;
  const whatsappTo = process.env.OWNER_WHATSAPP_TO || `whatsapp:${input.ownerPhone}`;
  const smsFrom = process.env.TWILIO_PHONE_NUMBER;
  const smsTo = process.env.OWNER_SMS_TO || input.ownerPhone;

  if (!accountSid || !authToken) {
    return {
      channel: "whatsapp",
      deliveryStatus: "simulated",
      to: whatsappTo
    };
  }

  const client = twilio(accountSid, authToken);

  try {
    if (whatsappFrom) {
      const msg = await client.messages.create({
        from: whatsappFrom,
        to: whatsappTo,
        body: input.body
      });
      return {
        channel: "whatsapp",
        deliveryStatus: "sent",
        to: whatsappTo,
        twilioSid: msg.sid
      };
    }

    if (smsFrom) {
      const msg = await client.messages.create({
        from: smsFrom,
        to: smsTo,
        body: input.body
      });
      return {
        channel: "sms",
        deliveryStatus: "sent",
        to: smsTo,
        twilioSid: msg.sid
      };
    }

    return {
      channel: "preview",
      deliveryStatus: "simulated",
      to: whatsappTo
    };
  } catch (err) {
    return {
      channel: whatsappFrom ? "whatsapp" : "sms",
      deliveryStatus: "failed",
      to: whatsappFrom ? whatsappTo : smsTo,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function placeOutboundTestCall(input: {
  to: string;
  twimlUrl: string;
}): Promise<{ ok: true; callSid: string } | { ok: false; error: string }> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !from) {
    return {
      ok: false,
      error:
        "Twilio credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER) are not configured on this server yet."
    };
  }

  try {
    const client = twilio(accountSid, authToken);
    const call = await client.calls.create({
      to: input.to,
      from,
      url: input.twimlUrl,
      method: "POST"
    });
    return { ok: true, callSid: call.sid };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
