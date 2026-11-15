# Connecting a Bluetooth watch

The test profile **Astronaut Gen** can receive its heart rate from a real Bluetooth device instead of the
simulator. The browser reads the device, and the server stores and evaluates the readings the same way as
the simulated crew data (but marked as real, not simulated).

> This is a hackathon prototype. Readings from a consumer device are not validated and are not a medical
> measurement. Do not use them to make health decisions.

## What is read

Only the **heart rate**, from the standard Bluetooth Heart Rate service. Oxygen saturation (SpO₂), blood
pressure, core temperature and breathing rate are not requested from the watch. Consumer watches usually do
not expose them over a standard Bluetooth service, so the console does not show them for Astronaut Gen.

## Which devices work

The browser can only read devices that offer the **standard heart-rate service**:

| Device | Works | Notes |
|---|---|---|
| Chest strap (for example Polar, Wahoo, Coospo and similar) | yes | The simplest choice. Usually no app is needed to broadcast. |
| Watch or band with a **heart-rate broadcast** option | yes | Look for "Heart rate broadcast", "HR broadcast" or "Bluetooth heart rate" in the device settings or manual. The Huawei Watch Fit 5 Pro has this option. |
| Device with its own protocol only (many budget bands) | no | The browser cannot read them. Reading them would need reverse engineering of the manufacturer's protocol. |

Apple Watch, Samsung Galaxy Watch and Garmin are not required. Their health data normally travels through
their phone app, and a browser on a laptop cannot read it directly. Whether a given model can also broadcast
a standard heart-rate signal depends on the model: check its manual.

The console shows what the device offers after you connect: "Heart-rate service: offered / not offered".
The page also lists the last six raw Bluetooth packets, so a new device can be checked by eye.

## Requirements

- A laptop with Bluetooth Low Energy (most Windows laptops have it, including Asus).
- **Chrome or Microsoft Edge** on that laptop. Web Bluetooth is not available in Firefox or Safari.
- The console opened at `http://localhost:5173` (development) or `http://localhost:3001` (`npm start`).
  Web Bluetooth only runs on `localhost` or over `https`. To use the console from another computer, serve it
  over https.
- For the spoken readout: an English voice installed on the computer (Windows includes one). Speech runs on
  the device, without internet.

## Use it

1. Start the console: `npm install`, then `npm run dev`.
2. Turn on the device's heart-rate broadcast option and keep it close to the laptop.
3. Open the **Bluetooth watch** tab and press **Connect watch**. Choose the device in the browser's list.
4. Choose the current activity (resting, sleeping, working, exercising). The heart rate is compared with the
   person's own history for the same activity, so choose the activity honestly.
5. Watch the page: the heart rate in large figures, its status against the normal range (55–100 bpm), a live
   chart of the last two minutes, and the spoken readout in English.

The spoken readout says, in English, for example "Heart rate is within normal limits. 79 beats per minute."
It speaks when the watch connects, every 30 seconds, and sooner when the heart rate crosses a limit. Turn it
off with **Speak the heart rate in English**. **Say heart rate now** speaks the current value at once.
Browsers allow sound only after a click on the page, so the voice starts after the first click.

The connection stays open when you move between screens. **Disconnect** stops it.

## How the data flows

```
watch ──Bluetooth──▶ browser (Chrome/Edge)  ──POST /api/watch/readings──▶ server
                     reads the heart rate,                               validates it, stores it
                     shows it live, sends                                (author "Bluetooth watch",
                     once per second                                      simulated: false, manual: false),
                                                                          evaluates it, pushes the result
                                                                          to every screen
```

- The browser only reads the value and forwards it. Every status and alert is computed on the server.
- The live chart and the spoken readout use the values as they arrive in the browser, not the server copy.
- The server accepts at most two readings per second for a crew member. A heart rate older than 8 s is not
  sent.
- Readings from the watch are **not** timeline entries: they do not appear as crew entries in the timeline.
- If the watch stops sending for 20 s (the sensor timeout), the readings turn grey ("No data"), as for any sensor.

## What is shown

- **Heart rate** in the crew screen and on the watch page, with its normal range (55–100 bpm), status and
  charts.
- **Personal comparison** (a heart rate that differs from the person's own history for the same activity)
  needs several days of readings. Until then the console reports that the history is insufficient.
- The **blood tests** section says that no tests are attributed to this profile. The NASA data belongs to other
  people and is not shown for Astronaut Gen.
- **Reset the demo scenario** (in Simulation) removes the watch readings too, because it regenerates the journal.

## Troubleshooting

| Symptom | What to do |
|---|---|
| "Bluetooth is not available here" | Open the console in Chrome or Edge at `http://localhost:…`. |
| The device does not appear in the list | Put it in pairing or broadcast mode, turn Bluetooth on in Windows, and move it closer. Close the phone app's connection to it if it has one. |
| "does not offer the standard heart-rate … service" | The device uses its own protocol. Try a chest strap or a device with a heart-rate broadcast option. |
| Readings stop after a while | Keep the device awake and within a few metres. Press Connect again. The page reports "Disconnected" when the link drops. |
| "The server is not reachable" | Check that `npm run dev` (or `npm start`) is running. Readings are not stored while the server is down. |
| No spoken readout | Click once on the page, check that "Speak the heart rate in English" is ticked, and check that Windows has an English voice. |

## Limitations

- Only the standard heart-rate service is read. No vendor app data (sleep, steps, stress, SpO₂) is read.
- The accuracy of consumer heart-rate sensors is not validated for this use.
- There is no authentication: anyone who can open the console can connect a device to the profile.
- The Astronaut Gen profile has placeholder details (no birth date, no blood type, a test mission). Edit
  `packages/shared/src/crew.ts` to change them.
