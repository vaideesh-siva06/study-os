import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, MONO } from "./theme";
import { compile } from "./math";
import type { Scene } from "./types";

const PALETTE = [C.blue, C.yellow, C.green, C.purple, C.red];

/** Fades/slides an element in starting at `at` frames. */
const Reveal: React.FC<{ at: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at, children, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - at, fps, config: { damping: 200 }, durationInFrames: 18 });
  return <div style={{ opacity: s, transform: `translateY(${(1 - s) * 24}px)`, ...style }}>{children}</div>;
};

const Heading: React.FC<{ text?: string }> = ({ text }) =>
  text ? (
    <Reveal at={0} style={{ fontSize: 52, fontWeight: 700, color: C.blue, marginBottom: 36, textAlign: "center" }}>{text}</Reveal>
  ) : null;

const Frame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: C.bg, color: C.text, fontFamily: FONT, padding: "70px 110px", justifyContent: "center", alignItems: "stretch" }}>
    {children}
  </AbsoluteFill>
);

/** Times at which `n` items appear, spread over the first ~80% of the scene. */
const stagger = (i: number, n: number, frames: number) => Math.round(8 + (i / Math.max(n, 1)) * Math.max(frames * 0.8 - 8, 1));

const Title: React.FC<{ s: Extract<Scene, { type: "title" }> }> = ({ s }) => (
  <Frame>
    <Reveal at={0} style={{ fontSize: 84, fontWeight: 800, textAlign: "center", lineHeight: 1.1 }}>{s.heading}</Reveal>
    {s.subtitle && <Reveal at={14} style={{ fontSize: 38, color: C.dim, textAlign: "center", marginTop: 32 }}>{s.subtitle}</Reveal>}
  </Frame>
);

const Steps: React.FC<{ s: Extract<Scene, { type: "steps" }> }> = ({ s }) => {
  const n = s.lines.length;
  return (
    <Frame>
      <Heading text={s.heading} />
      <div style={{ display: "flex", flexDirection: "column", gap: 26, alignItems: "center" }}>
        {s.lines.map((l, i) => {
          const last = i === n - 1;
          return (
            <Reveal key={i} at={stagger(i, n, s.frames)} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 56, fontWeight: 600, color: last ? C.yellow : C.text, fontFamily: MONO }}>{l.text}</div>
              {l.note && <div style={{ fontSize: 30, color: C.dim, marginTop: 6 }}>{l.note}</div>}
            </Reveal>
          );
        })}
      </div>
    </Frame>
  );
};

const Bullets: React.FC<{ s: Extract<Scene, { type: "bullets" }> }> = ({ s }) => (
  <Frame>
    <Heading text={s.heading} />
    <div style={{ display: "flex", flexDirection: "column", gap: 28, margin: "0 auto", maxWidth: 1500 }}>
      {s.items.map((it, i) => (
        <Reveal key={i} at={stagger(i, s.items.length, s.frames)} style={{ display: "flex", gap: 24, alignItems: "baseline", fontSize: 46 }}>
          <span style={{ color: PALETTE[i % PALETTE.length], fontSize: 36 }}>●</span>
          <span>{it}</span>
        </Reveal>
      ))}
    </div>
  </Frame>
);

const Flow: React.FC<{ s: Extract<Scene, { type: "flow" }> }> = ({ s }) => {
  const n = s.nodes.length;
  return (
    <Frame>
      <Heading text={s.heading} />
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 18, rowGap: 34 }}>
        {s.nodes.map((node, i) => (
          <React.Fragment key={i}>
            <Reveal at={stagger(i, n, s.frames)} style={{ background: C.panel, border: `3px solid ${PALETTE[i % PALETTE.length]}`, borderRadius: 20, padding: "22px 32px", fontSize: 36, maxWidth: 380, textAlign: "center" }}>
              {node}
            </Reveal>
            {i < n - 1 && <Reveal at={stagger(i, n, s.frames) + 6} style={{ fontSize: 48, color: C.dim }}>→</Reveal>}
          </React.Fragment>
        ))}
      </div>
    </Frame>
  );
};

const Answer: React.FC<{ s: Extract<Scene, { type: "answer" }> }> = ({ s }) => (
  <Frame>
    <Heading text={s.heading ?? "Answer"} />
    <Reveal at={10} style={{ alignSelf: "center", background: C.panel, border: `4px solid ${C.green}`, borderRadius: 28, padding: "44px 72px", fontSize: 70, fontWeight: 700, color: C.green, textAlign: "center", fontFamily: MONO }}>
      {s.text}
    </Reveal>
  </Frame>
);

