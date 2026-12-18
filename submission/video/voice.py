"""Narration per scene with word timings (edge-tts WordBoundary).

Usage: ~/.venvs/whisper/bin/python submission/video/voice.py [scene ...]
Output: submission/video/rec/voice-N.mp3 and words-N.json ([{"t": start_s, "d": dur_s, "w": word}]).
"""
import asyncio
import subprocess
import json
import re
import sys
from pathlib import Path

import edge_tts

HERE = Path(__file__).resolve().parent
OUT = HERE / "rec"
VOICE = "en-US-AndrewNeural"


def parts() -> list[str]:
    text = (HERE.parent / "narration.md").read_text()
    return [b.strip() for b in re.split(r"^## \d+ · .*$", text, flags=re.M)[1:]]


# Silence inserted before a word (word, approx start s, pause s) so a headline number stays on screen while the voice waits.
PAUSES = {5: [("Usable", 10.8, 0.8), ("The", 13.5, 0.8), ("Faults", 23.2, 0.8), ("A", 29.9, 0.8)]}


def pad(n: int, words: list[dict], mp3: Path) -> list[dict]:
    cuts = []
    for w, near, d in PAUSES.get(n, []):
        i = min((k for k, x in enumerate(words) if x["w"].strip(".,").lower() == w.lower()), key=lambda k: abs(words[k]["t"] - near))
        cuts.append((i, (words[i - 1]["t"] + words[i - 1]["d"] + words[i]["t"]) / 2, d))
    if not cuts:
        return words
    edges = [0.0] + [c[1] for c in cuts]
    f, parts = [], []
    for k, a in enumerate(edges):
        end = f":end={edges[k + 1]}" if k < len(cuts) else ""
        f.append(f"[0:a]atrim=start={a}{end},asetpts=PTS-STARTPTS[s{k}]")
        parts.append(f"[s{k}]")
        if k < len(cuts):
            f.append(f"anullsrc=r=24000:cl=mono,atrim=duration={cuts[k][2]}[z{k}]")
            parts.append(f"[z{k}]")
    f.append("".join(parts) + f"concat=n={len(parts)}:v=0:a=1[o]")
    tmp = mp3.with_suffix(".pad.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-filter_complex", ";".join(f), "-map", "[o]", str(tmp)], check=True)
    tmp.replace(mp3)
    for i, _, d in cuts:
        for x in words[i:]:
            x["t"] += d
    return words


async def one(n: int, text: str) -> None:
    com = edge_tts.Communicate(text, VOICE, boundary="WordBoundary")
    audio, words = bytearray(), []
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            audio += chunk["data"]
        elif chunk["type"] == "WordBoundary":
            words.append({"t": chunk["offset"] / 1e7, "d": chunk["duration"] / 1e7, "w": chunk["text"]})
    assert words, f"part {n}: no word boundaries"
    (OUT / f"voice-{n}.mp3").write_bytes(audio)
    words = pad(n, words, OUT / f"voice-{n}.mp3")
    (OUT / f"words-{n}.json").write_text(json.dumps(words))
    print(n, f"{words[-1]['t'] + words[-1]['d']:.1f}s", len(words), "words")


async def main() -> None:
    OUT.mkdir(exist_ok=True)
    want = {int(a) for a in sys.argv[1:]}
    for n, text in enumerate(parts(), 1):
        if not want or n in want:
            await one(n, text)


asyncio.run(main())
