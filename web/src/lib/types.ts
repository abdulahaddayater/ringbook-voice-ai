export type LanguageCode = "en-IN" | "hi-IN" | "hinglish";

export interface ServiceItem {
  id: string;
  name: string;
  durationMin: number;
  priceInr: number;
  description: string;
}

export interface BusinessConfig {
  id: string;
  name: string;
  category: "salon" | "dental" | "bakery" | "custom";
  city: string;
  address: string;
  ownerName: string;
  ownerPhone: string;
  hoursLabel: string;
  openHour: number;  // 24h e.g. 10
  closeHour: number; // 24h e.g. 20
  closedDays: string[]; // e.g. ["Monday"]
  greeting: string;
  services: ServiceItem[];
}

export interface Booking {
  id: string;
  businessId: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  priceInr: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM (24h)
  status: "confirmed" | "cancelled";
  notes?: string;
  createdAt: string;
  callSid?: string;
}

export interface ToolCallRecord {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  timestamp: string;
}

export interface TranscriptTurn {
  role: "caller" | "assistant" | "system";
  text: string;
  language?: LanguageCode;
  timestamp: string;
  interrupted?: boolean;
}

export interface CallLog {
  callSid: string;
  businessId: string;
  businessName: string;
  callerPhone: string;
  channel: "conversation-relay" | "media-stream" | "web-simulator";
  status: "active" | "completed";
  detectedLanguage: LanguageCode;
  startedAt: string;
  endedAt?: string;
  turns: TranscriptTurn[];
  toolCalls: ToolCallRecord[];
  bookingId?: string;
  summaryText?: string;
}

export interface WhatsAppSummary {
  id: string;
  callSid: string;
  businessId: string;
  to: string;
  channel: "whatsapp" | "sms" | "preview";
  deliveryStatus: "sent" | "simulated" | "failed";
  twilioSid?: string;
  body: string;
  createdAt: string;
}

// Twilio ConversationRelay WebSocket Protocol Events
export interface RelaySetupEvent {
  type: "setup";
  sessionId?: string;
  callSid: string;
  parentCallSid?: string;
  accountSid?: string;
  from: string;
  to: string;
  forwardedFrom?: string;
  direction?: string;
  customParameters?: Record<string, string>;
}

export interface RelayPromptEvent {
  type: "prompt";
  voicePrompt: string;
  lang?: string;
  last?: boolean;
}

export interface RelayInterruptEvent {
  type: "interrupt";
  utteranceUntilInterrupt?: string;
  durationUntilInterruptMs?: number;
}

export interface RelayDtmfEvent {
  type: "dtmf";
  digit: string;
}

export interface RelayErrorEvent {
  type: "error";
  description?: string;
}

export type RelayInboundEvent =
  | RelaySetupEvent
  | RelayPromptEvent
  | RelayInterruptEvent
  | RelayDtmfEvent
  | RelayErrorEvent;

export type RelayOutboundEvent =
  | { type: "text"; token: string; last: boolean; interruptible?: boolean; preemptible?: boolean }
  | { type: "end"; handoffData?: string }
  | { type: "language"; ttsLanguage?: string; transcriptionLanguage?: string };
