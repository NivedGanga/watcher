import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

// Listen outside the signed-in dashboard so an already-open sign-in window
// retains the question destination when a notification focuses it.
export function NotificationNavigation() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const serviceWorker = navigator.serviceWorker;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { kind?: string; event_id?: string } | undefined;
      if (data?.kind === 'agentwatch-alert-click' && typeof data.event_id === 'string' && data.event_id) {
        navigate(`/?alert=${encodeURIComponent(data.event_id)}`);
      }
    };
    serviceWorker.addEventListener('message', onMessage);
    return () => serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);
  return null;
}
