"use client";

/**
 * Reusable scroll-animation primitives for StudyOS.
 *
 *  <Reveal variant="up|down|left|right|scale|blur|pop|tilt" delay={0}>   – animate any element in on scroll
 *  <Stagger step={90} variant="up">…children…</Stagger>                  – Reveal each child with growing delay
 *  <Marker color="#ffe14d">text</Marker>                                 – highlighter swipe when visible
 *  <CountUp to={180} suffix="k+" />                                      – number counts up when visible
 *  <Typewriter text="…" />                                               – types text when visible
 *  <Float speed={0.12}>…</Float>                                         – scroll parallax
 *  <ScrollFill>…</ScrollFill>                                            – vertical line that fills with scroll
 *  <ScrollProgress />                                                    – page progress bar
 *
 * Any descendant can also react to a Reveal via CSS: `[data-in] .my-class { … }`.
 * All of it respects prefers-reduced-motion (see globals.css).
 */

import { createElement, Children, useEffect, useRef, useState } from "react";
import type { CSSProperties, ElementType, ReactNode } from "react";

const reduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useInView<T extends Element>(threshold = 0.2, once = true) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) setInView(false);
      },
      { threshold, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold, once]);
  return [ref, inView] as const;
}

type Variant = "up" | "down" | "left" | "right" | "scale" | "blur" | "pop" | "tilt";

export function Reveal({
  as = "div",
  variant = "up",
  delay = 0,
  once = true,
  className = "",
  style,
  children,
}: {
  as?: ElementType;
  variant?: Variant;
  delay?: number;
  once?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const [ref, inView] = useInView<HTMLElement>(0.15, once);
  return createElement(
    as,
    {
      ref,
      className: `rv ${className}`,
      "data-v": variant,
      "data-in": inView ? "" : undefined,
      style: { "--d": `${delay}ms`, ...style } as CSSProperties,
    },
    children,
  );
}

export function Stagger({
  step = 90,
  start = 0,
  variant = "up",
  className = "",
  itemClassName = "",
  children,
}: {
  step?: number;
  start?: number;
  variant?: Variant;
  className?: string;
  itemClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      {Children.toArray(children).map((c, i) => (
        <Reveal key={i} variant={variant} delay={start + i * step} className={itemClassName}>
          {c}
        </Reveal>
      ))}
    </div>
  );
}

export function Marker({ children, color = "#ffe14d", delay = 300 }: { children: ReactNode; color?: string; delay?: number }) {
  const [ref, inView] = useInView<HTMLSpanElement>(0.6);
  return (
    <span
      ref={ref}
      className="marker"
      data-in={inView ? "" : undefined}
      style={{ "--mk": color, "--d": `${delay}ms` } as CSSProperties}
    >
      {children}
    </span>
  );
}

export function CountUp({
  to,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 1600,
}: {
  to: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
}) {
  const [ref, inView] = useInView<HTMLSpanElement>(0.5);
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (reduced()) {
      setV(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min((t - t0) / duration, 1);
      setV(to * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, duration]);
  return (
    <span ref={ref} className="tabular-nums">
      {prefix}
      {v.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export function Typewriter({ text, speed = 22, delay = 400 }: { text: string; speed?: number; delay?: number }) {
  const [ref, inView] = useInView<HTMLSpanElement>(0.4);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (reduced()) {
      setN(text.length);
      return;
    }
    let iv: ReturnType<typeof setInterval>;
    const to = setTimeout(() => {
      iv = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(iv), x) : x + 1)), speed);
    }, delay);
    return () => {
      clearTimeout(to);
      clearInterval(iv);
    };
  }, [inView, text, speed, delay]);
  return (
    <span ref={ref}>
      {text.slice(0, n)}
      <span className="opacity-0">{text.slice(n)}</span>
    </span>
  );
}

export function Float({
  speed = 0.1,
  className = "",
  children,
}: {
  speed?: number;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const off = (r.top + r.height / 2 - window.innerHeight / 2) * -speed;
      el.style.transform = `translate3d(0,${off.toFixed(1)}px,0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [speed]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

export function ScrollFill({ className = "", children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      const p = Math.min(Math.max((window.innerHeight * 0.6 - r.top) / r.height, 0), 1);
      el.style.setProperty("--p", p.toFixed(3));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return (
    <div ref={ref} className={`relative ${className}`} style={{ "--p": 0 } as CSSProperties}>
      <div className="absolute bottom-0 left-4 top-0 w-0.5 bg-ink/10 md:left-1/2" aria-hidden>
        <div className="h-full w-full origin-top bg-indigo" style={{ transform: "scaleY(var(--p))" }} />
      </div>
      {children}
    </div>
  );
}

export function ScrollProgress() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => {
      const h = document.documentElement;
      const p = h.scrollTop / Math.max(h.scrollHeight - h.clientHeight, 1);
      if (ref.current) ref.current.style.transform = `scaleX(${p})`;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <div className="fixed inset-x-0 top-0 z-50 h-1">
      <div ref={ref} className="h-full origin-left bg-linear-to-r from-indigo via-coral to-lemon" style={{ transform: "scaleX(0)" }} />
    </div>
  );
}
