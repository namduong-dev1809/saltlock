// LIVE scene: a real browser recording (record.mjs), cropped to the page, with annotation boxes placed from recorded element rects.
// No camera follows clicks. The only camera move is an optional zoom onto one whole card, chosen per scene.
import React from "react";
import { OffthreadVideo, staticFile } from "remotion";
import { BAND, C, FPS, H, W, fontFamily, prog, useT } from "./kit";

export type R = { x: number; y: number; w: number; h: number };
type Ev = { t: number; type: string; name?: string; text?: string; x?: number; y?: number; rects?: Record<string, number[]> };
export type Rec = { lag: number; length: number; width: number; height: number; events: Ev[] };
export type Zoom = { rect: string; from: number; dur?: number; max?: number };

const K = W / 2560; // clip px -> output px

export type Ctx = {
  t: number;
  view: "T" | "A" | "B";
  rect: (name: string) => R | null; // output px, camera applied
  part: (name: string, fx0: number, fy0: number, fx1: number, fy1: number) => R | null;
  markT: (name: string, after?: number) => number | undefined;
  say: string;
};

export const Box: React.FC<{ r: R | null; color?: string; label?: string; side?: "margin" | "above-right" | "above-left" | "below-left" | "below-right" | "left" | "right"; pad?: number; fs?: number; t: number; t0: number; t1: number }> = ({ r, color = C.accent, label, side = "below-left", pad = 10, fs = 36, t, t0, t1 }) => {
  if (!r || t < t0 || t >= t1) return null;
  const o = Math.min(1, (t - t0) / 0.2, (t1 - t) / 0.2);
  const b = { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad };
  const lh = fs + 20;
  const lw = label ? label.length * fs * 0.56 + 36 : 0; // estimate for clamping
  let lx = b.x, ly = b.y + b.h + 6;
  if (side.startsWith("above")) ly = b.y - lh - 6;
  if (side.endsWith("right")) lx = b.x + b.w - lw;
  if (side === "left") { lx = b.x - lw - 8; ly = b.y + b.h / 2 - lh / 2; }
  if (side === "right") { lx = b.x + b.w + 8; ly = b.y + b.h / 2 - lh / 2; }
  lx = Math.max(8, Math.min(W - lw - 8, lx));
  ly = Math.max(8, Math.min(BAND - lh - 8, ly));
  return (
    <div style={{ position: "absolute", inset: 0, opacity: o, pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, border: `6px solid ${color}`, borderRadius: 12, boxSizing: "border-box" }} />
      {label && side === "margin" && (
        <div style={{ position: "absolute", left: W - 312, top: Math.max(8, Math.min(BAND - 140, b.y)), width: 296, padding: "8px 14px", boxSizing: "border-box", background: color, color: "#fff",
          fontFamily, fontWeight: 800, fontSize: 34, lineHeight: 1.15, borderRadius: 10 }}>{label}</div>
      )}
      {label && side !== "margin" && (
        <div style={{ position: "absolute", left: lx, top: ly, height: lh, lineHeight: `${lh}px`, padding: "0 18px", background: color, color: "#fff",
          fontFamily, fontWeight: 800, fontSize: fs, borderRadius: 10, whiteSpace: "nowrap" }}>{label}</div>
      )}
    </div>
  );
};

