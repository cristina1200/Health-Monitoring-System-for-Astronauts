import { describe, expect, it } from 'vitest';
import { parseHeartRate, parsePlxContinuous, parsePlxSpotCheck, parseSfloat } from '@orbital/shared/ble';
import { CREW } from '@orbital/shared/crew';
import { parseWatchReading } from '../src/validation/watch';
import { LivePhysiology } from '../src/simulation/live';
import { PROFILES } from '../src/simulation/profiles';

const view = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe('Bluetooth heart rate (0x2A37)', () => {
  it('reads an 8-bit rate with no contact information', () => {
    expect(parseHeartRate(view([0x00, 72]))).toEqual({ bpm: 72, contact: null });
  });
  it('reads a 16-bit rate and skin contact when the device reports it', () => {
    expect(parseHeartRate(view([0x07, 0xb4, 0x00]))).toEqual({ bpm: 180, contact: true });
    expect(parseHeartRate(view([0x04, 60]))?.contact).toBe(false);
  });
  it('ignores implausible or truncated packets', () => {
    expect(parseHeartRate(view([0x00, 10]))).toBeNull();
    expect(parseHeartRate(view([0x01, 0xff]))).toBeNull(); // 16-bit format but only one value byte
    expect(parseHeartRate(view([0x00]))).toBeNull();
  });
});

describe('IEEE 11073 SFLOAT', () => {
  it('decodes signed exponent and mantissa', () => {
    expect(parseSfloat(0xf3cf)).toBeCloseTo(97.5); // exponent -1, mantissa 975
    expect(parseSfloat(0x0060)).toBe(96);
    expect(parseSfloat(0x0ffb)).toBe(-5); // 12-bit two's complement mantissa
  });
  it('returns null for the reserved values', () => {
    expect(parseSfloat(0x07ff)).toBeNull(); // NaN
    expect(parseSfloat(0x07fe)).toBeNull(); // +INF
    expect(parseSfloat(0x0802)).toBeNull(); // -INF
  });
});

describe('pulse oximeter (0x1822)', () => {
  it('reads SpO2 and pulse from the continuous measurement', () => {
    expect(parsePlxContinuous(view([0x00, 0x60, 0x00, 0x4b, 0x00]))).toEqual({ spo2: 96, pulseRate: 75 });
  });
  it('skips the timestamp in a spot-check measurement before reading the pulse', () => {
    const packet = [0x03, 0x60, 0x00, 0xe6, 0x07, 0x0b, 0x0f, 0x0c, 0x00, 0x00, 0x4b, 0x00];
    expect(parsePlxSpotCheck(view(packet))).toEqual({ spo2: 96, pulseRate: 75 });
  });
  it('rejects an SpO2 value that is not a number', () => {
    expect(parsePlxContinuous(view([0x00, 0xff, 0x07, 0x4b, 0x00]))).toBeNull();
  });
});

describe('watch readings (POST /api/watch/readings)', () => {
  const now = 1_700_000_000_000;
  it('refuses crew members without a watch and unknown ids', () => {
    expect(parseWatchReading({ astronautId: 'voss', bpm: 70 }, now)).toMatchObject({ ok: false, status: 400 });
    expect(parseWatchReading({ astronautId: 'nobody', bpm: 70 }, now)).toMatchObject({ ok: false, status: 400 });
  });
  it('refuses a missing or implausible heart rate', () => {
    expect(parseWatchReading({ astronautId: 'gen' }, now)).toMatchObject({ ok: false });
    expect(parseWatchReading({ astronautId: 'gen', bpm: 400 }, now)).toMatchObject({ ok: false });
  });
  it('stores a real, non-manual reading and keeps a valid SpO2', () => {
    const r = parseWatchReading({ astronautId: 'gen', bpm: 72.4, spo2: 96.04, activity: 'exercise' }, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event).toMatchObject({ type: 'hr_reading', astronautId: 'gen', bpm: 72, spo2: 96, activity: 'exercise', simulated: false, manual: false, ts: now });
    expect(r.event.author.name).toBe('Bluetooth watch');
  });
  it('drops an implausible SpO2 but keeps the heart rate, and defaults the activity to rest', () => {
    const r = parseWatchReading({ astronautId: 'gen', bpm: 80, spo2: 0, activity: 'dancing' }, now);
    expect(r.ok && r.event.spo2).toBeUndefined();
    expect(r.ok && r.event.activity).toBe('rest');
  });
});

describe('simulator and the watch profile', () => {
  it('Astronaut Gen is a crew member without simulated physiology', () => {
    const gen = CREW.find((c) => c.id === 'gen');
    expect(gen?.watch).toBe(true);
    expect(PROFILES.gen).toBeUndefined();
  });
  it('the simulator never produces readings for the watch profile', () => {
    const schedule = { enabled: false, firstDelayMs: 0, intervalMs: 600_000, rampMs: 1_000, holdMs: 1_000, recoverMs: 1_000 };
    const live = new LivePhysiology(PROFILES, schedule, () => 0.5);
    live.reset(0);
    const out = live.step(2_000, 2_000);
    expect(out.gen).toBeUndefined();
    expect(Object.keys(out).sort()).toEqual(['marchetti', 'menon', 'okafor', 'voss']);
  });
});
