"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PhoneCall,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  CalendarCheck,
  MessageSquare,
  Wrench,
  RefreshCw,
  Building2,
  Clock,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Sparkles,
  PhoneIncoming
} from "lucide-react";
import type {
  Booking,
  BusinessConfig,
  CallLog,
  LanguageCode,
  ToolCallRecord,
  WhatsAppSummary
} from "@/lib/types";

interface DashboardResponse {
  activeBusiness: BusinessConfig;
  presets: BusinessConfig[];
  bookings: Booking[];
  allBookingsCount: number;
  calls: CallLog[];
  summaries: WhatsAppSummary[];
  twilioConfigured: boolean;
  openaiConfigured: boolean;
}

interface SimMessage {
  role: "caller" | "assistant";
  text: string;
  language?: LanguageCode;
  toolCalls?: ToolCallRecord[];
}

const SAMPLE_PROMPTS: Record<string, Array<{ label: string; text: string }>> = {
  "bandra-glow-salon": [
    { label: "Hinglish: Check slots", text: "Hello, aaj shaam ko haircut ka slot mil jayega kya?" },
    { label: "Hinglish: Book 5 PM", text: "5 baje book kar dijiye, mera naam Kabir Mehta hai." },
    { label: "English: Keratin price", text: "Hi, how much is the keratin treatment and do you have slots tomorrow?" },
    { label: "Hindi: Ask slots", text: "नमस्ते, कल सुबह का स्लॉट मिलेगा क्या?" }
  ],
  "smilecraft-dental": [
    { label: "English: Checkup", text: "Hi, I need a dental checkup tomorrow afternoon. What slots are open?" },
    { label: "Hinglish: Scaling", text: "Bhaiya ultrasonic scaling ka kitna charge hai aur kal 4 baje mil jayega?" },
    { label: "English: Book 4 PM", text: "Please book 4 PM tomorrow for Ananya Rao." },
    { label: "Hindi: Tooth pain", text: "नमस्ते, दांत में दर्द है, क्या कल डॉक्टर से अपॉइंटमेंट मिल सकता है?" }
  ],
  "bombay-crust-bakery": [
    { label: "Hinglish: Custom cake", text: "Hello, kal shaam 6 baje 1 kg celebration cake pickup book karna hai." },
    { label: "English: Confirm", text: "Yes, please book 6 PM tomorrow for Siddharth Kapoor." },
    { label: "English: Sourdough", text: "What is in the sourdough box and what are your Juhu bakery hours?" },
    { label: "Hindi: Wedding tasting", text: "नमस्ते, वेडिंग केक टेस्टिंग के लिए कल का स्लॉट मिलेगा?" }
  ]
};

