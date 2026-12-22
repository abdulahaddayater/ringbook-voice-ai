import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { BUSINESS_PRESETS, getPresetById } from "./presets.js";
import type {
  Booking,
  BusinessConfig,
  CallLog,
  LanguageCode,
  ToolCallRecord,
  TranscriptTurn,
  WhatsAppSummary
} from "./types.js";

export interface StoreState {
  activeBusinessId: string;
  businesses: Record<string, BusinessConfig>;
  bookings: Booking[];
  calls: CallLog[];
  summaries: WhatsAppSummary[];
}

function getTodayIso(): string {
  const now = new Date();
  // Offset to IST (+05:30)
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function getTomorrowIso(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + (5.5 + 24) * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function createInitialState(): StoreState {
  const businesses: Record<string, BusinessConfig> = {};
  for (const preset of BUSINESS_PRESETS) {
    businesses[preset.id] = structuredClone(preset);
  }

  const today = getTodayIso();
  const tomorrow = getTomorrowIso();

  return {
    activeBusinessId: BUSINESS_PRESETS[0].id,
    businesses,
    bookings: [
      {
        id: "RB-1041",
        businessId: "bandra-glow-salon",
        customerName: "Priya Sharma",
        customerPhone: "+919820441122",
        serviceName: "Haircut & Styling",
        priceInr: 799,
        date: today,
        time: "14:00",
        status: "confirmed",
        notes: "Prefers senior stylist",
        createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
        callSid: "CA_SEED_001"
      },
      {
        id: "RB-1042",
        businessId: "bandra-glow-salon",
        customerName: "Aarav Mehta",
        customerPhone: "+919820553344",
        serviceName: "Beard Trim & Grooming",
        priceInr: 399,
        date: tomorrow,
        time: "11:00",
        status: "confirmed",
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
        callSid: "CA_SEED_002"
      },
      {
        id: "RB-1043",
        businessId: "smilecraft-dental",
        customerName: "Neha Joshi",
        customerPhone: "+919820667788",
        serviceName: "Ultrasonic Scaling & Polishing",
        priceInr: 1500,
        date: tomorrow,
        time: "16:00",
        status: "confirmed",
        createdAt: new Date(Date.now() - 1800_000).toISOString()
      }
    ],
    calls: [
      {
        callSid: "CA_SEED_001",
        businessId: "bandra-glow-salon",
        businessName: "Bandra Glow Salon & Studio",
        callerPhone: "+919820441122",
        channel: "conversation-relay",
        status: "completed",
        detectedLanguage: "hinglish",
        startedAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
        endedAt: new Date(Date.now() - 3600_000 * 3 + 74_000).toISOString(),
        bookingId: "RB-1041",
        summaryText: "Booked Haircut & Styling for Priya Sharma (+919820441122) at 14:00 today.",
        turns: [
          {
            role: "caller",
            text: "Hello, aaj shaam ya dopahar ko haircut ka slot mil jayega kya?",
            language: "hinglish",
            timestamp: new Date(Date.now() - 3600_000 * 3).toISOString()
          },
          {
            role: "assistant",
            text: "Bilkul! Aaj 2:00 PM, 3:00 PM, aur 5:00 PM available hai. Haircut & Styling ₹799 hai. Kaunsa time book kar doon aur aapka naam kya hai?",
            language: "hinglish",
            timestamp: new Date(Date.now() - 3600_000 * 3 + 4000).toISOString()
          },
          {
            role: "caller",
            text: "2 baje kar dijiye, Priya Sharma.",
            language: "hinglish",
            timestamp: new Date(Date.now() - 3600_000 * 3 + 12000).toISOString()
          },
          {
            role: "assistant",
            text: "Done Priya ji! Aapka Haircut & Styling aaj 2:00 PM ke liye confirm ho gaya hai (Booking ID RB-1041). See you at Bandra Glow!",
            language: "hinglish",
            timestamp: new Date(Date.now() - 3600_000 * 3 + 16000).toISOString()
          }
        ],
        toolCalls: [
          {
            name: "check_availability",
            args: { date: today, serviceName: "Haircut & Styling" },
            result: { date: today, availableSlots: ["14:00", "15:00", "17:00", "18:00"] },
            timestamp: new Date(Date.now() - 3600_000 * 3 + 3000).toISOString()
          },
          {
            name: "book_appointment",
            args: { customerName: "Priya Sharma", serviceName: "Haircut & Styling", date: today, time: "14:00" },
            result: { bookingId: "RB-1041", status: "confirmed" },
            timestamp: new Date(Date.now() - 3600_000 * 3 + 15000).toISOString()
          }
        ]
      }
    ],
    summaries: [
      {
        id: "WA-SEED-001",
        callSid: "CA_SEED_001",
        businessId: "bandra-glow-salon",
        to: "whatsapp:+919820100101",
        channel: "whatsapp",
        deliveryStatus: "simulated",
        body: `📞 RingBook Missed-Call Summary — Bandra Glow Salon & Studio
• Caller: Priya Sharma (+919820441122)
• Language: Hinglish
• Outcome: Booked Haircut & Styling (₹799)
• Slot: ${today} at 14:00 IST
• Ref: RB-1041`,
        createdAt: new Date(Date.now() - 3600_000 * 3 + 75_000).toISOString()
      }
    ]
  };
}

export class RingBookStore {
  private state: StoreState;
  private filePath: string | null;

  constructor(filePath?: string | null) {
    this.filePath = filePath === undefined ? null : filePath;
    this.state = this.load();
  }

  private load(): StoreState {
    if (this.filePath && fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as StoreState;
        if (parsed && parsed.activeBusinessId && parsed.businesses) {
          return parsed;
        }
      } catch {
        // fall back to initial state
      }
    }
    return createInitialState();
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), "utf8");
    } catch {
      // ignore persistence errors on read-only fs
    }
  }

  getActiveBusiness(): BusinessConfig {
    return (
      this.state.businesses[this.state.activeBusinessId] ??
      BUSINESS_PRESETS[0]
    );
  }

  getBusinessById(id: string): BusinessConfig {
    return this.state.businesses[id] ?? getPresetById(id) ?? this.getActiveBusiness();
  }

  setActiveBusiness(businessId: string, overrides?: Partial<BusinessConfig>): BusinessConfig {
    const existing = this.state.businesses[businessId] ?? getPresetById(businessId);
    if (!existing) {
      throw new Error(`Unknown business preset: ${businessId}`);
    }
    const updated: BusinessConfig = {
      ...existing,
      ...overrides,
      id: existing.id,
      services: overrides?.services ?? existing.services
    };
    this.state.businesses[existing.id] = updated;
    this.state.activeBusinessId = existing.id;
    this.persist();
    return updated;
  }

  getAvailableSlots(businessId: string, date: string): {
    businessName: string;
    date: string;
    isClosed: boolean;
    closedReason?: string;
    availableSlots: string[];
    bookedSlots: string[];
  } {
    const biz = this.getBusinessById(businessId);
    const dayName = new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "Asia/Kolkata"
    });
    if (biz.closedDays.includes(dayName)) {
      return {
        businessName: biz.name,
        date,
        isClosed: true,
        closedReason: `${biz.name} is closed on ${dayName}s. Hours: ${biz.hoursLabel}`,
        availableSlots: [],
        bookedSlots: []
      };
    }

    const bookedSlots = this.state.bookings
      .filter((b) => b.businessId === biz.id && b.date === date && b.status === "confirmed")
      .map((b) => b.time);

    const allSlots: string[] = [];
    for (let h = biz.openHour; h < biz.closeHour; h++) {
      const slot = `${String(h).padStart(2, "0")}:00`;
      allSlots.push(slot);
    }

    const availableSlots = allSlots.filter((s) => !bookedSlots.includes(s));
    return {
      businessName: biz.name,
      date,
      isClosed: false,
      availableSlots,
      bookedSlots
    };
  }

  createBooking(input: {
    businessId: string;
    customerName: string;
    customerPhone: string;
    serviceName: string;
    date: string;
    time: string;
    notes?: string;
    callSid?: string;
  }): { ok: true; booking: Booking } | { ok: false; error: string; suggestedSlots: string[] } {
    const biz = this.getBusinessById(input.businessId);
    const avail = this.getAvailableSlots(biz.id, input.date);
    if (avail.isClosed) {
      return { ok: false, error: avail.closedReason ?? "Business is closed on this day.", suggestedSlots: [] };
    }

    const normalizedTime = normalizeTime(input.time);
    if (avail.bookedSlots.includes(normalizedTime)) {
      return {
        ok: false,
        error: `The ${normalizedTime} slot on ${input.date} is already booked.`,
        suggestedSlots: avail.availableSlots.slice(0, 4)
      };
    }

    const matchedService =
      biz.services.find((s) =>
        s.name.toLowerCase().includes(input.serviceName.toLowerCase()) ||
        input.serviceName.toLowerCase().includes(s.id.toLowerCase())
      ) ?? biz.services[0];

    const id = `RB-${crypto.randomInt(2000, 9999)}`;
    const booking: Booking = {
      id,
      businessId: biz.id,
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      serviceName: matchedService ? matchedService.name : input.serviceName,
      priceInr: matchedService ? matchedService.priceInr : 0,
      date: input.date,
      time: normalizedTime,
      status: "confirmed",
      notes: input.notes,
      createdAt: new Date().toISOString(),
      callSid: input.callSid
    };

    this.state.bookings.unshift(booking);
    if (input.callSid) {
      const call = this.state.calls.find((c) => c.callSid === input.callSid);
      if (call) call.bookingId = booking.id;
    }
    this.persist();
    return { ok: true, booking };
  }

  lookupBookings(businessId: string, query: { phone?: string; bookingId?: string; customerName?: string }): Booking[] {
    return this.state.bookings.filter((b) => {
      if (b.businessId !== businessId) return false;
      if (query.bookingId && b.id.toLowerCase() === query.bookingId.toLowerCase()) return true;
      if (query.phone && b.customerPhone.replace(/\D/g, "").endsWith(query.phone.replace(/\D/g, "").slice(-10))) return true;
      if (query.customerName && b.customerName.toLowerCase().includes(query.customerName.toLowerCase())) return true;
      return false;
    });
  }

  cancelBooking(businessId: string, bookingId: string): { ok: true; booking: Booking } | { ok: false; error: string } {
    const found = this.state.bookings.find(
      (b) => b.businessId === businessId && b.id.toLowerCase() === bookingId.toLowerCase()
    );
    if (!found) {
      return { ok: false, error: `No booking found with ID ${bookingId}.` };
    }
    found.status = "cancelled";
    this.persist();
    return { ok: true, booking: found };
  }

  startCall(input: {
    callSid: string;
    businessId: string;
    callerPhone: string;
    channel: CallLog["channel"];
  }): CallLog {
    const existing = this.state.calls.find((c) => c.callSid === input.callSid);
    if (existing) return existing;
    const biz = this.getBusinessById(input.businessId);
    const call: CallLog = {
      callSid: input.callSid,
      businessId: biz.id,
      businessName: biz.name,
      callerPhone: input.callerPhone,
      channel: input.channel,
      status: "active",
      detectedLanguage: "en-IN",
      startedAt: new Date().toISOString(),
      turns: [],
      toolCalls: []
    };
    this.state.calls.unshift(call);
    this.persist();
    return call;
  }

  appendTurn(callSid: string, turn: TranscriptTurn, detectedLanguage?: LanguageCode): void {
    const call = this.state.calls.find((c) => c.callSid === callSid);
    if (!call) return;
    call.turns.push(turn);
    if (detectedLanguage) {
      call.detectedLanguage = detectedLanguage;
    }
    this.persist();
  }

  appendToolCall(callSid: string, record: ToolCallRecord): void {
    const call = this.state.calls.find((c) => c.callSid === callSid);
    if (!call) return;
    call.toolCalls.push(record);
    this.persist();
  }

  finishCall(callSid: string, summaryText?: string): CallLog | undefined {
    const call = this.state.calls.find((c) => c.callSid === callSid);
    if (!call) return undefined;
    call.status = "completed";
    call.endedAt = new Date().toISOString();
    if (summaryText) call.summaryText = summaryText;
    this.persist();
    return call;
  }

  addWhatsAppSummary(summary: Omit<WhatsAppSummary, "id" | "createdAt">): WhatsAppSummary {
    const entry: WhatsAppSummary = {
      ...summary,
      id: `WA-${crypto.randomInt(1000, 9999)}`,
      createdAt: new Date().toISOString()
    };
    this.state.summaries.unshift(entry);
    this.persist();
    return entry;
  }

  getDashboardSnapshot() {
    const activeBusiness = this.getActiveBusiness();
    return {
      activeBusiness,
      presets: Object.values(this.state.businesses),
      bookings: this.state.bookings.filter((b) => b.businessId === activeBusiness.id),
      allBookingsCount: this.state.bookings.length,
      calls: this.state.calls.filter((c) => c.businessId === activeBusiness.id),
      summaries: this.state.summaries.filter((s) => s.businessId === activeBusiness.id)
    };
  }
}

export function normalizeTime(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  const match = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return raw;
  let hour = parseInt(match[1], 10);
  const minute = match[2] ? parseInt(match[2], 10) : 0;
  const meridiem = match[3];
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
