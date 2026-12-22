import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RingBook — AI Missed-Call Receptionist for Indian SMBs",
  description:
    "Twilio ConversationRelay voice AI receptionist answering missed calls in Hindi, Hinglish, and English with real-time appointment booking and WhatsApp owner summaries."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
