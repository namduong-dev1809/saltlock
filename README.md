# SaltLock

A pump controller for families who draw water from a tidal river that turns salty. It pumps only while the river is fresh, reads tomorrow's tide from yesterday's to say when fresh water comes back, and locks the pump when its own probe starts lying.

**Live demo:** https://namduong-dev1809.github.io/saltlock/ — the real Arduino Uno firmware running on an emulated ATmega328P in your browser, fed with real 15-minute readings from US Geological Survey river gauges.

Built for GenHacks 2026 (Robotics & IoT track).

## Results (20 held-out rivers, 2024, firmware as shipped)

| | SaltLock | Float-switch pump |
|---|---|---|
| Salty water pumped into the tank | 16,005 L | 1,016,651 L |
| Hours the tank held usable water | 91,475 | 43,452 |
| Hours the tank was empty | 61,353 | 0 |

- Fresh/salty forecast for the next 24 h: 94.3% correct (a 7-day majority guess: 87.1%).
- Sudden probe faults injected into the real data (cable cut, probe in air, probe in a bucket of tap water): 974 of 1200 locked the pump. Bucket faults are the gap: caught only if the river was clearly salty at that moment (176/400).
- False alarms on clean data: 35 in about 211 station-months.
- Watchdog thresholds were tuned on 20 other rivers (seed 2612). See `NOTES.md` for every measurement, what was tried and dropped, and the code-review fixes.

## Layout

| Path | What |
|---|---|
| `firmware/src/saltlock.{h,cpp}` | Controller core: veto, tidal-day memory and forecast, watchdog, calibration |
| `firmware/src/main.cpp` | Arduino Uno glue (pins, serial) |
| `firmware/test/` | Native unit tests |
| `sim/replay.cpp` | Runs the same core over a year of real data, with a tank model, a float-switch baseline and injected probe faults |
| `tools/` | Download USGS data, pick and split stations, tune, summarize, export demo windows |
| `web/` | The static demo page (avr8js emulator, chart, results) |
| `submission/` | Video script, recorder and Remotion composition |

## Run it

```bash
make -C firmware test                     # native unit tests
python3 -m http.server 8765 -d web        # then open http://localhost:8765/
node --test web/test/emulator.test.mjs    # runs firmware.hex in the emulator
```

Rebuild the firmware (PlatformIO): `pio run -d firmware -e uno_demo` and copy `firmware/.pio/build/uno_demo/firmware.hex` to `web/`. The `uno` env is the real 15-minute build.

Reproduce the results:

```bash
python3 tools/fetch_usgs.py               # 2024 specific conductance, about 200 MB into data/raw/
make -C sim
./sim/replay 700 $(python3 -c "import json;print(' '.join('data/raw/%s.tsv'%s for s in json.load(open('data/split.json'))['heldout']))") > data/replay-heldout.json
./sim/replay 700 $(python3 -c "import json;print(' '.join('data/raw/%s.tsv'%s for s in json.load(open('data/split.json'))['train']))") > data/replay-train.json
python3 tools/summarize.py data/split.json data/replay-heldout.json data/replay-train.json web/data/results.json
```

## Limits

- The data are from US tidal rivers. The Mekong Delta, where this matters most, does not publish open 15-minute salinity feeds.
- The hardware is emulated. Firmware, pin map and signal levels are real; nothing has been wired to a pump yet.
- Tank, pump and household use are assumptions (1000 L, 1000 L/h, 10 L/h).
- 700 µS/cm is the FAO-29 "no restriction" irrigation limit, not a drinking-water standard.

## Credits

- River data: USGS National Water Information System (public domain).
- [avr8js](https://github.com/wokwi/avr8js) (MIT) for the ATmega328P emulator, vendored in `web/vendor/avr8js`.
- PlatformIO and the Arduino core for the build; Remotion and Microsoft Edge TTS for the video.
- Built with help from AI tools: Claude (Anthropic) for code and writing, Antigravity (Google) for brainstorming and critique.

MIT License.
