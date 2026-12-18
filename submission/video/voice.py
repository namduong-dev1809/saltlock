"""Narration per scene with word timings (edge-tts WordBoundary).

Usage: ~/.venvs/whisper/bin/python submission/video/voice.py [scene ...]
Output: submission/video/rec/voice-N.mp3 and words-N.json ([{"t": start_s, "d": dur_s, "w": word}]).
"""
import asyncio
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
    (OUT / f"words-{n}.json").write_text(json.dumps(words))
    print(n, f"{words[-1]['t'] + words[-1]['d']:.1f}s", len(words), "words")


async def main() -> None:
    OUT.mkdir(exist_ok=True)
    want = {int(a) for a in sys.argv[1:]}
    for n, text in enumerate(parts(), 1):
        if not want or n in want:
            await one(n, text)


asyncio.run(main())
