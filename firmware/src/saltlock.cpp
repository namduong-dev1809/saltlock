#include "saltlock.h"

namespace saltlock {

namespace {
const float kLoopOpenMa = 3.6f;
const float kLoopHighMa = 21.0f;
const float kSaturationMa = 20.5f;
const float kDryUs = 20.0f;
const uint8_t kHorizon = 96;  // forecast 24 h ahead
const uint8_t kClearAfter = 4;  // good readings needed before a loop/dry fault clears itself

uint16_t span(const RiverMemory& m, uint8_t from, uint8_t n, bool* complete) {
  uint16_t lo = 0xFFFF, hi = 0;
  *complete = true;
  for (uint8_t i = 0; i < n; i++) {
    uint16_t v = m.ago(from + i);
    if (v == RiverMemory::kMissing) { *complete = false; return 0; }
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo;
}
}  // namespace

uint16_t usToAdc(float us) {
  float mA = 4.0f + (us < 0 ? 0 : us) * (16.0f / kFullScale);
  if (mA > kSaturationMa) mA = kSaturationMa;
  float adc = mA / 1000.0f * kShuntOhms / kAdcVref * 1023.0f + 0.5f;
  return adc > 1023 ? 1023 : (uint16_t)adc;
}

const char* faultName(Fault f) {
  switch (f) {
    case kOk: return "OK";
    case kLoopOpen: return "LOOP OPEN";
    case kLoopHigh: return "LOOP HIGH";
    case kStuck: return "PROBE STUCK";
    case kDropout: return "PROBE DROPOUT";
    case kDry: return "PROBE DRY";
    case kCalFail: return "CAL FAILED";
    case kCalOverdue: return "CAL OVERDUE";
  }
  return "?";
}

// ---- RiverMemory ----
void RiverMemory::clear() {
  for (uint8_t i = 0; i < kSize; i++) buf_[i] = kMissing;
  head_ = count_ = 0;
}

void RiverMemory::push(uint16_t adc) {
  head_ = (uint8_t)((head_ + 1) % kSize);
  buf_[head_] = adc;
  if (count_ < kSize) count_++;
}

uint16_t RiverMemory::ago(uint8_t n) const {
  if (n >= count_) return kMissing;
  return buf_[(head_ + kSize - n) % kSize];
}

uint16_t RiverMemory::forecast(uint8_t ahead) const {
  if (ahead < 1 || ahead > kLag) return kMissing;
  uint8_t n = kLag - ahead;
  uint16_t v = ago(n);
  if (v == kMissing && n > 0) v = ago(n - 1);  // tolerate one missing slot
  if (v == kMissing) v = ago(n + 1);
  return v;
}

// ---- Controller ----
void Controller::begin(const Config& cfg) {
  cfg_ = cfg;
  mem_.clear();
  st_ = Status();
  goodSinceLoopFault_ = 0;
  stepsSinceCal_ = 0;
  limitAdc_ = usToAdc(cfg.limitUs);
  startAdc_ = usToAdc(cfg.limitUs * cfg.startFraction);
}

void Controller::resetFault() {
  if (st_.fault == kCalFail || st_.fault == kCalOverdue) return;  // only a good calibration clears these
  st_.fault = kOk;
  st_.faultLatched = false;
}

bool Controller::calibrate(uint16_t adc) {
  float us = milliampsToUs(adcToMilliamps(adc));
  float err = (us - cfg_.calStandardUs) / cfg_.calStandardUs;
  bool ok = err <= cfg_.calTolerance && err >= -cfg_.calTolerance;
  if (ok) {
    stepsSinceCal_ = 0;
    st_.calDue = false;
    if (st_.fault == kCalFail || st_.fault == kCalOverdue) resetFaultUnchecked();
  } else {
    st_.fault = kCalFail;
    st_.faultLatched = true;
    st_.pump = false;
  }
  return ok;
}

void Controller::resetFaultUnchecked() {
  st_.fault = kOk;
  st_.faultLatched = false;
}

Fault Controller::detect(uint16_t adc) {
  float mA = adcToMilliamps(adc);
  if (mA <= kLoopOpenMa) return kLoopOpen;
  if (mA >= kLoopHighMa) return kLoopHigh;
  if (milliampsToUs(mA) < kDryUs) return kDry;
  // Dropout: the previous reading was clearly salty and this one is fresh and far lower.
  uint16_t prev = mem_.ago(0);
  if (prev != RiverMemory::kMissing) {
    float prevUs = milliampsToUs(adcToMilliamps(prev));
    float us = milliampsToUs(mA);
    if (prevUs >= cfg_.dropoutFromLimits * cfg_.limitUs && us < cfg_.limitUs &&
        us * cfg_.dropoutRatio < prevUs)
      return kDropout;
  }
  // Stuck: last 4 h frozen (this reading included) while the same 4 h one tidal day ago moved.
  if (mem_.count() >= RiverMemory::kSize - 1) {
    bool okNow, okPast;
    uint16_t lo = adc, hi = adc;
    okNow = true;
    for (uint8_t i = 0; i < RiverMemory::kWindow - 1; i++) {
      uint16_t v = mem_.ago(i);
      if (v == RiverMemory::kMissing) { okNow = false; break; }
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    // The past window is one tidal day before the current one: ago(kLag-1 .. kLag+kWindow-2).
    uint16_t past = span(mem_, RiverMemory::kLag - 1, RiverMemory::kWindow, &okPast);
    if (okNow && okPast && hi - lo <= cfg_.stuckMaxSpan && past >= cfg_.stuckMinPastSpan)
      return kStuck;
  }
  return kOk;
}

const Status& Controller::step(uint16_t adc, float tank) {
  tickCalibration();
  Fault f = detect(adc);
  bool loopLike = (f == kLoopOpen || f == kLoopHigh || f == kDry);

  if (st_.faultLatched) {
    // Stuck/dropout need a person: keep the pump locked, keep recording.
  } else if (f != kOk) {
    st_.fault = f;
    st_.faultLatched = !loopLike;
    goodSinceLoopFault_ = 0;
  } else if (st_.fault != kOk) {  // a loop/dry fault clears after a few good readings
    if (++goodSinceLoopFault_ >= kClearAfter) st_.fault = kOk;
  }

  bool usable = !loopLike;
  // A reading that tripped stuck/dropout is not stored as river data.
  mem_.push(usable && f == kOk ? adc : RiverMemory::kMissing);
  st_.ecUs = usable ? milliampsToUs(adcToMilliamps(adc)) : -1;

  if (st_.fault != kOk) {
    st_.pump = false;
  } else if (st_.pump) {
    st_.pump = adc < limitAdc_ && tank < cfg_.tankFullAt;
  } else {
    st_.pump = adc < startAdc_ && tank < cfg_.tankStartBelow;
  }
  updateForecast(tank);
  return st_;
}

void Controller::tickCalibration() {
  if (stepsSinceCal_ < 0xFFFF) stepsSinceCal_++;
  st_.calDue = stepsSinceCal_ >= cfg_.calDueSteps;
  if (stepsSinceCal_ >= cfg_.calLockSteps && st_.fault != kCalFail) {
    st_.fault = kCalOverdue;
    st_.faultLatched = true;
  }
}

const Status& Controller::skip(float tank) {
  tickCalibration();
  mem_.push(RiverMemory::kMissing);
  st_.ecUs = -1;
  st_.pump = false;
  updateForecast(tank);
  return st_;
}

void Controller::updateForecast(float tank) {
  st_.nextFreshSteps = -1;
  st_.freshStepsNext24h = -1;
  st_.ration = false;
  if (mem_.count() < RiverMemory::kLag) return;  // needs one full tidal day of history
  int16_t known = 0, fresh = 0, first = -1;
  for (uint8_t k = 1; k <= kHorizon; k++) {
    uint16_t v = mem_.forecast(k);
    if (v == RiverMemory::kMissing) continue;
    known++;
    if (v < startAdc_) {
      fresh++;
      if (first < 0) first = k;
    }
  }
  if (known < kHorizon / 2) return;  // too many gaps to say anything
  bool freshNow = st_.fault == kOk && st_.ecUs >= 0 && st_.ecUs < cfg_.limitUs * cfg_.startFraction;
  st_.nextFreshSteps = freshNow ? 0 : first;
  st_.freshStepsNext24h = fresh;
  float hoursLeft = tank * cfg_.tankLiters / cfg_.demandLitersPerHour;
  float hoursToFresh = st_.nextFreshSteps < 0 ? 24.0f : st_.nextFreshSteps / 4.0f;
  st_.ration = !freshNow && hoursLeft < hoursToFresh;
}

}  // namespace saltlock
