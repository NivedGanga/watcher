import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError, type UserApi } from '../src/lib/api';
import { NotificationsSection } from '../src/components/NotificationsSection';

const mockApi = vi.hoisted(() => ({
  me: vi.fn(),
  setNotifications: vi.fn(),
}));

vi.mock('../src/lib/ApiContext', () => ({
  useApi: () => mockApi as unknown as UserApi,
}));

function meOn(on: boolean, until: string | null = null) {
  return {
    notify_on_phone: on,
    phone_alerts_since: on ? '2026-01-01T10:00:00Z' : null,
    until: on ? until : null,
    email: 'u@example.com',
    active_device_count: 1,
    machine_count: 1,
  };
}

describe('phone alerts switch', () => {
  it('does not let a stale background refresh overwrite a successful toggle', async () => {
    mockApi.me.mockResolvedValue(meOn(false));
    mockApi.setNotifications.mockResolvedValue({ notify_on_phone: true });
    render(<NotificationsSection />);
    const sw = screen.getByRole('switch');
    await waitFor(() => expect(sw).toBeEnabled());
    let finishRefresh!: (value: ReturnType<typeof meOn>) => void;
    mockApi.me.mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve; }));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await userEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    await act(async () => { finishRefresh(meOn(false)); });
    expect(sw).toHaveAttribute('aria-checked', 'true');
  });
  it('loads and shows the server state', async () => {
    mockApi.me.mockResolvedValue(meOn(false));
    render(<NotificationsSection />);
    const sw = screen.getByRole('switch');
    await waitFor(() => expect(sw).toBeEnabled());
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('alert-status')).toHaveTextContent('Alerts off');
  });

  it('shows the server value after a successful PUT', async () => {
    mockApi.me.mockResolvedValue(meOn(false));
    mockApi.setNotifications.mockResolvedValue({
      notify_on_phone: true,
      phone_alerts_since: '2026-01-01T10:00:00Z',
      until: null,
    });
    render(<NotificationsSection />);
    const sw = await screen.findByRole('switch');
    await waitFor(() => expect(sw).toBeEnabled());
    await userEvent.click(sw);
    expect(mockApi.setNotifications).toHaveBeenCalledWith(true);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByTestId('alert-status')).toHaveTextContent(/^Alerts on$/);
  });

  it.each([null, '2026-01-01T18:00:00Z', 'invalid'])('keeps enabled alerts on regardless of the legacy expiry %s', async (until) => {
    mockApi.me.mockResolvedValue(meOn(true, until));
    render(<NotificationsSection />);
    const sw = await screen.findByRole('switch');
    await waitFor(() => expect(sw).toBeEnabled());
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('alert-status')).toHaveTextContent(/^Alerts on$/);
  });

  it('turns off only when the user explicitly disables it', async () => {
    mockApi.me.mockResolvedValue(meOn(true));
    mockApi.setNotifications.mockResolvedValue({ notify_on_phone: false, phone_alerts_since: '2026-01-01T10:00:00Z', until: null });
    render(<NotificationsSection />);
    const sw = await screen.findByRole('switch');
    await waitFor(() => expect(sw).toBeEnabled());
    await userEvent.click(sw);
    expect(mockApi.setNotifications).toHaveBeenCalledWith(false);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    expect(screen.getByTestId('alert-status')).toHaveTextContent('Alerts off');
  });

  it('keeps the server value and shows the error category after a failed PUT', async () => {
    mockApi.me.mockResolvedValue(meOn(false));
    mockApi.setNotifications.mockRejectedValue(new ApiError(429, 'rate_limited', 'slow down'));
    render(<NotificationsSection />);
    const sw = await screen.findByRole('switch');
    await waitFor(() => expect(sw).toBeEnabled());
    await userEvent.click(sw);
    await screen.findByRole('alert');
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent('rate_limited');
    expect(screen.getByTestId('alert-status')).toHaveTextContent('Alerts off');
  });
});
