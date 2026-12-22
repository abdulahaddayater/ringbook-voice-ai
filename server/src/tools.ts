import type OpenAI from "openai";
import type { RingBookStore } from "./store.js";
import { formatWhatsAppSummary, sendOwnerSummaryMessage } from "./twilioClient.js";
import type { BusinessConfig } from "./types.js";

export const RECEPTIONIST_TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "check_availability",
      description:
        "Check open appointment slots for the business on a specific date (YYYY-MM-DD in IST).",
      parameters: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Date in YYYY-MM-DD format (IST)"
          },
          serviceName: {
            type: "string",
            description: "Optional service name the caller is asking about"
          }
        },
        required: ["date"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "book_appointment",
      description:
        "Book a confirmed appointment slot for a caller after confirming their name, service, date, and time.",
      parameters: {
        type: "object",
        properties: {
          customerName: { type: "string", description: "Caller's full name" },
          customerPhone: { type: "string", description: "Caller's phone number" },
          serviceName: { type: "string", description: "Requested service name" },
          date: { type: "string", description: "Date in YYYY-MM-DD format" },
          time: { type: "string", description: "Time in 24h HH:MM format, e.g. 14:00" },
          notes: { type: "string", description: "Optional notes or preferences" }
        },
        required: ["customerName", "serviceName", "date", "time"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "lookup_booking",
      description: "Find existing bookings by booking ID, phone number, or customer name.",
      parameters: {
        type: "object",
        properties: {
          bookingId: { type: "string" },
          phone: { type: "string" },
          customerName: { type: "string" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "cancel_booking",
      description: "Cancel an existing appointment by its Booking ID (e.g. RB-1041).",
      parameters: {
        type: "object",
        properties: {
          bookingId: { type: "string", description: "Booking ID to cancel" }
        },
        required: ["bookingId"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "send_owner_summary",
      description:
        "Send an immediate WhatsApp/SMS summary of the call or callback request to the business owner.",
      parameters: {
        type: "object",
        properties: {
          summaryNote: {
            type: "string",
            description: "Concise note for the business owner"
          },
          bookingId: {
            type: "string",
            description: "Optional booking ID if a booking was created"
          }
        },
        required: ["summaryNote"]
      }
    }
  }
];

export async function executeToolCall(input: {
  name: string;
  args: Record<string, unknown>;
  store: RingBookStore;
  business: BusinessConfig;
  callSid: string;
  callerPhone: string;
}): Promise<unknown> {
  const { name, args, store, business, callSid, callerPhone } = input;

  switch (name) {
    case "check_availability": {
      const date = String(args.date || new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10));
      const avail = store.getAvailableSlots(business.id, date);
      return {
        ...avail,
        services: business.services.map((s) => ({
          name: s.name,
          priceInr: s.priceInr,
          durationMin: s.durationMin
        }))
      };
    }

    case "book_appointment": {
      const result = store.createBooking({
        businessId: business.id,
        customerName: String(args.customerName || "Guest Caller"),
        customerPhone: String(args.customerPhone || callerPhone),
        serviceName: String(args.serviceName || business.services[0]?.name || "Consultation"),
        date: String(args.date),
        time: String(args.time),
        notes: args.notes ? String(args.notes) : undefined,
        callSid
      });
      if (!result.ok) {
        return result;
      }
      const call = store.getDashboardSnapshot().calls.find((c) => c.callSid === callSid);
      if (call) {
        const body = formatWhatsAppSummary({ business, call, booking: result.booking });
        const delivery = await sendOwnerSummaryMessage({ body, ownerPhone: business.ownerPhone });
        store.addWhatsAppSummary({
          callSid,
          businessId: business.id,
          to: delivery.to,
          channel: delivery.channel,
          deliveryStatus: delivery.deliveryStatus,
          twilioSid: delivery.twilioSid,
          body
        });
      }
      return { ok: true, booking: result.booking };
    }

    case "lookup_booking": {
      const matches = store.lookupBookings(business.id, {
        bookingId: args.bookingId ? String(args.bookingId) : undefined,
        phone: args.phone ? String(args.phone) : undefined,
        customerName: args.customerName ? String(args.customerName) : undefined
      });
      return { count: matches.length, bookings: matches };
    }

    case "cancel_booking": {
      return store.cancelBooking(business.id, String(args.bookingId || ""));
    }

    case "send_owner_summary": {
      const call = store.startCall({
        callSid,
        businessId: business.id,
        callerPhone,
        channel: "conversation-relay"
      });
      const booking = args.bookingId
        ? store.lookupBookings(business.id, { bookingId: String(args.bookingId) })[0]
        : undefined;
      const body = formatWhatsAppSummary({
        business,
        call,
        booking,
        customNote: String(args.summaryNote || "")
      });
      const delivery = await sendOwnerSummaryMessage({ body, ownerPhone: business.ownerPhone });
      const saved = store.addWhatsAppSummary({
        callSid,
        businessId: business.id,
        to: delivery.to,
        channel: delivery.channel,
        deliveryStatus: delivery.deliveryStatus,
        twilioSid: delivery.twilioSid,
        body
      });
      return { ok: true, summaryId: saved.id, deliveryStatus: delivery.deliveryStatus, channel: delivery.channel };
    }

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}
