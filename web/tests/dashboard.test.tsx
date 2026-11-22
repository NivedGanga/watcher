import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DashboardPage } from '../src/pages/DashboardPage';
import { AlertsProvider } from '../src/lib/alerts';
import { kvClear, kvGet, kvSet } from '../src/lib/kv';
import type { MeResponse, Question } from '../src/lib/api';

const api = vi.hoisted(() => ({
  recentEvents: vi.fn(), questions: vi.fn(), question: vi.fn(), answerQuestion: vi.fn(),
  machines: vi.fn(), me: vi.fn(), setNotifications: vi.fn(), deleteMachine: vi.fn(), deleteMe: vi.fn(),
}));
const push = vi.hoisted(() => ({
  support: 'ok', device: { device_id: 'browser-1' } as { device_id: string } | undefined,
  permission: 'granted', enable: vi.fn(),
}));
vi.mock('../src/lib/ApiContext', () => ({ useApi: () => api }));
vi.mock('../src/auth/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'owner', email: 'owner@example.com' }, getIdToken: vi.fn() }) }));
vi.mock('../src/lib/push', () => ({
  pushSupport: () => push.support,
  isIos: () => false,
  listenForeground: async () => () => undefined,
  registerPushServiceWorker: async () => undefined,
  seenPingOnceADay: async () => undefined,
  thisBrowserDevice: async () => push.device,
  enablePushInThisBrowser: push.enable,
}));

const events = Array.from({ length: 4 }, (_, i) => ({
  event_id: `event-${i}`, event_type: i === 0 ? 'timed_out' : 'done',
  agent: 'Agent', host: 'Computer', summary: `Update ${i}`, run_id: 'run',
  timestamp: '2026-11-01T09:00:00Z',
}));
const question: Question = {
  question_id: 'question-1', agent: 'Agent', host: 'Computer', run_id: 'run', prompt: 'Proceed?',
  options: [{ id: 'yes', label: 'Yes' }], allow_text: false, status: 'pending', answer: null,
  created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 1800000).toISOString(),
  answered_at: null, received_at: null,
};
let me: MeResponse;

function dashboard(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><AlertsProvider><DashboardPage /></AlertsProvider></MemoryRouter>);
}

