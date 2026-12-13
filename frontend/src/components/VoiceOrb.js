"use client";

import React, { useCallback, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Loader2, Mic, MicOff, Sparkles, Volume2, X } from "lucide-react";
import { useOS } from "@/context/OSContext";
import { enqueueOfflineCommand } from "@/lib/offlineQueue";

const SAMPLE_COMMANDS = [
  {
    id: "ar-add",
    badge: "AR • RTL",
    label: "أضف ٢ كيلو مانجو بـ ١٥ ريال",
    transcript: "أضف ٢ كيلو مانجو بـ ١٥ ريال",
    language: "ar",
    regionCode: "SA",
    shopId: 1,
  },
  {
    id: "hi-snooze",
    badge: "HI • Snooze",
    label: "Almarai milk khatam ho gaya",
    transcript: "Almarai milk khatam ho gaya",
    language: "hi",
    regionCode: "SA",
    shopId: 1,
  },
  {
    id: "en-batch",
    badge: "EN • Batch",
    label: "Add 5kg rice at 50, 2L milk at 12, and 1kg sugar at 8",
    transcript: "Add 5kg rice at 50, 2L milk at 12, and 1kg sugar at 8",
    language: "en",
    regionCode: "US",
    shopId: 6,
  },
  {
    id: "hi-khata",
    badge: "HI • Khata",
    label: "Ramesh ke khate me 250 likh do",
    transcript: "Ramesh ke khate me 250 likh do",
    language: "hi",
    regionCode: "IN",
    shopId: 3,
  },
];

function playSynthesizedChime(kind = "start") {
  if (typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = kind === "start" ? [523.25, 659.25] : [659.25, 880.0];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });
  } catch {
    // Ignore autoplay blocks
  }
}

function speakTTS(text, langCode = "en") {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const localeMap = { ar: "ar-SA", hi: "hi-IN", en: "en-US" };
    utter.lang = localeMap[langCode] || "en-US";
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore unsupported browser TTS voices
  }
}

