'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * Browser-level alerts: registers the service worker and subscribes this browser to Web Push, so
 * the team is alerted about visitors and chat messages even with the dashboard tab closed.
 *
 * Status: 'loading' | 'unsupported' | 'not-configured' | 'blocked' | 'off' | 'on'
 */
export type PushStatus = 'loading' | 'unsupported' | 'not-configured' | 'blocked' | 'off' | 'on';

const SERVICE_WORKER_URL = '/sw.js';
const SUBSCRIBE_URL = '/api/push/subscribe';

function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function toApplicationServerKey(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function saveSubscription(subscription: PushSubscription): Promise<boolean> {
  const response = await fetch(SUBSCRIBE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  return response.ok;
}

async function fetchPublicKey(): Promise<string> {
  const response = await fetch(SUBSCRIBE_URL);
  const data = await response.json().catch(() => ({}));
  return typeof data.publicKey === 'string' ? data.publicKey : '';
}

/** Works out the current state without touching React state, and refreshes the saved subscription. */
async function detectStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return 'unsupported';
  if (!(await fetchPublicKey())) return 'not-configured';
  if (Notification.permission === 'denied') return 'blocked';

  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  const existing = await registration.pushManager.getSubscription();
  if (!existing || Notification.permission !== 'granted') return 'off';
  await saveSubscription(existing).catch(() => false);
  return 'on';
}

export function usePushNotifications() {
  const [status, setStatus] = useState<PushStatus>('loading');

  useEffect(() => {
    let cancelled = false;
    detectStatus()
      .then((next) => !cancelled && setStatus(next))
      .catch(() => !cancelled && setStatus('unsupported'));
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = useCallback(async (): Promise<boolean> => {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'blocked' : 'off');
        return false;
      }
      const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL);
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toApplicationServerKey(await fetchPublicKey()),
        }));
      const saved = await saveSubscription(subscription);
      setStatus(saved ? 'on' : 'off');
      return saved;
    } catch {
      setStatus('off');
      return false;
    }
  }, []);

  const disable = useCallback(async (): Promise<void> => {
    const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await fetch(SUBSCRIBE_URL, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }).catch(() => null);
      await subscription.unsubscribe();
    }
    setStatus('off');
  }, []);

  return { status, enable, disable };
}
