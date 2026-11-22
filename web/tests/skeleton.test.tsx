import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppSkeleton } from '../src/components/Skeleton';
import { QuestionsSection, QuestionDetail } from '../src/components/QuestionsSection';
import { RecentAlerts } from '../src/components/RecentAlerts';
import { BrowserCard } from '../src/components/BrowserCard';
import { MachinesSection } from '../src/components/MachinesSection';
import { NotificationsSection } from '../src/components/NotificationsSection';
import { SignIn } from '../src/components/SignIn';

const api = vi.hoisted(() => ({ questions: vi.fn(), question: vi.fn(), machines: vi.fn(), me: vi.fn() }));
const auth = vi.hoisted(() => ({ signIn: vi.fn(), getIdToken: vi.fn(), error: null }));
const push = vi.hoisted(() => ({ device: vi.fn() }));
vi.mock('../src/lib/ApiContext', () => ({ useApi: () => api }));
vi.mock('../src/auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../src/lib/push', () => ({ pushSupport: () => 'unsupported', thisBrowserDevice: push.device }));

beforeEach(() => vi.resetAllMocks());

describe('skeleton loading states', () => {
  it('announces workspace loading without presenting fake interactive controls', () => {
    render(<AppSkeleton />);
    expect(screen.getByRole('status', { name: 'Loading your workspace…' })).toBeVisible();
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('replaces the question list skeleton with the actual empty state', async () => {
    let finish!: (value: { questions: [] }) => void;
    api.questions.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<MemoryRouter><QuestionsSection /></MemoryRouter>);
    expect(screen.getByRole('status', { name: 'Loading questions…' })).toBeVisible();
    expect(screen.queryByText('No questions waiting for an answer.')).toBeNull();
    finish({ questions: [] });
    expect(await screen.findByText('No questions waiting for an answer.')).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading questions…' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Pending questions' })).toHaveAttribute('aria-busy', 'false');
  });

  it('stops the question detail skeleton when loading fails', async () => {
    api.question.mockRejectedValue(new Error('offline'));
    render(<MemoryRouter><QuestionDetail id="question-1" /></MemoryRouter>);
    expect(screen.getByRole('status', { name: 'Loading question details…' })).toBeVisible();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not refresh this question');
    expect(screen.queryByRole('status', { name: 'Loading question details…' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Question details' })).toHaveAttribute('aria-busy', 'false');
  });

  it('keeps notification errors distinct from skeletons and empty history', () => {
    const props = { alerts: [], history: true, error: false, loading: true, onRetry: vi.fn() };
    const view = render(<RecentAlerts {...props} />);
    expect(screen.getByRole('status', { name: 'Loading notifications…' })).toBeVisible();
    expect(screen.queryByText('No activity yet.')).toBeNull();
    view.rerender(<RecentAlerts {...props} loading={false} error />);
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load notifications');
    expect(screen.queryByRole('status', { name: 'Loading notifications…' })).toBeNull();
    expect(screen.queryByText('No activity yet.')).toBeNull();
  });

  it('waits for browser detection before showing the actual support message', async () => {
    let finish!: (value: undefined) => void;
    push.device.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<BrowserCard />);
    expect(screen.getByRole('status', { name: 'Checking this browser…' })).toBeVisible();
    finish(undefined);
    expect(await screen.findByText(/Push alerts aren.t supported/)).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Checking this browser…' })).toBeNull();
  });

  it('keeps the phone switch disabled until its skeleton is replaced by server state', async () => {
    let finish!: (value: { notify_on_phone: boolean }) => void;
    api.me.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<NotificationsSection />);
    expect(screen.getByRole('status', { name: 'Loading phone alerts…' })).toBeVisible();
    expect(screen.getByRole('switch')).toBeDisabled();
    finish({ notify_on_phone: true });
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('status', { name: 'Loading phone alerts…' })).toBeNull();
  });

  it('does not show an empty computer list while its request is pending', async () => {
    let finish!: (value: []) => void;
    api.machines.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<MemoryRouter><MachinesSection /></MemoryRouter>);
    expect(screen.getByRole('status', { name: 'Loading computers…' })).toBeVisible();
    expect(screen.queryByText('No computers connected.')).toBeNull();
    finish([]);
    expect(await screen.findByText('No computers connected.')).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Loading computers…' })).toBeNull();
  });

  it('keeps a pending sign-in button disabled and labelled until its result arrives', async () => {
    let fail!: (error: Error) => void;
    auth.signIn.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
    render(<SignIn />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    const button = screen.getByRole('button', { name: 'Signing in…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    fail(new Error('Please try again'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again');
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
  });
});
