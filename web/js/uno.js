// Runs the real SaltLock firmware (.hex from PlatformIO) on an emulated ATmega328P.
import {
  CPU, avrInstruction, AVRTimer, timer0Config, AVRUSART, usart0Config,
  AVRIOPort, portBConfig, portDConfig, AVRADC, adcConfig, PinState,
} from '../vendor/avr8js/index.js';

const FREQ = 16e6;

export function parseHex(text) {
  const prog = new Uint8Array(0x8000);
  for (const line of text.split('\n')) {
    if (line[0] !== ':') continue;
    const n = parseInt(line.substr(1, 2), 16);
    const addr = parseInt(line.substr(3, 4), 16);
    const type = parseInt(line.substr(7, 2), 16);
    if (type !== 0) continue;
    for (let i = 0; i < n; i++) prog[addr + i] = parseInt(line.substr(9 + i * 2, 2), 16);
  }
  return prog;
}

export class Uno {
  constructor(hexText) {
    this.cpu = new CPU(new Uint16Array(parseHex(hexText).buffer));
    this.timer0 = new AVRTimer(this.cpu, timer0Config);
    this.usart = new AVRUSART(this.cpu, usart0Config, FREQ);
    this.portB = new AVRIOPort(this.cpu, portBConfig);
    this.portD = new AVRIOPort(this.cpu, portDConfig);
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.onLine = () => {};
    let buf = '';
    this.usart.onByteTransmit = (b) => {
      const c = String.fromCharCode(b);
      if (c === '\n') { this.onLine(buf.trim()); buf = ''; } else buf += c;
    };
    // Buttons use INPUT_PULLUP: released = high. Without this the firmware sees them held down.
    this.portD.setPin(2, true);  // D2 reset
    this.portB.setPin(0, true);  // D8 cal
  }

  // Run for `ms` of emulated time.
  run(ms) {
    const end = this.cpu.cycles + (ms / 1000) * FREQ;
    while (this.cpu.cycles < end) {
      avrInstruction(this.cpu);
      this.cpu.tick();
    }
  }

  setAnalog(channel, volts) { this.adc.channelValues[channel] = volts; }

  // Arduino pin number -> high?
  pin(n) {
    const port = n < 8 ? this.portD : this.portB;
    return port.pinState(n < 8 ? n : n - 8) === PinState.High;
  }

  press(n, down) {
    if (n < 8) this.portD.setPin(n, !down); else this.portB.setPin(n - 8, !down);
  }
}
