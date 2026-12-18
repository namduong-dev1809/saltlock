// LIVE scene: a real browser recording (record.mjs). One panel is framed per beat (>= 1.4x from the 2560x1440 source) with a hard cut
// between framings. No camera follows clicks and nothing eases. Highlight boxes sit on real elements; their labels sit in the strip
// below the page (right side), away from the centred caption.
import React from "react";
import { OffthreadVideo, staticFile } from "remotion";
import { BAND, C, FPS, H, W, fontFamily, useT } from "./kit";

export type R = { x: number; y: number; w: number; h: number };
type Ev = { t: number; type: string; name?: string; text?: string; x?: number; y?: number; rects?: Record<string, number[]> };
export type Rec = { lag: number; length: number; width: number; height: number; events: Ev[] };
export type Zoom = { rect: string; from: number; max?: number }; // whole-card zoom for a small element, hard cut

const TOP = 60; // free band at the top for the chapter pill
const K = W / 2560; // clip px -> output px
const FRAME: Record<string, string[]> = { T: ["station", "say", "figure"], A: ["say", "figure"], B: ["board", "faults", "btnCal"] };

export type Ctx = {
  t: number;
  view: "T" | "A" | "B";
  rect: (name: string) => R | null; // output px, camera applied
  part: (name: string, fx0: number, fy0: number, fx1: number, fy1: number) => R | null;
  markT: (name: string, after?: number) => number | undefined;
};

export const Box: React.FC<{ r: R | null; color?: string; label?: string; pad?: number; t: number; t0: number; t1: number; side?: string }> = ({ r, color = C.accent, label, pad = 8, t, t0, t1 }) => {
  if (!r || t < t0 || t >= t1) return null;
  const o = Math.min(1, (t - t0) / 0.2, (t1 - t) / 0.2);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: o, pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: r.x - pad, top: r.y - pad, width: r.w + 2 * pad, height: r.h + 2 * pad, border: `6px solid ${color}`, borderRadius: 12, boxSizing: "border-box" }} />
      {label && (
        <div style={{ position: "absolute", right: 24, top: BAND + 2, height: 58, lineHeight: "58px", padding: "0 20px", background: color, color: "#fff", fontFamily, fontWeight: 800, fontSize: 36, borderRadius: 10, whiteSpace: "nowrap" }}>{label}</div>
      )}
    </div>
  );
};

