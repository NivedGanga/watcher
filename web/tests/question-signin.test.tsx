import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FirebaseError } from 'firebase/app';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';

const auth = vi.hoisted(() => ({
  signInWithPopup: vi.fn(), signInWithRedirect: vi.fn(),
  client: { onAuthStateChanged: (cb: (user: null) => void) => { cb(null); return () => undefined; } },
}));
vi.mock('../src/lib/firebase', () => ({ firebaseAuth: () => auth.client }));
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {}, signInWithPopup: auth.signInWithPopup,
  signInWithRedirect: auth.signInWithRedirect, signOut: vi.fn(), deleteUser: vi.fn(),
}));

it('preserves the question destination through redirect sign-in', async () => {
  auth.signInWithPopup.mockRejectedValue(new FirebaseError('auth/popup-blocked', 'blocked'));
  auth.signInWithRedirect.mockResolvedValue(undefined);
  const before = window.location.pathname + window.location.search;
  window.history.replaceState({}, '', '/?alert=question-1');
  function SignIn() {
    const { signIn } = useAuth();
    return <button onClick={() => void signIn()}>Sign in</button>;
  }
  try {
    render(<AuthProvider><SignIn /></AuthProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(auth.signInWithRedirect).toHaveBeenCalled();
    expect(sessionStorage.getItem('aw:returnTo')).toBe('/?alert=question-1');
  } finally {
    sessionStorage.removeItem('aw:returnTo');
    window.history.replaceState({}, '', before);
  }
});
