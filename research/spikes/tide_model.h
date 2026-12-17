// Tidal harmonic model of log(conductance), fitted on-device by exponentially
// weighted least squares. Small enough for an ATmega328P (about 640 bytes).
#pragma once
#include <stdint.h>

namespace saltlock {

class TideModel {
 public:
  // Constituents: M2, S2, K1, O1, M4.
  static const uint8_t kConstituents = 5;
  static const uint8_t kParams = 2 * kConstituents + 1;
  static const uint8_t kPacked = kParams * (kParams + 1) / 2;

  // stepHours: time between samples. halfLifeHours: how fast old data is forgotten.
  void begin(float stepHours, float halfLifeHours);

  // Feed the sample taken at the current step, then advance one step.
  // Pass valid=false for a missing or rejected reading: time still advances.
  void step(bool valid, float y);

  // Predicted y, `ahead` steps after the most recent step() call (ahead may be <= 0 to look back).
  float predict(int16_t ahead) const;

  bool ready() const { return fitted_ && hoursSeen_ >= minHours_; }
  float residualStd() const;
  float hoursSeen() const { return hoursSeen_; }

 private:
  void features(const float* phase, float* x) const;
  bool solve();

  float stepHours_ = 0.25f;
  float lambda_ = 1.0f;
  float phase_[kConstituents] = {0};
  float A_[kPacked] = {0};  // packed lower triangle of X'WX
  float b_[kParams] = {0};  // X'Wy
  float coef_[kParams] = {0};
  float sse_ = 0, weight_ = 0;  // weighted residual stats (one-step-ahead)
  float hoursSeen_ = 0;
  float minHours_ = 72;  // need about three days before trusting a forecast
  uint8_t sinceSolve_ = 0;
  bool fitted_ = false;
};

}  // namespace saltlock
