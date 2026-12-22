import type { BusinessConfig } from "./types.js";

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface ConversationRelayTwiMLOptions {
  wsUrl: string;
  business: BusinessConfig;
  language?: string;
  ttsProvider?: string;
  voice?: string;
  transcriptionProvider?: string;
}

export function buildConversationRelayTwiML(opts: ConversationRelayTwiMLOptions): string {
  const lang = opts.language ?? "en-IN";
  const ttsProvider = opts.ttsProvider ?? "Google";
  const voice = opts.voice ?? "en-IN-Journey-F";
  const transcriptionProvider = opts.transcriptionProvider ?? "Deepgram";

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay
      url="${escapeXml(opts.wsUrl)}"
      welcomeGreeting="${escapeXml(opts.business.greeting)}"
      welcomeGreetingInterruptible="any"
      language="${escapeXml(lang)}"
      ttsProvider="${escapeXml(ttsProvider)}"
      voice="${escapeXml(voice)}"
      transcriptionProvider="${escapeXml(transcriptionProvider)}"
      dtmfDetection="true"
      interruptible="any"
      preemptible="true">
      <Parameter name="businessId" value="${escapeXml(opts.business.id)}" />
      <Parameter name="businessName" value="${escapeXml(opts.business.name)}" />
    </ConversationRelay>
  </Connect>
</Response>`;
}

export function buildMediaStreamTwiML(wsUrl: string, business: BusinessConfig): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Aditi">${escapeXml(business.greeting)}</Say>
  <Connect>
    <Stream url="${escapeXml(wsUrl)}">
      <Parameter name="businessId" value="${escapeXml(business.id)}" />
    </Stream>
  </Connect>
</Response>`;
}
