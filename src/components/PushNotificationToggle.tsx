'use client';

import toast from 'react-hot-toast';
import { BellRing, BellOff } from 'lucide-react';
import { usePushNotifications } from '@/hooks/usePushNotifications';

const BASE_CLASS =
  'flex items-center gap-1.5 p-1.5 sm:px-3 sm:py-1.5 text-xs font-semibold rounded-xl border transition-all cursor-pointer';

/** Topbar button: turns browser-level alerts (visitors, chat messages, leads) on or off. */
export default function PushNotificationToggle() {
  const { status, enable, disable } = usePushNotifications();

  if (status === 'loading' || status === 'unsupported') return null;

  if (status === 'not-configured') {
    return (
      <span className="hidden lg:inline text-[11px] text-slate-400" title="Push keys are not set on the server yet">
        Alerts not set up
      </span>
    );
  }

  if (status === 'blocked') {
    return (
      <button
        type="button"
        onClick={() => toast.error('Notifications are blocked. Click the lock icon in the address bar, allow Notifications, then reload.')}
        title="Notifications are blocked in this browser"
        className={`${BASE_CLASS} text-rose-600 bg-rose-50 border-rose-200`}
      >
        <BellOff className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">Alerts blocked</span>
      </button>
    );
  }

  const isOn = status === 'on';
  const handleClick = async () => {
    if (isOn) {
      await disable();
      toast.success('Browser alerts turned off on this device');
      return;
    }
    const enabled = await enable();
    if (enabled) toast.success('Browser alerts are on. You will hear about visitors and chats even when this tab is closed.');
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={isOn ? 'Browser alerts are on (click to turn off)' : 'Turn on browser alerts for visitors and chats'}
      className={`${BASE_CLASS} ${
        isOn
          ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
          : 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100'
      }`}
    >
      <BellRing className="w-3.5 h-3.5" />
      <span className="hidden lg:inline">{isOn ? 'Alerts on' : 'Enable alerts'}</span>
    </button>
  );
}
