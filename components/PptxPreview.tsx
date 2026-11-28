"use client";

import { useEffect, useRef, useState } from "react";

const SLIDE_W = 960;
const SLIDE_H = 540;

/**
 * Renders a .pptx in the browser with the open-source "pptx-preview" library (loaded only when needed). The file is fetched from our own API and
 * never leaves the page, unlike Office web viewers that upload it elsewhere. Slides are drawn at a fixed 960x540 and scaled to the available width.
 * It reproduces text, shapes, images, tables and charts reasonably, but not every animation, font or effect; Download opens the original.
 */
export default function PptxPreview({ src }: { src: string }) {
  const host = useRef<HTMLDivElement>(null); // the library draws into this
  const frame = useRef<HTMLDivElement>(null); // measured to scale the slides to fit
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(SLIDE_H);

  useEffect(() => {
    let cancelled = false;
    let previewer: { destroy: () => void } | null = null;
    (async () => {
      try {
        const [{ init }, res] = await Promise.all([import("pptx-preview"), fetch(src)]);
        if (!res.ok) throw new Error("Couldn't download the file.");
        const buffer = await res.arrayBuffer();
        if (cancelled || !host.current) return;
        host.current.innerHTML = "";
        const p = init(host.current, { width: SLIDE_W, height: SLIDE_H, mode: "list" });
        previewer = p;
        await p.preview(buffer);
        if (!p.slideCount) throw new Error("No slides could be read from this file.");
        // "list" mode draws a 960x540 scroll box; let it grow so every slide is shown one after another, with a light gap between them.
        const wrapper = host.current.querySelector<HTMLElement>(".pptx-preview-wrapper");
        if (wrapper) Object.assign(wrapper.style, { height: "auto", overflow: "visible", background: "transparent" });
        if (!cancelled) setState("ready");
      } catch (e) {
        if (cancelled) return;
        console.error("PPTX preview failed:", e);
        setError("This presentation couldn't be previewed (it may be damaged, password-protected or use unsupported features). Use Download to open it.");
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
      try { previewer?.destroy(); } catch { /* already gone */ }
    };
  }, [src]);

  // Scale the fixed-size slides to the available width, and keep the box exactly as tall as the scaled content.
  useEffect(() => {
    if (state !== "ready" || !frame.current || !host.current) return;
    const outer = frame.current;
    const inner = host.current;
    const fit = () => {
      const s = Math.min(1, (outer.clientWidth - 2) / SLIDE_W);
      setScale(s > 0 ? s : 1);
      setHeight(inner.scrollHeight * (s > 0 ? s : 1));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [state]);

  return (
    <div>
      {state === "loading" && <p role="status" className="rounded-2xl border-2 border-dashed border-ink/40 p-8 text-center font-mono text-xs text-ink/60">Rendering slides…</p>}
      {state === "error" && <p role="alert" className="rounded-2xl border-2 border-dashed border-ink/40 p-8 text-center text-ink/60">{error}</p>}
      <div
        ref={frame}
        className={`overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl border-2 border-ink bg-ink/5 p-0 shadow-[6px_6px_0_var(--color-ink)] ${state === "ready" ? "" : "hidden"}`}
        style={{ height: "min(75vh, 760px)" }}
        tabIndex={0}
        aria-label="Presentation slides (scrollable)"
      >
        {/* transform doesn't affect layout, so this sizer gives the scroll area the scaled content height */}
        <div style={{ height: state === "ready" ? height : undefined, overflow: "hidden" }}>
          <div ref={host} style={{ width: SLIDE_W, transform: `scale(${scale})`, transformOrigin: "top left" }} />
        </div>
      </div>
      {state === "ready" && <p className="mt-2 font-mono text-[11px] text-ink/55">Preview rendered in your browser; some fonts, animations and effects may differ from PowerPoint.</p>}
    </div>
  );
}
