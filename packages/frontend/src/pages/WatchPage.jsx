import { useEffect, useRef, useState } from 'react';
import { bluetoothSupported, connectWatch, disconnectWatch, setActivity, useWatchLink, SEND_EVERY_MS } from '../lib/watchLink.js';
import { PULSE_BADGE, PULSE_LABEL, PULSE_NORMAL, pulseSentence, pulseStatus } from '../lib/pulse.js';
import { fmtTime } from '../lib/format.js';
import { useNow } from '../hooks/useNow.js';
import { LineChart, StatusPill } from '../components/ui.jsx';
import { isUnlocked, say, unlock } from '../lib/voice.js';

const ACTIVITIES = [['rest', 'Resting'], ['sleep', 'Sleeping'], ['work', 'Working'], ['exercise', 'Exercising']];
const FRESH_HR_MS = 8_000;          // the same freshness limit as the sender
const CHART_WINDOW_MS = 120_000;    // the live chart shows the last two minutes
const SPEAK_EVERY_MS = 30_000;      // the pulse is spoken at most every 30 s …
const SPEAK_CHANGE_GAP_MS = 10_000; // … or sooner when it crosses a limit, but never more often than every 10 s

/** Connects a Bluetooth watch to the crew member who has a watch configured, and shows its heart rate. */
export default function WatchPage({ crew, onOpenCrew }) {
  const w = useWatchLink();
  const now = useNow(1000);
  const supported = bluetoothSupported();
  const mine = w.astronautId === crew.id || w.astronautId === null;
  const hrFresh = !!w.hr && now - w.hr.at < FRESH_HR_MS;
  const connected = w.phase === 'connected';
  const status = { idle: 'advisory', connecting: 'advisory', connected: 'nominal', lost: 'warning', error: 'critical' }[w.phase] ?? 'advisory';
  const statusLabel = { idle: 'Not connected', connecting: 'Connecting', connected: 'Connected', lost: 'Disconnected', error: 'Problem' }[w.phase];
  const [voiceOn, setVoiceOn] = useState(true);
  const spoken = useRef({ at: 0, status: null }); // when the pulse was last spoken, and its status then

  // Speaks the pulse in English: as soon as a value arrives, then every 30 s, and sooner when it crosses a limit.
  useEffect(() => {
    if (!voiceOn || !connected || !hrFresh) return;
    const st = pulseStatus(w.hr.bpm);
    const since = now - spoken.current.at;
    const changed = st !== spoken.current.status;
    if (!(since >= SPEAK_EVERY_MS || (changed && since >= SPEAK_CHANGE_GAP_MS))) return;
    if (say(pulseSentence(w.hr.bpm))) spoken.current = { at: now, status: st };
  }, [now, voiceOn, connected, hrFresh, w.hr]);

  const onConnect = () => {
    unlock(); // the click is the permission the browser needs for speech
    spoken.current = { at: 0, status: null };
    void connectWatch(crew.id);
  };

  const sayNow = () => {
    if (!w.hr || !hrFresh) return;
    unlock();
    say(pulseSentence(w.hr.bpm), { force: true });
    spoken.current = { at: now, status: pulseStatus(w.hr.bpm) };
  };

  const st = hrFresh ? pulseStatus(w.hr.bpm) : null;
  const points = w.history
    .filter((s) => now - s.at <= CHART_WINDOW_MS)
    .map((s) => ({ x: s.at, y: s.bpm, label: fmtTime(s.at) }));

  return (
    <>
      <header className="page-head">
        <div>
          <div className="row"><h1>Bluetooth watch</h1><StatusPill status={status} label={statusLabel} /></div>
          <p>Connect a watch that broadcasts its heart rate over Bluetooth. Its heart rate goes to {crew.name} as it arrives.</p>
        </div>
      </header>

      <div className="two-col">
        <section className="card" aria-label="Connection">
          <div className="card-head"><h2>Connection</h2></div>
          <div className="card-body stack">
            {!supported && (
              <p className="warn-text">Bluetooth is not available in this browser. Open the console in Chrome or Edge on the laptop, at http://localhost:5173.</p>
            )}
            <div className="row">
              {!connected ? (
                <button type="button" className="btn primary" onClick={onConnect} disabled={!supported || w.phase === 'connecting'} data-testid="watch-connect">
                  {w.phase === 'connecting' ? 'Waiting for the watch…' : 'Connect watch'}
                </button>
              ) : (
                <button type="button" className="btn danger" onClick={disconnectWatch} data-testid="watch-disconnect">Disconnect</button>
              )}
            </div>
            {w.device && <p className="small"><b>Device:</b> {w.device}</p>}
            {w.found && (
              <ul className="small">
                <li>Heart-rate service: {w.found.heartRate ? 'offered' : 'not offered'}</li>
              </ul>
            )}
            <label className="small">
              Current activity (readings are compared with the person’s own history for the same activity)
              <select className="input" value={w.activity} onChange={(e) => setActivity(e.target.value)} data-testid="watch-activity">
                {ACTIVITIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="small row" style={{ alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} data-testid="watch-voice" />
              Speak the heart rate in English
            </label>
            {voiceOn && !isUnlocked() && <p className="small muted">The voice starts after your first click on this page.</p>}
            {w.error && <p className="err-text" role="alert" data-testid="watch-error">{w.error}</p>}
          </div>
        </section>

        <section className="card" aria-label="Heart rate">
          <div className="card-head">
            <h2>Heart rate</h2>
            {st ? <StatusPill status={PULSE_BADGE[st]} label={PULSE_LABEL[st]} /> : <StatusPill status="nodata" label="No data" />}
          </div>
          <div className="card-body stack">
            <div className="watch-value" data-testid="watch-bpm">{hrFresh ? Math.round(w.hr.bpm) : '–'}<small>bpm</small></div>
            <p className="small muted">
              Normal range {PULSE_NORMAL[0]}–{PULSE_NORMAL[1]} bpm. {w.hr ? `Last value ${fmtTime(w.hr.at)}.` : 'No value from the watch yet.'}
              {w.hr && w.hr.contact === false && ' The watch reports no skin contact.'}
              {' '}Sent to the server every {SEND_EVERY_MS / 1000} s.
            </p>
            <p className="small" data-testid="watch-sent">
              {w.sent} readings stored{w.lastSentAt ? `, last at ${fmtTime(w.lastSentAt)}` : ''}.
            </p>
            {w.sendError && <p className="err-text" role="alert">{w.sendError}</p>}
            <div className="row">
              <button type="button" className="btn" onClick={sayNow} disabled={!hrFresh} data-testid="watch-say">Say heart rate now</button>
              <button type="button" className="btn" onClick={onOpenCrew} disabled={!mine} data-testid="watch-open-crew">Open {crew.name}</button>
            </div>
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }} aria-label="Live heart rate chart">
        <div className="card-head">
          <h2>Live heart rate, last two minutes</h2>
          <p>Each point is one value from the watch as it arrives. The shaded band is the normal range.</p>
        </div>
        <div className="card-body">
          <LineChart points={points} band={PULSE_NORMAL} unit="bpm" height={260} decimals={0}
            emptyText="Waiting for the first heart-rate value from the watch."
            xLabel="Hover the chart for a value." />
        </div>
      </section>

      <section className="card" style={{ marginTop: 16 }} aria-label="Raw packets">
        <div className="card-head"><h2>Raw Bluetooth packets</h2><p>For checking a device. The last six packets, as bytes.</p></div>
        <div className="card-body">
          {w.raw.length === 0 ? <p className="small muted">No packets yet.</p> : (
            <ul className="watch-raw">
              {w.raw.map((p, i) => <li key={i}>{fmtTime(p.at)} · {p.kind} · <code>{p.hex}</code></li>)}
            </ul>
          )}
        </div>
      </section>

      <p className="note" style={{ marginTop: 16 }}>
        Works with a device that broadcasts the standard Bluetooth heart-rate service, such as many chest straps and some watches and bands
        (look for a “heart rate broadcast” option in its settings). Only the heart rate is read. Apple Watch, Samsung and Garmin are not required;
        their data normally goes through their phone app. Close the phone app’s Bluetooth connection to the watch first if it refuses to pair.
        This is a prototype: these readings are not medical measurements.
      </p>
    </>
  );
}
