// GRAPHIC and DIAGRAM building blocks. All values arrive as props read from results.json / facts.json.
import React from "react";
import { C, Count, fmt, fontFamily, prog } from "./kit";

export type Results = {
  limitUs: number; tankL: number; nTrain: number; nHeldout: number;
  heldout: {
    saltyL: { saltlock: number; floatSwitch: number };
    usableH: { saltlock: number; floatSwitch: number };
    emptyH: { saltlock: number; floatSwitch: number };
    faults: Record<"open" | "air" | "bucket" | "stuck" | "drift", { n: number; detected: number }>;
    ration: { emptyOnsets: number; warnedOnsets: number };
  };
};
export type Facts = { tests: number; ramBytes: number };
export type Data = { results: Results; facts: Facts };

// One horizontal bar: label and empty track are visible from the first frame; the fill and the value arrive at t0 and finish within 0.6 s.
export const Bar: React.FC<{ label: string; value: number; max: number; color: string; t: number; t0: number; dur?: number; unit?: string; y: number; x?: number; width?: number; format?: (v: number) => string }> = ({
  label, value, max, color, t, t0, dur = 0.6, unit = "", y, x = 150, width = 1000, format,
}) => {
  const p = t < t0 ? 0 : prog(t, t0, dur);
  const w = Math.max(6, (value / max) * width * p);
  const txt = format ? format(value) : fmt(value); // final value from the first frame; only the bar grows
  const vo = t < t0 ? 0 : prog(t, t0, 0.2);
  return (
    <div style={{ position: "absolute", left: x, top: y }}>
      <div style={{ fontSize: 38, fontWeight: 600, color: C.muted, marginBottom: 8 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center" }}>
        <div style={{ position: "relative", width, height: 84, background: "#ebe5d8", borderRadius: 10, flex: "none" }}>
          {p > 0 && <div style={{ width: w, height: 84, background: color, borderRadius: 10 }} />}
        </div>
        <div style={{ marginLeft: 24, fontSize: 76, fontWeight: 800, color, lineHeight: 1, whiteSpace: "nowrap", opacity: vo, transform: `scale(${0.94 + 0.06 * vo})`, transformOrigin: "0 50%" }}>
          {txt}<span style={{ fontSize: 40, fontWeight: 600, marginLeft: 10 }}>{unit}</span>
        </div>
      </div>
    </div>
  );
};

export const Title: React.FC<{ children: React.ReactNode; t: number; t0: number; sub?: string }> = ({ children, t, t0, sub }) => (
  <div style={{ position: "absolute", left: 150, top: 90, opacity: prog(t, t0, 0.3) }}>
    <div style={{ fontSize: 64, fontWeight: 800 }}>{children}</div>
    {sub && <div style={{ fontSize: 36, fontWeight: 500, color: C.muted, marginTop: 8 }}>{sub}</div>}
  </div>
);

export const Big: React.FC<{ children: React.ReactNode; color: string; t: number; t0: number; x: number; y: number; size?: number; label?: string }> = ({ children, color, t, t0, x, y, size = 150, label }) => {
  if (t < t0) return null;
  const p = prog(t, t0, 0.2);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: p, transform: `scale(${0.92 + 0.08 * p})`, transformOrigin: "0 50%" }}>
      <div style={{ fontSize: size, fontWeight: 800, color, lineHeight: 1 }}>{children}</div>
      {label && <div style={{ fontSize: 40, fontWeight: 600, color: C.muted, marginTop: 10 }}>{label}</div>}
    </div>
  );
};

// ---- diagram ----
export const Node: React.FC<{ x: number; y: number; w: number; h: number; title: string; sub?: string; t: number; t0: number; fill?: string; ink?: string; border?: string; titleSize?: number }> = ({
  x, y, w, h, title, sub, t, t0, fill = C.card, ink = C.ink, border = C.line, titleSize = 46,
}) => {
  if (t < t0) return null;
  const p = prog(t, t0, 0.3);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, background: fill, border: `3px solid ${border}`, borderRadius: 18, boxSizing: "border-box",
      opacity: p, transform: `scale(${0.94 + 0.06 * p})`, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 30px", fontFamily }}>
      <div style={{ fontSize: titleSize, fontWeight: 800, color: ink, lineHeight: 1.15 }}>{title}</div>
      {sub && <div style={{ fontSize: 34, fontWeight: 500, color: ink === "#fff" ? "#e6f1fa" : C.muted, marginTop: 8, lineHeight: 1.2 }}>{sub}</div>}
    </div>
  );
};

// Straight arrow that draws itself from (x1,y1) to (x2,y2).
export const Arrow: React.FC<{ x1: number; y1: number; x2: number; y2: number; t: number; t0: number; color?: string }> = ({ x1, y1, x2, y2, t, t0, color = C.ink }) => {
  if (t < t0) return null;
  const p = prog(t, t0, 0.45);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const ex = x1 + dx * p, ey = y1 + dy * p;
  const ux = dx / len, uy = dy / len;
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 1080, overflow: "visible" }}>
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={color} strokeWidth={6} strokeLinecap="round" />
      {p > 0.95 && <path d={`M ${x2} ${y2} l ${-24 * ux + 12 * uy} ${-24 * uy - 12 * ux} M ${x2} ${y2} l ${-24 * ux - 12 * uy} ${-24 * uy + 12 * ux}`} stroke={color} strokeWidth={6} strokeLinecap="round" fill="none" />}
    </svg>
  );
};

export const Tag: React.FC<{ x: number; y: number; text: string; t: number; t0: number; color?: string }> = ({ x, y, text, t, t0, color = C.accent }) => {
  if (t < t0) return null;
  const p = prog(t, t0, 0.3);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: p, background: color, color: "#fff", fontFamily, fontWeight: 800, fontSize: 36, padding: "6px 22px", borderRadius: 10, whiteSpace: "nowrap" }}>{text}</div>
  );
};
export { Count };
