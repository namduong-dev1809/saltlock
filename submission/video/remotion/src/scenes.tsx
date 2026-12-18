// The seven narration scenes. Every number comes from results.json / facts.json (props.data); every timing from the word timestamps.
import React from "react";
import { C, Count, Fade, Shell, W, Word, fmt, fontFamily, prog, useT, wt } from "./kit";
import { Box, Live, Rec } from "./live";
import { Arrow, Bar, Big, Data, Node, Tag, Title } from "./parts";

export type SceneProps = { words: Word[]; rec?: Rec; data: Data };
const pct = (x: number, d = 0) => `${(Math.round(x * 10 ** d) / 10 ** d).toString()}%`;

// ---------- 1 · Hook: LIVE (the pump refuses) then GRAPHIC (salty liters) ----------
export const Hook: React.FC<SceneProps> = ({ words, rec, data }) => {
  const t = useT();
  const sw = wt(words, "an") - 0.3; // switch to the graphic when the float switch is named
  const { saltlock, floatSwitch } = data.results.heldout.saltyL;
  const less = Math.round((1 - saltlock / floatSwitch) * 100);
  return (
    <Shell chapter="Problem" words={words} fade={false}>
      {t < sw ? (
        <Live n={1} rec={rec!} annotate={(c) => (
          <>
            <Box r={c.rect("say")} color={C.bad} label="Pump locked" side="margin" t={c.t} t0={0.3} t1={3.4} />
            <Box r={c.part("chart", 0.62, 0.04, 0.8, 0.96)} color={C.ink} label="Probe in tap water" side="margin" t={c.t} t0={3.4} t1={sw} />
          </>
        )} />
      ) : (
        <>
          <Title t={t} t0={sw} sub="same rivers, same tanks">Salty water pumped</Title>
          <Bar label="Float-switch pump" value={floatSwitch} max={floatSwitch} color={C.bad} t={t} t0={wt(words, "ordinary")} dur={3.2} unit="L" y={290} />
          <Bar label="SaltLock" value={saltlock} max={floatSwitch} color={C.good} t={t} t0={wt(words, "SaltLock")} dur={0.8} unit="L" y={500} />
          <Big color={C.good} t={t} t0={wt(words, "ninety")} x={150} y={700} size={160} label="less salty water pumped">{`−${less}%`}</Big>
        </>
      )}
    </Shell>
  );
};

// ---------- 2 · What it is: DIAGRAM ----------
export const What: React.FC<SceneProps> = ({ words }) => {
  const t = useT();
  const tp = wt(words, "pump"), tc = wt(words, "controller"), tr = wt(words, "river"), ts = wt(words, "salty");
  const salty = t >= ts;
  const gauge = t >= wt(words, "Geological");
  return (
    <Shell chapter="Problem" words={words}>
      <div style={{ position: "absolute", left: 150, top: 80, opacity: prog(t, 0.1, 0.3) }}>
        <div style={{ fontSize: 120, fontWeight: 800, lineHeight: 1 }}>Salt<span style={{ color: C.accent }}>Lock</span></div>
        <div style={{ fontSize: 46, fontWeight: 600, color: C.muted, marginTop: 14, opacity: prog(t, tp - 0.1, 0.3) }}>A pump controller for tidal-river families</div>
      </div>
      <Node x={110} y={420} w={500} h={250} t={t} t0={tr} title="Tidal river" sub={gauge ? "USGS gauge, real readings" : salty ? "salty with the tide" : "the water source"}
        fill={salty ? "#efe3cb" : C.card} border={gauge ? C.accent : C.line} />
      <Node x={710} y={420} w={500} h={250} t={t} t0={tc} title="Arduino Uno" sub="SaltLock firmware" fill={C.accent} ink="#fff" border={C.accent} />
      <Node x={1310} y={420} w={500} h={250} t={t} t0={tp} title="Pump" sub="to the family tank" />
      <Arrow x1={1220} y1={545} x2={1300} y2={545} t={t} t0={tc + 0.3} />
      <Arrow x1={620} y1={545} x2={700} y2={545} t={t} t0={tr + 0.3} />
      <Tag x={710} y={720} text="real firmware" t={t} t0={wt(words, "real")} />
      <Tag x={710} y={800} text="emulated chip, in your browser" t={t} t0={wt(words, "emulated")} color={C.ink} />
    </Shell>
  );
};

