# Devpost Submission Package — RingBook (Twilio Voice AI Hackathon)

- **Project Name:** RingBook
- **Tagline:** AI missed-call receptionist for Indian small businesses — answers in Hindi, Hinglish, and English over Twilio ConversationRelay, books real slots, and texts the owner on WhatsApp.
- **Track:** Track 1 — The Voice AI Agent
- **GitHub Repository:** https://github.com/abdulahaddayater/ringbook-voice-ai
- **Live Dashboard & Call Simulator:** https://ringbook-voice-ai.vercel.app
- **License:** MIT (at repo root)

---

## Devpost Story

### Inspiration
Walk into almost any neighborhood salon, dental clinic, or bakery in Mumbai and you will watch the phone ring off the hook while the person at the desk is busy with a walk-in customer. Half those calls go unanswered, and most callers never try twice—they just call the next shop on Google Maps. Existing IVR menus do not fix this because Indian customers switch mid-sentence between Hindi, Hinglish, and English ("Bhaiya aaj shaam 5 baje haircut ka slot mil jayega kya?") and hang up the moment they hear "Press 1 for appointments."

I built RingBook so a solo shop owner can forward missed calls to one Twilio number and let a fast, natural voice receptionist handle bookings and send them a clean WhatsApp summary the moment the call ends.

### What it does
RingBook answers incoming calls over **Twilio ConversationRelay** and holds a real-time spoken conversation in **Hindi, Hinglish, or Indian English**:
- Checks actual business hours, closed days, and live slot availability in IST before offering times.
- Books, looks up, and cancels appointments using structured OpenAI tool calls (with double-booking protection).
- Handles caller barge-in interruptions immediately—if a caller speaks mid-sentence, RingBook stops streaming the old reply via `AbortController` and listens to the new request.
- Supports keypad (`dtmf`) shortcuts (`1` for English, `2` for Hindi, `0` for an urgent owner callback).
- Sends the business owner a concise **WhatsApp/SMS summary** via the Twilio Messaging API with caller details, detected language, service, slot, and Booking ID.
- Includes a live Next.js dashboard with 3 Mumbai SMB presets (Bandra Glow Salon, SmileCraft Dental Clinic, Bombay Crust Artisan Bakery), an interactive browser Call Simulator (voice + text + tool-call inspector), a live Appointments table, WhatsApp summary feed, and a "Call My Phone" outbound trigger for judges.

### How we built it
- **Voice Backend (`/server`)**: TypeScript, Fastify, and `@fastify/websocket`. `POST /twiml/incoming` returns ConversationRelay TwiML configured with `dtmfDetection="true"`, `interruptible="any"`, and custom business parameters (plus a `/twiml/media-stream` fallback). `WS /ws/conversation-relay` implements the ConversationRelay event loop (`setup`, `prompt`, `interrupt`, `dtmf`, `error`), streaming OpenAI `gpt-4o-mini` tokens as `{ type: "text", token, last }` messages.
- **Tool Calling & Persistence**: Five real tools (`check_availability`, `book_appointment`, `lookup_booking`, `cancel_booking`, `send_owner_summary`) backed by a zero-dependency persistent JSON store so anyone can clone and run the full stack in one command.
- **Live Web Dashboard (`/web`)**: Next.js 15 App Router, React 19, Tailwind CSS, deployed on Vercel, running the exact same orchestrator and tool-calling engine so judges can test Hindi/Hinglish/English booking flows right in the browser as well as over Twilio.
- **Automated Tests**: 12 Vitest tests covering TwiML XML escaping, language detection, slot conflict guards, WhatsApp summary formatting, and a live WebSocket test of `setup` -> `dtmf` -> streamed `prompt` -> `interrupt` cancellation.

