import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserCard } from '../src/components/BrowserCard';

vi.mock('../src/auth/AuthContext', () => ({ useAuth: () => ({ getIdToken: vi.fn() }) }));
vi.mock('../src/lib/push', () => ({
  pushSupport: () => 'ok',
  thisBrowserDevice: async () => ({ device_id: 'browser-1' }),
}));

beforeEach(() => vi.stubGlobal('Notification', { permission: 'granted' }));
afterEach(() => vi.unstubAllGlobals());

it('shows registration when a stored device still has notification permission', async () => {
  render(<BrowserCard />);
  expect(await screen.findByText('Registered')).toBeVisible();
  expect(screen.getByText(/This browser is registered for alerts/)).toBeVisible();
});

it('offers setup again when browser permission has been reset', async () => {
  vi.stubGlobal('Notification', { permission: 'default' });
  render(<BrowserCard />);
  expect(await screen.findByRole('button', { name: 'Turn on alerts in this browser' })).toBeVisible();
  expect(screen.queryByText('Registered')).toBeNull();
  expect(screen.queryByText(/Push is active here/)).toBeNull();
});

it('offers registration again when the server reports no active devices', async () => {
  render(<BrowserCard registrationMissing />);
  expect(await screen.findByRole('button', { name: 'Turn on alerts in this browser' })).toBeVisible();
  expect(screen.queryByText('Registered')).toBeNull();
});