// ---------- 3 · Veto and forecast: LIVE ----------
export const Veto: React.FC<SceneProps> = ({ words, rec, data }) => {
  const tNext = wt(words, "Next");
  const lim = data.results.limitUs;
  return (
    <Shell chapter="Demo" words={words}>
      <Live n={3} rec={rec!} zoom={{ rect: "compare", from: tNext + 0.7, dur: 0.6, max: 1.8 }} annotate={(c) => (
        <>
          <Box r={c.rect("station")} color={C.accent} label="Cooper River, South Carolina" side="margin" t={c.t} t0={wt(words, "Cooper") - 0.2} t1={wt(words, "Twice") - 0.2} />
          <Box r={c.part("chart", 0.04, 0.06, 0.99, 0.94)} color={C.ink} label="What the probe told the Uno" side="margin" t={c.t} t0={wt(words, "dark") - 0.2} t1={wt(words, "Green") - 0.3} />
          <Box r={c.part("chart", 0.04, 0.06, 0.99, 0.94)} color={C.good} label="Green: pump running" side="margin" t={c.t} t0={wt(words, "Green") - 0.2} t1={wt(words, "seven") - 0.3} />
          <Box r={c.part("chart", 0.04, 0.46, 0.99, 0.58)} color={C.bad} label={`Limit ${fmt(lim)} µS/cm`} side="margin" t={c.t} t0={wt(words, "seven") - 0.2} t1={wt(words, "dashed") - 0.3} />
          <Box r={c.part("chart", 0.76, 0.06, 0.99, 0.94)} color={C.accent} label="Forecast: tomorrow from yesterday" side="margin" t={c.t} t0={wt(words, "dashed") - 0.2} t1={wt(words, "tells") - 0.3} />
          <Box r={c.rect("say")} color={C.amber} label="Says when fresh water returns" side="margin" t={c.t} t0={wt(words, "tells") - 0.2} t1={tNext - 0.2} />
          <Box r={c.rect("compare")} color={C.ink} label="Same river, same tank" side="above-left" t={c.t} t0={tNext + 1.3} t1={wt(words, "stays") - 0.2} />
          <Box r={c.rect("cSaltF")} color={C.bad} label="Float switch: salty" side="above-left" t={c.t} t0={wt(words, "stays") - 0.2} t1={rec!.length + 1} />
        </>
      )} />
    </Shell>
  );
};

// ---------- 4 · Watchdog: LIVE ----------
const WD: { mark: string; text: string; color: string; dur: number }[] = [
  { mark: "cut", text: "Cable cut", color: C.bad, dur: 1.4 },
  { mark: "cut-locked", text: "Pump locked", color: C.bad, dur: 3.2 },
  { mark: "ok", text: "Signal back", color: C.good, dur: 1.4 },
  { mark: "unlocked", text: "Pump unlocked", color: C.good, dur: 2.4 },
  { mark: "bucket", text: "Probe in tap water", color: C.amber, dur: 1.4 },
  { mark: "bucket-locked", text: "Pump locked", color: C.bad, dur: 3.2 },
  { mark: "ok2", text: "Probe checked", color: C.good, dur: 1.8 },
  { mark: "reset", text: "RESET pressed", color: C.good, dur: 2.4 },
  { mark: "foul", text: "Probe fouled", color: C.amber, dur: 2.6 },
  { mark: "cal", text: "Weekly check", color: C.accent, dur: 1.4 },
  { mark: "cal-failed", text: "Check failed: pump locked", color: C.bad, dur: 4.0 },
];
export const Watchdog: React.FC<SceneProps> = ({ words, rec }) => (
  <Shell chapter="Demo" words={words}>
    <Live n={4} rec={rec!} annotate={(c) => {
      const w = WD.find((m) => { const mt = c.markT(m.mark); return mt !== undefined && c.t >= mt && c.t < mt + m.dur; });
      if (!w) return null;
      const mt = c.markT(w.mark)!;
      const r = c.view === "A" ? c.rect("say") : c.rect("faults");
      return <Box r={r} color={w.color} label={w.text} side="margin" t={c.t} t0={mt} t1={mt + w.dur} />;
    }} />
  </Shell>
);

