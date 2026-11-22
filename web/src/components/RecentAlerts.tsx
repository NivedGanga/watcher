import { Link } from 'react-router-dom';
import type { AlertItem } from '../lib/alerts';
import { Icon } from './Icon';
import { PendingLabel, Skeleton } from './Skeleton';

function timeOf(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const eventLabels: Record<string, string> = {
  question: 'Question', failed: 'Failed', timed_out: 'Timed out', done: 'Completed',
  stalled: 'Stalled', host_silent: 'Computer silent', grouped: 'Grouped', group_closed: 'Group closed',
};

export function AlertContent({ alert }: { alert: AlertItem }) {
  return <>
    <div className="event-topline">
      <span className={`badge type-${alert.event_type}`}>{eventLabels[alert.event_type] ?? alert.event_type.replace(/_/g, ' ')}</span>
      <time className="muted small" dateTime={alert.timestamp}>{timeOf(alert.timestamp)}</time>
    </div>
    <div className="event-meta"><strong>{alert.agent}</strong><span className="muted">on {alert.host}</span></div>
    <div className="summary">{alert.summary}</div>
  </>;
}

export function RecentAlerts({ alerts, history = false, error, loading, onRetry, onMarkRead, saving }: {
  alerts: AlertItem[];
  history?: boolean;
  error: boolean;
  loading: boolean;
  onRetry: () => void;
  onMarkRead?: (ids: string[]) => void;
  saving?: boolean;
}) {
  if (!history && !loading && !error && alerts.length === 0) return null;
  return (
    <section className="card" aria-label={history ? 'Notification history' : 'Notifications'} aria-busy={loading}>
      <div className="section-heading">
        <div>
          <h2>{history ? 'Previous updates' : 'Notifications'}</h2>
          <p className="muted small">{history ? 'Your latest 50 events, including questions and updates you’ve read.' : 'Unread updates on this device.'}</p>
        </div>
        {!history && alerts.length > 0 && <span className="count">{alerts.length}</span>}
      </div>
      {!history && alerts.length > 1 && <button className="link" disabled={saving} aria-busy={saving} onClick={() => onMarkRead?.(alerts.map((a) => a.event_id))}><PendingLabel pending={!!saving} label="Saving read status…">Mark all read</PendingLabel></button>}
      {error && <div className="error-panel" role="alert"><p>Couldn’t load notifications. Check your connection and try again.</p><button onClick={onRetry} disabled={loading}>Try again</button></div>}
      {loading ? <Skeleton label="Loading notifications…" variant="list" /> : alerts.length === 0 ? history && !error && (
        <div className="empty-state"><span className="empty-icon"><Icon name="activity" /></span><strong>No activity yet.</strong><p className="muted small">Updates will appear here when your agents have news.</p></div>
      ) : (
        <ul className="alerts">
          {alerts.map((a) => (
            <li key={a.event_id}>
              <AlertContent alert={a} />
              {a.event_type === 'question' && <Link to={`/?alert=${encodeURIComponent(a.event_id)}`}>View question</Link>}
              {!history && <button className="link" disabled={saving} aria-busy={saving} onClick={() => onMarkRead?.([a.event_id])}><PendingLabel pending={!!saving} label="Saving read status…">Mark read</PendingLabel><span className="sr-only">: {a.summary}</span></button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
