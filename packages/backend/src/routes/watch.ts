/** Readings from the Bluetooth watch page. They enter the same live state as the other sensor readings. */
import { Router } from 'express';
import { parseWatchReading } from '../validation/watch';
import type { ConsoleState } from '../state/console-state';

/** At most two accepted readings per second per crew member: a misbehaving page cannot flood the journal, and a late browser timer is tolerated. */
const MIN_INTERVAL_MS = 500;

export function watchRoutes(state: ConsoleState) {
  const r = Router();
  const lastAccepted = new Map<string, number>();

  r.post('/watch/readings', (req, res) => {
    const now = Date.now();
    const parsed = parseWatchReading(req.body ?? {}, now);
    if (!parsed.ok) return res.status(parsed.status).json({ error: parsed.error });
    const id = parsed.event.astronautId;
    if (now - (lastAccepted.get(id) ?? 0) < MIN_INTERVAL_MS) return res.status(429).json({ error: 'too many readings: send at most two per second' });
    lastAccepted.set(id, now);
    state.record(parsed.event);
    res.json({ ok: true, ts: parsed.event.ts });
  });
  return r;
}