// ---------- 6 · How it is built: DIAGRAM ----------
export const How: React.FC<SceneProps> = ({ words, data }) => {
  const t = useT();
  const t0 = wt(words, "One"), tu = wt(words, "Uno"), tt = wt(words, "forty"), tr = wt(words, "replay"), tf = wt(words, "full"), tb = wt(words, "about");
  return (
    <Shell chapter="How" words={words}>
      <Node x={110} y={330} w={560} h={220} t={t} t0={t0} title="saltlock.cpp" sub="one C++ file" fill={C.accent} ink="#fff" border={C.accent} titleSize={54} />
      <Node x={1000} y={110} w={780} h={170} t={t} t0={tu} title="Uno firmware" sub="runs the demo you just saw" />
      <Node x={1000} y={330} w={780} h={170} t={t} t0={tt} title={`${data.facts.tests} native tests`} sub="unit checks on the same file" />
      <Node x={1000} y={550} w={780} h={170} t={t} t0={tr} title="Replay harness" sub="every reading of the results" />
      <Arrow x1={680} y1={400} x2={990} y2={200} t={t} t0={tu} color={C.accent} />
      <Arrow x1={680} y1={440} x2={990} y2={415} t={t} t0={tt} color={C.accent} />
      <Arrow x1={680} y1={480} x2={990} y2={630} t={t} t0={tr} color={C.accent} />
      <Node x={110} y={760} w={1670} h={150} t={t} t0={tf} title="" fill={C.card} />
      {t >= tf && (
        <div style={{ position: "absolute", left: 150, top: 780, width: 1600, height: 110, display: "flex", alignItems: "center", fontFamily, opacity: prog(t, tf, 0.3) }}>
          <div style={{ fontSize: 40, fontWeight: 600, color: C.muted, flex: 1 }}>A full tidal day of readings fits in</div>
          <div style={{ fontSize: 96, fontWeight: 800, color: C.accent, opacity: t >= tb ? 1 : 0 }}>
            <Count to={data.facts.ramBytes} t={t} t0={tb} dur={1.0} /><span style={{ fontSize: 44, fontWeight: 600, marginLeft: 12 }}>bytes of RAM</span>
          </div>
        </div>
      )}
    </Shell>
  );
};

