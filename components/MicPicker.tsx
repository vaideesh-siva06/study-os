"use client";

import { useEffect, useRef, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import type { Microphone } from "@/lib/useMicrophone";

/** Chooses the microphone for voice input. "popover" sits next to the mic button; "inline" is a plain select for the dark voice overlay. */
export default function MicPicker({ mic, variant = "popover", className = "" }: { mic: Microphone; variant?: "popover" | "inline"; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const options = [{ id: "", label: "System default" }, ...mic.devices];
  // A saved device that is currently unplugged still shows as selected instead of silently changing the choice.
  const known = options.some((o) => o.id === mic.deviceId);

  if (variant === "inline") {
    return (
      <label className={`flex items-center gap-2 text-xs text-white/70 ${className}`}>
        Microphone
        <select
          value={mic.deviceId}
          disabled={!mic.supported}
          onFocus={() => void mic.refresh()}
          onChange={(e) => mic.setDeviceId(e.target.value)}
          title={mic.supported ? "Choose which microphone to use" : "This browser always uses your system's default microphone"}
          className="max-w-56 cursor-pointer truncate rounded-lg border border-white/40 bg-ink px-2 py-1 text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {!known && <option value={mic.deviceId}>Selected microphone (not connected)</option>}
          {options.map((o) => <option key={o.id || "default"} value={o.id}>{o.label}</option>)}
        </select>
      </label>
    );
  }

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => { const next = !open; setOpen(next); if (next) void mic.refresh(); }}
        aria-label="Choose microphone"
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Choose microphone"
        className="grid size-6 cursor-pointer place-items-center rounded-full text-ink/60 transition hover:bg-ink/10 hover:text-ink"
      >
        <FiChevronDown aria-hidden className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <div role="listbox" aria-label="Microphone" className="absolute bottom-full right-0 z-20 mb-2 w-72 rounded-2xl border-2 border-ink bg-white p-2 text-sm shadow-[4px_4px_0_var(--color-ink)]">
          <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wide text-ink/60">Microphone</p>
          {!mic.supported ? (
            <p className="px-2 py-1.5 text-ink/70">Your browser always uses your system&apos;s default microphone. To use a different one, change it in your browser or operating system sound settings (Chrome and Edge can pick one here).</p>
          ) : (
            <>
              {mic.denied && <p className="px-2 py-1.5 text-coral">Allow microphone access to see your microphones&apos; names.</p>}
              {!known && <p className="px-2 py-1.5 text-ink/70">Your saved microphone isn&apos;t connected. The system default is used until it is.</p>}
              {options.map((o) => (
                <button
                  key={o.id || "default"}
                  type="button"
                  role="option"
                  aria-selected={mic.deviceId === o.id}
                  onClick={() => { mic.setDeviceId(o.id); setOpen(false); }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-mint/50 ${mic.deviceId === o.id ? "bg-mint font-bold" : ""}`}
                >
                  <span aria-hidden className="w-4 shrink-0">{mic.deviceId === o.id ? "✓" : ""}</span>
                  <span className="truncate">{o.label}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