function langBadge(lang?: LanguageCode) {
  if (lang === "hi-IN") return { label: "Hindi", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" };
  if (lang === "hinglish") return { label: "Hinglish", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };
  return { label: "en-IN", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" };
}

export default function RingBookDashboard() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingBiz, setSwitchingBiz] = useState(false);

  // Simulator state
  const [simCallSid, setSimCallSid] = useState<string>(() => `SIM_${Date.now()}`);
  const [messages, setMessages] = useState<SimMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [listening, setListening] = useState(false);

  // Outbound call state
  const [judgePhone, setJudgePhone] = useState("");
  const [callingOutbound, setCallingOutbound] = useState(false);
  const [outboundStatus, setOutboundStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const json = (await res.json()) as DashboardResponse;
      setData(json);
      setMessages((prev) =>
        prev.length === 0
          ? [{ role: "assistant", text: json.activeBusiness.greeting, language: "en-IN" }]
          : prev
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const speakText = (text: string, lang?: LanguageCode) => {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === "hi-IN" ? "hi-IN" : "en-IN";
      utter.rate = 1.04;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis errors
    }
  };

  const handleSwitchBusiness = async (businessId: string) => {
    setSwitchingBiz(true);
    try {
      const res = await fetch("/api/business-config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ businessId })
      });
      const json = await res.json();
      if (json.ok && json.dashboard) {
        setData((prev) =>
          prev
            ? { ...prev, ...json.dashboard }
            : null
        );
        setSimCallSid(`SIM_${Date.now()}`);
        setMessages([
          { role: "assistant", text: json.activeBusiness.greeting, language: "en-IN" }
        ]);
      }
    } finally {
      setSwitchingBiz(false);
    }
  };

  const sendSimTurn = async (textOverride?: string) => {
    const text = (textOverride ?? inputText).trim();
    if (!text || sending || !data) return;
    setInputText("");
    setSending(true);

    const history = messages.map((m) => ({
      role: m.role === "caller" ? ("user" as const) : ("assistant" as const),
      content: m.text
    }));

    setMessages((prev) => [...prev, { role: "caller", text }]);

    try {
      const res = await fetch("/api/simulate-turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          callSid: simCallSid,
          businessId: data.activeBusiness.id,
          callerPhone: "+919820001234",
          userText: text,
          history
        })
      });
      const json = await res.json();
      if (json.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: json.replyText,
            language: json.detectedLanguage,
            toolCalls: json.toolCalls
          }
        ]);
        speakText(json.replyText, json.detectedLanguage);
        if (json.dashboard) {
          setData((prev) => (prev ? { ...prev, ...json.dashboard } : prev));
        }
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: `Error: ${json.error || "Could not process turn"}` }
        ]);
      }
    } finally {
      setSending(false);
    }
  };

  const startVoiceInput = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Browser speech recognition is not supported in this browser. Try Chrome or type a message below.");
      return;
    }
    const recognition = new (SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onstart: () => void;
      onend: () => void;
      onerror: () => void;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    })();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        void sendSimTurn(transcript);
      }
    };
    recognition.start();
  };

  const handleOutboundCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setCallingOutbound(true);
    setOutboundStatus(null);
    try {
      const res = await fetch("/api/outbound-call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: judgePhone, businessId: data.activeBusiness.id })
      });
      const json = await res.json();
      if (json.ok) {
        setOutboundStatus({ ok: true, msg: `Calling ${json.to} (SID: ${json.callSid})` });
      } else {
        setOutboundStatus({ ok: false, msg: json.error || "Unable to place outbound call." });
      }
    } finally {
      setCallingOutbound(false);
    }
  };

  const copyWebhook = () => {
    if (typeof window === "undefined") return;
    navigator.clipboard.writeText(`${window.location.origin}/api/twiml/incoming`);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  if (loading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-3 text-sm">
          <RefreshCw className="h-4 w-4 animate-spin text-emerald-400" />
          Loading RingBook Voice AI Dashboard...
        </div>
      </div>
    );
  }

  const biz = data.activeBusiness;
  const quickPrompts = SAMPLE_PROMPTS[biz.id] ?? SAMPLE_PROMPTS["bandra-glow-salon"];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/40">
              <PhoneIncoming className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">RingBook</h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Twilio ConversationRelay
                </span>
              </div>
              <p className="text-xs text-slate-400">
                AI Missed-Call Receptionist for Indian SMBs · Hindi · Hinglish · English
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                data.openaiConfigured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {data.openaiConfigured ? "OpenAI Tool Calling Live" : "Local Fallback Engine"}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                data.twilioConfigured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              <PhoneCall className="h-3.5 w-3.5" />
              {data.twilioConfigured ? "Twilio Voice Live" : "Twilio Ready (Configure Env)"}
            </span>
            <a
              href="https://github.com/abdulahaddayater/ringbook-voice-ai"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
            >
              GitHub <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Business Preset Switcher */}
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Building2 className="h-4 w-4 text-emerald-400" />
              Active Business Profile (Switch Preset)
            </h2>
            <span className="text-xs text-slate-400">
              <Clock className="mr-1 inline h-3.5 w-3.5" />
              {biz.hoursLabel}
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {data.presets.map((preset) => {
              const active = preset.id === biz.id;
              return (
                <button
                  key={preset.id}
                  disabled={switchingBiz}
                  onClick={() => handleSwitchBusiness(preset.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-emerald-500/60 bg-emerald-500/10 shadow-lg shadow-emerald-950/30"
                      : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white">{preset.name}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{preset.address}</p>
                    </div>
                    {active && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {preset.services.slice(0, 3).map((s) => (
                      <span
                        key={s.id}
                        className="rounded-md bg-slate-950/70 px-2 py-0.5 text-[11px] text-slate-300 ring-1 ring-slate-800"
                      >
                        {s.name.split(" ")[0]} · ₹{s.priceInr}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Main 2-column Workspace */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Interactive Call Simulator */}
          <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <PhoneCall className="h-4 w-4 text-emerald-400" />
                  Live AI Receptionist Simulator
                </h2>
                <p className="text-xs text-slate-400">
                  Runs the exact same OpenAI tool-calling engine used by Twilio ConversationRelay
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setTtsEnabled((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500"
                  title="Toggle spoken voice reply"
                >
                  {ttsEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> : <VolumeX className="h-3.5 w-3.5" />}
                  {ttsEnabled ? "Voice On" : "Muted"}
                </button>
                <button
                  onClick={() => {
                    setSimCallSid(`SIM_${Date.now()}`);
                    setMessages([{ role: "assistant", text: biz.greeting, language: "en-IN" }]);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> New Call
                </button>
              </div>
            </div>

            {/* Transcript Feed */}
            <div className="h-[370px] space-y-3 overflow-y-auto px-5 py-4">
              {messages.map((m, idx) => {
                const isCaller = m.role === "caller";
                const badge = langBadge(m.language);
                return (
                  <div key={idx} className={`flex flex-col ${isCaller ? "items-end" : "items-start"}`}>
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        isCaller
                          ? "bg-emerald-600 text-white"
                          : "border border-slate-800 bg-slate-950 text-slate-100"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-wider opacity-75">
                        <span>{isCaller ? "Caller (+919820001234)" : `RingBook · ${biz.name}`}</span>
                        {!isCaller && m.language && (
                          <span className={`rounded border px-1.5 py-0.2 text-[10px] normal-case ${badge.cls}`}>
                            {badge.label}
                          </span>
                        )}
                      </div>
                      <p>{m.text}</p>
                    </div>

                    {m.toolCalls && m.toolCalls.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {m.toolCalls.map((tc, i) => (
                          <details
                            key={i}
                            className="rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1 text-[11px] text-slate-300"
                          >
                            <summary className="flex cursor-pointer items-center gap-1.5 font-mono text-emerald-300">
                              <Wrench className="h-3 w-3" /> {tc.name}()
                            </summary>
                            <pre className="mt-1.5 max-w-md overflow-x-auto text-[10px] text-slate-400">
                              {JSON.stringify({ args: tc.args, result: tc.result }, null, 2)}
                            </pre>
                          </details>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {sending && (
                <div className="text-xs text-slate-400 animate-pulse">RingBook is checking availability & responding...</div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Sample Prompts */}
            <div className="border-t border-slate-800/80 px-5 pt-3">
              <p className="mb-2 text-[11px] font-medium text-slate-400">Try a caller phrase (1-click):</p>
              <div className="flex flex-wrap gap-1.5">
                {quickPrompts.map((p) => (
                  <button
                    key={p.label}
                    disabled={sending}
                    onClick={() => sendSimTurn(p.text)}
                    className="rounded-full border border-slate-700/80 bg-slate-950 px-3 py-1 text-xs text-slate-200 transition hover:border-emerald-500/60 hover:text-emerald-200 disabled:opacity-50"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendSimTurn();
              }}
              className="flex items-center gap-2 p-4"
            >
              <button
                type="button"
                onClick={startVoiceInput}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                  listening
                    ? "border-rose-500 bg-rose-500/20 text-rose-300 animate-pulse"
                    : "border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-500/60 hover:text-emerald-300"
                }`}
                title="Speak using microphone (Web Speech API)"
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Type or speak in English, Hinglish, or Hindi..."
                className="h-10 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="h-4 w-4" /> Send
              </button>
            </form>
          </section>

          {/* Right Column: Outbound Call + WhatsApp Summaries */}
          <div className="space-y-6 lg:col-span-5">
            {/* Call My Phone (Judges Panel) */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <PhoneCall className="h-4 w-4 text-emerald-400" />
                Call My Phone (Twilio Test)
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Trigger an outbound Twilio ConversationRelay call to your phone, or wire your Twilio number&apos;s Voice webhook to the TwiML endpoint below.
              </p>

              <form onSubmit={handleOutboundCall} className="mt-3.5 flex gap-2">
                <input
                  type="tel"
                  value={judgePhone}
                  onChange={(e) => setJudgePhone(e.target.value)}
                  placeholder="+919820123456 or +14155551234"
                  className="h-10 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={callingOutbound || !judgePhone.trim()}
                  className="rounded-xl bg-slate-100 px-4 text-xs font-semibold text-slate-950 transition hover:bg-white disabled:opacity-50"
                >
                  {callingOutbound ? "Dialing..." : "Call Me"}
                </button>
              </form>

              {outboundStatus && (
                <p
                  className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
                    outboundStatus.ok
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {outboundStatus.msg}
                </p>
              )}

              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Twilio TwiML Webhook Endpoint</span>
                  <button
                    onClick={copyWebhook}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                  >
                    {copiedWebhook ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedWebhook ? "Copied" : "Copy URL"}
                  </button>
                </div>
                <code className="mt-1 block truncate font-mono text-xs text-slate-200">
                  POST /api/twiml/incoming
                </code>
              </div>
            </section>

            {/* WhatsApp Owner Summary Feed */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  WhatsApp Owner Summaries
                </h2>
                <span className="text-xs text-slate-400">Owner: {biz.ownerName}</span>
              </div>

              <div className="max-h-[290px] space-y-3 overflow-y-auto pr-1">
                {data.summaries.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Book an appointment in the simulator to watch an instant WhatsApp owner summary appear here.
                  </p>
                ) : (
                  data.summaries.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-emerald-500/25 bg-emerald-950/25 p-3.5 text-xs"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-[11px] text-emerald-300/90">
                        <span className="font-mono">{s.to}</span>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 uppercase">
                          {s.deliveryStatus}
                        </span>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans leading-relaxed text-slate-200">
                        {s.body}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Booked Appointments Table */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <CalendarCheck className="h-4 w-4 text-emerald-400" />
              Live Appointments — {biz.name}
            </h2>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
              {data.bookings.length} bookings
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2.5 font-medium">Booking ID</th>
                  <th className="pb-2.5 font-medium">Customer</th>
                  <th className="pb-2.5 font-medium">Service</th>
                  <th className="pb-2.5 font-medium">Price</th>
                  <th className="pb-2.5 font-medium">Date &amp; Time (IST)</th>
                  <th className="pb-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.bookings.map((b) => (
                  <tr key={b.id} className="text-slate-200">
                    <td className="py-3 font-mono text-emerald-300">{b.id}</td>
                    <td className="py-3">
                      <div className="font-medium text-white">{b.customerName}</div>
                      <div className="text-[11px] text-slate-400">{b.customerPhone}</div>
                    </td>
                    <td className="py-3">{b.serviceName}</td>
                    <td className="py-3 font-medium">₹{b.priceInr}</td>
                    <td className="py-3 font-mono">
                      {b.date} · {b.time}
                    </td>
                    <td className="py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          b.status === "confirmed"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
