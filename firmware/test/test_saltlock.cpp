// Native unit tests for the SaltLock core. Build: make -C firmware test
#include <cassert>
#include <cmath>
#include <cstdio>

#include "../src/saltlock.h"

using namespace saltlock;

static int checks = 0;
#define CHECK(c) do { assert(c); checks++; } while (0)


static void testSignal() {
  CHECK(usToAdc(0) == 180);  // 4 mA * 220 ohm = 0.88 V
  CHECK(fabsf(milliampsToUs(adcToMilliamps(usToAdc(700))) - 700) < 15);  // ~14 uS per count
  CHECK(usToAdc(1e6f) == usToAdc(kFullScale * 1.03125f));  // saturates at 20.5 mA
  CHECK(adcToMilliamps(usToAdc(1e6f)) < 21.0f);  // saturation is not a loop fault
}

static void testMemoryForecast() {
  RiverMemory m;
  m.clear();
  for (int i = 0; i < 200; i++) m.push((uint16_t)i);
  CHECK(m.ago(0) == 199);
  CHECK(m.forecast(1) == 199 - 98);   // one tidal day (99 steps) before t+1
  CHECK(m.forecast(99) == 199);
  CHECK(m.forecast(0) == RiverMemory::kMissing);
}

static void testPumpsOnlyWhenFresh() {
  Controller c;
  Config cfg;
  c.begin(cfg);
  CHECK(!c.step(usToAdc(1200), 0.5f).pump);  // salty: never
  CHECK(c.step(usToAdc(300), 0.5f).pump);    // fresh, tank not full: pump
  CHECK(c.step(usToAdc(680), 0.5f).pump);    // under the limit: keep going (hysteresis)
  CHECK(!c.step(usToAdc(720), 0.5f).pump);   // over the limit: stop
  CHECK(!c.step(usToAdc(680), 0.5f).pump);   // 680 > 90% of 700: do not restart yet
  CHECK(!c.step(usToAdc(300), 0.99f).pump);  // tank full: no
}

static void testLoopFaults() {
  Controller c;
  c.begin(Config());
  CHECK(c.step(0, 0.5f).fault == kLoopOpen);        // cable cut reads 0 V
  CHECK(!c.status().pump);
  for (int i = 0; i < 3; i++) c.step(usToAdc(300), 0.5f);
  CHECK(c.status().fault == kLoopOpen);              // still waiting for 4 good readings
  c.step(usToAdc(300), 0.5f);
  CHECK(c.status().fault == kOk);                    // clears on its own
  CHECK(c.step(usToAdc(5), 0.5f).fault == kDry);     // probe in air
  CHECK(c.step(1000, 0.5f).fault == kLoopHigh);      // 1000 counts = 22.2 mA
}

static void testDropoutLatches() {
  Controller c;
  c.begin(Config());
  c.step(usToAdc(3000), 0.2f);
  CHECK(c.step(usToAdc(250), 0.2f).fault == kDropout);  // salty -> tap water in one step
  for (int i = 0; i < 20; i++) c.step(usToAdc(250), 0.2f);
  CHECK(c.status().fault == kDropout && !c.status().pump);  // latched until reset
  c.resetFault();
  CHECK(c.step(usToAdc(250), 0.2f).pump);
}

static void testFlatRiverNoFault() {
  Controller c;
  c.begin(Config());
  for (int t = 0; t < 400; t++) c.step(usToAdc(150), 0.5f);  // steady fresh river
  CHECK(c.status().fault == kOk);
}

static void testForecastAndRation() {
  Controller c;
  Config cfg;
  cfg.demandLitersPerHour = 50;  // a 1000 L tank lasts 20 h when full
  c.begin(cfg);
  // One tidal day: fresh for steps 0..19, salty for the rest; repeat.
  // 600 -> 1000 uS: too gentle a change to look like a dropout.
  auto river = [](int t) { return usToAdc((t % 99) < 20 ? 600.0f : 1000.0f); };
  int t = 0;
  for (; t < 99 * 2 + 30; t++) c.step(river(t), 0.9f);  // last step was index 29 of a cycle
  const Status& s = c.status();
  CHECK(s.fault == kOk);
  CHECK(s.nextFreshSteps == 99 - 29);   // fresh again at the start of the next cycle
  CHECK(s.freshStepsNext24h == 20);     // the next 96 steps hold one whole fresh stretch
  CHECK(!s.ration);                     // 0.9 * 20 h = 18 h > 17.5 h to fresh water
  c.step(river(t++), 0.5f);             // tank half full: 10 h left < 17 h
  CHECK(c.status().ration);
  // One count under the limit's 90% in uS can still be at the start threshold in counts:
  // "fresh now" (green LED, no ration) must agree with whether the pump may start.
  uint16_t edge = usToAdc(cfg.limitUs * cfg.startFraction);
  const Status& e = c.step(edge, 0.1f);
  CHECK(!e.pump && e.nextFreshSteps != 0 && e.ration);
}

static void testCalibration() {
  Controller c;
  Config cfg;
  c.begin(cfg);
  for (int i = 0; i < cfg.calDueSteps - 1; i++) c.step(usToAdc(300), 0.5f);
  CHECK(!c.status().calDue);
  c.step(usToAdc(300), 0.5f);
  CHECK(c.status().calDue && c.status().pump);   // due: warn, still pumping
  for (int i = 0; i < cfg.calLockSteps - cfg.calDueSteps; i++) c.step(usToAdc(300), 0.5f);
  CHECK(c.status().fault == kCalOverdue && !c.status().pump);
  c.resetFault();
  CHECK(c.step(usToAdc(300), 0.5f).fault == kCalOverdue);  // the reset button cannot skip it
  CHECK(!c.calibrate(usToAdc(1413 * 0.8f)));               // fouled probe reads 20% low
  CHECK(c.status().fault == kCalFail);
  CHECK(c.calibrate(usToAdc(1413)));                       // cleaned: passes
  CHECK(c.status().fault == kOk && c.step(usToAdc(300), 0.5f).pump);
  CHECK(c.stepsSinceCal() == 1);
}

static void testFrozenProbeFailsWeeklyCheck() {
  Controller c;
  c.begin(Config());
  uint16_t frozen = usToAdc(300);  // dead transmitter stuck at a "fresh" value
  c.step(frozen, 0.5f);
  CHECK(!c.calibrate(frozen));     // dipped in 1413 uS/cm, still says 300
  CHECK(c.status().fault == kCalFail && c.status().faultLatched);
  CHECK(!c.step(frozen, 0.5f).pump);
}

int main() {
  testFrozenProbeFailsWeeklyCheck();
  testCalibration();
  testSignal();
  testMemoryForecast();
  testPumpsOnlyWhenFresh();
  testLoopFaults();
  testDropoutLatches();
  testFlatRiverNoFault();
  testForecastAndRation();
  printf("all %d checks passed\n", checks);
}
