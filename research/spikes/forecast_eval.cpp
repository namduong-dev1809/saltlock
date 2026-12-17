// Spike: does the on-device tidal model forecast fresh/salty hours better than
// "same as one tidal day ago" persistence? Usage: forecast_eval LIMIT file.tsv...
#include <cstdio>

#include "tide_model.h"
#include "../../sim/series.h"

int main(int argc, char** argv) {
  float limit = atof(argv[1]);
  float ly = logf(limit);
  const int H = 96;    // forecast horizon: 24 h of 15-min steps
  const int LAG = 99;  // one lunar day = 24.84 h = 99.4 steps
  for (int a = 2; a < argc; a++) {
    Series s = loadSeries(argv[a]);
    if (s.size() < 2000) continue;
    size_t fresh = 0, n = 0;
    for (size_t i = 0; i < s.size(); i++)
      if (s.valid(i)) { n++; fresh += s.ec[i] < limit; }
    double ff = n ? (double)fresh / n : 0;
    if (ff < 0.1 || ff > 0.9) { fprintf(stderr, "%s skip ff=%.2f\n", argv[a], ff); continue; }  // only stations where the limit is crossed
    const float HL[3] = {3 * 24, 7 * 24, 14 * 24};
    saltlock::TideModel m[3];
    for (int j = 0; j < 3; j++) m[j].begin(0.25f, HL[j]);
    // predictors: 0 persist, 1 clim, 2-4 harmonic(hl), 5-7 harmonic+residual(hl), 8-10 persist+harmonic delta(hl)
    const int NP = 11;
    long ok[NP] = {0}, tot = 0;
    for (size_t t = 0; t < s.size(); t++) {
      bool v = s.valid(t);
      float y = v ? logf(fmaxf(s.ec[t], 1.0f)) : 0;
      for (int j = 0; j < 3; j++) m[j].step(v, y);
      if (t % 4 || !v || !m[0].ready() || t < (size_t)(LAG + 672) || t + H >= s.size()) continue;
      int fr = 0, nn = 0;
      for (size_t j = t - 672; j <= t; j++)
        if (s.valid(j)) { nn++; fr += s.ec[j] < limit; }
      bool clim = nn && fr * 2 >= nn;
      for (int k = 1; k <= H; k++) {
        size_t u = t + k, p = u - LAG;
        if (!s.valid(u) || !s.valid(p)) continue;
        bool truth = s.ec[u] < limit;
        float yp = logf(fmaxf(s.ec[p], 1.0f));
        ok[0] += ((yp < ly) == truth);
        ok[1] += (clim == truth);
        for (int j = 0; j < 3; j++) {
          float hk = m[j].predict(k);
          ok[2 + j] += ((hk < ly) == truth);
          float r = (y - m[j].predict(0)) * powf(0.99f, (float)k);
          ok[5 + j] += ((hk + r < ly) == truth);
          ok[8 + j] += ((yp + hk - m[j].predict(k - LAG) < ly) == truth);
        }
        tot++;
      }
    }
    if (!tot) { fprintf(stderr, "%s ff=%.2f tot=0\n", argv[a], ff); continue; }
    printf("%-22s fresh=%.2f", argv[a] + 9, ff);
    const char* nm[NP] = {"pers", "clim", "h3", "h7", "h14", "hr3", "hr7", "hr14", "pd3", "pd7", "pd14"};
    for (int j = 0; j < NP; j++) printf(" %s=%.3f", nm[j], (double)ok[j] / tot);
    printf("\n");
  }
}
