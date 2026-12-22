# RingBook — AI Missed-Call Receptionist for Indian Small Businesses

**Twilio Voice AI Hackathon (Track 1: The Voice AI Agent)**  
Built by **Abdulahad Irfan Dayatar** (Mumbai, India) · Licensed under **MIT**  
**Live Dashboard & Call Simulator:** https://ringbook-voice-ai.vercel.app

Small Indian businesses—salons, dental clinics, bakeries, and repair shops—miss 30–50% of incoming phone calls while staff are busy with walk-in customers. Most callers speak Hindi, Hinglish, or Indian English and hang up on robotic IVR menus.

**RingBook** answers missed or forwarded calls on a Twilio phone number in real time using **Twilio ConversationRelay** (with a **Twilio Media Streams** fallback), speaks naturally in Hindi, Hinglish, or Indian English, handles barge-in interruptions cleanly, checks real business hours & service slots via OpenAI tool calls, books/looks up/cancels appointments, and sends the business owner an instant **WhatsApp/SMS summary** via the Twilio Messaging API.

---

## Architecture

```mermaid
flowchart LR
    Caller[Caller Phone<br/>Hindi / Hinglish / English] -->|PSTN Call / Missed-Call Forward| Twilio[Twilio Voice Number]
    Twilio -->|POST /twiml/incoming| Server[RingBook Voice Server<br/>Fastify + WebSocket]
    Server -->|TwiML ConversationRelay<br/>dtmfDetection + interruptible| Twilio
    Twilio <-->|WSS /ws/conversation-relay<br/>setup, prompt, interrupt, dtmf, text| Relay[ConversationRelay Handler]
    Relay <-->|Streaming + AbortController| LLM[OpenAI gpt-4o-mini<br/>Tool-Calling Orchestrator]
    LLM -->|check_availability<br/>book_appointment<br/>lookup_booking<br/>cancel_booking| Store[(Persistent JSON Store<br/>Bookings, Calls, Presets)]
    LLM -->|send_owner_summary| Msg[Twilio Messaging API]
    Msg -->|WhatsApp / SMS Summary| Owner[Business Owner Phone]
    Web[Next.js Live Dashboard<br/>Presets, Call Simulator, Bookings] <-->|REST API| Store
```

---

## Key Features

- **Twilio ConversationRelay WebSocket Engine (`/ws/conversation-relay`)**:
  - Handles `setup`, `prompt`, `interrupt`, `dtmf`, and `error` events.
  - Streams LLM tokens back as `{ type: "text", token, last: false/true }` for low-latency spoken replies.
  - Clean barge-in cancellation via `AbortController` when Twilio emits an `interrupt` event.
  - Keypad (`dtmf`) shortcuts: `1` for English, `2` for Hindi/Hinglish, `0` for an urgent owner callback request via WhatsApp.
  - Secondary `/twiml/media-stream` + `/ws/media-stream` fallback route included.
- **Real LLM Tool Calling (`server/src/tools.ts`)**:
  - `check_availability` — enforces business hours, closed days, and already-booked slots in IST.
  - `book_appointment` — confirms slots, prevents double-booking, generates `RB-XXXX` IDs, and triggers owner summary.
  - `lookup_booking` & `cancel_booking` — lets callers verify or cancel existing bookings by ID, phone, or name.
  - `send_owner_summary` — sends structured call/booking summaries to the business owner over Twilio WhatsApp (with SMS fallback).
- **Hindi, Hinglish, and Indian English Support**:
  - Automatic language detection (`hi-IN`, `hinglish`, `en-IN`) with voice-optimized short replies (no markdown or robotic lists).
- **Live Next.js Dashboard (`/web`)**:
  - Switch between 3 Mumbai SMB presets (**Bandra Glow Salon & Studio**, **SmileCraft Dental Clinic**, **Bombay Crust Artisan Bakery**).
  - Interactive **Live Call Simulator** with browser voice input/output (Web Speech API) and 1-click Hindi/Hinglish/English caller prompts, plus a live Tool Call Inspector.
  - Live-updating Appointments table, WhatsApp Owner Summary feed, and **"Call My Phone"** outbound test trigger for judges.

---

## Quick Start (Local Development)

### 1. Clone & install

```bash
git clone https://github.com/abdulahaddayater/ringbook-voice-ai.git
cd ringbook-voice-ai
cp .env.example .env
# Add OPENAI_API_KEY (and Twilio credentials when ready for live PSTN calls)
npm --prefix server install
npm --prefix web install
```

### 2. Run the Voice Server & Dashboard

```bash
# Terminal 1 — Twilio ConversationRelay + API Server (port 8080)
npm run dev:server

# Terminal 2 — Next.js Live Dashboard (port 3000)
npm run dev:web
```

### 3. Run Automated Tests

```bash
npm test
npm run typecheck
npm run build
```

Tests cover TwiML XML generation, XML escaping, Hindi/Hinglish/English language detection, availability & double-booking guards, appointment booking/cancellation, WhatsApp summary formatting, and a live WebSocket test of Twilio ConversationRelay `setup` -> `dtmf` -> `prompt` streaming -> `interrupt` barge-in cancellation.

---

## Wiring a Live Twilio Phone Number

1. Expose the voice server over HTTPS/WSS (e.g., deploy `/server` to Railway, Render, or Fly.io, or run `ngrok http 8080` locally).
2. Set `PUBLIC_BASE_URL=https://<your-host>` and `PUBLIC_WS_URL=wss://<your-host>/ws/conversation-relay` in your environment, along with `OPENAI_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `TWILIO_WHATSAPP_FROM`, and `OWNER_WHATSAPP_TO`.
3. In the **Twilio Console -> Phone Numbers -> Active Numbers**, set **A Call Comes In (Webhook)** to:
   - `POST https://<your-host>/twiml/incoming`
4. Call your Twilio number (or use the **"Call My Phone"** button on the dashboard) and speak in Hindi, Hinglish, or English!

---

## License

MIT License — see [LICENSE](./LICENSE).