export default function VoiceOrb() {
  const pathname = usePathname() || "/";
  const {
    apiBaseUrl,
    regionCode,
    activeRegion,
    activeShopId,
    themeMode,
    accessibilityMode,
    recordVoiceEvent,
    setOfflineQueueCount,
  } = useOS();

  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [responseCard, setResponseCard] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const recognitionRef = useRef(null);

  const isSunlight = themeMode === "sunlight";
  const isEasyMode = accessibilityMode === "easy_icon_mode";

  const dispatchVoiceCommand = useCallback(
    async ({ transcript, shopId, targetRegion, language }) => {
      if (!transcript?.trim()) return;
      setProcessing(true);
      setErrorMsg("");
      setLiveTranscript(transcript);

      try {
        const res = await fetch(`${apiBaseUrl}/api/voice/command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            transcript: transcript.trim(),
            shop_id: shopId ?? activeShopId,
            region_code: targetRegion || regionCode,
            language: language || activeRegion.default_language,
          }),
        });
        if (!res.ok) {
          throw new Error(`Backend responded with HTTP ${res.status}`);
        }
        const data = await res.json();
        playSynthesizedChime("success");
        speakTTS(data.tts_confirmation, data.language);
        const event = {
          ...data,
          transcript,
          timestamp: new Date().toISOString(),
        };
        setResponseCard(event);
        recordVoiceEvent(event);
      } catch (err) {
        const queued = enqueueOfflineCommand({
          transcript: transcript.trim(),
          shop_id: shopId ?? activeShopId,
          region_code: targetRegion || regionCode,
          language: language || activeRegion.default_language,
        });
        setOfflineQueueCount(queued.length);
        setResponseCard({
          intent: "offline_queued",
          language: language || activeRegion.default_language,
          direction: activeRegion.direction,
          parser_source: "pwa_offline_queue",
          tts_confirmation: `Saved offline (${queued.length} queued). Will auto-sync when connection returns.`,
          transcript,
        });
      } finally {
        setProcessing(false);
      }
    },
    [apiBaseUrl, activeShopId, regionCode, activeRegion, recordVoiceEvent, setOfflineQueueCount]
  );

  const handleMicToggle = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setErrorMsg(
        "Browser Web Speech API not supported here — use any 1-tap Sample Voice Command below!"
      );
      return;
    }

    playSynthesizedChime("start");
    setErrorMsg("");
    const recognition = new SpeechRecognition();
    const speechLangMap = { ar: "ar-SA", hi: "hi-IN", en: "en-US" };
    recognition.lang = speechLangMap[activeRegion.default_language] || "en-US";
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      const transcript = result[0].transcript;
      setLiveTranscript(transcript);
      if (result.isFinal) {
        setListening(false);
        dispatchVoiceCommand({ transcript });
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setErrorMsg(`Mic error: ${event.error}. Try the 1-tap simulator below.`);
    };
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  };

  if (pathname === "/admin" || pathname === "/demo" || pathname === "/merchant/register") {
    return null;
  }

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center px-3 pt-2"
      style={{ paddingBottom: "max(0.85rem, env(safe-area-inset-bottom))" }}
    >
      {/* Live Response / Error Toast */}
      {(responseCard || errorMsg) && (
        <div
          className={`pointer-events-auto mb-2.5 w-full max-w-xl rounded-2xl border p-3.5 shadow-2xl transition ${
            isSunlight
              ? "border-slate-900/25 bg-white text-slate-950"
              : "border-emerald-400/30 bg-slate-900/95 text-slate-100 backdrop-blur-xl"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              {errorMsg ? (
                <p className="text-xs font-semibold text-rose-400">{errorMsg}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-400">
                      {responseCard.intent}
                    </span>
                    <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-cyan-400">
                      {responseCard.language?.toUpperCase()} • {responseCard.direction?.toUpperCase()}
                    </span>
                    <span className="opacity-60">{responseCard.parser_source}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold">
                    {responseCard.tts_confirmation}
                  </p>
                  <p className="mt-0.5 truncate text-xs opacity-70">
                    Heard: &ldquo;{responseCard.transcript}&rdquo;
                  </p>
                </>
              )}
            </div>
            <div className="flex items-center gap-1">
              {responseCard && !errorMsg && (
                <button
                  type="button"
                  onClick={() =>
                    speakTTS(responseCard.tts_confirmation, responseCard.language)
                  }
                  title="Replay TTS confirmation"
                  className="rounded-lg p-1.5 text-emerald-400 hover:bg-emerald-500/15"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setResponseCard(null);
                  setErrorMsg("");
                }}
                aria-label="Close voice confirmation"
                className="rounded-lg p-1.5 opacity-70 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1-Tap Sample Voice Command Simulator Bar */}
      <div
        className={`pointer-events-auto mb-3 flex w-full max-w-3xl items-center gap-2 overflow-x-auto rounded-2xl border px-3 py-2 shadow-xl ${
          isSunlight
            ? "border-slate-900/20 bg-white/95 text-slate-900"
            : "border-white/10 bg-slate-950/85 text-slate-200 backdrop-blur-xl"
        }`}
      >
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
          <Sparkles className="h-3.5 w-3.5" />
          1-Tap Voice Sim
        </span>
        {SAMPLE_COMMANDS.map((cmd) => (
          <button
            key={cmd.id}
            type="button"
            disabled={processing}
            onClick={() => {
              playSynthesizedChime("start");
              dispatchVoiceCommand({
                transcript: cmd.transcript,
                shopId: cmd.shopId,
                targetRegion: cmd.regionCode,
                language: cmd.language,
              });
            }}
            className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
              isSunlight
                ? "border-slate-300 bg-slate-100 text-slate-900 hover:border-emerald-600 hover:bg-emerald-50"
                : "border-white/10 bg-white/5 text-slate-100 hover:border-emerald-400/50 hover:bg-emerald-500/15"
            }`}
          >
            <span className="me-1.5 font-bold text-emerald-400">{cmd.badge}</span>
            <span>{cmd.label}</span>
          </button>
        ))}
      </div>

      {/* Persistent Bottom-Center Glowing Animated Thumb-Zone Mic Orb */}
      <div className="pointer-events-auto relative flex flex-col items-center">
        {listening && (
          <span className="absolute -inset-2 animate-ping rounded-full bg-emerald-400/35" />
        )}
        <button
          type="button"
          onClick={handleMicToggle}
          disabled={processing}
          aria-label="Activate Voice AI Orb"
          className={`relative flex items-center justify-center rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-cyan-400 text-slate-950 shadow-orb transition active:scale-95 ${
            isEasyMode ? "h-20 w-20" : "h-16 w-16"
          } ${listening ? "ring-4 ring-emerald-300/80" : "hover:scale-105"}`}
        >
          {processing ? (
            <Loader2 className={isEasyMode ? "h-9 w-9 animate-spin" : "h-7 w-7 animate-spin"} />
          ) : listening ? (
            <MicOff className={isEasyMode ? "h-9 w-9" : "h-7 w-7"} />
          ) : (
            <Mic className={isEasyMode ? "h-9 w-9" : "h-7 w-7"} />
          )}
        </button>
        <span
          className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            isSunlight
              ? "bg-slate-900 text-white"
              : "bg-slate-950/90 text-emerald-300"
          }`}
        >
          {processing
            ? "Parsing Voice AI..."
            : listening
              ? liveTranscript || "Listening (EN / HI / AR)..."
              : "Tap Orb to Speak"}
        </span>
      </div>
    </div>
  );
}
