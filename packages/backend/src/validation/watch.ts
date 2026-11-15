/**
 * Validates one reading sent by the Bluetooth watch page (POST /api/watch/readings) and turns it into an
 * event. Only crew members marked `watch` accept these readings; the simulator never writes them.
 * The stored event is a real measurement (`simulated: false`) and an automatic sensor reading (`manual: false`),
 * so it feeds the health engine but does not appear as a crew entry in the timeline.
 */
import { CREW_BY_ID } from '@orbital/shared/crew';
import type { Activity, HrReading } from '@orbital/shared/types';
import { watchAuthor } from '../util/authors';
import { newId } from '../util/ids';

const ACTIVITIES: Activity[] = ['sleep', 'rest', 'work', 'exercise'];

export type WatchParsed = { ok: true; event: HrReading } | { ok: false; status: number; error: string };

export function parseWatchReading(b: Record<string, any>, now = Date.now()): WatchParsed {
  const fail = (status: number, error: string): WatchParsed => ({ ok: false, status, error });
  const crew = typeof b.astronautId === 'string' ? CREW_BY_ID[b.astronautId] : undefined;
  if (!crew) return fail(400, 'unknown crew member');
  if (!crew.watch) return fail(400, 'this crew member has no Bluetooth watch configured');

  const bpm = Number(b.bpm);
  if (!Number.isFinite(bpm) || bpm < 25 || bpm > 250) return fail(400, 'heart rate must be between 25 and 250 bpm');

  // SpO2 is optional: an implausible value is dropped, the heart-rate reading is still kept.
  const spo2 = b.spo2 === undefined || b.spo2 === null ? NaN : Number(b.spo2);
  const activity: Activity = ACTIVITIES.includes(b.activity) ? b.activity : 'rest';

  return {
    ok: true,
    event: {
      id: newId(), ts: now, astronautId: crew.id, author: watchAuthor(crew.id), simulated: false,
      type: 'hr_reading', bpm: Math.round(bpm), activity, manual: false,
      ...(Number.isFinite(spo2) && spo2 >= 50 && spo2 <= 100 ? { spo2: Math.round(spo2 * 10) / 10 } : {}),
    },
  };
}
