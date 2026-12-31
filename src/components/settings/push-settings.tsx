'use client';

import { useEffect, useState } from 'react';
import { Bell, Loader2, Smartphone } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useClientMounted } from '@/hooks/use-client-mounted';
import { useToast } from '@/hooks/use-toast';
import {
  getActivePushSubscription,
  getVapidPublicKey,
  isPushSupported,
  pushNeedsInstall,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/lib/push-client';

interface PushStatus {
  permission: NotificationPermission;
  subscribed: boolean;
}

/**
 * Per-device Web Push toggle for Settings → Notifications. Hidden when the
 * server has no VAPID key (push disabled) or the browser cannot subscribe.
 */
export function PushSettings() {
  const { toast } = useToast();
  const mounted = useClientMounted();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const supported =
    mounted && Boolean(getVapidPublicKey()) && isPushSupported();
  const needsInstall = supported && pushNeedsInstall();

  useEffect(() => {
    if (!supported || needsInstall) return;
    let cancelled = false;
    getActivePushSubscription()
      .catch(() => null)
      .then((subscription) => {
        if (cancelled) return;
        setStatus({
          subscribed: Boolean(subscription),
          permission:
            'Notification' in window ? Notification.permission : 'denied',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [supported, needsInstall]);

  function currentPermission(): NotificationPermission {
    return 'Notification' in window ? Notification.permission : 'denied';
  }

  async function handleToggle(next: boolean) {
    const key = getVapidPublicKey();
    if (!key) return;
    setBusy(true);
    try {
      if (next) {
        const result = await subscribeToPush(key);
        const permission = currentPermission();
        if (!result.ok) {
          setStatus((previous) => ({
            permission,
            subscribed: previous?.subscribed ?? false,
          }));
          if (result.reason === 'denied') {
            toast({
              title: 'Push notifications blocked',
              description:
                'Allow notifications for this site in your browser settings and try again.',
              variant: 'danger',
            });
          } else if (result.reason !== 'dismissed') {
            toast({
              title: 'Push notifications not enabled',
              description:
                'The browser could not register this device. Please try again.',
              variant: 'danger',
            });
          }
          return;
        }
        setStatus({ permission, subscribed: true });
        toast({
          title: 'Push notifications on',
          description:
            'This device will get a browser alert for notices that land in your bell.',
          variant: 'success',
        });
      } else {
        const serverOk = await unsubscribeFromPush();
        setStatus({ permission: currentPermission(), subscribed: false });
        toast({
          title: 'Push notifications off',
          description: serverOk
            ? 'This device will no longer receive browser alerts.'
            : 'This device is unsubscribed; the server will clean up its old registration.',
          variant: serverOk ? 'success' : 'danger',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;

  if (needsInstall) {
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="h-4 w-4 text-muted-foreground" aria-hidden />
            Push notifications on this device
          </p>
          <p className="text-sm text-muted-foreground">
            Install Platinum Showcase to your Home Screen first. On iOS, web
            push only works from the installed app.
          </p>
        </div>
      </div>
    );
  }

  if (!status) return null;

  const blocked = status.permission === 'denied' && !status.subscribed;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Label
          htmlFor="push-notifications"
          className="flex items-center gap-2 text-sm font-semibold"
        >
          <Bell className="h-4 w-4 text-muted-foreground" aria-hidden />
          Push notifications on this device
        </Label>
        <p className="text-sm text-muted-foreground">
          {blocked
            ? 'Notifications are blocked for this site in your browser settings. Allow them to switch push back on.'
            : 'Get a browser alert when a notice lands in your bell: followers, new platinums from hunters you follow, and moderation updates on your own plates.'}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {busy && (
          <Loader2
            className="h-4 w-4 animate-spin text-muted-foreground"
            aria-hidden
          />
        )}
        <Switch
          id="push-notifications"
          checked={status.subscribed}
          onCheckedChange={handleToggle}
          disabled={busy || blocked}
          aria-label="Push notifications on this device"
        />
      </div>
    </div>
  );
}
