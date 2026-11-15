// The link to a Bluetooth watch, kept outside React so it survives page changes.
// Web Bluetooth works in Chrome and Edge only, on localhost or https. Nothing here computes health data:
// the browser forwards the measured heart rate to POST /api/watch/readings, and the server evaluates it.
// Only the heart rate is read. Oxygen saturation and the other signals are not requested from the watch.
import { useSyncExternalStore } from 'react';
import { BLE, bleUuid, parseHeartRate, toHex } from '@orbital/shared/ble';

export const SEND_EVERY_MS = 1000;
const HR_FRESH_MS = 8_000;       // a heart rate older than this is not sent
export const HISTORY_MAX = 240;  // the last four minutes of values, kept for the live chart

const initial = {
  phase: 'idle',          // idle | connecting | connected | lost | error
  astronautId: null,
  device: null,
  found: null,            // { heartRate } for the service the watch offers
  error: null,
  hr: null,               // { bpm, contact, at }
  history: [],            // { bpm, at }, oldest first, for the live chart
  activity: 'rest',
  sent: 0,
  lastSentAt: null,
  sendError: null,
  raw: [],                // latest packets, for diagnostics
};
let state = initial;
let link = null;            // { device } while connected
let timer = null;
const listeners = new Set();
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

export function useWatchLink() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export const bluetoothSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

export function setActivity(activity) { set({ activity }); }

/** Asks the user to choose a nearby device, then subscribes to its standard heart-rate characteristic. */
export async function connectWatch(astronautId) {
  if (!bluetoothSupported()) {
    set({ phase: 'error', error: 'Bluetooth is not available here. Use Chrome or Edge on the laptop, opened at http://localhost:5173.' });
    return;
  }
  if (link) disconnectWatch();
  set({ phase: 'connecting', astronautId, error: null, found: null, hr: null, history: [], sendError: null, raw: [] });

  let device;
  try {
    device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true, // many watches do not advertise the heart-rate service, so they would be hidden by a filter
      optionalServices: [bleUuid(BLE.heartRateService)],
    });
  } catch (e) {
    set({ phase: 'idle', error: e.name === 'NotFoundError' ? 'No device was chosen.' : `Bluetooth: ${e.message}` });
    return;
  }

  const onLost = () => {
    if (!link || link.device !== device) return; // a disconnect we asked for
    link = null;
    stopSender();
    set({ phase: 'lost', error: 'The watch disconnected. Press “Connect watch” to pair it again.' });
  };
  device.addEventListener('gattserverdisconnected', onLost);

  try {
    const server = await device.gatt.connect();
    const offered = (await server.getPrimaryServices()).map((s) => s.uuid);
    const found = { heartRate: offered.includes(bleUuid(BLE.heartRateService)) };
    if (!found.heartRate) {
      device.gatt.disconnect();
      set({ phase: 'error', device: device.name || 'Unnamed device', found,
        error: 'This device does not offer the standard heart-rate Bluetooth service, so the browser cannot read it. See the notes below.' });
      return;
    }

    link = { device };
    const service = await server.getPrimaryService(bleUuid(BLE.heartRateService));
    const ch = await service.getCharacteristic(bleUuid(BLE.heartRateMeasurement));
    ch.addEventListener('characteristicvaluechanged', (e) => {
      const view = e.target.value;
      const at = Date.now();
      const sample = parseHeartRate(view);
      const patch = { raw: [{ at, kind: 'heart rate', hex: toHex(view) }, ...state.raw].slice(0, 6) };
      if (sample) {
        patch.hr = { ...sample, at };
        patch.history = [...state.history, { bpm: sample.bpm, at }].slice(-HISTORY_MAX);
      }
      set(patch);
    });
    await ch.startNotifications();

    set({ phase: 'connected', device: device.name || 'Unnamed device', found });
    startSender();
  } catch (e) {
    link = null;
    set({ phase: 'error', error: `Could not read the watch: ${e.message}` });
  }
}

export function disconnectWatch() {
  const current = link;
  link = null;
  stopSender();
  if (current?.device.gatt?.connected) current.device.gatt.disconnect();
  set({ phase: 'idle', error: null });
}

function startSender() {
  stopSender();
  timer = setInterval(sendLatest, SEND_EVERY_MS);
}

function stopSender() {
  if (timer) clearInterval(timer);
  timer = null;
  lastAttemptAt = 0;
}

let lastAttemptAt = 0;

async function sendLatest() {
  const now = Date.now();
  if (now - lastAttemptAt < SEND_EVERY_MS - 100) return; // a late timer must not send twice in a row
  const { hr, activity, astronautId } = state;
  if (!hr || now - hr.at > HR_FRESH_MS) return; // no recent heart rate from the watch
  const body = { astronautId, bpm: hr.bpm, activity };
  lastAttemptAt = now;
  try {
    const res = await fetch('/api/watch/readings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) {
      set({ sent: state.sent + 1, lastSentAt: now, sendError: null });
    } else if (res.status !== 429) {
      const j = await res.json().catch(() => ({}));
      set({ sendError: j.error ?? `HTTP ${res.status}` });
    }
  } catch {
    set({ sendError: 'The server is not reachable. Readings are not stored until it is back.' });
  }
}
