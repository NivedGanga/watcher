import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { kvGet, kvSet } from './kv';

export function useInbox() {
  const { user } = useAuth();
  const key = `read-alerts:${user!.uid}`;
  const [readIds, setReadIds] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    kvGet<string[]>(key).then((saved) => {
      if (alive) setReadIds(Array.isArray(saved) ? saved : []);
    }).catch(() => {
      if (alive) {
        setReadIds([]);
        setError('Couldn’t restore read status. Some notifications may appear again.');
      }
    });
    return () => { alive = false; };
  }, [key]);

  const markRead = useCallback(async (ids: string[]) => {
    if (saving || readIds === null || ids.every((id) => readIds.includes(id))) return;
    setSaving(true);
    setError('');
    const next = [...new Set([...readIds, ...ids])].slice(-500);
    try {
      await kvSet(key, next);
      setReadIds(next);
    } catch {
      setError('Couldn’t save read status. Your notifications are still here; please try again.');
    } finally { setSaving(false); }
  }, [key, saving, readIds]);

  return { readIds, markRead, saving, error };
}
