import { useEffect, useState } from 'react';
import { isIos } from '../lib/push';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    listeners.forEach((l) => l());
  });
}

// Shows an Install action when the browser offers beforeinstallprompt.
function useInstallState() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return installed || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallButton() {
  const isInstalled = useInstallState();
  if (!deferred || isInstalled) return null;
  return (
    <button
      onClick={async () => {
        const ev = deferred;
        deferred = null;
        listeners.forEach((listener) => listener());
        await ev?.prompt().catch(() => undefined);
      }}
    >
      Install app
    </button>
  );
}

export function InstallSection() {
  const isInstalled = useInstallState();
  if (isInstalled) return null;
  return <section className="card install-card" aria-label="Install Snitch">
    <h2>Keep Snitch close</h2>
    <p className="muted small">{isIos()
      ? 'In Safari, tap Share → Add to Home Screen, then open Snitch from your Home Screen to enable push alerts.'
      : 'Add Snitch to your home screen or dock from your browser’s install menu. Installation is optional on desktop.'}</p>
    <InstallButton />
  </section>;
}
