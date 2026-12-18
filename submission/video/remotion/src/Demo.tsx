// SaltLock demo v3: seven narration scenes (LIVE / GRAPHIC / DIAGRAM), voice per scene, light editorial look, outro with links.
import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { C, FPS, Word, fontFamily, prog, useT } from "./kit";
import { Rec } from "./live";
import { Data } from "./parts";
import { Close, Hook, How, Results, SceneProps, Veto, Watchdog, What } from "./scenes";

export const OUTRO = 4.5; // seconds
export const ORDER = [1, 2, 3, 4, 6, 5, 7]; // How before Results: the pill reads Problem, Demo, How, Results
export const TAIL = (n: number) => (n === 1 || n === 5 ? 2.2 : 0.6); // silence after the last word; longer where the last sentence lands a headline number
const COMP: Record<number, React.FC<SceneProps>> = { 1: Hook, 2: What, 3: Veto, 4: Watchdog, 5: Results, 6: How, 7: Close };

export type SceneData = { n: number; words: Word[]; rec?: Rec; frames: number };
export type DemoProps = { scenes: SceneData[]; data: Data };

const Outro: React.FC = () => {
  const t = useT();
  const o = prog(t, 0, 0.2);
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily, color: C.ink, alignItems: "center", justifyContent: "center", opacity: o }}>
      <div style={{ fontSize: 150, fontWeight: 800, lineHeight: 1 }}>Salt<span style={{ color: C.accent }}>Lock</span></div>
      <div style={{ fontSize: 52, fontWeight: 600, marginTop: 24, color: C.muted }}>Pump fresh water, or do not pump.</div>
      <div style={{ fontSize: 44, fontWeight: 600, marginTop: 70, lineHeight: 1.7, textAlign: "center" }}>
        Try it: namduong-dev1809.github.io/saltlock<br />Code: github.com/namduong-dev1809/saltlock
      </div>
      <div style={{ fontSize: 30, marginTop: 56, color: C.muted }}>GenHacks 2026 · River data: USGS NWIS · Emulator: avr8js · Voice: Microsoft Edge TTS</div>
    </AbsoluteFill>
  );
};

export const Demo: React.FC<DemoProps> = ({ scenes, data }) => {
  let at = 0;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {scenes.map((s) => {
        const from = at;
        at += s.frames;
        const Scene = COMP[s.n];
        return (
          <Sequence key={s.n} from={from} durationInFrames={s.frames}>
            <Scene words={s.words} rec={s.rec} data={data} />
            <Audio src={staticFile(`voice-${s.n}.mp3`)} />
          </Sequence>
        );
      })}
      <Sequence from={at} durationInFrames={Math.round(OUTRO * FPS)}>
        <Outro />
      </Sequence>
    </AbsoluteFill>
  );
};
