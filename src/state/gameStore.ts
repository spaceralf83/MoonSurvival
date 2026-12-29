import { createStore } from 'zustand/vanilla';
import { detectDefaultQualityPreset, type QualityLevel } from '../config/qualityPresets';
import type { RenderBackend } from '../engine/createEngine';
import { LUNAR_GRAVITY } from '../engine/createPhysics';

export interface StorageStatus {
  persisted: boolean | null;
  usageMb: number | null;
  quotaMb: number | null;
}

export interface GameHudState {
  // Engine lifecycle
  status: 'booting' | 'ready' | 'error';
  errorMessage: string | null;
  backend: RenderBackend | null;
  rendererInfo: string;

  // Throttled telemetry (updated at ~4-10 Hz from main loop, never every frame)
  fps: number;
  drawCalls: number;
  activeBodies: number;
  gravity: number;

  // Cross-device quality & UI state
  quality: QualityLevel;
  settingsOpen: boolean;
  inspectorOpen: boolean;

  // PWA & Offline status
  isOnline: boolean;
  offlineReady: boolean;
  updateAvailable: boolean;
  installPromptAvailable: boolean;
  storage: StorageStatus;

  // Actions
  setBootSuccess: (backend: RenderBackend, rendererInfo: string) => void;
  setBootError: (message: string) => void;
  setTelemetry: (fps: number, drawCalls: number, activeBodies: number, gravity: number) => void;
  setQuality: (quality: QualityLevel) => void;
  setSettingsOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setOnline: (online: boolean) => void;
  setOfflineReady: (ready: boolean) => void;
  setUpdateAvailable: (available: boolean) => void;
  setInstallPromptAvailable: (available: boolean) => void;
  setStorageStatus: (storage: StorageStatus) => void;
}

const QUALITY_STORAGE_KEY = 'moonsurvival.quality.v1';

function loadSavedQuality(): QualityLevel {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(QUALITY_STORAGE_KEY) : null;
    if (raw === 'low' || raw === 'medium' || raw === 'high') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in restricted private browsing modes
  }
  return detectDefaultQualityPreset();
}

export function createGameStore(initialQuality?: QualityLevel) {
  return createStore<GameHudState>((set) => ({
    status: 'booting',
    errorMessage: null,
    backend: null,
    rendererInfo: 'Initialisiere…',

    fps: 0,
    drawCalls: 0,
    activeBodies: 0,
    gravity: LUNAR_GRAVITY,

    quality: initialQuality ?? loadSavedQuality(),
    settingsOpen: false,
    inspectorOpen: false,

    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    offlineReady: false,
    updateAvailable: false,
    installPromptAvailable: false,
    storage: {
      persisted: null,
      usageMb: null,
      quotaMb: null,
    },

    setBootSuccess: (backend, rendererInfo) => set({ status: 'ready', errorMessage: null, backend, rendererInfo }),
    setBootError: (errorMessage) => set({ status: 'error', errorMessage }),
    setTelemetry: (fps, drawCalls, activeBodies, gravity) => set({ fps, drawCalls, activeBodies, gravity }),
    setQuality: (quality) => {
      try {
        localStorage.setItem(QUALITY_STORAGE_KEY, quality);
      } catch {
        // Ignore persistence errors
      }
      set({ quality });
    },
    setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
    setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
    setOnline: (isOnline) => set({ isOnline }),
    setOfflineReady: (offlineReady) => set({ offlineReady }),
    setUpdateAvailable: (updateAvailable) => set({ updateAvailable }),
    setInstallPromptAvailable: (installPromptAvailable) => set({ installPromptAvailable }),
    setStorageStatus: (storage) => set({ storage }),
  }));
}

export const gameStore = createGameStore();