beforeEach(async () => {
  vi.resetAllMocks();
  await kvClear();
  push.support = 'ok';
  push.device = { device_id: 'browser-1' };
  push.permission = 'granted';
  vi.stubGlobal('Notification', { get permission() { return push.permission; } });
  me = { notify_on_phone: true, machine_count: 1, active_device_count: 1, phone_alerts_since: null, until: null, email: 'owner@example.com' };
  api.recentEvents.mockResolvedValue({ events });
  api.questions.mockResolvedValue({ questions: [] });
  api.machines.mockResolvedValue([]);
  api.me.mockImplementation(async () => ({ ...me }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('adaptive workspace', () => {
  it('guides first-time setup on Home and keeps management controls out of the inbox', async () => {
    me.machine_count = 0;
    me.notify_on_phone = false;
    push.device = undefined;
    push.permission = 'default';
    dashboard();
    const setup = await screen.findByRole('region', { name: 'Set up Snitch' });
    expect(within(setup).getByRole('link', { name: 'Enter connection code' })).toHaveAttribute('href', '/connect');
    expect(within(setup).getByText('0/3')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Account' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Computers' })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('advances after connecting a computer, then enabling this browser and phone alerts', async () => {
    me.machine_count = 0;
    me.notify_on_phone = false;
    push.device = undefined;
    push.permission = 'default';
    push.enable.mockImplementation(async () => {
      push.device = { device_id: 'browser-1' };
      push.permission = 'granted';
      return { status: 'registered', deviceId: 'browser-1' };
    });
    api.setNotifications.mockImplementation(async () => { me.notify_on_phone = true; return { notify_on_phone: true }; });
    dashboard();
    await screen.findByText('Connect your first computer');
    me.machine_count = 1;
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on alerts in this browser' }));
    const toggle = await screen.findByRole('switch', { name: 'Phone alerts' });
    await waitFor(() => expect(toggle).toBeEnabled());
    await userEvent.click(toggle);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Set up Snitch' })).toBeNull());
    expect(await kvGet('setup:owner')).toBe(true);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('allows inbox-only setup on a browser without push support', async () => {
    me.notify_on_phone = false;
    push.support = 'unsupported';
    push.device = undefined;
    dashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Use the web inbox only' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Set up Snitch' })).toBeNull());
    expect(await kvGet('setup:owner')).toBe(true);
    expect(screen.getByRole('link', { name: 'Phone alerts paused' })).toHaveAttribute('href', '/settings');
  });

  it('does not restart onboarding when an existing user pauses alerts', async () => {
    await kvSet('setup:owner', true);
    me.notify_on_phone = false;
    dashboard();
    expect(await screen.findByRole('link', { name: 'Phone alerts paused' })).toHaveAttribute('href', '/settings');
    expect(screen.queryByRole('region', { name: 'Set up Snitch' })).toBeNull();
  });

  it('keeps a setup failure visible without blocking questions or claiming the inbox is clear', async () => {
    api.me.mockRejectedValue(new Error('offline'));
    api.questions.mockResolvedValue({ questions: [question] });
    dashboard();
    expect(await screen.findByText('Couldn’t check your setup. Your inbox is still available.')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Proceed?' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Inbox is clear' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Set up Snitch' })).toBeNull();
  });

  it('keeps pending questions after marking ordinary notifications read', async () => {
    await kvSet('setup:owner', true);
    api.questions.mockResolvedValue({ questions: [question] });
    dashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    expect(await screen.findByRole('link', { name: 'Proceed?' })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Notifications' })).toBeNull());
    expect(screen.queryByRole('region', { name: 'Inbox is clear' })).toBeNull();
  });

  it('does not show expired questions as pending even if the server response is stale', async () => {
    await kvSet('setup:owner', true);
    api.recentEvents.mockResolvedValue({ events: [] });
    api.questions.mockResolvedValue({ questions: [{ ...question, expires_at: new Date(Date.now() - 1000).toISOString() }] });
    dashboard();
    expect(await screen.findByRole('region', { name: 'Inbox is clear' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Pending questions' })).toBeNull();
  });

  it('moves configuration and account deletion to Settings with real navigation', async () => {
    await kvSet('setup:owner', true);
    dashboard();
    await screen.findByText('Update 0');
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(within(nav).getByRole('link', { name: 'Settings' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toHaveFocus();
    expect(await screen.findByRole('switch', { name: 'Phone alerts' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'This browser' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Computers' })).toBeVisible();
    const account = screen.getByRole('region', { name: 'Account' });
    expect(within(account).getByTestId('account-email')).toHaveTextContent('owner@example.com');
    expect(account.querySelector('details')!.open).toBe(false);
    await userEvent.click(within(account).getByText('Delete account', { selector: 'summary' }));
    expect(account.querySelector('details')!.open).toBe(true);
    expect(api.deleteMe).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Notifications' })).toBeNull();
  });

  it('remembers read notifications across reloads while retaining them in History', async () => {
    await kvSet('setup:owner', true);
    const view = dashboard();
    await screen.findByText('Update 0');
    await userEvent.click(screen.getByRole('button', { name: 'Mark read: Update 0' }));
    await waitFor(() => expect(screen.queryByText('Update 0')).toBeNull());
    expect(await kvGet('read-alerts:owner')).toEqual(['event-0']);
    view.unmount();
    dashboard();
    await screen.findByText('Update 1');
    expect(screen.queryByText('Update 0')).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: /^History$/ }));
    expect(await screen.findByText('Update 0')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Mark read/ })).toBeNull();
  });

  it('shows one clear empty state after the inbox is cleared', async () => {
    await kvSet('setup:owner', true);
    dashboard();
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    expect(await screen.findByRole('region', { name: 'Inbox is clear' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Notifications' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Pending questions' })).toBeNull();
    expect(screen.getByRole('link', { name: 'View previous activity' })).toHaveAttribute('href', '/history');
  });

  it('deduplicates pending questions but keeps notification-only questions available', async () => {
    api.questions.mockResolvedValue({ questions: [question] });
    api.recentEvents.mockResolvedValue({ events: [
      { ...events[0], event_id: question.question_id, event_type: 'question', summary: question.prompt },
      { ...events[1], event_id: 'legacy-question', event_type: 'question', summary: 'Please inspect the logs' },
    ] });
    dashboard();
    const pending = await screen.findByRole('region', { name: 'Pending questions' });
    expect(await within(pending).findByRole('link', { name: 'Proceed?' })).toBeVisible();
    const notifications = await screen.findByRole('region', { name: 'Notifications' });
    await within(notifications).findByText('Please inspect the logs');
    expect(within(notifications).queryByText('Proceed?')).toBeNull();
  });

  it('removes answered questions immediately without resurfacing them as unread alerts', async () => {
    await kvSet('setup:owner', true);
    api.questions.mockResolvedValue({ questions: [question] });
    api.question.mockResolvedValue(question);
    api.recentEvents.mockResolvedValue({ events: [{ ...events[0], event_id: question.question_id, event_type: 'question', summary: question.prompt }] });
    api.answerQuestion.mockImplementation(async () => {
      api.questions.mockResolvedValue({ questions: [] });
      const answered = { ...question, status: 'answered', answer: { option_id: 'yes', label: 'Yes' } };
      api.question.mockResolvedValue(answered);
      return answered;
    });
    dashboard('/?alert=question-1');
    await userEvent.click(await screen.findByRole('radio', { name: 'Yes' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    await screen.findByText('Answer saved—waiting for Snitch');
    await waitFor(async () => expect(await kvGet('read-alerts:owner')).toContain('question-1'));
    expect(screen.queryByRole('region', { name: 'Pending questions' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Notifications' })).toBeNull();
  });

  it('distinguishes failed notification loading from an empty inbox and retries', async () => {
    await kvSet('setup:owner', true);
    api.recentEvents.mockRejectedValueOnce(new Error('offline'));
    dashboard();
    const notifications = screen.getByRole('region', { name: 'Notifications' });
    expect(await within(notifications).findByRole('alert')).toHaveTextContent('Couldn’t load notifications');
    expect(screen.queryByRole('region', { name: 'Inbox is clear' })).toBeNull();
    let resolveRetry!: (result: { events: typeof events }) => void;
    api.recentEvents.mockImplementationOnce(() => new Promise((resolve) => { resolveRetry = resolve; }));
    await userEvent.click(within(notifications).getByRole('button', { name: 'Try again' }));
    expect(notifications).toHaveAttribute('aria-busy', 'true');
    await act(async () => { resolveRetry({ events }); });
    expect(await within(notifications).findByText('Update 0')).toBeVisible();
    expect(within(notifications).queryByRole('alert')).toBeNull();
  });

  it('refreshes the inbox on return without needing push permission', async () => {
    await kvSet('setup:owner', true);
    api.recentEvents.mockResolvedValueOnce({ events: [] });
    push.support = 'unsupported';
    dashboard();
    await screen.findByRole('region', { name: 'Inbox is clear' });
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(await screen.findByText('Update 0')).toBeVisible();
  });

  it('recovers a failed computer list in Settings', async () => {
    api.machines.mockRejectedValueOnce(new Error('offline'));
    dashboard('/settings');
    const computers = screen.getByRole('region', { name: 'Computers' });
    expect(await within(computers).findByRole('alert')).toHaveTextContent('Couldn’t load or update computers');
    expect(within(computers).queryByText('Loading computers…')).toBeNull();
    let finishRetry!: (value: []) => void;
    api.machines.mockImplementationOnce(() => new Promise((resolve) => { finishRetry = resolve; }));
    await userEvent.click(within(computers).getByRole('button', { name: 'Try again' }));
    expect(within(computers).getByRole('status', { name: 'Loading computers…' })).toBeVisible();
    await act(async () => { finishRetry([]); });
    expect(await within(computers).findByText('No computers connected.')).toBeVisible();
  });

  it('uses skeletons for delivery status and a manual setup retry until the account arrives', async () => {
    await kvSet('setup:owner', true);
    api.me.mockRejectedValueOnce(new Error('offline'));
    dashboard();
    await screen.findByText('Couldn’t check your setup. Your inbox is still available.');
    let finishRetry!: (value: MeResponse) => void;
    api.me.mockImplementationOnce(() => new Promise((resolve) => { finishRetry = resolve; }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status', { name: 'Checking setup…' })).toBeVisible();
    expect(screen.getByRole('status', { name: 'Loading delivery status…' })).toBeVisible();
    expect(screen.queryByText('Delivery status unavailable')).toBeNull();
    await act(async () => { finishRetry(me); });
    expect(await screen.findByRole('link', { name: 'Phone alerts on' })).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Checking setup…' })).toBeNull();
  });

  it('does not restore a revoked computer from an older background response', async () => {
    const machines = [{ id: 'machine-1', name: 'Workstation', os: 'Linux', active_runs: 0, last_heartbeat_at: null }];
    api.machines.mockResolvedValue(machines);
    api.deleteMachine.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    dashboard('/settings');
    await screen.findByText('Workstation');
    let finishRefresh!: (value: typeof machines) => void;
    api.machines.mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve; }));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await userEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    await screen.findByText('No computers connected.');
    await act(async () => { finishRefresh(machines); });
    expect(screen.queryByText('Workstation')).toBeNull();
  });
});
