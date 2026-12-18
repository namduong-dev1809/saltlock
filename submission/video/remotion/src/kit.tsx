// Shared bits: palette, timing helpers from edge-tts word timestamps, caption, chapter pill, animated numbers.
import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { loadFont } from "@remotion/google-fonts/Inter";

export const { fontFamily } = loadFont("normal", { weights: ["500", "600", "800"], subsets: ["latin"] });
export const FPS = 30;
export const C = {
  bg: "#f7f4ee", ink: "#1c2733", muted: "#5a6672", accent: "#2e86c1", card: "#ffffff", line: "#ddd5c6",
  bad: "#c0392b", good: "#2e8b57", amber: "#e08e0b",
};
export const W = 1920, H = 1080;
export const BAND = 940; // LIVE / graphic area height; captions live in the strip below

export type Word = { t: number; d: number; w: string };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Start time (s) of the k-th occurrence of a narration word. Throws so a changed narration fails the render, not the video.
export const wt = (words: Word[], w: string, k = 0): number => {
  const hits = words.filter((x) => norm(x.w) === norm(w));
  if (!hits[k]) throw new Error(`word "${w}" #${k} not in narration`);
  return hits[k].t;
};
export const wend = (words: Word[]) => words[words.length - 1].t + words[words.length - 1].d;

export const useT = () => useCurrentFrame() / FPS;
export const ease = Easing.bezier(0.33, 1, 0.68, 1);
// 0 -> 1 between t0 and t0 + dur
export const prog = (t: number, t0: number, dur = 0.5) => ease(Math.max(0, Math.min(1, (t - t0) / dur)));
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export const Count: React.FC<{ to: number; t: number; t0: number; dur?: number; suffix?: string; prefix?: string }> = ({ to, t, t0, dur = 1.2, suffix = "", prefix = "" }) => (
  <>{prefix}{fmt(to * prog(t, t0, dur))}{suffix}</>
);

// Chapter pill, top-left corner (fits in the margin beside the page column on LIVE frames).
export const Pill: React.FC<{ label: string }> = ({ label }) => (
  <div style={{ position: "absolute", left: 24, top: 22, fontFamily, fontWeight: 800, fontSize: 28, letterSpacing: 1, color: C.accent,
    background: "#fff", border: `2px solid ${C.accent}`, borderRadius: 999, padding: "4px 20px" }}>{label}</div>
);

// 2-4 word caption chunks. WordBoundary text has no punctuation, so a pause before the next word marks a clause end.
const chunks = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const pause = next ? next.t - (w.t + w.d) > 0.12 : true;
    if (cur.length >= 4 || pause) { out.push(cur); cur = []; }
  });
  if (cur.length) out.push(cur);
  return out;
};
export const Caption: React.FC<{ words: Word[]; t: number }> = ({ words, t }) => {
  const c = chunks(words).find((g) => t >= g[0].t && t < g[g.length - 1].t + g[g.length - 1].d + 0.25);
  if (!c) return null;
  return (
    <div style={{ position: "absolute", bottom: 80, left: 0, width: "100%", textAlign: "center" }}>
      <span style={{ fontFamily, fontWeight: 800, fontSize: 46, lineHeight: "58px", color: "#fff", background: "rgba(28,39,51,.92)", padding: "0 26px", borderRadius: 12, display: "inline-block" }}>
        {c.map((w) => w.w).join(" ")}
      </span>
    </div>
  );
};

// Scene frame: cream background, 200 ms fade in, chapter pill, caption strip.
export const Shell: React.FC<{ chapter: string; words: Word[]; children: React.ReactNode; fade?: boolean }> = ({ chapter, words, children, fade = true }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const o = fade ? interpolate(f, [0, 6], [0, 1], { extrapolateRight: "clamp" }) : 1;
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, fontFamily, color: C.ink }}>
      <div style={{ position: "absolute", inset: 0, opacity: o }}>{children}</div>
      <Pill label={chapter} />
      <Caption words={words} t={t} />
    </div>
  );
};

export const Fade: React.FC<{ t: number; from: number; to: number; children: React.ReactNode }> = ({ t, from, to, children }) => {
  if (t < from || t >= to) return null;
  const o = Math.min(1, (t - from) / 0.2, (to - t) / 0.2);
  return <div style={{ position: "absolute", inset: 0, opacity: o }}>{children}</div>;
};
