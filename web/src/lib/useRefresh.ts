import { useEffect } from 'react';

// Pause hidden pages, refresh on return, and never overlap requests.
export function useRefresh(refresh: () => Promise<void>, intervalMs = 3000) {
  useEffect(() => {
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      if (stopped || busy || document.visibilityState === 'hidden') return;
      clearTimeout(timer);
      busy = true;
      try { await refresh(); } finally {
        busy = false;
        if (!stopped) timer = setTimeout(run, intervalMs);
      }
    };
    void run();
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    window.addEventListener('aw:refresh', run);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('focus', run);
      window.removeEventListener('aw:refresh', run);
    };
  }, [refresh, intervalMs]);
}
