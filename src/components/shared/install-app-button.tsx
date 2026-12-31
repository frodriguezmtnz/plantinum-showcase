'use client';

import { Download, Share, Smartphone } from 'lucide-react';
import { useInstallPrompt } from '@/hooks/use-install-prompt';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Compact "Install app" trigger for menus. Renders nothing when the browser has
 * no install prompt available (desktop Firefox, installed app, etc.).
 */
export function InstallAppButton({
  className,
  onInstalled,
}: {
  className?: string;
  onInstalled?: () => void;
}) {
  const { canInstall, promptInstall } = useInstallPrompt();
  if (!canInstall) return null;

  return (
    <Button
      type="button"
      variant="outline"
      className={cn('gap-2', className)}
      onClick={async () => {
        const outcome = await promptInstall();
        if (outcome === 'accepted') onInstalled?.();
      }}
    >
      <Download className="h-4 w-4" aria-hidden />
      Install app
    </Button>
  );
}

/**
 * Settings row: offers the native install prompt when available, explains the
 * iOS Share → Add to Home Screen flow on Safari, and confirms when already
 * running as an installed app.
 */
export function InstallAppRow() {
  const { canInstall, isStandalone, isIos, promptInstall } = useInstallPrompt();

  if (isStandalone) {
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="h-4 w-4 text-muted-foreground" aria-hidden />
            Installed app
          </p>
          <p className="text-sm text-muted-foreground">
            You are running Platinum Showcase as an installed app on this device.
          </p>
        </div>
      </div>
    );
  }

  if (canInstall) {
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Download className="h-4 w-4 text-muted-foreground" aria-hidden />
            Install Platinum Showcase
          </p>
          <p className="text-sm text-muted-foreground">
            Add the app to your home screen with its own icon and full-screen
            window. It opens instantly and keeps its own notification settings.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => promptInstall()}>
          <Download className="h-4 w-4" aria-hidden />
          Install
        </Button>
      </div>
    );
  }

  if (isIos) {
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Share className="h-4 w-4 text-muted-foreground" aria-hidden />
            Add to Home Screen
          </p>
          <p className="text-sm text-muted-foreground">
            On iPhone and iPad, tap the Share button in Safari and choose{' '}
            <span className="font-medium text-foreground">
              Add to Home Screen
            </span>{' '}
            to install the app. Push notifications require the installed app on
            iOS.
          </p>
        </div>
      </div>
    );
  }

  return null;
}
