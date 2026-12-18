import { Composition, staticFile } from "remotion";
import { Demo, DemoProps, ORDER, OUTRO, SceneData, TAIL } from "./Demo";
import { FPS, wend } from "./kit";

const LIVE = new Set([1, 3, 4]);
const get = <T,>(f: string) => fetch(staticFile(f)).then((r) => r.json() as Promise<T>);

const load = async (n: number): Promise<SceneData> => {
  const words = await get<SceneData["words"]>(`words-${n}.json`);
  const rec = LIVE.has(n) ? await get<NonNullable<SceneData["rec"]>>(`events-${n}.json`) : undefined;
  return { n, words, rec, frames: Math.ceil((wend(words) + TAIL(n)) * FPS) };
};

export const Root: React.FC = () => (
  <Composition
    id="Demo"
    component={Demo}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={1}
    defaultProps={{ scenes: [], data: null } as unknown as DemoProps}
    calculateMetadata={async () => {
      const [scenes, results, facts] = await Promise.all([Promise.all(ORDER.map(load)), get("results.json"), get("facts.json")]);
      return { props: { scenes, data: { results, facts } } as DemoProps, durationInFrames: scenes.reduce((a, s) => a + s.frames, 0) + Math.round(OUTRO * FPS) };
    }}
  />
);