### Challenges we ran into
- **Barge-in cancellation without garbled audio**: Early drafts kept flushing queued tokens even after a caller interrupted. Wiring a per-turn `AbortController` directly into the OpenAI streaming loop and aborting it on Twilio's `interrupt` event made cut-offs clean and immediate.
- **Code-mixed Hinglish**: Callers rarely stay in pure Devanagari Hindi or textbook English. Tuning language detection and voice-specific prompt rules (short 1–3 sentence replies, zero markdown, Indian Rupee phrasing) made the spoken output sound natural over PSTN audio.

### Accomplishments that we're proud of
- Full end-to-end Twilio ConversationRelay implementation (streaming tokens, barge-in abort, DTMF language switching, and WhatsApp owner notifications) verified with real WebSocket tests.
- Zero-friction testing for judges: switch between 3 realistic Indian SMBs, watch tool calls fire live, and test either via a real Twilio call or directly in the deployed web simulator.

### What we learned
Voice UX is mostly about latency, brevity, and knowing when to stop talking. Cutting responses down to 1–3 spoken sentences and handling interruptions cleanly mattered far more than adding extra prompt complexity.

### What's next
- Google Calendar & WhatsApp Business API two-way sync so owners can approve or reschedule directly from WhatsApp.
- Regional language expansion (Marathi, Tamil, Gujarati, Bengali) and automatic SMS confirmation links for callers.

---

## YouTube Demo Script (Target: ~2 minutes 15 seconds)

- **0:00 – 0:15 (Hook — Live Call Immediately!)**: Dial the RingBook Twilio number on speakerphone. RingBook answers as *Bandra Glow Salon*. Speak in Hinglish: *"Hello, aaj shaam 5 baje haircut ka slot mil jayega kya?"* RingBook replies naturally in Hinglish with open slots and ₹799 pricing.
- **0:15 – 0:45 (Barge-in + Live Booking)**: Interrupt RingBook mid-sentence: *"Actually 6 baje kar dijiye, mera naam Abdulahad hai."* Show RingBook stop immediately, call `book_appointment`, read back the `RB-XXXX` Booking ID, and show the booking pop into the live dashboard table + WhatsApp owner summary arriving on the owner's phone.
- **0:45 – 1:15 (Architecture & Code Walkthrough)**: Quick pan over the Mermaid diagram in `README.md` and `server/src/relay.ts` showing `setup`, `prompt` token streaming, `interrupt` `AbortController`, and `dtmf` language switching.
- **1:15 – 1:50 (Multi-SMB Presets + Browser Simulator)**: On the live Vercel dashboard, switch from *Bandra Glow Salon* to *SmileCraft Dental Clinic*, run a quick Hindi/English turn in the Call Simulator, expand the Tool Call Inspector to show `check_availability` and `book_appointment` JSON.
- **1:50 – 2:15 (Wrap-up)**: Highlight MIT open-source repo, 12 passing Vitest tests, and why RingBook solves a real daily revenue leak for millions of small Indian businesses.

---

## Final Manual Checklist to Hit Submit on Devpost

1. **Twilio Account & Phone Number**:
   - Sign in to [Twilio Console](https://console.twilio.com) (request the hackathon's $25 Twilio promo code if eligible on Devpost).
   - Deploy `/server` to Railway / Render / Fly.io (or expose via `ngrok http 8080`), set `OPENAI_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO`, `PUBLIC_BASE_URL`, and `PUBLIC_WS_URL`.
   - Point your Twilio phone number's **Voice Webhook (A Call Comes In)** to `POST https://<your-server>/twiml/incoming`.
2. **Record & Upload Demo Video (< 3 min)**:
   - Record a ~2-minute screen + phone speaker demo following the script above and upload as Public/Unlisted on YouTube.
3. **Submit on Devpost** (before **Jan 26, 2027 6:30 AM IST** / Jan 25, 2027 5:00 PM PT):
   - Go to https://twilio.devpost.com -> **Start Project** -> Select **Track 1: The Voice AI Agent**.
   - Paste the story above, add the public GitHub repo URL, live Vercel dashboard URL, callable Twilio phone number, and YouTube demo URL, and click **Submit**.
