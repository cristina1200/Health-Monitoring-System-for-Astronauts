/**
 * Readings from a Bluetooth Low Energy (BLE) device, parsed from the standard GATT profiles only:
 *  - Heart Rate Service (0x180D), Heart Rate Measurement characteristic (0x2A37);
 *  - Pulse Oximeter Service (0x1822), PLX Spot-Check (0x2A5E) and PLX Continuous (0x2A5F) measurements.
 *
 * Many watches and bands use a manufacturer protocol instead and expose none of these services; those
 * cannot be read from a browser. The parsers return null for anything they do not understand, so a
 * malformed packet is ignored rather than stored.
 */

export const BLE = {
  heartRateService: 0x180d,
  heartRateMeasurement: 0x2a37,
  pulseOximeterService: 0x1822,
  plxSpotCheck: 0x2a5e,
  plxContinuous: 0x2a5f,
} as const;

/** Full 128-bit form of a 16-bit Bluetooth SIG UUID (the form Web Bluetooth compares against). */
export const bleUuid = (short: number): string => `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

export interface HeartRateSample {
  bpm: number;
  /** true: the sensor touches the skin; false: supported but no skin contact; null: the device does not report contact */
  contact: boolean | null;
}

/** Heart Rate Measurement: a flags byte, then the rate as uint8 or uint16 (flag bit 0), with skin contact in bits 1–2. */
export function parseHeartRate(view: DataView): HeartRateSample | null {
  if (view.byteLength < 2) return null;
  const flags = view.getUint8(0);
  const wide = (flags & 0x01) !== 0;
  if (wide && view.byteLength < 3) return null;
  const bpm = wide ? view.getUint16(1, true) : view.getUint8(1);
  if (!(bpm >= 25 && bpm <= 250)) return null;
  const contactBits = (flags >> 1) & 0x03; // 0b11 supported and detected, 0b10 supported but not detected, 0 or 1 not supported
  return { bpm, contact: contactBits === 0b11 ? true : contactBits === 0b10 ? false : null };
}

/** IEEE 11073 16-bit SFLOAT: 4-bit signed exponent, 12-bit signed mantissa. Reserved values give null. */
export function parseSfloat(raw: number): number | null {
  const m = raw & 0x0fff;
  if (m >= 0x07fe && m <= 0x0802) return null; // NaN, +INF, -INF, NRes and reserved values
  const mantissa = m >= 0x0800 ? m - 0x1000 : m;
  const e = raw >> 12;
  const exponent = e >= 0x8 ? e - 0x10 : e;
  return mantissa * 10 ** exponent;
}

export interface OximeterSample {
  /** blood oxygen saturation, %, one decimal */
  spo2: number;
  /** pulse rate, bpm, if the device sends it */
  pulseRate: number | null;
}

function oximeterSample(spo2Raw: number, pulseRaw: number | null): OximeterSample | null {
  const spo2 = parseSfloat(spo2Raw);
  if (spo2 === null || !(spo2 >= 50 && spo2 <= 100)) return null;
  const pulse = pulseRaw === null ? null : parseSfloat(pulseRaw);
  return {
    spo2: Math.round(spo2 * 10) / 10,
    pulseRate: pulse !== null && pulse >= 25 && pulse <= 250 ? Math.round(pulse) : null,
  };
}

/** PLX Continuous Measurement: a flags byte, then SpO2 and pulse rate as SFLOAT values (optional fields follow). */
export function parsePlxContinuous(view: DataView): OximeterSample | null {
  if (view.byteLength < 5) return null;
  return oximeterSample(view.getUint16(1, true), view.getUint16(3, true));
}

/** PLX Spot-Check Measurement: a flags byte, SpO2, then an optional 7-byte timestamp and an optional pulse rate. */
export function parsePlxSpotCheck(view: DataView): OximeterSample | null {
  if (view.byteLength < 3) return null;
  const flags = view.getUint8(0);
  let pos = 3;
  if (flags & 0x01) pos += 7; // timestamp present
  const hasPulse = (flags & 0x02) !== 0 && view.byteLength >= pos + 2;
  return oximeterSample(view.getUint16(1, true), hasPulse ? view.getUint16(pos, true) : null);
}

/** Hexadecimal dump of a packet, shown on the watch page so a new device can be checked by eye. */
export function toHex(view: DataView): string {
  return Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), (b) => b.toString(16).padStart(2, '0')).join(' ');
}
