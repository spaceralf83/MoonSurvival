import { useEffect, useState } from 'preact/hooks';
import { useStore } from '../state/useStore';
import { applyPwaUpdate } from '../pwa/registerPwa';

export function PwaBanner() {
  const updateAvailable = useStore((s) => s.updateAvailable);
  const offlineReady = useStore((s) => s.offlineReady);
  const [dismissedOffline, setDismissedOffline] = useState(false);

  // Auto-hide the offline-ready confirmation after 6s so it stays unobtrusive
  useEffect(() => {
    if (!offlineReady || dismissedOffline) return;
    const timer = window.setTimeout(() => setDismissedOffline(true), 6000);
    return () => window.clearTimeout(timer);
  }, [offlineReady, dismissedOffline]);

  if (updateAvailable) {
    return (
      <div class="safe-area-hud fixed bottom-14 left-0 right-0 z-50 flex justify-center pointer-events-none">
        <div class="pointer-events-auto flex items-center gap-3 rounded-xl border border-sky-400/60 bg-slate-950/95 px-4 py-2.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md">
          <span>Neue Version verfügbar – für Offline-Nutzung aktualisieren?</span>
          <button
            type="button"
            onClick={() => void applyPwaUpdate()}
            class="rounded-lg bg-sky-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            Aktualisieren
          </button>
        </div>
      </div>
    );
  }

  if (offlineReady && !dismissedOffline) {
    return (
      <div class="safe-area-hud fixed top-18 left-0 right-0 z-25 flex justify-center pointer-events-none">
        <div class="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-slate-950/90 px-3.5 py-2 text-xs text-emerald-200 shadow-xl backdrop-blur-md">
          <span>Offline-Cache aktiv – komplett ohne Internet spielbar.</span>
          <button
            type="button"
            onClick={() => setDismissedOffline(true)}
            aria-label="Hinweis schließen"
            class="rounded px-1.5 py-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return null;
}
