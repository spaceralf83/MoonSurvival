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
        <div class="spx-panel-solid pointer-events-auto flex items-center gap-3 rounded-lg border-white/25 px-4 py-2.5 text-xs text-white">
          <span>Software-Update verfügbar – für Offline-Nutzung aktualisieren?</span>
          <button
            type="button"
            onClick={() => void applyPwaUpdate()}
            class="rounded-md bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-black hover:bg-zinc-200 cursor-pointer"
          >
            Update
          </button>
        </div>
      </div>
    );
  }

  if (offlineReady && !dismissedOffline) {
    return (
      <div class="safe-area-hud fixed top-18 left-0 right-0 z-25 flex justify-center pointer-events-none">
        <div class="spx-panel-solid pointer-events-auto flex items-center gap-2.5 rounded-lg border-emerald-500/40 px-3.5 py-2 text-xs text-zinc-200">
          <span class="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>Offline-Cache aktiv – komplett ohne Internet spielbar.</span>
          <button
            type="button"
            onClick={() => setDismissedOffline(true)}
            aria-label="Hinweis schließen"
            class="rounded px-1.5 py-0.5 text-zinc-500 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return null;
}
