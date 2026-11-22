import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { useApi } from '../lib/ApiContext';
import { useRefresh } from '../lib/useRefresh';
import { Skeleton } from './Skeleton';

interface FlagState {
  on: boolean;
}

function errorCategory(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  return 'network_error';
}

export function statusLine(state: FlagState | null): string {
  return state?.on ? 'Alerts on' : 'Alerts off';
}

export function NotificationsSection({ onChange }: { onChange?: () => void }) {
  const api = useApi();
  const [state, setState] = useState<FlagState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const version = useRef(0);
  const updating = useRef(false);

  const refresh = useCallback(async () => {
    if (updating.current) return;
    const requestVersion = version.current;
    try {
      const m = await api.me();
      if (version.current !== requestVersion) return;
      setState({ on: m.notify_on_phone });
      setLoadError(null);
    } catch (e) { if (version.current === requestVersion) setLoadError(errorCategory(e)); }
  }, [api]);
  useRefresh(refresh, 15000);

  // Server-pushed flag state (foreground state messages).
  useEffect(() => {
    const onFlagState = (e: Event) => {
      const s = (e as CustomEvent<{ on: boolean }>).detail;
      version.current++;
      setState({ on: s.on });
    };
    window.addEventListener('aw:flag-state', onFlagState);
    return () => window.removeEventListener('aw:flag-state', onFlagState);
  }, []);

  const toggle = useCallback(async () => {
    if (!state || sending) return;
    version.current++;
    updating.current = true;
    setSending(true);
    setSendError(null);
    try {
      const r = await api.setNotifications(!state.on);
      // The switch always displays the server's returned value.
      setState({ on: r.notify_on_phone });
      onChange?.();
    } catch (e) {
      setSendError(errorCategory(e));
    } finally {
      updating.current = false;
      setSending(false);
    }
  }, [api, state, sending, onChange]);

  return (
    <section className="card delivery-card" aria-label="Phone alerts" aria-busy={!state && !loadError}>
      <div className="row">
        <div>
          <h2>Phone alerts</h2>
          <p className={`status ${state?.on ? 'ok' : ''}`} data-testid="alert-status" role={state || loadError ? 'status' : undefined}>
            {loadError ? 'Alerts status unavailable' : state ? statusLine(state) : <Skeleton label="Loading phone alerts…" variant="text" />}
          </p>
        </div>
        <div className="switch-wrap">
          {sending && <Skeleton label="Updating phone alerts…" variant="text" />}
          <button
            role="switch"
            aria-checked={state?.on ?? false}
            aria-label="Phone alerts"
            aria-describedby="phone-alerts-help"
            aria-busy={sending}
            disabled={!state || sending}
            onClick={toggle}
            className={!state && !loadError ? 'switch skeleton-switch' : state?.on ? 'switch on' : 'switch'}
          >
            <span className="knob" />
          </button>
        </div>
      </div>
      <p className="muted small" id="phone-alerts-help">Send agent events to your registered browsers and phones. Turning this off keeps updates in your web inbox.</p>
      {loadError && (
        <div className="error-panel" role="alert">
          <p>Couldn&apos;t load alert state: {loadError}</p>
          <button onClick={() => { setLoadError(null); void refresh(); }}>Try again</button>
        </div>
      )}
      {sendError && (
        <p role="alert" className="error">
          Couldn&apos;t update phone alerts: {sendError}
        </p>
      )}
    </section>
  );
}
