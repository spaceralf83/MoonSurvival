import { createStore } from 'zustand/vanilla';
import { detectDefaultQualityPreset, type QualityLevel } from '../config/qualityPresets';
import type { RenderBackend } from '../engine/createEngine';
import { LUNAR_GRAVITY } from '../engine/createPhysics';
import { resolveTouchControlsEnabled, type ControlMode } from '../input/InputManager';
import type { PlayerTelemetry } from '../player/LunarPlayerController';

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

  // Throttled telemetry (updated at ~4-6 Hz from main loop, never every frame)
  fps: number;
  drawCalls: number;
  activeBodies: number;
  gravity: number;
  loadedChunks: number;
  physicsChunks: number;
  player: PlayerTelemetry;

  // Cross-device quality, controls & UI state
  quality: QualityLevel;
  controlMode: ControlMode;
  touchControlsActive: boolean;
  lookSensitivity: number;
  pointerLocked: boolean;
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
  setTelemetry: (
    fps: number,
    drawCalls: number,
    activeBodies: number,
    gravity: number,
    loadedChunks: number,
    physicsChunks: number,
    player: PlayerTelemetry,
  ) => void;
  setQuality: (quality: QualityLevel) => void;
  setControlMode: (mode: ControlMode) => void;
  setLookSensitivity: (sensitivity: number) => void;
  setPointerLocked: (locked: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setOnline: (online: boolean) => void;
  setOfflineReady: (ready: boolean) => void;
  setUpdateAvailable: (available: boolean) => void;
  setInstallPromptAvailable: (available: boolean) => void;
  setStorageStatus: (storage: StorageStatus) => void;
}

const QUALITY_STORAGE_KEY = 'moonsurvival.quality.v1';
const CONTROL_STORAGE_KEY = 'moonsurvival.controlMode.v1';
const SENSITIVITY_STORAGE_KEY = 'moonsurvival.sensitivity.v1';

function loadSavedQuality(): QualityLevel {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(QUALITY_STORAGE_KEY) : null;
    if (raw === 'low' || raw === 'medium' || raw === 'high') return raw;
  } catch {
    // Ignore restricted storage access
  }
  return detectDefaultQualityPreset();
}

function loadSavedControlMode(): ControlMode {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CONTROL_STORAGE_KEY) : null;
    if (raw === 'auto' || raw === 'desktop' || raw === 'touch') return raw;
  } catch {
    // Ignore restricted storage access
  }
  return 'auto';
}

function loadSavedSensitivity(): number {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SENSITIVITY_STORAGE_KEY) : null;
    const parsed = raw ? Number(raw) : Number.NaN;
    if (Number.isFinite(parsed) && parsed >= 0.25 && parsed <= 2.5) return parsed;
  } catch {
    // Ignore restricted storage access
  }
  return 1.0;
}

const DEFAULT_PLAYER_TELEMETRY: PlayerTelemetry = {
  x: 0,
  y: 0,
  z: 0,
  headingDeg: 0,
  speed: 0,
  grounded: true,
  jetpackFuel: 100,
  lampOn: true,
};

export function createGameStore(initialQuality?: QualityLevel, initialControlMode?: ControlMode) {
  const controlMode = initialControlMode ?? loadSavedControlMode();

  return createStore<GameHudState>((set) => ({
    status: 'booting',
    errorMessage: null,
    backend: null,
    rendererInfo: 'Initialisiere…',

    fps: 0,
    drawCalls: 0,
    activeBodies: 0,
    gravity: LUNAR_GRAVITY,
    loadedChunks: 0,
    physicsChunks: 0,
    player: DEFAULT_PLAYER_TELEMETRY,

    quality: initialQuality ?? loadSavedQuality(),
    controlMode,
    touchControlsActive: resolveTouchControlsEnabled(controlMode),
    lookSensitivity: loadSavedSensitivity(),
    pointerLocked: false,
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
    setTelemetry: (fps, drawCalls, activeBodies, gravity, loadedChunks, physicsChunks, player) =>
      set({ fps, drawCalls, activeBodies, gravity, loadedChunks, physicsChunks, player }),
    setQuality: (quality) => {
      try {
        localStorage.setItem(QUALITY_STORAGE_KEY, quality);
      } catch {
        // Ignore persistence errors
      }
      set({ quality });
    },
    setControlMode: (mode) => {
      try {
        localStorage.setItem(CONTROL_STORAGE_KEY, mode);
      } catch {
        // Ignore persistence errors
      }
      set({ controlMode: mode, touchControlsActive: resolveTouchControlsEnabled(mode) });
    },
    setLookSensitivity: (sensitivity) => {
      const clamped = Math.max(0.25, Math.min(2.5, Math.round(sensitivity * 100) / 100));
      try {
        localStorage.setItem(SENSITIVITY_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore persistence errors
      }
      set({ lookSensitivity: clamped });
    },
    setPointerLocked: (pointerLocked) => set({ pointerLocked }),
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
