import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InstallSection } from '../src/components/InstallButton';

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
afterEach(() => vi.unstubAllGlobals());

it('hides installation instructions when running as an installed PWA', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  render(<InstallSection />);
  expect(screen.queryByRole('region', { name: 'Install Snitch' })).toBeNull();
});

it('offers installation only when available and removes the card after installation', async () => {
  const prompt = vi.fn().mockResolvedValue(undefined);
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt, userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  window.dispatchEvent(event);
  render(<InstallSection />);
  await userEvent.click(screen.getByRole('button', { name: 'Install app' }));
  expect(prompt).toHaveBeenCalledOnce();
  await act(async () => { window.dispatchEvent(new Event('appinstalled')); });
  expect(screen.queryByRole('region', { name: 'Install Snitch' })).toBeNull();
});