export const Live: React.FC<{ n: number; rec: Rec; zoom?: Zoom; annotate: (c: Ctx) => React.ReactNode }> = ({ n, rec, zoom, annotate }) => {
  const t = useT();
  const evs = rec.events;
  const lastRects = (at: number) => [...evs].reverse().find((e) => e.type === "rects" && e.t <= at + 0.02) ?? evs.find((e) => e.type === "rects");
  const raw = (name: string, at = t): R | null => {
    const q = lastRects(at)?.rects?.[name];
    return q ? { x: q[0] * K, y: q[1] * K, w: q[2] * K, h: q[3] * K } : null;
  };
  const view = ([...evs].reverse().find((e) => e.type === "mark" && e.name?.startsWith("view-") && e.t <= t)?.name?.slice(5) ?? "A") as "T" | "A" | "B";

  // framing: one panel per beat
  const zoomed = !!zoom && t >= zoom.from;
  const names = zoomed ? [zoom!.rect] : FRAME[view];
  const rs = names.map((k) => raw(k)).filter(Boolean) as R[];
  let z = 1, x0 = 0, y0 = 0, tgt: R | null = null;
  if (rs.length) {
    const pad = zoomed ? 24 : 18;
    const ux0 = Math.min(...rs.map((r) => r.x)) - pad, uy0 = Math.min(...rs.map((r) => r.y)) - pad;
    const ux1 = Math.max(...rs.map((r) => r.x + r.w)) + pad, uy1 = Math.max(...rs.map((r) => r.y + r.h)) + pad;
    tgt = { x: ux0, y: uy0, w: ux1 - ux0, h: uy1 - uy0 };
    z = Math.min(W / tgt.w, (BAND - TOP) / tgt.h, zoomed ? Math.min(zoom!.max ?? 1.8, 1.8) : 2.2);
    const vw = W / z, vh = (BAND - TOP) / z;
    x0 = Math.max(0, Math.min(W - vw, tgt.x + tgt.w / 2 - vw / 2));
    y0 = Math.max(0, Math.min(H - vh, tgt.y + tgt.h / 2 - vh / 2));
  }
  const map = (r: R | null): R | null => (r ? { x: (r.x - x0) * z, y: (r.y - y0) * z + TOP, w: r.w * z, h: r.h * z } : null);
  const ctx: Ctx = {
    t, view,
    rect: (name) => map(raw(name)),
    part: (name, fx0, fy0, fx1, fy1) => {
      const r = raw(name);
      return r ? map({ x: r.x + r.w * fx0, y: r.y + r.h * fy0, w: r.w * (fx1 - fx0), h: r.h * (fy1 - fy0) }) : null;
    },
    markT: (name, after = 0) => evs.find((e) => e.type === "mark" && e.name === name && e.t >= after)?.t,
  };

  // hide page content below the board / comparison (serial monitor, results text) and, when zoomed, everything around the card
  const rr = lastRects(t)?.rects ?? {};
  const bottom = view === "T"
    ? (rr.figure ? (rr.figure[1] + rr.figure[3]) * K + 14 : 0)
    : Math.max(...["board", "compare"].map((k) => (rr[k] ? rr[k][1] + rr[k][3] : 0))) * K + 36;

  const ptr = [...evs].reverse().find((e) => (e.type === "move" || e.type === "click") && e.t <= t);
  const click = [...evs].reverse().find((e) => e.type === "click" && e.t <= t && t - e.t < 0.6);
  const showPtr = ptr && t - ptr.t < 1.0 && view === "B";
  const pm = ptr ? map({ x: ptr.x! * K, y: ptr.y! * K, w: 0, h: 0 }) : null;

  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: BAND, overflow: "hidden", background: C.bg }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: `translate(0px, ${TOP}px) scale(${z}) translate(${-x0}px, ${-y0}px)` }}>
          <OffthreadVideo src={staticFile(`scene-${n}.mp4`)} muted startFrom={Math.round(rec.lag * FPS)} style={{ width: W, height: H }} />
          {bottom > 36 && <div style={{ position: "absolute", left: 0, top: bottom, width: W, height: H, background: C.bg }} />}
        </div>
        {tgt && (() => {
          const g = map(tgt)!;
          const f = { position: "absolute" as const, background: C.bg };
          return <><div style={{ ...f, left: 0, top: 0, width: W, height: Math.max(0, g.y) }} /><div style={{ ...f, left: 0, top: g.y + g.h, width: W, height: BAND }} /><div style={{ ...f, left: 0, top: g.y, width: Math.max(0, g.x), height: g.h }} /><div style={{ ...f, left: g.x + g.w, top: g.y, width: W, height: g.h }} /></>;
        })()}
        {showPtr && pm && (
          <>
            {click && <div style={{ position: "absolute", left: pm.x - 44 * (t - click.t) / 0.6 - 8, top: pm.y - 44 * (t - click.t) / 0.6 - 8, width: 16 + 88 * (t - click.t) / 0.6, height: 16 + 88 * (t - click.t) / 0.6,
              borderRadius: "50%", border: `5px solid ${C.bad}`, opacity: 1 - (t - click.t) / 0.6 }} />}
            <svg width="44" height="44" viewBox="0 0 24 24" style={{ position: "absolute", left: pm.x - 4, top: pm.y - 2, filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))" }}>
              <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.5 L12 13.5 L19 13.5 Z" fill="#111" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </>
        )}
      </div>
      <div style={{ position: "absolute", left: 0, top: BAND - 3, width: W, height: 3, background: C.line }} />
      <div style={{ position: "absolute", inset: 0 }}>{annotate(ctx)}</div>
    </div>
  );
};
