import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { Icon } from './Icon';
import { PendingLabel } from './Skeleton';

export function SignIn() {
  const { signIn, error } = useAuth();
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const onSignIn = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await signIn();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="center signin-page">
      <section className="card signin">
        <div className="brand">
          <img src="/icons/snitch-wordmark.svg?v=46e9def6" alt="Snitch" />
        </div>
        <p className="eyebrow">YOUR AGENTS. WITHIN REACH.</p>
        <h1>Step away.<br />Stay in the loop.</h1>
        <p className="signin-description muted">A calmer way to keep up with your autonomous agents. Get updates and answer questions, right from your phone.</p>
        <ul className="signin-features">
          <li><span className="feature-icon"><Icon name="question" /></span><div><strong>Keep work moving</strong><span className="muted small">Reply when an agent needs a decision.</span></div></li>
          <li><span className="feature-icon"><Icon name="bell" /></span><div><strong>Know when it matters</strong><span className="muted small">Get alerts without watching a terminal.</span></div></li>
        </ul>
        <button className="primary signin-button" onClick={onSignIn} disabled={busy} aria-busy={busy}>
          <PendingLabel pending={busy} label="Signing in…">Sign in with Google</PendingLabel><Icon name="arrow" />
        </button>
        {(error ?? localError) && <p role="alert" className="error">{error ?? localError}</p>}
        <p className="muted small">
          Sign in with the same Google account you use for the snitch CLI.
        </p>
      </section>
    </main>
  );
}
