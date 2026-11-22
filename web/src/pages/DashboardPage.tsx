import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { useAlerts } from '../lib/alerts';
import { useApi } from '../lib/ApiContext';
import {
  listenForeground,
  registerPushServiceWorker,
  seenPingOnceADay,
  pushSupport,
} from '../lib/push';
import type { AlertData } from '../shared/awsw';
import { NotificationsSection } from '../components/NotificationsSection';
import { BrowserCard } from '../components/BrowserCard';
import { AlertContent, RecentAlerts } from '../components/RecentAlerts';
import { MachinesSection } from '../components/MachinesSection';
import { AccountSection } from '../components/AccountSection';
import { InstallSection } from '../components/InstallButton';
import { QuestionDetail, QuestionsSection } from '../components/QuestionsSection';
import { Icon } from '../components/Icon';
import { SetupSection } from '../components/SetupSection';
import { useSetup } from '../lib/useSetup';
import { useInbox } from '../lib/useInbox';
import { useRefresh } from '../lib/useRefresh';
import type { Question } from '../lib/api';
import { PendingLabel, Skeleton } from '../components/Skeleton';

export function DashboardPage() {
  const { add, seed, alerts } = useAlerts();
  const api = useApi();
  const { pathname } = useLocation();
  const settings = pathname === '/settings';
  const history = pathname === '/history';
  const setup = useSetup();
  const inbox = useInbox();
  const [pendingQuestions, setPendingQuestions] = useState<Question[] | null>(null);
  const [params] = useSearchParams();
  const openedAlert = params.get('alert');
  const selectedEvent = alerts.find((a) => a.event_id === openedAlert);
  const openedEvent = alerts.find((a) => a.event_id === openedAlert && a.event_type !== 'question');
  const unread = alerts.filter((a) => !inbox.readIds?.includes(a.event_id) &&
    (a.event_type !== 'question' || (pendingQuestions !== null && !pendingQuestions.some((q) => q.question_id === a.event_id))));
  const markQuestionRead = useCallback((id: string) => { void inbox.markRead([id]); }, [inbox.markRead]);
  const [historyError, setHistoryError] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const result = await api.recentEvents(50);
      seed(result.events);
      setHistoryError(false);
    } catch {
      seed([]);
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  }, [api, seed]);

  useRefresh(loadHistory, 10000);
  const retryHistory = () => { setHistoryLoading(true); void loadHistory(); };

  useEffect(() => {
    document.getElementById('page-title')?.focus();
    if (pathname !== '/') setPendingQuestions(null);
  }, [pathname]);

  useEffect(() => {
    if (pushSupport() === 'ok') {
      registerPushServiceWorker().catch(() => undefined);
      seenPingOnceADay().catch(() => undefined);
    }

    let unsubscribe: (() => void) | undefined;
    listenForeground({
      onAlert: (a: AlertData) => add(a),
      onState: (s) => {
        window.dispatchEvent(new CustomEvent('aw:flag-state', { detail: s }));
      },
    }).then((u) => {
      unsubscribe = u;
    });

    // Notification clicks from the service worker feed the session list.
    const onSwMessage = (e: MessageEvent) => {
      const data = e.data as { kind?: string; alert?: AlertData | null } | undefined;
      if (data?.kind === 'agentwatch-alert-click' && data.alert) add(data.alert);
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      unsubscribe?.();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [add]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="app-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="Snitch home">
            <img src="/icons/snitch-wordmark.svg?v=46e9def6" alt="" />
          </Link>
          <span className="header-caption">A little peace of mind.</span>
          {setup.completed && <Link className="delivery-status" to="/settings" aria-label={setup.loading ? 'Delivery settings' : undefined}>
            {setup.loading ? <Skeleton label="Loading delivery status…" variant="text" /> : !setup.account ? 'Delivery status unavailable' : !setup.connected ? 'No computers connected' : !setup.account.notify_on_phone ? 'Phone alerts paused' : !setup.browserReady ? 'Web inbox only' : 'Phone alerts on'}
          </Link>}
        </div>
      </header>
      <nav className="workspace-nav" aria-label="Main navigation">
        <div className="nav-inner">
          <NavLink to="/" end><Icon name="bell" />Home</NavLink>
          <NavLink to="/history"><Icon name="activity" />History</NavLink>
          <NavLink to="/settings"><Icon name="settings" />Settings</NavLink>
        </div>
      </nav>
      <main className={`page dashboard ${settings ? 'settings-page' : 'inbox-page'}`} id="main-content" tabIndex={-1}>
        <section className="page-heading" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">{settings ? 'MAKE IT YOURS' : history ? 'YOUR ACTIVITY' : 'YOUR WORKSPACE'}</p>
            <h1 id="page-title" tabIndex={-1}>{settings ? 'Settings' : history ? 'History' : setup.completed === false && setup.account ? 'Welcome to Snitch.' : 'What needs your attention.'}</h1>
            <p className="muted">{settings ? 'Manage delivery, connected computers, and your account.' : history ? 'Catch up on questions and previous notifications.' : setup.completed === false && setup.account ? 'A few quick steps to bring your agents within reach.' : 'Your open questions and unread updates, in one place.'}</p>
          </div>
        </section>
        {settings ? (
          <div className="settings-layout">
            <div className="settings-delivery">
              <div className="section-label"><Icon name="bell" />ALERT DELIVERY</div>
              <BrowserCard onChange={setup.refresh} registrationMissing={setup.account?.active_device_count === 0} />
              <NotificationsSection onChange={setup.refresh} />
              <InstallSection />
            </div>
            <div className="settings-management">
              <div className="section-label"><Icon name="computer" />COMPUTERS & ACCOUNT</div>
              <MachinesSection />
              <AccountSection />
            </div>
          </div>
        ) : history ? (
          <div className="inbox-layout">
            <RecentAlerts alerts={alerts} history error={historyError} loading={historyLoading} onRetry={retryHistory} />
            <p className="muted small">Read status is saved in this browser. Questions remain on Home until answered, cancelled, or expired.</p>
          </div>
        ) : (
          <div className="inbox-layout">
            {openedAlert && (openedEvent ? <section className="card question" aria-label="Notification details">
              <h2>Notification</h2>
              <AlertContent alert={openedEvent} />
              {!inbox.readIds?.includes(openedEvent.event_id) && <button disabled={inbox.saving} aria-busy={inbox.saving} onClick={() => inbox.markRead([openedEvent.event_id])}><PendingLabel pending={inbox.saving} label="Saving read status…">Mark read</PendingLabel></button>}
              <p><Link to="/">Back to Home</Link></p>
            </section> : historyLoading ? <section className="card question" aria-label="Question details" aria-busy="true"><Skeleton label="Loading question details…" variant="question" /></section> : <QuestionDetail key={openedAlert} id={openedAlert} onClosed={markQuestionRead} fallbackAlert={selectedEvent} isRead={inbox.readIds?.includes(openedAlert)} />)}
            {setup.loading && <Skeleton label="Checking setup…" variant="setup" />}
            {setup.error && <div className="error-panel" role="alert"><p>{setup.error}</p><button onClick={setup.retry}>Try again</button></div>}
            {!setup.loading && setup.completed === false && setup.account && <SetupSection setup={setup} />}
            <QuestionsSection onChange={setPendingQuestions} hideWhenEmpty excludeId={openedAlert} />
            {inbox.error && <p className="error" role="alert">{inbox.error}</p>}
            <RecentAlerts alerts={unread.filter((a) => a.event_id !== openedAlert)} error={historyError} loading={historyLoading || inbox.readIds === null} onRetry={retryHistory} onMarkRead={inbox.markRead} saving={inbox.saving} />
            {setup.completed && !openedAlert && !historyLoading && !historyError && !inbox.error && inbox.readIds !== null && pendingQuestions?.length === 0 && unread.length === 0 && (
              <section className="card caught-up" aria-label="Inbox is clear">
                <span className="empty-icon"><Icon name="check" /></span>
                <h2>You’re all caught up.</h2>
                <p className="muted">No open questions or unread notifications. New updates will appear here automatically.</p>
                <Link className="text-link" to="/history">View previous activity<Icon name="arrow" /></Link>
              </section>
            )}
          </div>
        )}
      </main>
      <footer className="app-footer muted small">
        <span>Snitch · Keep your work in sight.</span>
        <div><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link></div>
      </footer>
    </div>
  );
}
