import { useCallback, useRef, useState } from 'react';
import { ApiError, type Machine } from '../lib/api';
import { useApi } from '../lib/ApiContext';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import { useRefresh } from '../lib/useRefresh';
import { PendingLabel, Skeleton } from './Skeleton';

function heartbeatLine(m: Machine): string {
  if (!m.last_heartbeat_at) return 'no heartbeat yet';
  const d = new Date(m.last_heartbeat_at);
  if (Number.isNaN(d.getTime())) return 'no heartbeat yet';
  return `last heartbeat ${d.toLocaleString()}`;
}

export function MachinesSection() {
  const api = useApi();
  const [machines, setMachines] = useState<Machine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const version = useRef(0);
  const deleting = useRef(false);

  const load = useCallback(async () => {
    if (deleting.current) return;
    const requestVersion = version.current;
    try {
      const next = await api.machines();
      if (version.current !== requestVersion) return;
      setMachines(next);
      setError(null);
    } catch (e) { if (version.current === requestVersion) setError(e instanceof ApiError ? e.code : 'network_error'); }
  }, [api]);

  useRefresh(load, 15000);

  const revoke = async (m: Machine) => {
    if (!window.confirm(`Revoke ${m.name}? Its key will stop working immediately.`)) return;
    version.current++;
    deleting.current = true;
    setRevoking(m.id);
    setError(null);
    try {
      await api.deleteMachine(m.id);
      setMachines((prev) => (prev ?? []).filter((x) => x.id !== m.id));
      window.dispatchEvent(new Event('aw:refresh'));
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'network_error');
    } finally {
      deleting.current = false;
      setRevoking(null);
    }
  };

  return (
    <section className="card" id="computers" tabIndex={-1} aria-label="Computers" aria-busy={machines === null && !error}>
      <div className="section-heading">
        <div><h2>Computers</h2><p className="muted small">The machines your agents call home.</p></div>
        <Link className="button icon-button" to="/connect" aria-label="Connect a computer"><Icon name="plus" /></Link>
      </div>
      {error && (
        <div role="alert" className="error-panel">
          <p>Couldn’t load or update computers: {error}</p>
          <button onClick={() => { setError(null); void load(); }}>Try again</button>
        </div>
      )}
      {machines === null ? (
        !error && <Skeleton label="Loading computers…" variant="list" />
      ) : machines.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><Icon name="computer" /></span>
          <strong>No computers connected.</strong>
          <p className="muted small">Install Snitch on your computer, then run<br /><code>snitch login</code></p>
          <Link className="text-link" to="/connect">Enter your connection code <Icon name="arrow" /></Link>
        </div>
      ) : (
        <ul className="machines">
          {machines.map((m) => (
            <li key={m.id} className="row">
              <div className="machine-info">
                <strong>{m.name}</strong> <span className="muted">{m.os}</span>
                <div className="muted small">
                  {heartbeatLine(m)}
                  {m.active_runs > 0 ? ` · ${m.active_runs} active run${m.active_runs === 1 ? '' : 's'}` : ''}
                </div>
              </div>
              <button onClick={() => revoke(m)} disabled={revoking === m.id} className="danger" aria-busy={revoking === m.id}>
                <PendingLabel pending={revoking === m.id} label="Revoking…">Revoke</PendingLabel>
              </button>
            </li>
          ))}
        </ul>
      )}
      <details className="computer-help">
        <summary>Computer setup instructions</summary>
        <p className="muted small">Run these commands in a terminal in your project. Approve the login code here when prompted.</p>
        <pre className="command-block"><code>{'npm install -g snitch-tool\nsnitch login\nsnitch init'}</code></pre>
        <p className="muted small">For alert delivery, run <code>snitch daemon</code> in a separate terminal. On macOS and Linux, <code>snitch install-service</code> prints instructions for setting up background delivery.</p>
        <p className="muted small">Already connected? Run <code>snitch test</code> on your computer to check delivery.</p>
      </details>
    </section>
  );
}
