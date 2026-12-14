'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { linkCommand } from '@/lib/live-overlay';

export type LiveFeed = { on: boolean; values: Record<string, number> | null; at: number; message: string | null; bridge: string | null };
const idle: LiveFeed = { on: false, values: null, at: 0, message: null, bridge: null };

/** Live view: opens the bridge's stream (a 2-minute pass from the server), keeps readings in memory only, and stops when the tab is hidden. */
export function useLiveStream() {
  const [feed, setFeed] = useState<LiveFeed>(idle);
  const source = useRef<EventSource | null>(null);
  const stop = useCallback(() => { source.current?.close(); source.current = null; setFeed(idle); }, []);
  const start = useCallback(async () => {
    if (source.current) return;
    setFeed({ ...idle, on: true, message: 'Connecting…' });
    try {
      const response = await fetch('/api/live/ticket', { method: 'POST' });
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again to use Live.' : 'Live view is unavailable.');
      const { url, bridge } = await response.json() as { url: string; bridge: string };
      const stream = new EventSource(url);
      source.current = stream;
      setFeed(f => ({ ...f, bridge, message: 'Linking to the inverter… this can take up to a minute.' }));
      stream.addEventListener('reading', event => {
        const data = (JSON.parse((event as MessageEvent).data) as { data?: Record<string, unknown> }).data ?? {};
        const values = Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
        setFeed(f => ({ ...f, on: true, values, at: Date.now(), message: null }));
      });
      // The pass is only valid for the first connection, so a dropped stream ends the session instead of retrying.
      stream.onerror = () => { stream.close(); source.current = null; setFeed(f => ({ ...idle, message: f.values ? 'Live stopped: connection lost.' : 'Could not reach the live stream.' })); };
    } catch (error) {
      setFeed({ ...idle, message: error instanceof Error ? error.message : 'Live view is unavailable.' });
    }
  }, []);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); source.current?.close(); source.current = null; };
  }, [stop]);
  return { feed, start, stop };
}

/** A pill above the energy scene: Go live, Linking, then a pulsing LIVE. Same control as the phone app. */
export function LivePill({ feed, onStart, onStop }: { feed: LiveFeed; onStart: () => void; onStop: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!feed.on) return;
    const tick = setInterval(() => setNow(Date.now()), 3000), wait = setTimeout(() => setWaited(true), 15000);
    return () => { clearInterval(tick); clearTimeout(wait); setWaited(false); };
  }, [feed.on]);
  const streaming = feed.on && feed.values !== null, quiet = streaming && now - feed.at > 20000;
  const label = streaming ? (quiet ? 'Waiting for the inverter… tap to stop' : 'LIVE · tap to stop') : feed.on ? 'Linking… up to a minute · tap to cancel' : 'Go live';
  const command = feed.bridge ? linkCommand(feed.bridge) : '';
  return (
    <div className={`live-control ${streaming ? 'is-live' : ''}`}>
      <button type="button" className={`live-pill ${streaming ? 'live' : feed.on ? 'linking' : ''}`} onClick={feed.on ? onStop : onStart}>
        <span className="live-pill-icon" aria-hidden="true" />
        {label}
      </button>
      {feed.message && !streaming && !feed.on && <p className="live-note" role="status">{feed.message}</p>}
      {feed.on && !streaming && waited && command && (
        <div className="live-help" role="status">
          <p>Still linking? A browser cannot link the inverter by itself. Open Photon on your phone at home and tap Go live, or paste this in Windows PowerShell on a home PC:</p>
          <code>{command}</code>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(command).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy command'}</button>
        </div>
      )}
    </div>
  );
}
