import { Link } from 'react-router-dom';
import type { useSetup } from '../lib/useSetup';
import { BrowserCard } from './BrowserCard';
import { NotificationsSection } from './NotificationsSection';
import { InstallButton } from './InstallButton';
import { Icon } from './Icon';

function refreshWorkspace() { window.dispatchEvent(new Event('aw:refresh')); }

export function SetupSection({ setup }: { setup: ReturnType<typeof useSetup> }) {
  const steps = [setup.connected, setup.browserReady, setup.account?.notify_on_phone === true];
  const done = steps.filter(Boolean).length;
  return (
    <section className="card setup-card" aria-label="Set up Snitch">
      <div className="section-heading">
        <div><p className="eyebrow">LET’S GET YOU CONNECTED</p><h2>Set up once. Stay in the loop.</h2></div>
        <span className="count" aria-label={`${done} of 3 steps complete`}>{done}/3</span>
      </div>
      <p className="muted small">Connect your computer, then choose how you want to receive updates.</p>
      <ol className="setup-steps">
        <li className={steps[0] ? 'setup-step complete' : 'setup-step'}>
          <span className="step-number">{steps[0] ? <Icon name="check" /> : '1'}</span>
          <div>
            <h3>{steps[0] ? 'Computer connected' : 'Connect your first computer'}</h3>
            {!steps[0] && <>
              <p className="muted small">Open a terminal in your project and run:</p>
              <pre className="command-block"><code>{'npm install -g snitch-tool\nsnitch login\nsnitch init'}</code></pre>
              <p className="muted small">Approve the login code here. For alert delivery, run <code>snitch daemon</code> in a separate terminal. On macOS and Linux, <code>snitch install-service</code> prints instructions for setting up background delivery.</p>
              <Link className="button primary" to="/connect">Enter connection code<Icon name="arrow" /></Link>
            </>}
          </div>
        </li>
        <li className={steps[1] ? 'setup-step complete' : 'setup-step'}>
          <span className="step-number">{steps[1] ? <Icon name="check" /> : '2'}</span>
          <div>
            <h3>{steps[1] ? 'This browser is ready' : 'Enable notifications in this browser'}</h3>
            {setup.connected && !steps[1] ? <>
              <BrowserCard onChange={refreshWorkspace} registrationMissing={setup.account?.active_device_count === 0} />
              <InstallButton />
            </> : !steps[1] && <p className="muted small">Receive updates even when the app is closed. You’ll be asked for permission.</p>}
          </div>
        </li>
        <li className={steps[2] ? 'setup-step complete' : 'setup-step'}>
          <span className="step-number">{steps[2] ? <Icon name="check" /> : '3'}</span>
          <div>
            <h3>{steps[2] ? 'Phone alerts are on' : 'Turn on phone alerts'}</h3>
            {setup.connected && setup.browserReady && !steps[2]
              ? <NotificationsSection onChange={refreshWorkspace} />
              : !steps[2] && <p className="muted small">Choose when your agents can notify your registered devices.</p>}
          </div>
        </li>
      </ol>
      {setup.storageError && <div className="error-panel" role="alert"><p>{setup.storageError}</p><button onClick={setup.finish}>Try again</button></div>}
      {setup.connected && !steps.every(Boolean) && (
        <div className="setup-alternative">
          <button className="link" onClick={setup.finish}>Use the web inbox only</button>
          <span className="muted small">You can enable push alerts later in Settings.</span>
        </div>
      )}
    </section>
  );
}
