'use client';

import { useEffect, useState } from 'react';
import { Bell, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useClientMounted } from '@/hooks/use-client-mounted';
import { useToast } from '@/hooks/use-toast';
import {
  getActivePushSubscription,
  getVapidPublicKey,
  isPushSupported,
  pushNeedsInstall,
  subscribeToPush,
} from '@/lib/push-client';

/**
 * Small prompt on /notifications inviting the user to turn on browser alerts
 * for this device. Disappears once subscribed or dismissed.
 */
export function PushPrompt() {
  const { toast } = useToast();
  const mounted = useClientMounted();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  const eligible =
    mounted &&
    Boolean(getVapidPublicKey()) &&
    isPushSupported() &&
    !pushNeedsInstall();

  useEffect(() => {
    if (!eligible || Notification.permission !== 'default') return;
    let cancelled = false;
    getActivePushSubscription()
      .catch(() => null)
      .then((subscription) => {
        if (cancelled) return;
        if (!subscription) setVisible(true);
      });
    return () => {
      cancelled = true;
    };
  }, [eligible]);

  if (!visible) return null;

  async function enable() {
    const key = getVapidPublicKey();
    if (!key) return;
    setBusy(true);
    try {
      const result = await subscribeToPush(key);
      setVisible(false);
      if (result.ok) {
        toast({
          title: 'Push notifications on',
          description: 'This device will alert you when a new notice arrives.',
          variant: 'success',
        });
      } else if (result.reason !== 'dismissed') {
        toast({
          title: 'Push notifications not enabled',
          description:
            result.reason === 'denied'
              ? 'Allow notifications for this site in your browser settings.'
              : 'The browser could not register this device. Please try again.',
          variant: 'danger',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/50 p-4">
      <div className="flex min-w-0 items-start gap-3">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold">Get push alerts on this device</p>
          <p className="text-sm text-muted-foreground">
            A browser alert when someone follows you, a hunter you follow posts
            a platinum, or a moderator acts on your plate.
          </p>
        </div>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={enable} disabled={busy}>
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Bell className="h-4 w-4" />
        )}
        Enable push
      </Button>
    </div>
  );
}
