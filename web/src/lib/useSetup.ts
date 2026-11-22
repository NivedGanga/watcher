import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useApi } from './ApiContext';
import { kvGet, kvSet } from './kv';
import { pushSupport, thisBrowserDevice } from './push';
import type { MeResponse } from './api';
import { useRefresh } from './useRefresh';

export function useSetup() {
  const api = useApi();
  const { user } = useAuth();
  const key = `setup:${user!.uid}`;
  const [completed, setCompleted] = useState<boolean | null>(null);
  const [account, setAccount] = useState<MeResponse | null>(null);
  const [browserReady, setBrowserReady] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    let alive = true;
    kvGet<boolean>(key).then((saved) => {
      if (alive) setCompleted(saved === true);
    }).catch(() => {
      if (alive) setCompleted(false);
    });
    return () => { alive = false; };
  }, [key]);

  const refresh = useCallback(async () => {
    try {
      const [next, device] = await Promise.all([api.me(), thisBrowserDevice()]);
      setAccount(next);
      setBrowserReady(pushSupport() === 'ok' && !!device && next.active_device_count > 0 &&
        typeof Notification !== 'undefined' && Notification.permission === 'granted');
      setError('');
    } catch {
      setError('Couldn’t check your setup. Your inbox is still available.');
    }
  }, [api]);
  useRefresh(refresh, 15000);
  const retry = () => { setError(''); void refresh(); };

  const finish = useCallback(async () => {
    try {
      await kvSet(key, true);
      setCompleted(true);
      setStorageError('');
    } catch {
      setStorageError('Couldn’t save setup progress. Please try again.');
    }
  }, [key]);

  const connected = (account?.machine_count ?? 0) > 0;
  const ready = connected && browserReady && account?.notify_on_phone === true;
  useEffect(() => {
    if (completed === false && ready) void finish();
  }, [completed, ready, finish]);

  return {
    completed, account, browserReady, connected, error, storageError,
    loading: completed === null || (!account && !error), refresh, retry, finish,
  };
}
