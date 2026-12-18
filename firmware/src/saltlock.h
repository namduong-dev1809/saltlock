// SaltLock core: decides, every 15 minutes, whether the intake pump may run.
// Plain C++ with no Arduino or STL dependency, so the same file runs on an
// ATmega328P and in the native replay harness (sim/replay.cpp).
#pragma once
#include <stdint.h>

namespace saltlock {

// ---- Probe signal: a 4-20 mA conductivity transmitter read across 220 ohm ----
// 4 mA = 0 uS/cm, 20 mA = kFullScale uS/cm (4.4 V, so 21 mA still fits under 5 V).
// NAMUR NE 43: <= 3.6 mA or >= 21 mA means the loop itself has failed.
const float kFullScale = 10000.0f;  // uS/cm at 20 mA
const float kShuntOhms = 220.0f;
const float kAdcVref = 5.0f;

inline float adcToMilliamps(uint16_t adc) { return adc * (kAdcVref / 1023.0f) / kShuntOhms * 1000.0f; }
inline float milliampsToUs(float mA) { return (mA - 4.0f) * (kFullScale / 16.0f); }
uint16_t usToAdc(float us);  // inverse, clamped to the 20.5 mA saturation of the transmitter

enum Fault : uint8_t {
  kOk = 0,
  kLoopOpen,   // <= 3.6 mA: cable cut, probe unplugged, transmitter dead
  kLoopHigh,   // >= 21 mA: short circuit or transmitter alarm
  kStuck,      // reading frozen while the river moved one tidal day ago
  kDropout,    // salty water turned "fresh" in one step: probe pulled out, in a bucket
  kDry,        // below any real river water (< 20 uS/cm): probe in air
  kCalFail,    // probe read the 1413 uS/cm standard more than 10% off: clean or replace it
  kCalOverdue, // no calibration check for too long: slow fouling cannot be seen any other way
};
const char* faultName(Fault f);

struct Config {
  float limitUs = 700;            // pump only below this (FAO-29: no restriction < 0.7 dS/m)
  float startFraction = 0.9f;     // start pumping only below 90% of the limit (hysteresis)
  float tankFullAt = 0.98f;       // stop when the tank is this full
  float tankStartBelow = 0.95f;   // restart when it drops below this
  float demandLitersPerHour = 10; // average household draw, for the rationing warning
  float tankLiters = 1000;
  uint16_t stuckMaxSpan = 1;      // ADC counts: "frozen" if the last 4 h moved this little...
  uint16_t stuckMinPastSpan = 30; // ...while the same 4 h one tidal day ago moved this much
  float dropoutFromLimits = 2;    // dropout: previous reading above 2x the limit...
  float dropoutRatio = 4;         // ...and the new one under the limit and 4x lower
  float calStandardUs = 1413;     // KCl 0.01 mol/L reference solution at 25 C
  float calTolerance = 0.10f;
  uint16_t calDueSteps = 7 * 96;  // ask for a check every week...
  uint16_t calLockSteps = 9 * 96; // ...and lock the pump two days after that
};

// The last 25 hours of probe readings (one tidal day = 24 h 50 min = 99 steps of 15 min).
class RiverMemory {
 public:
  static const uint8_t kLag = 99;
  static const uint8_t kWindow = 16;  // 4 h, used by the stuck-probe check
  static const uint8_t kSize = kLag + kWindow;
  static const uint16_t kMissing = 0xFFFF;
  void clear();
  void push(uint16_t adc);  // kMissing for no usable reading
  // Reading `ago` steps back (0 = latest). kMissing if unknown.
  uint16_t ago(uint8_t ago) const;
  // Forecast for `ahead` steps in the future (1..kLag): the reading one tidal day earlier.
  uint16_t forecast(uint8_t ahead) const;
  uint8_t count() const { return count_; }

 private:
  uint16_t buf_[kSize];
  uint8_t head_ = 0, count_ = 0;
};

struct Status {
  bool pump = false;
  Fault fault = kOk;
  bool faultLatched = false;     // needs a person to press reset
  bool ration = false;           // tank will run out before the next forecast fresh window
  bool calDue = false;           // weekly probe check is due
  float ecUs = -1;               // latest reading (-1 if the loop failed)
  int16_t nextFreshSteps = -1;   // steps until forecast fresh water; 0 = fresh now; -1 = none in 24 h
  int16_t freshStepsNext24h = -1;  // forecast fresh steps in the next 24 h (-1 = unknown)
};

class Controller {
 public:
  void begin(const Config& cfg);
  // One 15-minute step. probeAdc: raw ADC of the 4-20 mA loop. tankFraction: 0..1.
  const Status& step(uint16_t probeAdc, float tankFraction);
  // A step with no reading at all (replay data gap): pump off, memory marks the gap.
  const Status& skip(float tankFraction);
  void resetFault();  // operator checked the probe
  // Operator dipped the probe in the reference solution. Returns true if it read within tolerance.
  bool calibrate(uint16_t probeAdc);
  uint16_t stepsSinceCal() const { return stepsSinceCal_; }
  const Status& status() const { return st_; }
  const RiverMemory& memory() const { return mem_; }

 private:
  Fault detect(uint16_t adc);
  void tickCalibration();
  void resetFaultUnchecked();
  void updateForecast(float tankFraction);

  Config cfg_;
  RiverMemory mem_;
  Status st_;
  uint8_t goodSinceLoopFault_ = 0;
  uint16_t stepsSinceCal_ = 0;  // installation counts as a calibration
  uint16_t limitAdc_ = 0, startAdc_ = 0;
};

}  // namespace saltlock
