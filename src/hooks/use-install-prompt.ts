'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { isIosDevice, isStandaloneMode } from '@/lib/pwa-client';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const noopSubscribe = () => () => {};

export interface InstallPromptState {
  /** Chrome/Edge/Android fired `beforeinstallprompt` and we can show the button. */
  canInstall: boolean;
  /** Already running as an installed app. */
  isStandalone: boolean;
  /** iOS Safari needs the manual Share → Add to Home Screen flow. */
  isIos: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export function useInstallPrompt(): InstallPromptState {
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  // Static environment flags: server snapshot false, client snapshot real,
  // so hydration never mismatches and no effect-time setState is needed.
  const isStandalone = useSyncExternalStore(
    noopSubscribe,
    isStandaloneMode,
    () => false,
  );
  const isIos = useSyncExternalStore(noopSubscribe, isIosDevice, () => false);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      // Keep the event so our own button can trigger the browser prompt later.
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!promptEvent) return 'unavailable' as const;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    setPromptEvent(null);
    return outcome;
  }, [promptEvent]);

  return {
    canInstall: Boolean(promptEvent) && !installed && !isStandalone,
    isStandalone,
    isIos,
    promptInstall,
  };
}
