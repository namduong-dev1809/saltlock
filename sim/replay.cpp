// Replays real USGS conductance through the SaltLock firmware core and baselines.
// Usage: replay LIMIT_US file.tsv... > results.json
// Per station it reports (1) a clean year: salty liters pumped, empty-tank hours,
// forecast accuracy, false fault trips; (2) probe faults injected into real data.
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <random>
#include <string>
#include <vector>

#include "../firmware/src/saltlock.h"
#include "series.h"

using namespace saltlock;

struct Sim {
  float tankL = 1000, demandLph = 10, pumpLph = 1000;
  float stepH = 0.25f;
};

struct Tank {
  double liters = 500, saltUsL = 0;  // salt = sum(EC * liters), so EC of the tank = salt / liters
  double ec() const { return liters > 1e-6 ? saltUsL / liters : 0; }
};

// Advance the tank one step. Returns liters pumped.
static double tankStep(Tank& k, const Sim& s, bool pump, float riverEc) {
  double in = 0;
  if (pump && !std::isnan(riverEc)) {
    in = std::min<double>(s.pumpLph * s.stepH, s.tankL - k.liters);
    k.liters += in;
    k.saltUsL += in * riverEc;
  }
  double out = std::min<double>(s.demandLph * s.stepH, k.liters);
  if (k.liters > 0) k.saltUsL *= (k.liters - out) / k.liters;
  k.liters -= out;
  return in;
}

struct Metrics {
  double pumped = 0, salty = 0, emptyH = 0, overLimitH = 0, knownH = 0, usableH = 0;
};

static void account(Metrics& m, const Sim& s, const Tank& k, double in, float riverEc, float limit) {
  if (std::isnan(riverEc)) return;
  m.knownH += s.stepH;
  m.pumped += in;
  if (riverEc >= limit) m.salty += in;
  if (k.liters < s.demandLph * s.stepH) m.emptyH += s.stepH;
  bool empty = k.liters < s.demandLph * s.stepH;
  if (!empty && k.ec() >= limit) m.overLimitH += s.stepH;
  if (!empty && k.ec() < limit) m.usableH += s.stepH;  // water in the tank you can use
}

// The operator does the weekly check as soon as the device asks. `calAdc` is what the probe
// reads in the 1413 uS/cm standard (-1: a healthy probe reads it correctly).
static void operatorCheck(Controller& c, const Config& cfg, int calAdc = -1) {
  if (c.stepsSinceCal() >= cfg.calDueSteps)
    c.calibrate(calAdc < 0 ? usToAdc(cfg.calStandardUs) : (uint16_t)calAdc);
}

// Clean data only: after a (false) latched alarm the operator looks at the probe within
// 12 hours, finds nothing wrong and presses RESET. `lockedSteps` counts time locked.
static void operatorReset(Controller& c, int& lockedSteps) {
  if (!c.status().faultLatched) { lockedSteps = 0; return; }
  if (++lockedSteps >= 48) { c.resetFault(); lockedSteps = 0; }
}

// Ordinary automatic pump: refills the tank when it drops below 90%, ignores salt.
static bool floatSwitch(bool on, float frac) { return on ? frac < 0.98f : frac < 0.9f; }

// SaltLock's veto alone (no watchdog): used to show what the watchdog adds.
struct VetoOnly {
  bool on = false;
  bool step(float ec, float frac, float limit) {
    if (std::isnan(ec)) return on = false;
    on = on ? (ec < limit && frac < 0.98f) : (ec < 0.9f * limit && frac < 0.95f);
    return on;
  }
};

enum FaultKind { kFStuck, kFBucket, kFAir, kFOpen, kFDrift, kFaultKinds };
static const char* kFaultNames[] = {"stuck", "bucket", "air", "open", "drift"};
// 48 h for faults the watchdog sees at once; 14 days for the ones only the weekly check can catch.
static const int kWindowSteps[] = {1344, 192, 192, 192, 1344};

// Fouling: the probe loses half its reading over 14 days.
static float driftGain(int dt) { return 1.0f - 0.5f * std::min(1.0f, dt / 1344.0f); }