// ---------- 5 · Results: GRAPHIC cards ----------
export const Results: React.FC<SceneProps> = ({ words, data }) => {
  const t = useT();
  const { results: r } = data;
  const h = r.heldout;
  const twentyOthers = wt(words, "twenty", 1);
  const cSalty = wt(words, "Sixteen") - 0.25, cUse = wt(words, "Usable") - 0.25, cCost = wt(words, "cost") - 0.25, cRation = wt(words, "amber") - 0.4, cFault = wt(words, "Faults") - 0.25;
  const end = 999;
  const less = Math.round((1 - h.saltyL.saltlock / h.saltyL.floatSwitch) * 100);
  const more = Math.round((h.usableH.saltlock / h.usableH.floatSwitch - 1) * 100);
  const f = h.faults;
  const rate = (k: keyof typeof f) => (f[k].detected / f[k].n) * 100;
  return (
    <Shell chapter="Results" words={words}>
      <Fade t={t} from={0} to={cSalty}>
        <Title t={t} t0={0.1}>Tuned on one set of rivers, scored on another</Title>
        <Big color={C.muted} t={t} t0={wt(words, "tuned")} x={200} y={330} size={240} label="rivers: thresholds tuned"><Count to={r.nTrain} t={t} t0={wt(words, "tuned")} dur={0.8} /></Big>
        <Big color={C.accent} t={t} t0={twentyOthers} x={1050} y={330} size={240} label="other rivers: every result here"><Count to={r.nHeldout} t={t} t0={twentyOthers} dur={0.8} /></Big>
      </Fade>
      <Fade t={t} from={cSalty} to={cUse}>
        <Title t={t} t0={cSalty}>Salty water pumped</Title>
        <Bar label="SaltLock" value={h.saltyL.saltlock} max={h.saltyL.floatSwitch} color={C.good} t={t} t0={wt(words, "Sixteen")} dur={0.8} unit="L" y={250} />
        <Bar label="Float-switch pump" value={h.saltyL.floatSwitch} max={h.saltyL.floatSwitch} color={C.bad} t={t} t0={wt(words, "Sixteen") + 0.5} dur={2.0} unit="L" y={460} />
        <Big color={C.good} t={t} t0={wt(words, "against")} x={150} y={690} size={150}>{`−${less}%`}</Big>
      </Fade>
      <Fade t={t} from={cUse} to={cCost}>
        <Title t={t} t0={cUse}>Hours with usable water</Title>
        <Bar label="SaltLock" value={h.usableH.saltlock} max={h.usableH.saltlock} color={C.good} t={t} t0={wt(words, "Usable")} dur={1.0} unit="h" y={250} />
        <Bar label="Float-switch pump" value={h.usableH.floatSwitch} max={h.usableH.saltlock} color={C.muted} t={t} t0={wt(words, "Usable") + 0.5} dur={1.0} unit="h" y={460} />
        <Big color={C.accent} t={t} t0={wt(words, "twice")} x={150} y={690} size={150}>{`+${more}%`}</Big>
      </Fade>
      <Fade t={t} from={cCost} to={cRation}>
        <Title t={t} t0={cCost} sub="in long salty spells the tank runs empty instead of salty">The cost is real</Title>
        <Bar label="Hours with an empty tank: SaltLock" value={h.emptyH.saltlock} max={h.emptyH.saltlock} color={C.amber} t={t} t0={wt(words, "long")} dur={1.2} unit="h" y={330} />
        <Bar label="Float-switch pump" value={h.emptyH.floatSwitch} max={h.emptyH.saltlock} color={C.muted} t={t} t0={wt(words, "empty")} dur={0.4} unit="h" y={540} />
      </Fade>
      <Fade t={t} from={cRation} to={cFault}>
        <Title t={t} t0={cRation} sub="amber ration light, before the tank ran empty">It warned ahead</Title>
        <div style={{ position: "absolute", left: 150, top: 300, width: 120, height: 120, borderRadius: "50%", background: C.amber, opacity: 0.55 + 0.45 * Math.abs(Math.sin(t * 4)) }} />
        <Big color={C.amber} t={t} t0={wt(words, "ninety")} x={340} y={290} size={240}>
          <Count to={h.ration.warnedOnsets} t={t} t0={wt(words, "ninety")} dur={0.8} /><span style={{ fontSize: 80, fontWeight: 600, color: C.muted }}> of </span><Count to={h.ration.emptyOnsets} t={t} t0={wt(words, "ninety", 1)} dur={0.6} />
        </Big>
        <Big color={C.muted} t={t} t0={wt(words, "ninety")} x={340} y={560} size={44}>empty-tank spells warned ahead</Big>
      </Fade>
      <Fade t={t} from={cFault} to={end}>
        <Title t={t} t0={cFault} sub="injected into the real data">Does the watchdog catch faults?</Title>
        {([["Cable cut", "open", "cut"], ["Probe in air", "air", "probe"], ["Fouling", "drift", "fouling"]] as const).map(([label, key, w], i) => (
          <Bar key={key} label={label} value={rate(key)} max={100} color={C.good} t={t} t0={wt(words, w, w === "probe" ? 0 : 0)} dur={0.7} unit="" y={250 + i * 135} width={900} hideValue />
        ))}
        <Big color={C.good} t={t} t0={wt(words, "caught")} x={1250} y={330} size={110}>{pct(rate("open"), 1)}</Big>
        <Bar label="Probe in tap water" value={rate("bucket")} max={100} color={C.amber} t={t} t0={wt(words, "tap", 0)} dur={0.9} unit="" y={680} width={900} hideValue />
        <Big color={C.amber} t={t} t0={wt(words, "only")} x={1250} y={700} size={110}>{pct(rate("bucket"))}</Big>
        <div style={{ position: "absolute", left: 150, top: 840, fontSize: 36, fontWeight: 500, color: C.muted, opacity: prog(t, wt(words, "only"), 0.3) }}>caught only when the river was salty</div>
      </Fade>
    </Shell>
  );
};

// ---------- 7 · Close: GRAPHIC ----------
export const Close: React.FC<SceneProps> = ({ words }) => {
  const t = useT();
  const tw = wt(words, "SaltLock");
  const chips: [string, string, number, string][] = [
    ["Data", "US rivers", wt(words, "US"), C.ink],
    ["Hardware", "emulated", wt(words, "emulated"), C.ink],
    ["Next", "Mekong Delta", wt(words, "Mekong"), C.accent],
  ];
  return (
    <Shell chapter="Results" words={words}>
      <Fade t={t} from={0} to={tw - 0.1}>
        {chips.map(([k, v, t0, col], i) => (
          <Node key={k} x={110 + i * 600} y={330} w={560} h={260} t={t} t0={t0} title={v} sub={k} fill={col === C.accent ? C.accent : C.card} ink={col === C.accent ? "#fff" : C.ink} border={col} titleSize={56} />
        ))}
      </Fade>
      <Fade t={t} from={tw - 0.1} to={999}>
        <div style={{ position: "absolute", width: W, top: 330, textAlign: "center", fontFamily }}>
          <div style={{ fontSize: 170, fontWeight: 800, lineHeight: 1 }}>Salt<span style={{ color: C.accent }}>Lock</span></div>
          <div style={{ fontSize: 60, fontWeight: 600, color: C.muted, marginTop: 30, opacity: prog(t, wt(words, "Pump"), 0.3) }}>Pump fresh water, or do not pump.</div>
        </div>
      </Fade>
    </Shell>
  );
};