export const Live: React.FC<{ n: number; rec: Rec; zoom?: Zoom; annotate: (c: Ctx) => React.ReactNode }> = ({ n, rec, zoom, annotate }) => {
  const t = useT();
  const evs = rec.events;
  const lastRects = (at: number) => [...evs].reverse().find((e) => e.type === "rects" && e.t <= at + 0.05) ?? evs.find((e) => e.type === "rects");
  const cur = lastRects(t);
  const raw = (name: string, at = t): R | null => {
    const q = lastRects(at)?.rects?.[name];
    return q ? { x: q[0] * K, y: q[1] * K, w: q[2] * K, h: q[3] * K } : null;
  };
  const view = ([...evs].reverse().find((e) => e.type === "mark" && e.name?.startsWith("view-") && e.t <= t)?.name?.slice(5) ?? "A") as "T" | "A" | "B";

  // camera
  let z = 1, x0 = 0, y0 = 0;
  if (zoom) {
    const target = raw(zoom.rect, zoom.from + 0.05);
    if (target) {
      const p = prog(t, zoom.from, zoom.dur ?? 0.6);
      const zt = Math.min(zoom.max ?? 1.8, 1.8, 0.9 * Math.min(W / target.w, BAND / target.h));
      z = 1 + (zt - 1) * p;
      const vw = W / z, vh = BAND / z;
      const cx = target.x + target.w / 2, cy = target.y + target.h / 2;
      x0 = Math.max(0, Math.min(W - vw, cx - vw / 2));
      y0 = Math.max(0, Math.min(BAND - vh, cy - vh / 2));
    }
  }
  const map = (r: R | null): R | null => (r ? { x: (r.x - x0) * z, y: (r.y - y0) * z, w: r.w * z, h: r.h * z } : null);
  const ctx: Ctx = {
    t, view,
    rect: (name) => map(raw(name)),
    part: (name, fx0, fy0, fx1, fy1) => {
      const r = raw(name);
      return r ? map({ x: r.x + r.w * fx0, y: r.y + r.h * fy0, w: r.w * (fx1 - fx0), h: r.h * (fy1 - fy0) }) : null;
    },
    markT: (name, after = 0) => evs.find((e) => e.type === "mark" && e.name === name && e.t >= after)?.t,
    say: [...evs].reverse().find((e) => e.type === "say" && e.t <= t)?.text ?? "",
  };

  // hide page content below the comparison / board (serial monitor, results text) with page-coloured fill
  const rr = cur?.rects ?? {};
  const bottom = view === "T"
    ? (rr.figure ? (rr.figure[1] + rr.figure[3]) * K + 14 : 0)
    : Math.max(...["board", "compare"].map((k) => (rr[k] ? rr[k][1] + rr[k][3] : 0))) * K + 36;

  // cursor: only right after the recorded pointer moved, and only on the vantage it was recorded on
  const ptr = [...evs].reverse().find((e) => (e.type === "move" || e.type === "click") && e.t <= t);
  const click = [...evs].reverse().find((e) => e.type === "click" && e.t <= t && t - e.t < 0.6);
  const showPtr = ptr && t - ptr.t < 1.0 && view === "B";
  const pm = ptr ? map({ x: ptr.x! * K, y: ptr.y! * K, w: 0, h: 0 }) : null;

  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: W, height: BAND, overflow: "hidden", background: C.bg }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: `scale(${z}) translate(${-x0}px, ${-y0}px)` }}>
        <OffthreadVideo src={staticFile(`scene-${n}.mp4`)} muted startFrom={Math.round(rec.lag * FPS)} style={{ width: W, height: H }} />
        {bottom > 36 && <div style={{ position: "absolute", left: 0, top: bottom, width: W, height: H, background: C.bg }} />}
      </div>
      {showPtr && pm && (
        <>
          {click && <div style={{ position: "absolute", left: pm.x - 44 * (t - click.t) / 0.6 - 8, top: pm.y - 44 * (t - click.t) / 0.6 - 8, width: 16 + 88 * (t - click.t) / 0.6, height: 16 + 88 * (t - click.t) / 0.6,
            borderRadius: "50%", border: `5px solid ${C.bad}`, opacity: 1 - (t - click.t) / 0.6 }} />}
          <svg width="40" height="40" viewBox="0 0 24 24" style={{ position: "absolute", left: pm.x - 4, top: pm.y - 2, filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))" }}>
            <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.5 L12 13.5 L19 13.5 Z" fill="#111" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </>
      )}
      {zoom && z > 1.02 && (() => {
        const tg = map(raw(zoom.rect, zoom.from + 0.05)); if (!tg) return null;
        const p = 12, a = Math.max(0, tg.x - p), b = Math.max(0, tg.y - p), c = Math.min(W, tg.x + tg.w + p), d = Math.min(BAND, tg.y + tg.h + p);
        const f = { position: "absolute" as const, background: C.bg };
        return <><div style={{ ...f, left: 0, top: 0, width: W, height: b }} /><div style={{ ...f, left: 0, top: d, width: W, height: BAND }} /><div style={{ ...f, left: 0, top: b, width: a, height: d - b }} /><div style={{ ...f, left: c, top: b, width: W, height: d - b }} /></>;
      })()}
      <div style={{ position: "absolute", inset: 0 }}>{annotate(ctx)}</div>
      <div style={{ position: "absolute", left: 0, bottom: 0, width: W, height: 3, background: C.line }} />
    </div>
  );
};