// What the probe reports during an injected fault. Returns ADC counts.
static uint16_t faultyAdc(int kind, float trueEc, uint16_t lastAdc, int dt, std::mt19937& rng) {
  std::uniform_real_distribution<float> u(-1, 1);
  switch (kind) {
    case kFStuck: return lastAdc;
    case kFBucket: return usToAdc(250 + 10 * u(rng));  // tap water in a bucket
    case kFAir: return usToAdc(5 + 5 * u(rng));
    case kFOpen: return 0;
    case kFDrift: return usToAdc(trueEc * driftGain(dt));
  }
  return 0;
}

int main(int argc, char** argv) {
  if (argc < 3) { fprintf(stderr, "usage: replay LIMIT [--dropout-from X] [--dropout-ratio R] file.tsv...\n"); return 1; }
  const float limit = atof(argv[1]);
  Sim sim;
  Config cfg;
  int firstFile = 2;
  while (firstFile + 1 < argc && strncmp(argv[firstFile], "--", 2) == 0) {
    if (!strcmp(argv[firstFile], "--dropout-ratio")) cfg.dropoutRatio = atof(argv[firstFile + 1]);
    else if (!strcmp(argv[firstFile], "--dropout-from")) cfg.dropoutFromLimits = atof(argv[firstFile + 1]);
    else { fprintf(stderr, "unknown option %s\n", argv[firstFile]); return 1; }
    firstFile += 2;
  }
  cfg.limitUs = limit;
  cfg.tankLiters = sim.tankL;
  cfg.demandLitersPerHour = sim.demandLph;
  const uint16_t startAdc = usToAdc(limit * cfg.startFraction);

  printf("{\"limitUs\":%g,\"tankL\":%g,\"demandLph\":%g,\"pumpLph\":%g,\"dropoutRatio\":%g,\"dropoutFromLimits\":%g,\"stations\":[\n", limit,
         sim.tankL, sim.demandLph, sim.pumpLph, cfg.dropoutRatio, cfg.dropoutFromLimits);
  bool firstStation = true;
  for (int a = firstFile; a < argc; a++) {
    Series s = loadSeries(argv[a]);
    if (s.size() < 96 * 30) continue;
    std::string site = argv[a];
    site = site.substr(site.find_last_of('/') + 1);
    site = site.substr(0, site.find('.'));

    // ---- clean pass ----
    Controller ctl;
    ctl.begin(cfg);
    Tank kS, kF;
    bool fOn = false;
    Metrics mS, mF;
    long fcOk = 0, fcTot = 0, majOk = 0;
    std::vector<long> trips;
    Fault prevFault = kOk;
    int lockedS = 0;
    long tripKinds[16] = {0};
    // ration: episodes and empty-tank onsets for SaltLock
    long rationEpisodes = 0, rationThenEmpty = 0, emptyOnsets = 0, emptyWarned = 0;
    double leadSumH = 0;
    long rationStart = -1, lastRationEnd = -100000;
    bool wasEmpty = false;
    std::vector<std::pair<Controller, Tank>> snaps;
    std::vector<size_t> snapAt;
    std::mt19937 rng(std::hash<std::string>{}(site) & 0xffffffff);
    std::uniform_int_distribution<size_t> pick(96 * 3, s.size() - 96 * 15);
    std::vector<size_t> inject;
    for (int i = 0; i < 20; i++) inject.push_back(pick(rng));
    std::sort(inject.begin(), inject.end());
    size_t nextInject = 0;

    for (size_t t = 0; t < s.size(); t++) {
      while (nextInject < inject.size() && inject[nextInject] == t) {
        snaps.push_back({ctl, kS});
        snapAt.push_back(t);
        nextInject++;
      }
      float ec = s.ec[t];
      float frac = (float)(kS.liters / sim.tankL);
      operatorCheck(ctl, cfg);
      operatorReset(ctl, lockedS);
      const Status& st = std::isnan(ec) ? ctl.skip(frac) : ctl.step(usToAdc(ec), frac);
      if (st.fault != kOk && prevFault == kOk) { trips.push_back((long)t); tripKinds[st.fault]++; }
      prevFault = st.fault;
      double in = tankStep(kS, sim, st.pump, ec);
      account(mS, sim, kS, in, ec, limit);

      fOn = !std::isnan(ec) && floatSwitch(fOn, (float)(kF.liters / sim.tankL));
      in = tankStep(kF, sim, fOn, ec);
      account(mF, sim, kF, in, ec, limit);

      // ration warning bookkeeping
      bool empty = kS.liters < sim.demandLph * sim.stepH;
      if (st.ration && rationStart < 0) { rationStart = (long)t; rationEpisodes++; }
      if (empty && !wasEmpty) {
        emptyOnsets++;
        if (rationStart >= 0 && (long)t - rationStart >= 4) {
          emptyWarned++;
          leadSumH += ((long)t - rationStart) * sim.stepH;
        }
        if (rationStart >= 0 || (long)t - lastRationEnd <= 96) rationThenEmpty++;
      }
      if (!st.ration && rationStart >= 0) { lastRationEnd = (long)t; rationStart = -1; }
      wasEmpty = empty;

      // forecast check, hourly, once the device has a tidal day of memory
      if (t % 4 == 0 && st.fault == kOk && ctl.memory().count() >= RiverMemory::kLag && t + 96 < s.size()) {
        int fr = 0, nn = 0;
        for (size_t j = t >= 672 ? t - 672 : 0; j <= t; j++)
          if (s.valid(j)) { nn++; fr += s.ec[j] < limit * cfg.startFraction; }
        bool maj = nn && fr * 2 >= nn;
        for (uint8_t k = 1; k <= 96; k++) {
          uint16_t f = ctl.memory().forecast(k);
          if (f == RiverMemory::kMissing || !s.valid(t + k)) continue;
          bool truth = s.ec[t + k] < limit * cfg.startFraction;
          fcOk += ((f < startAdc) == truth);
          majOk += (maj == truth);
          fcTot++;
        }
      }
    }

    // ---- fault injection: restart from each snapshot with a broken probe ----
    struct FaultStats { long n = 0, detected = 0; double latencySumH = 0, saltyWith = 0, saltyWithout = 0, saltyClean = 0; };
    FaultStats fs[kFaultKinds];
    for (size_t i = 0; i < snaps.size(); i++) {
      for (int kind = 0; kind < kFaultKinds; kind++) {
        Controller c = snaps[i].first;
        Tank kw = snaps[i].second, kwo = snaps[i].second, kc = snaps[i].second;
        Controller clean = snaps[i].first;
        VetoOnly veto;
        size_t t0 = snapAt[i];
        uint16_t lastAdc = c.memory().ago(0);
        if (lastAdc == RiverMemory::kMissing) lastAdc = usToAdc(300);
        FaultStats& f = fs[kind];
        f.n++;
        long firstFault = -1;
        for (int dt = 0; dt < kWindowSteps[kind] && t0 + dt < s.size(); dt++) {
          float ec = s.ec[t0 + dt];
          int calAdc = kind == kFStuck ? lastAdc : kind == kFOpen ? 0
                       : kind == kFDrift ? usToAdc(cfg.calStandardUs * driftGain(dt)) : -1;
          operatorCheck(c, cfg, calAdc);
          operatorCheck(clean, cfg);
          if (std::isnan(ec)) {  // no ground truth: keep time moving, count nothing
            c.skip((float)(kw.liters / sim.tankL));
            clean.skip((float)(kc.liters / sim.tankL));
            continue;
          }
          uint16_t adc = faultyAdc(kind, ec, lastAdc, dt, rng);
          float seenEc = milliampsToUs(adcToMilliamps(adc));
          const Status& st = c.step(adc, (float)(kw.liters / sim.tankL));
          if (st.fault != kOk && firstFault < 0) firstFault = dt;
          double in = tankStep(kw, sim, st.pump, ec);
          if (ec >= limit) f.saltyWith += in;
          bool vo = veto.step(adcToMilliamps(adc) <= 3.6f ? NAN : seenEc, (float)(kwo.liters / sim.tankL), limit);
          in = tankStep(kwo, sim, vo, ec);
          if (ec >= limit) f.saltyWithout += in;
          const Status& sc = clean.step(usToAdc(ec), (float)(kc.liters / sim.tankL));
          in = tankStep(kc, sim, sc.pump, ec);
          if (ec >= limit) f.saltyClean += in;
        }
        if (firstFault >= 0) { f.detected++; f.latencySumH += firstFault * sim.stepH; }
      }
    }

    // ---- tank size sweep (empty hours for SaltLock vs float) ----
    const float sizes[] = {250, 500, 1000, 2000};
    double emptyBySize[4];
    for (int z = 0; z < 4; z++) {
      Sim sz = sim;
      sz.tankL = sizes[z];
      Config cz = cfg;
      cz.tankLiters = sizes[z];
      Controller c;
      c.begin(cz);
      Tank k;
      k.liters = sizes[z] / 2;
      Metrics m;
      int lockedZ = 0;
      for (size_t t = 0; t < s.size(); t++) {
        float ec = s.ec[t];
        float frac = (float)(k.liters / sz.tankL);
        operatorCheck(c, cz);
        operatorReset(c, lockedZ);
        const Status& st = std::isnan(ec) ? c.skip(frac) : c.step(usToAdc(ec), frac);
        double in = tankStep(k, sz, st.pump, ec);
        account(m, sz, k, in, ec, limit);
      }
      emptyBySize[z] = m.emptyH;
    }

    size_t valid = 0, fresh = 0;
    for (size_t i = 0; i < s.size(); i++)
      if (s.valid(i)) { valid++; fresh += s.ec[i] < limit; }

    printf("%s{\"site\":\"%s\",\"steps\":%zu,\"valid\":%zu,\"freshFrac\":%.4f,", firstStation ? "" : ",\n",
           site.c_str(), s.size(), valid, valid ? (double)fresh / valid : 0);
    firstStation = false;
    auto pm = [](const char* name, const Metrics& m) {
      printf("\"%s\":{\"pumpedL\":%.0f,\"saltyL\":%.0f,\"emptyH\":%.2f,\"tankOverLimitH\":%.2f,\"usableH\":%.2f,\"knownH\":%.2f},",
             name, m.pumped, m.salty, m.emptyH, m.overLimitH, m.usableH, m.knownH);
    };
    pm("saltlock", mS);
    pm("floatSwitch", mF);
    printf("\"forecast\":{\"n\":%ld,\"acc\":%.4f,\"majorityAcc\":%.4f},", fcTot,
           fcTot ? (double)fcOk / fcTot : 0, fcTot ? (double)majOk / fcTot : 0);
    printf("\"ration\":{\"episodes\":%ld,\"followedByEmpty\":%ld,\"emptyOnsets\":%ld,\"warnedOnsets\":%ld,\"meanLeadH\":%.2f},",
           rationEpisodes, rationThenEmpty, emptyOnsets, emptyWarned, emptyWarned ? leadSumH / emptyWarned : 0);
    printf("\"falseTrips\":[");
    for (size_t i = 0; i < trips.size(); i++) printf("%s%ld", i ? "," : "", trips[i]);
    printf("],\"falseTripKinds\":{");
    for (int k = 1, n = 0; k <= kCalOverdue; k++)
      if (tripKinds[k]) printf("%s\"%s\":%ld", n++ ? "," : "", faultName((Fault)k), tripKinds[k]);
    printf("},\"t0\":%lld,\"emptyHBySize\":{\"250\":%.2f,\"500\":%.2f,\"1000\":%.2f,\"2000\":%.2f},", s.t0,
           emptyBySize[0], emptyBySize[1], emptyBySize[2], emptyBySize[3]);
    printf("\"faults\":{");
    for (int k = 0; k < kFaultKinds; k++)
      printf("%s\"%s\":{\"n\":%ld,\"detected\":%ld,\"meanLatencyH\":%.2f,\"saltyLWith\":%.0f,\"saltyLWithout\":%.0f,\"saltyLNoFault\":%.0f}",
             k ? "," : "", kFaultNames[k], fs[k].n, fs[k].detected,
             fs[k].detected ? fs[k].latencySumH / fs[k].detected : 0, fs[k].saltyWith, fs[k].saltyWithout,
             fs[k].saltyClean);
    printf("}}");
    fflush(stdout);
  }
  printf("\n]}\n");
}