const Code: React.FC<{ s: Extract<Scene, { type: "code" }> }> = ({ s }) => {
  const lines = s.code.split("\n").slice(0, 14);
  return (
    <Frame>
      <Heading text={s.heading} />
      <div style={{ background: C.panel, borderRadius: 20, padding: "36px 48px", fontFamily: MONO, fontSize: 34, lineHeight: 1.5, whiteSpace: "pre", alignSelf: "center", maxWidth: 1600, overflow: "hidden" }}>
        {lines.map((l, i) => (
          <Reveal key={i} at={stagger(i, lines.length, s.frames)}>{l || " "}</Reveal>
        ))}
      </div>
    </Frame>
  );
};

const Graph: React.FC<{ s: Extract<Scene, { type: "graph" }> }> = ({ s }) => {
  const frame = useCurrentFrame();
  const W = 1300, H = 560, PAD = 30;
  const geo = useMemo(() => {
    let f: (x: number) => number;
    try { f = compile(s.fn); } catch { f = () => NaN; }
    const N = 240;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= N; i++) {
      const x = s.xMin + ((s.xMax - s.xMin) * i) / N;
      pts.push({ x, y: f(x) });
    }
    const ys = pts.map((p) => p.y).filter((y) => Number.isFinite(y)).sort((a, b) => a - b);
    // Robust y range: ignore asymptote spikes by trimming the extremes.
    const lo = ys.length ? ys[Math.floor(ys.length * 0.02)] : -1;
    const hi = ys.length ? ys[Math.ceil(ys.length * 0.98) - 1] : 1;
    const pad = (hi - lo || 2) * 0.12;
    const yMin = Math.min(lo - pad, 0 - pad), yMax = Math.max(hi + pad, 0 + pad);
    const sx = (x: number) => PAD + ((x - s.xMin) / (s.xMax - s.xMin)) * (W - 2 * PAD);
    const sy = (y: number) => H - PAD - ((y - yMin) / (yMax - yMin)) * (H - 2 * PAD);
    let d = "";
    let pen = false;
    for (const p of pts) {
      if (!Number.isFinite(p.y) || p.y < yMin - (yMax - yMin) || p.y > yMax + (yMax - yMin)) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)} `;
      pen = true;
    }
    return { d, sx, sy, yMin, yMax };
  }, [s.fn, s.xMin, s.xMax]);

  const draw = interpolate(frame, [10, Math.max(s.frames * 0.7, 30)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const x0 = geo.sx(0), y0 = geo.sy(0);
  const axisX = s.xMin <= 0 && s.xMax >= 0 ? x0 : PAD;
  return (
    <Frame>
      <Heading text={s.heading} />
      <div style={{ alignSelf: "center", background: C.panel, borderRadius: 24, padding: 12 }}>
        <svg width={W} height={H}>
          <line x1={PAD} x2={W - PAD} y1={y0} y2={y0} stroke={C.dim} strokeWidth={2} />
          <line x1={axisX} x2={axisX} y1={PAD} y2={H - PAD} stroke={C.dim} strokeWidth={2} />
          <text x={W - PAD} y={y0 - 10} fill={C.dim} fontSize={26} textAnchor="end">x</text>
          <text x={axisX + 12} y={PAD + 8} fill={C.dim} fontSize={26}>y</text>
          <path d={geo.d} fill="none" stroke={C.yellow} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
        </svg>
      </div>
      <Reveal at={12} style={{ textAlign: "center", marginTop: 22, fontSize: 38, color: C.text, fontFamily: MONO }}>
        y = {s.fn}{s.caption ? <span style={{ color: C.dim, fontFamily: FONT }}>{"  ·  " + s.caption}</span> : null}
      </Reveal>
    </Frame>
  );
};

export const SceneView: React.FC<{ scene: Scene }> = ({ scene }) => {
  switch (scene.type) {
    case "title": return <Title s={scene} />;
    case "steps": return <Steps s={scene} />;
    case "bullets": return <Bullets s={scene} />;
    case "graph": return <Graph s={scene} />;
    case "flow": return <Flow s={scene} />;
    case "answer": return <Answer s={scene} />;
    case "code": return <Code s={scene} />;
  }
};
