import { createStore } from 'zustand/vanilla';
import { detectDefaultQualityPreset, type QualityLevel } from '../config/qualityPresets';
import type { RenderBackend } from '../engine/createEngine';
import { LUNAR_GRAVITY } from '../engine/createPhysics';
import type { TargetedBaseModuleInfo } from '../engine/MoonScene';
import { resolveTouchControlsEnabled, type ControlMode } from '../input/InputManager';
import type { PlayerTelemetry } from '../player/LunarPlayerController';
import { createDefaultInventory, type InventoryMap } from '../survival/inventory';
import { createInitialSuitVitals, type SuitVitals } from '../survival/suitSimulation';
import type { TargetedResourceNode } from '../world/ResourceNodeManager';
import type { ModuleKind, TechTier } from '../building/baseCatalog';
import {
  createEmptyBaseSimState,
  type BaseSimulationState,
  type CableValidationResult,
} from '../building/baseSimulation';
import type {
  PlacementCandidate,
  TargetedPowerCable,
  TargetedPowerNode,
} from '../building/snapping';
import {
  evaluateLunarCycle,
  INITIAL_LUNAR_CYCLE_PHASE,
  type LunarCycleSnapshot,
} from '../world/lunarCycle';
import { DEFAULT_ROVER_SPAWN, type RoverTelemetry } from '../vehicle/LunarRoverController';
import {
  createEmptyExplorationSnapshot,
  type ExplorationMapSnapshot,
} from '../world/explorationMap';

export interface StorageStatus {
  persisted: boolean | null;
  usageMb: number | null;
  quotaMb: number | null;
}

export interface MapModulePin {
  x: number;
  z: number;
  powered: boolean;
  kind: ModuleKind;
}

export interface TelemetrySnapshot {
  fps: number;
  drawCalls: number;
  activeBodies: number;
  gravity: number;
  loadedChunks: number;
  physicsChunks: number;
  player: PlayerTelemetry;
  suit: SuitVitals;
  inventory: InventoryMap;
  targetNode: TargetedResourceNode | null;
  isMining: boolean;
  inColdCrater: boolean;
  base: BaseSimulationState;
  buildMode: boolean;
  cableMode: boolean;
  selectedBuildTier: TechTier;
  selectedModuleKind: ModuleKind;
  buildPreview: PlacementCandidate | null;
  targetedModule: TargetedBaseModuleInfo | null;
  cableStartNodeId: string | null;
  cableStartNodeName: string | null;
  targetedPowerNode: TargetedPowerNode | null;
  targetedCable?: TargetedPowerCable | null;
  cableValidation: CableValidationResult | null;
  lunarCycle: LunarCycleSnapshot;
  rover: RoverTelemetry;
  roverBuilt?: boolean;
  starterRobotDockUsed?: boolean;
  inRover: boolean;
  nearRover: boolean;
  playTimeSec?: number;
  resourceSeed?: number;
  exploration?: ExplorationMapSnapshot;
  mapModules?: MapModulePin[];
}

export interface GameHudState {
  // Engine lifecycle
  status: 'booting' | 'ready' | 'error';
  errorMessage: string | null;
  backend: RenderBackend | null;
  rendererInfo: string;

  // Throttled telemetry (~5 Hz)
  fps: number;
  drawCalls: number;
  activeBodies: number;
  gravity: number;
  loadedChunks: number;
  physicsChunks: number;
  player: PlayerTelemetry;

  // Optimus Robot Survival, Rotary Drill, Base Building, Power Cables, Rover & Lunar Cycle state
  suit: SuitVitals;
  inventory: InventoryMap;
  targetNode: TargetedResourceNode | null;
  isMining: boolean;
  inColdCrater: boolean;
  base: BaseSimulationState;
  buildMode: boolean;
  cableMode: boolean;
  selectedBuildTier: TechTier;
  selectedModuleKind: ModuleKind;
  buildPreview: PlacementCandidate | null;
  targetedModule: TargetedBaseModuleInfo | null;
  cableStartNodeId: string | null;
  cableStartNodeName: string | null;
  targetedPowerNode: TargetedPowerNode | null;
  targetedCable: TargetedPowerCable | null;
  cableValidation: CableValidationResult | null;
  lunarCycle: LunarCycleSnapshot;
  rover: RoverTelemetry;
  roverBuilt: boolean;
  starterRobotDockUsed: boolean;
  inRover: boolean;
  nearRover: boolean;
  playTimeSec: number;
  resourceSeed: number;
  exploration: ExplorationMapSnapshot;
  mapModules: MapModulePin[];
  inventoryOpen: boolean;
  lastSavedAt: number | null;
  notice: string | null;

  // Cross-device quality, audio, controls & UI state
  quality: QualityLevel;
  controlMode: ControlMode;
  touchControlsActive: boolean;
  lookSensitivity: number;
  audioMuted: boolean;
  audioVolume: number;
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
  setTelemetry: (snapshot: TelemetrySnapshot) => void;
  setInventoryOpen: (open: boolean) => void;
  setLastSavedAt: (timestamp: number | null) => void;
  setNotice: (notice: string | null) => void;
  setQuality: (quality: QualityLevel) => void;
  setControlMode: (mode: ControlMode) => void;
  setLookSensitivity: (sensitivity: number) => void;
  setAudioMuted: (muted: boolean) => void;
  setAudioVolume: (volume: number) => void;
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
const AUDIO_MUTED_STORAGE_KEY = 'moonsurvival.audioMuted.v1';
const AUDIO_VOLUME_STORAGE_KEY = 'moonsurvival.audioVolume.v1';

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

function loadSavedAudioMuted(): boolean {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_MUTED_STORAGE_KEY) : null;
    if (raw === 'true') return true;
  } catch {
    // Ignore restricted storage access
  }
  return false;
}

