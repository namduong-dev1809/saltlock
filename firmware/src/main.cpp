// SaltLock firmware for an Arduino Uno (ATmega328P).
// Every SAMPLE_MS it reads the conductivity loop and the tank level, then lets
// saltlock::Controller decide whether the intake pump may run.
#include <Arduino.h>

#include "saltlock.h"

#ifndef SAMPLE_MS
#define SAMPLE_MS 900000UL  // 15 minutes; the browser demo build shortens this
#endif

const uint8_t PIN_PROBE = A0;   // 4-20 mA transmitter across 220 ohm
const uint8_t PIN_TANK = A1;    // tank level, 0 V empty .. 5 V full
const uint8_t PIN_RESET = 2;    // operator button: probe checked, clear fault
const uint8_t PIN_BUZZER = 3;
const uint8_t PIN_FAULT = 4;    // red
const uint8_t PIN_FRESH = 5;    // green: river is fresh now
const uint8_t PIN_RATION = 6;   // amber: tank runs out before the next fresh window
const uint8_t PIN_PUMP = 7;     // relay coil driver
const uint8_t PIN_CAL = 8;      // operator button: probe is in the 1413 uS/cm standard now

saltlock::Controller controller;
unsigned long lastSample = 0;
unsigned long steps = 0;

void setup() {
  pinMode(PIN_RESET, INPUT_PULLUP);
  pinMode(PIN_CAL, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_FAULT, OUTPUT);
  pinMode(PIN_FRESH, OUTPUT);
  pinMode(PIN_RATION, OUTPUT);
  pinMode(PIN_PUMP, OUTPUT);
  Serial.begin(115200);
  saltlock::Config cfg;  // defaults: 700 uS/cm limit, 1000 L tank, 10 L/h
  controller.begin(cfg);
  Serial.println(F("SaltLock ready"));
}

// Drive the relay and lights from the controller's status. Called after every sample and right
// after an operator action, so a failed check stops the pump now, not at the next sample.
void applyOutputs(const saltlock::Status& s) {
  digitalWrite(PIN_PUMP, s.pump);
  digitalWrite(PIN_FAULT, s.fault != saltlock::kOk);
  digitalWrite(PIN_BUZZER, s.fault != saltlock::kOk);
  digitalWrite(PIN_FRESH, s.nextFreshSteps == 0);
  // amber: steady = ration water; blinking each step = weekly probe check due
  digitalWrite(PIN_RATION, s.ration || (s.calDue && (steps & 1)));
}

void loop() {
  static bool resetWasDown = false, calWasDown = false;
  bool resetDown = digitalRead(PIN_RESET) == LOW;
  if (resetDown && !resetWasDown && controller.status().fault != saltlock::kOk) {
    controller.resetFault();  // refuses calibration faults: only a good check clears those
    Serial.println(controller.status().fault == saltlock::kOk ? F("fault reset by operator")
                                                              : F("reset refused: do the probe check"));
    applyOutputs(controller.status());
  }
  resetWasDown = resetDown;
  bool calDown = digitalRead(PIN_CAL) == LOW;
  if (calDown && !calWasDown) {
    bool ok = controller.calibrate(analogRead(PIN_PROBE));
    Serial.println(ok ? F("cal ok") : F("cal failed: clean or replace the probe"));
    applyOutputs(controller.status());
  }
  calWasDown = calDown;
  if (millis() - lastSample < SAMPLE_MS && steps > 0) return;
  lastSample = millis();

  uint16_t probe = analogRead(PIN_PROBE);
  float tank = analogRead(PIN_TANK) / 1023.0f;
  const saltlock::Status& s = controller.step(probe, tank);
  steps++;
  applyOutputs(s);

  // One line per step: the browser demo parses it, a person can read it.
  Serial.print(F("step=")); Serial.print(steps);
  Serial.print(F(" ec=")); Serial.print((long)s.ecUs);
  Serial.print(F(" tank=")); Serial.print((int)(tank * 100));
  Serial.print(F(" pump=")); Serial.print(s.pump);
  Serial.print(F(" fault=")); Serial.print(saltlock::faultName(s.fault));
  Serial.print(F(" next=")); Serial.print(s.nextFreshSteps);
  Serial.print(F(" fresh24=")); Serial.print(s.freshStepsNext24h);
  Serial.print(F(" ration=")); Serial.print(s.ration);
  Serial.print(F(" cal=")); Serial.println(s.calDue);
}
