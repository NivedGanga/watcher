import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ApiError, type Question } from '../src/lib/api';
import { QuestionDetail, QuestionsSection } from '../src/components/QuestionsSection';
import { NotificationNavigation } from '../src/components/NotificationNavigation';
import { handleNotificationClick, type AlertData } from '../src/shared/awsw';

const api = vi.hoisted(() => ({ questions: vi.fn(), question: vi.fn(), answerQuestion: vi.fn() }));
vi.mock('../src/lib/ApiContext', () => ({ useApi: () => api }));

const q = (overrides: Partial<Question> = {}): Question => ({
  question_id: 'question-1', agent: 'agent', host: 'computer', run_id: 'run',
  prompt: 'Which database?', options: [{ id: '1', label: 'SQLite' }, { id: '2', label: 'PostgreSQL' }],
  allow_text: true, status: 'pending', answer: null,
  created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 1800_000).toISOString(),
  answered_at: null, received_at: null, ...overrides,
});

beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function detail() {
  return render(<MemoryRouter><QuestionDetail id="question-1" /></MemoryRouter>);
}

describe('mobile answer UI', () => {
  it('loads a question directly from its ID and submits an explicit choice', async () => {
    api.question.mockResolvedValue(q());
    api.answerQuestion.mockResolvedValue(q({ status: 'answered', answer: { option_id: '1', label: 'SQLite' } }));
    detail();
    expect(await screen.findByText('Which database?')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Submit answer' });
    expect(submit).toBeDisabled();
    await userEvent.click(screen.getByLabelText('SQLite'));
    await userEvent.click(submit);
    expect(api.answerQuestion).toHaveBeenCalledWith('question-1', { option_id: '1' });
    expect(await screen.findByRole('status')).toHaveTextContent('Answer saved—waiting for Snitch');
  });

  it('keeps a typed draft after a network failure and allows a safe retry', async () => {
    api.question.mockResolvedValue(q());
    api.answerQuestion.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(q({ status: 'answered', answer: { text: 'Use the existing database' } }));
    detail();
    await userEvent.click(await screen.findByLabelText('Write a reply'));
    await userEvent.type(screen.getByLabelText('Your reply'), 'Use the existing database');
    await userEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('draft is kept');
    expect(screen.getByLabelText('Your reply')).toHaveValue('Use the existing database');
    await userEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(api.answerQuestion).toHaveBeenLastCalledWith('question-1', { text: 'Use the existing database' });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Answer saved'));
  });

  it('supports text-only questions and renders arbitrary option IDs safely', async () => {
    api.question.mockResolvedValue(q({ options: [{ id: 'text', label: '<script>alert(1)</script>' }] }));
    api.answerQuestion.mockResolvedValue(q({ status: 'answered' }));
    detail();
    const option = await screen.findByLabelText('<script>alert(1)</script>');
    expect(document.querySelector('script')).toBeNull();
    await userEvent.click(option);
    await userEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(api.answerQuestion).toHaveBeenCalledWith('question-1', { option_id: 'text' });
  });

  it('accepts a text-only reply without requiring a radio selection', async () => {
    api.question.mockResolvedValue(q({ options: [] }));
    api.answerQuestion.mockResolvedValue(q({ status: 'answered', answer: { text: 'Proceed' } }));
    detail();
    await userEvent.type(await screen.findByLabelText('Your reply'), 'Proceed');
    await userEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(api.answerQuestion).toHaveBeenCalledWith('question-1', { text: 'Proceed' });
  });

  it('refreshes every three seconds and distinguishes saved from retrieved', async () => {
    const saved = q({ status: 'answered', answer: { text: 'Saved answer' } });
    api.question.mockResolvedValue(saved);
    detail();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Answer saved'));
    vi.useFakeTimers();
    api.question.mockResolvedValue({ ...saved, received_at: new Date().toISOString() });
    // Focus refreshes immediately and schedules subsequent three-second polls.
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(screen.getByRole('status')).toHaveTextContent('Retrieved by Snitch');
    const count = api.question.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(api.question.mock.calls.length).toBe(count + 1);
  });

  it.each(['expired', 'cancelled'] as const)('does not allow submission for %s questions', async (status) => {
    api.question.mockResolvedValue(q({ status }));
    detail();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(`Question ${status}.`));
    expect(screen.queryByRole('button', { name: 'Submit answer' })).toBeNull();
  });

  it('shows a useful legacy alert fallback when no structured question exists', async () => {
    api.question.mockRejectedValue(new ApiError(404, 'not_found', 'missing'));
    detail();
    expect(await screen.findByText(/No mobile reply is available/)).toBeInTheDocument();
  });

  it('handles another device answering first', async () => {
    api.question.mockResolvedValue(q());
    api.answerQuestion.mockRejectedValue(new ApiError(409, 'question_closed', 'closed'));
    detail();
    await userEvent.click(await screen.findByLabelText('SQLite'));
    api.question.mockResolvedValue(q({ status: 'answered', answer: { option_id: '2', label: 'PostgreSQL' } }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('another device');
    expect(await screen.findByRole('status')).toHaveTextContent('Answer saved');
    expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
  });

  it('lists pending questions with durable deep links', async () => {
    api.questions.mockResolvedValue({ questions: [q()] });
    render(<MemoryRouter><QuestionsSection /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Which database?' })).toHaveAttribute('href', '/?alert=question-1');
  });

  it('refreshes on visibility return and skips polling a hidden page', async () => {
    api.question.mockResolvedValue(q());
    detail();
    await screen.findByText('Which database?');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    vi.useFakeTimers();
    const count = api.question.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(api.question.mock.calls.length).toBe(count);
    visibility.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(api.question.mock.calls.length).toBe(count + 1);
    visibility.mockRestore();
  });
});

it('routes a notification click in an already-open window even outside the dashboard', async () => {
  const sw = new EventTarget();
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
  function Location() {
    const location = useLocation();
    return <div data-testid="location">{location.pathname}{location.search}</div>;
  }
  render(<MemoryRouter initialEntries={['/connect']}><NotificationNavigation /><Location /></MemoryRouter>);
  const client = { focus: vi.fn().mockResolvedValue(undefined),
    postMessage: (data: unknown) => sw.dispatchEvent(new MessageEvent('message', { data })) };
  await act(async () => {
    await handleNotificationClick({ event_id: 'question-1' } as AlertData,
      { matchAll: async () => [client], openWindow: vi.fn() });
  });
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/?alert=question-1'));
  expect(client.focus).toHaveBeenCalled();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});
