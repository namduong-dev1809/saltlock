# Devpost draft: SaltLock (GenHacks 2026, Robotics & IoT track)

<!-- Internal: every number below is from web/data/results.json or NOTES.md. Re-check against the live page before pasting; do not paste this line. -->

**Tagline (≤200):** An Arduino pump controller for tidal rivers that turn salty. On 20 real rivers it pumped 98% less salt water than a float switch, and it locks itself when its probe lies.

## Inspiration

In the dry season, the sea pushes up the rivers of the Mekong Delta in Vietnam. Families who fill their water tanks from a river or canal have to watch the tide: twice a day the water turns salty, then fresh again a few hours later. People time the pump by hand, or dip a salinity pen and guess. An automatic pump with a float switch is worse: it refills the tank whenever the level drops, including at high tide.

I study embedded systems and IoT, so I built the smallest controller I could: an Arduino Uno between a 4–20 mA conductivity probe and the pump relay. It pumps only while the river is fresh, says when fresh water will come back, and locks the pump when the probe reading cannot be trusted. The probe is the expensive part, so the target is one shared intake for a few households or a small farm, not one per house. The water is for washing, gardens, animals and irrigation; drinking water needs a lower limit, which is a setting.

## What it does

SaltLock sits between a 4–20 mA conductivity probe at the intake and the pump relay.

1. **Veto.** The pump may start only below 90% of the limit (700 µS/cm, the FAO "no restriction" value for irrigation water) and must stop at the limit or when the tank is full.
2. **Forecast.** Tides repeat every 24 h 50 min. The Uno keeps the last tidal day of readings (100 of them) in 202 bytes of RAM and reads tomorrow from yesterday: when fresh water returns, and whether the tank lasts until then. If not, an amber light says *ration*.
3. **Watchdog.** A cut cable or short (NAMUR NE 43 current limits), a probe lifted into the air, and salty water that turns "fresh" in one 15-minute step (someone pulled the probe out, or dropped it in a bucket) lock the pump. Slow fouling looks exactly like a river getting fresher, so no software can see it reliably. Instead the device asks for a weekly dip in a 1413 µS/cm standard and locks the pump if the probe fails the check or the check is skipped.

**Try it in the browser:** the demo page runs the compiled Uno `.hex` itself (not a JavaScript copy of the logic) on an emulated ATmega328P, fed with real 15-minute readings from US Geological Survey river gauges. You can break the probe with buttons, press RESET, do the weekly check, and watch a float-switch pump fill the same tank next to it.

## How I built it

- **Firmware core** (`saltlock.cpp`, under 300 lines with its header): veto with hysteresis in ADC counts, a 100-slot ring buffer of readings for the tidal-day forecast, the watchdog, and calibration state. The same file is compiled three ways: for the Uno with PlatformIO (594 bytes of RAM, 6.7 KB of flash), natively for 42 unit checks, and into a replay harness.
- **Data:** USGS NWIS specific conductance for 2024. Out of 181 candidate tidal gauges, 40 cross the 700 µS/cm limit often enough to matter (10–90% of readings fresh). I split them 20/20 with a fixed seed. Watchdog thresholds were tuned on the 20 training rivers only.
- **Replay:** runs the firmware over every reading of the 20 held-out rivers with a 1000 L tank, a 1000 L/h pump and 10 L/h of household use, next to a float-switch pump. It then injects probe faults at 20 random moments per river and fault type.
- **Browser:** avr8js runs the compiled `.hex`. Plain JS draws the board, the tank and a log-scale chart of the river, what the probe told the Uno, the forecast and pump runs. No framework, no backend.

## Results (held-out rivers, firmware as shipped)

- **Salt water into the tank:** 16,005 L for SaltLock vs 1,016,651 L for the float switch over 17.6 station-years, i.e. 20 rivers over most of 2024 (−98.4%). The remaining salt is the water drawn during the 15 minutes after a fresh reading while the tide turned.
- **Hours with usable water in the tank:** 91,475 vs 43,452 (+110%).
- **Forecast:** fresh or salty over the next 24 hours called right 94.3% of the time. Guessing from the last week's majority gets 87.1%.
- **Empty tank instead of salty tank:** in long salty spells there is no fresh water to pump, so SaltLock lets the tank run dry (61,353 empty hours). The float switch never runs dry only because it keeps filling with salt water (110,497 hours holding a salty tank vs 1,121 for SaltLock). In 90 of the 94 times the tank ran dry, the amber light had said "ration" at least an hour before, 23.2 h on average.
- **Injected faults:** cable cut 399/400 caught, probe in air 399/400, fouling 399/400 through the weekly check, frozen probe 394/400. The cable and air misses are the same moment: it fell inside a three-day gap in one gauge's record, so there was nothing to read. A probe dropped in tap water is caught only if the river was clearly salty at that moment: 176/400. That is the biggest gap.
- **False alarms on clean data:** 35 in about 211 station-months, roughly one per river every six months. Each one is cleared by checking the probe and pressing RESET.

## Challenges

- **My first forecast lost.** I planned a harmonic tide model (M2, S2, K1, O1, M4) fitted on the chip. On the data, it did not beat simply repeating the reading from one tidal day earlier, so I dropped it and kept the simpler one. The spike code is still in the repo.
- **A stuck-probe detector with too many false alarms.** A calm fresh river changes by less than one ADC count in four hours, so it looks exactly like a dead probe. On the training rivers the detector raised 135 or more false alarms over the year and caught only 18% of frozen probes. I removed it; the weekly check now catches 394 of 400 frozen probes.
- **Two bugs in my own evaluation.** A review before publishing found that the page showed numbers from a tuning run with a different threshold than the shipped firmware. It also found that my first headline, "0 liters of salt water", was true only because the replay judged each pump decision against the same reading it was made on. Now the water drawn over the whole 15-minute step is scored, and the headline is −98%, not zero.

## Accomplishments

- The browser runs the same `.hex` you would flash to an Uno.
- Every number on the page comes from rivers that were not used for tuning.
- The page lists what the device cannot do, including the bucket gap.

## What I learned

Most of the work went into deciding when to distrust the sensor. A rule that sounds right ("a frozen reading means a dead probe") failed on real data, and a weekly check by a person caught more than the software rule did.

## What's next

- Wire it to a real pump with a 4–20 mA conductivity transmitter and run it on a canal.
- Mekong Delta data: the provinces publish salinity bulletins, not open 15-minute feeds. The tidal physics is the same and the limit is a setting, but it needs local testing.
- A second probe, or a probe on the tank inlet, to close the bucket gap.

## Limits (also on the page)

- Data are from US tidal rivers. The hardware is emulated. Tank, pump and use are assumptions. 700 µS/cm is an irrigation limit, not a drinking-water standard.

## Built with

C++, Arduino, PlatformIO, avr8js (MIT), JavaScript, HTML/CSS, Python, USGS NWIS (public domain data), Remotion and Microsoft Edge TTS (video). AI tools: Claude (Anthropic) as coding and writing assistant; Antigravity (Google) for brainstorming and critique.

## Links

- Demo: https://namduong-dev1809.github.io/saltlock/
- Code: https://github.com/namduong-dev1809/saltlock
- Video: (YouTube link after upload)
