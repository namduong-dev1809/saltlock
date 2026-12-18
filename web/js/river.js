// The world around the board: the probe's 4-20 mA loop, injected faults, and the tank.
// Constants match sim/replay.cpp so the browser and the native replay agree.
export const LIMIT_US = 700;
export const TANK_L = 1000;
export const DEMAND_LPH = 10;
export const PUMP_LPH = 1000;
export const STEP_H = 0.25;
export const CAL_STANDARD_US = 1413;

// Transmitter: 4 mA = 0 uS/cm, 20 mA = 10000 uS/cm, saturates at 20.5 mA; 220 ohm shunt.
export function usToVolts(us) {
  const mA = Math.min(4 + Math.max(0, us) * 16 / 10000, 20.5);
  return mA * 0.22;
}

export const FAULTS = {
  none: { label: 'Probe OK' },
  cut: { label: 'Cut the cable' },
  air: { label: 'Lift probe into air' },
  bucket: { label: 'Put probe in a bucket of tap water' },
  stuck: { label: 'Freeze the probe' },
  foul: { label: 'Foul the probe (reads 40% low)' },
};

export class Probe {
  constructor() { this.fault = 'none'; this.frozenUs = null; this.lastSeenUs = 0; }
  set(fault) {
    this.fault = fault;
    this.frozenUs = fault === 'stuck' ? this.lastSeenUs : null;
  }
  gain() { return this.fault === 'foul' ? 0.6 : 1; }
  // Volts at the ADC pin while the river is at `riverUs`.
  volts(riverUs) {
    let us;
    switch (this.fault) {
      case 'cut': return 0;
      case 'air': us = 5; break;
      case 'bucket': us = 250 + (Math.random() * 20 - 10); break;
      case 'stuck': us = this.frozenUs; break;
      default: us = riverUs * this.gain();
    }
    this.lastSeenUs = us;
    return usToVolts(us);
  }
  // Volts while the operator holds the probe in the reference solution.
  calVolts() { return this.fault === 'cut' ? 0 : usToVolts(CAL_STANDARD_US * this.gain()); }
}

export class Tank {
  constructor() { this.liters = TANK_L / 2; this.saltUsL = this.liters * 300; }
  get frac() { return this.liters / TANK_L; }
  get ec() { return this.liters > 1e-6 ? this.saltUsL / this.liters : 0; }
  get empty() { return this.liters < DEMAND_LPH * STEP_H; }
  // One 15-minute step. The pump runs the whole step after one reading, so the water drawn is
  // the river from this reading to the next (linear), as in sim/replay.cpp.
  // Returns liters pumped (and how many of them were salty).
  step(pump, riverUs, nextUs = riverUs) {
    const lo = Math.min(riverUs, nextUs), hi = Math.max(riverUs, nextUs);
    const saltyFrac = hi < LIMIT_US ? 0 : lo >= LIMIT_US ? 1 : (hi - LIMIT_US) / (hi - lo);
    let inL = 0;
    if (pump) {
      inL = Math.min(PUMP_LPH * STEP_H, TANK_L - this.liters);
      this.liters += inL;
      this.saltUsL += inL * (riverUs + nextUs) / 2;
    }
    const out = Math.min(DEMAND_LPH * STEP_H, this.liters);
    if (this.liters > 0) this.saltUsL *= (this.liters - out) / this.liters;
    this.liters -= out;
    return { inL, saltyL: inL * saltyFrac };
  }
}

// "step=12 ec=431 tank=62 pump=1 fault=OK next=0 fresh24=40 ration=0 cal=0"
export function parseStatus(line) {
  if (!line.startsWith('step=')) return null;
  const out = {};
  for (const m of line.matchAll(/(\w+)=([^=]+?)(?=\s\w+=|$)/g)) out[m[1]] = m[2].trim();
  return {
    step: +out.step, ec: +out.ec, tank: +out.tank, pump: out.pump === '1', fault: out.fault,
    next: +out.next, fresh24: +out.fresh24, ration: out.ration === '1', cal: out.cal === '1',
  };
}
