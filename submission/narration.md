# SaltLock narration (en-US-AndrewNeural). One section per recorded scene.

## 1 · Hook
This pump just refused to run. Someone dropped its salt probe into a bucket of tap water, and the controller noticed. On twenty real tidal rivers last year, an ordinary float switch pump filled tanks with over one million liters of salty water. SaltLock, ninety eight percent less.

## 2 · What it is
SaltLock is a pump controller for families who draw water from a river that turns salty with the tide. What you see is the real Arduino Uno firmware, running on an emulated chip in the browser, fed with real fifteen minute readings from a US Geological Survey gauge.

## 3 · Veto and forecast
Take a family filling a thousand liter tank from the Cooper River in South Carolina. Twice a day, the tide pushes salt upstream. The dark line is what the probe tells the Uno. Green bands are the pump running, only while the river is under seven hundred microsiemens. The dashed line is the forecast. Tides repeat every twenty four hours and fifty minutes, so the Uno reads tomorrow from yesterday, and tells the family when fresh water comes back. Next to it, the same tank with a float switch pump. It stays full, and full of salt.

## 4 · Watchdog
A controller is only as honest as its probe. Cut the cable, and the current loop drops under three point six milliamps. The pump locks, and unlocks when the signal returns. Drop the probe in tap water while the river is salty. Real water cannot turn fresh in fifteen minutes, so the pump locks, and stays locked until someone checks the probe and presses reset. Slow fouling looks just like a river getting fresher, so no software can see it. Once a week, the owner dips the probe in a standard solution. A fouled probe fails the check, and the pump locks.

## 5 · Results
The thresholds were tuned on twenty rivers. Every number here comes from twenty others, over all of twenty twenty four. Sixteen thousand liters of salty water, against more than a million. Usable water for twice as many hours. The cost is real. In long salty spells, SaltLock leaves the tank empty instead of salty, and the amber ration light warned ahead in ninety of ninety four of those times. Faults injected into the real data: a cut cable, a probe in air, and fouling are caught almost every time. A probe in tap water is caught only when the river was salty.

## 6 · How it is built
One C plus plus file, compiled three ways: for the Uno, for forty two unit checks, and for a replay over every reading. A full tidal day of readings fits in about two hundred bytes of RAM.

## 7 · Close
The data are from US rivers, and the hardware is emulated. The places that need this most, like the Mekong Delta, are next. SaltLock. Pump fresh water, or do not pump.
