#include "tide_model.h"

#include <math.h>

namespace saltlock {

namespace {
const float kTwoPi = 6.28318531f;
// Angular speeds in degrees per hour (Schureman): M2, S2, K1, O1, M4.
const float kSpeedDeg[TideModel::kConstituents] = {28.9841042f, 30.0f, 15.0410686f, 13.9430356f,
                                                   57.9682084f};
const float kRidge = 1e-2f;  // keeps the system solvable before a full spring-neap cycle

inline uint8_t idx(uint8_t r, uint8_t c) { return r * (r + 1) / 2 + c; }  // r >= c

float wrap(float p) {
  p = fmodf(p, kTwoPi);
  return p < 0 ? p + kTwoPi : p;
}
}  // namespace

void TideModel::begin(float stepHours, float halfLifeHours) {
  stepHours_ = stepHours;
  lambda_ = powf(0.5f, stepHours / halfLifeHours);
  for (uint8_t i = 0; i < kConstituents; i++) phase_[i] = 0;
  for (uint8_t i = 0; i < kPacked; i++) A_[i] = 0;
  for (uint8_t i = 0; i < kParams; i++) b_[i] = coef_[i] = 0;
  sse_ = weight_ = hoursSeen_ = 0;
  sinceSolve_ = 0;
  fitted_ = false;
}

void TideModel::features(const float* phase, float* x) const {
  x[0] = 1.0f;
  for (uint8_t i = 0; i < kConstituents; i++) {
    x[1 + 2 * i] = cosf(phase[i]);
    x[2 + 2 * i] = sinf(phase[i]);
  }
}

void TideModel::step(bool valid, float y) {
  if (valid) {
    float x[kParams];
    features(phase_, x);
    if (fitted_) {  // one-step-ahead residual, before this sample is learned
      float yhat = 0;
      for (uint8_t i = 0; i < kParams; i++) yhat += x[i] * coef_[i];
      float e = y - yhat;
      sse_ = lambda_ * sse_ + e * e;
      weight_ = lambda_ * weight_ + 1.0f;
    }
    for (uint8_t r = 0; r < kParams; r++) {
      b_[r] = lambda_ * b_[r] + x[r] * y;
      for (uint8_t c = 0; c <= r; c++) A_[idx(r, c)] = lambda_ * A_[idx(r, c)] + x[r] * x[c];
    }
    hoursSeen_ += stepHours_;
    if (++sinceSolve_ >= 4 || !fitted_) {
      sinceSolve_ = 0;
      fitted_ = solve() || fitted_;
    }
  }
  for (uint8_t i = 0; i < kConstituents; i++)
    phase_[i] = wrap(phase_[i] + kSpeedDeg[i] * (kTwoPi / 360.0f) * stepHours_);
}

// Cholesky solve of (A + ridge I) coef = b, on a packed copy.
bool TideModel::solve() {
  float L[kPacked];
  for (uint8_t i = 0; i < kPacked; i++) L[i] = A_[i];
  for (uint8_t i = 0; i < kParams; i++) L[idx(i, i)] += kRidge;
  for (uint8_t j = 0; j < kParams; j++) {
    float d = L[idx(j, j)];
    for (uint8_t k = 0; k < j; k++) d -= L[idx(j, k)] * L[idx(j, k)];
    if (d <= 0) return false;
    d = sqrtf(d);
    L[idx(j, j)] = d;
    for (uint8_t i = j + 1; i < kParams; i++) {
      float s = L[idx(i, j)];
      for (uint8_t k = 0; k < j; k++) s -= L[idx(i, k)] * L[idx(j, k)];
      L[idx(i, j)] = s / d;
    }
  }
  float z[kParams];
  for (uint8_t i = 0; i < kParams; i++) {  // L z = b
    float s = b_[i];
    for (uint8_t k = 0; k < i; k++) s -= L[idx(i, k)] * z[k];
    z[i] = s / L[idx(i, i)];
  }
  for (int8_t i = kParams - 1; i >= 0; i--) {  // L' coef = z
    float s = z[i];
    for (uint8_t k = i + 1; k < kParams; k++) s -= L[idx(k, i)] * coef_[k];
    coef_[i] = s / L[idx(i, i)];
  }
  return true;
}

float TideModel::predict(int16_t ahead) const {
  // phase_ already points at the next step, so ahead=1 uses it unchanged.
  float p[kConstituents];
  for (uint8_t i = 0; i < kConstituents; i++)
    p[i] = wrap(phase_[i] + kSpeedDeg[i] * (kTwoPi / 360.0f) * stepHours_ * (float)(ahead - 1));
  float x[kParams];
  features(p, x);
  float y = 0;
  for (uint8_t i = 0; i < kParams; i++) y += x[i] * coef_[i];
  return y;
}

float TideModel::residualStd() const { return weight_ > 0 ? sqrtf(sse_ / weight_) : 1e9f; }

}  // namespace saltlock
