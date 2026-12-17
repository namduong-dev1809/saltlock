// Load a USGS conductance series (iso_time<TAB>uS_cm rows) onto a regular 15-minute grid.
#pragma once
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <fstream>
#include <map>
#include <string>
#include <vector>

struct Series {
  long long t0 = 0;           // epoch seconds of the first slot (UTC)
  std::vector<float> ec;      // uS/cm, NaN where no reading fell in the slot
  size_t size() const { return ec.size(); }
  bool valid(size_t i) const { return !std::isnan(ec[i]); }
};

// "2024-01-01T00:15:00.000-05:00" -> epoch seconds (UTC). Returns -1 on error.
inline long long parseIso(const char* s) {
  int Y, M, D, h, m, sec, oh = 0, om = 0;
  char sign = '+';
  if (sscanf(s, "%d-%d-%dT%d:%d:%d", &Y, &M, &D, &h, &m, &sec) != 6) return -1;
  const char* tz = strpbrk(s + 19, "+-Z");
  if (tz && *tz != 'Z') {
    sign = *tz;
    sscanf(tz + 1, "%d:%d", &oh, &om);
  }
  struct tm t = {};
  t.tm_year = Y - 1900; t.tm_mon = M - 1; t.tm_mday = D;
  t.tm_hour = h; t.tm_min = m; t.tm_sec = sec;
  long long e = (long long)timegm(&t);
  long long off = (oh * 3600LL + om * 60LL) * (sign == '-' ? -1 : 1);
  return e - off;
}

inline Series loadSeries(const std::string& path, int stepSec = 900) {
  std::ifstream f(path);
  std::map<long long, std::pair<double, int>> slots;
  std::string line;
  while (std::getline(f, line)) {
    size_t tab = line.find('\t');
    if (tab == std::string::npos) continue;
    long long e = parseIso(line.c_str());
    if (e < 0) continue;
    double v = atof(line.c_str() + tab + 1);
    if (!(v >= 0)) continue;
    auto& s = slots[e / stepSec];
    s.first += v; s.second++;
  }
  Series out;
  if (slots.empty()) return out;
  long long a = slots.begin()->first, b = slots.rbegin()->first;
  out.t0 = a * stepSec;
  out.ec.assign((size_t)(b - a + 1), NAN);
  for (auto& kv : slots) out.ec[(size_t)(kv.first - a)] = (float)(kv.second.first / kv.second.second);
  return out;
}