function loadSavedAudioVolume(): number {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_VOLUME_STORAGE_KEY) : null;
    const parsed = raw ? Number(raw) : Number.NaN;
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
  } catch {
    // Ignore restricted storage access
  }
  return 0.65;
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

const DEFAULT_ROVER_TELEMETRY: RoverTelemetry = {
  x: DEFAULT_ROVER_SPAWN.x,
  y: 0,
  z: DEFAULT_ROVER_SPAWN.z,
  speedMs: 0,
  speedKmh: 0,
  headingDeg: 37,
  battery: 100,
  headlightsOn: true,
  charging: false,
  occupied: false,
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

    suit: createInitialSuitVitals(),
    inventory: createDefaultInventory(),
    targetNode: null,
    isMining: false,
    inColdCrater: false,
    base: createEmptyBaseSimState(),
    buildMode: false,
    cableMode: false,
    selectedBuildTier: 1,
    selectedModuleKind: 'printer_3d',
    buildPreview: null,
    targetedModule: null,
    cableStartNodeId: null,
    cableStartNodeName: null,
    targetedPowerNode: null,
    targetedCable: null,
    cableValidation: null,
    lunarCycle: evaluateLunarCycle(INITIAL_LUNAR_CYCLE_PHASE),
    rover: DEFAULT_ROVER_TELEMETRY,
    roverBuilt: false,
    starterRobotDockUsed: false,
    inRover: false,
    nearRover: false,
    playTimeSec: 0,
    resourceSeed: 0,
    exploration: createEmptyExplorationSnapshot(),
    mapModules: [],
    inventoryOpen: false,
    lastSavedAt: null,
    notice: null,

    quality: initialQuality ?? loadSavedQuality(),
    controlMode,
    touchControlsActive: resolveTouchControlsEnabled(controlMode),
    lookSensitivity: loadSavedSensitivity(),
    audioMuted: loadSavedAudioMuted(),
    audioVolume: loadSavedAudioVolume(),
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
    setTelemetry: (snapshot) =>
      set((prev) => ({
        fps: snapshot.fps,
        drawCalls: snapshot.drawCalls,
        activeBodies: snapshot.activeBodies,
        gravity: snapshot.gravity,
        loadedChunks: snapshot.loadedChunks,
        physicsChunks: snapshot.physicsChunks,
        player: snapshot.player,
        suit: snapshot.suit,
        inventory: snapshot.inventory,
        targetNode: snapshot.targetNode,
        isMining: snapshot.isMining,
        inColdCrater: snapshot.inColdCrater,
        base: snapshot.base,
        buildMode: snapshot.buildMode,
        cableMode: snapshot.cableMode,
        selectedBuildTier: snapshot.selectedBuildTier,
        selectedModuleKind: snapshot.selectedModuleKind,
        buildPreview: snapshot.buildPreview,
        targetedModule: snapshot.targetedModule,
        cableStartNodeId: snapshot.cableStartNodeId,
        cableStartNodeName: snapshot.cableStartNodeName,
        targetedPowerNode: snapshot.targetedPowerNode,
        targetedCable: snapshot.targetedCable ?? null,
        cableValidation: snapshot.cableValidation,
        lunarCycle: snapshot.lunarCycle,
        rover: snapshot.rover,
        roverBuilt: snapshot.roverBuilt ?? prev.roverBuilt,
        starterRobotDockUsed: snapshot.starterRobotDockUsed ?? prev.starterRobotDockUsed,
        inRover: snapshot.inRover,
        nearRover: snapshot.nearRover,
        playTimeSec: snapshot.playTimeSec ?? prev.playTimeSec,
        resourceSeed: snapshot.resourceSeed ?? prev.resourceSeed,
        exploration: snapshot.exploration ?? prev.exploration,
        mapModules: snapshot.mapModules ?? prev.mapModules,
      })),
    setInventoryOpen: (inventoryOpen) =>
      set((state) => ({
        inventoryOpen,
        settingsOpen: inventoryOpen ? false : state.settingsOpen,
      })),
    setLastSavedAt: (lastSavedAt) => set({ lastSavedAt }),
    setNotice: (notice) => set({ notice }),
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
    setAudioMuted: (audioMuted) => {
      try {
        localStorage.setItem(AUDIO_MUTED_STORAGE_KEY, String(audioMuted));
      } catch {
        // Ignore persistence errors
      }
      set({ audioMuted });
    },
    setAudioVolume: (volume) => {
      const clamped = Math.max(0, Math.min(1, Math.round(volume * 100) / 100));
      try {
        localStorage.setItem(AUDIO_VOLUME_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore persistence errors
      }
      set({ audioVolume: clamped });
    },
    setPointerLocked: (pointerLocked) => set({ pointerLocked }),
    setSettingsOpen: (settingsOpen) =>
      set((state) => ({
        settingsOpen,
        inventoryOpen: settingsOpen ? false : state.inventoryOpen,
      })),
    setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
    setOnline: (isOnline) => set({ isOnline }),
    setOfflineReady: (offlineReady) => set({ offlineReady }),
    setUpdateAvailable: (updateAvailable) => set({ updateAvailable }),
    setInstallPromptAvailable: (installPromptAvailable) => set({ installPromptAvailable }),
    setStorageStatus: (storage) => set({ storage }),
  }));
}

export const gameStore = createGameStore();
