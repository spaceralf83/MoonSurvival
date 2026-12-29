import { registerSW } from 'virtual:pwa-register';
import { gameStore } from '../state/gameStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let wakeLockSentinel: WakeLockSentinel | null = null;

/**
 * Registers the Workbox service worker, monitors online/offline state,
 * captures PWA install prompts, and queries persistent browser storage.
 */
export function initPwaLifecycle(): void {
  const store = gameStore.getState();

  const handleOnline = () => gameStore.getState().setOnline(true);
  const handleOffline = () => gameStore.getState().setOnline(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    gameStore.getState().setInstallPromptAvailable(true);
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    gameStore.getState().setInstallPromptAvailable(false);
  });

  updateSwFn = registerSW({
    immediate: true,
    onOfflineReady() {
      gameStore.getState().setOfflineReady(true);
    },
    onNeedRefresh() {
      gameStore.getState().setUpdateAvailable(true);
    },
    onRegisterError(error) {
      console.warn('[MoonSurvival PWA] Service Worker registration error:', error);
    },
  });

  // If already controlled by an active Service Worker, offline cache is ready
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    store.setOfflineReady(true);
  }

  void refreshStorageStatus();
  void requestWakeLockOnInteraction();
}

export async function applyPwaUpdate(): Promise<void> {
  if (updateSwFn) {
    await updateSwFn(true);
  }
}

export async function triggerPwaInstall(): Promise<boolean> {
  if (!deferredInstallPrompt) return false;
  await deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  gameStore.getState().setInstallPromptAvailable(false);
  return choice.outcome === 'accepted';
}

export async function refreshStorageStatus(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.storage) return;

  try {
    const persisted = typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : null;
    const estimate = typeof navigator.storage.estimate === 'function' ? await navigator.storage.estimate() : null;

    const usageMb = estimate?.usage != null ? Math.round((estimate.usage / (1024 * 1024)) * 10) / 10 : null;
    const quotaMb = estimate?.quota != null ? Math.round((estimate.quota / (1024 * 1024)) * 10) / 10 : null;

    gameStore.getState().setStorageStatus({ persisted, usageMb, quotaMb });
  } catch {
    // Ignore storage estimation failures
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    const granted = await navigator.storage.persist();
    await refreshStorageStatus();
    return granted;
  } catch {
    return false;
  }
}

/**
 * Keeps mobile/tablet screens awake while actively playing, re-acquiring on tab visibility change.
 */
async function requestWakeLockOnInteraction(): Promise<void> {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

  const acquire = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
    } catch {
      // Wake lock can fail if battery saver is active or permission not yet granted
    }
  };

  window.addEventListener('pointerdown', () => {
    if (!wakeLockSentinel) {
      void acquire();
    }
  }, { once: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void acquire();
    } else {
      wakeLockSentinel = null;
    }
  });
}
