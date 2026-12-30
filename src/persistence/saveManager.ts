import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { DEFAULT_WORLD_SEED } from '../terrain/lunarHeightmap';
import { createDefaultInventory, sanitizeInventory, type InventoryMap } from '../survival/inventory';
import { createInitialSuitVitals, type SuitVitals } from '../survival/suitSimulation';
import { MODULE_CATALOG, type ModuleKind, type PlacedModuleRecord } from '../building/baseCatalog';
import type { PowerCableRecord } from '../building/baseSimulation';
import { INITIAL_LUNAR_CYCLE_PHASE } from '../world/lunarCycle';
import { DEFAULT_ROVER_SPAWN, type SavedRoverState } from '../vehicle/LunarRoverController';
import { DEFAULT_PLAYER_SPAWN } from '../player/LunarPlayerController';

export const SAVE_SCHEMA_VERSION = 4;
const DB_NAME = 'moonsurvival-db';
const DB_VERSION = 1;
const STORE_SAVES = 'saves';
export const AUTOSAVE_SLOT_ID = 'autosave';

export interface SavedPlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  jetpackFuel: number;
  lampOn: boolean;
}

export interface MoonSaveData {
  schemaVersion: number;
  slotId: string;
  saveName: string;
  worldSeed: number;
  /** Independent seed for procedural resource vein distribution (regenerated on permadeath). */
  resourceSeed?: number;
  savedAt: number;
  playTimeSec: number;
  player: SavedPlayerState;
  suit: Pick<SuitVitals, 'oxygen' | 'power' | 'suitTempC' | 'health'>;
  inventory: InventoryMap;
  /** Delta list of depleted deterministic resource node IDs ("cx:cz:idx"). */
  depletedNodeIds: string[];
  /** Placed lunar base modules persisted in Schema v2+ (empty array for v1 imports). */
  placedModules: PlacedModuleRecord[];
  /** Explicit player-drawn power cables persisted in Schema v4+ (empty array for v1-v3 imports). */
  powerCables: PowerCableRecord[];
  /** Total stored battery energy across placed base networks. */
  baseStoredEnergy: number;
  /** Per-battery stored energy map (kWh) keyed by module ID and 'starship_core'. */
  batteryLevels?: Record<string, number>;
  /** True once the single free starter Robot Charging Station has been placed. */
  starterRobotDockUsed?: boolean;
  /** Normalized lunar day/night cycle phase in [0, 1) persisted in Schema v3+. */
  lunarCyclePhase: number;
  /** Lunar Rover position, battery, and headlight state persisted in Schema v3+. */
  rover: SavedRoverState;
  /** True when the player has constructed the Lunar Rover in Tier 1. */
  roverBuilt?: boolean;
  /** Explored lunar map cell keys ("gx,gz") for the Tesla Rover navigation map. */
  exploredCells?: string[];
}

interface MoonSurvivalDbSchema extends DBSchema {
  saves: {
    key: string;
    value: MoonSaveData;
  };
}

let dbPromise: Promise<IDBPDatabase<MoonSurvivalDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<MoonSurvivalDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<MoonSurvivalDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_SAVES)) {
          db.createObjectStore(STORE_SAVES, { keyPath: 'slotId' });
        }
      },
    });
  }
  return dbPromise;
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizePlacedModules(raw: unknown): PlacedModuleRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: PlacedModuleRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind;
    if (typeof kind !== 'string' || !(kind in MODULE_CATALOG)) continue;
    if (typeof rec.id !== 'string' || !rec.id || rec.id.length > 64) continue;
    valid.push({
      id: rec.id,
      kind: kind as ModuleKind,
      x: clampNum(rec.x, 0, -1e6, 1e6),
      y: clampNum(rec.y, 0, -500, 5000),
      z: clampNum(rec.z, 0, -1e6, 1e6),
      rotationY: clampNum(rec.rotationY, 0, -1e4, 1e4),
      ...(rec.isStarterFree === true ? { isStarterFree: true } : {}),
    });
  }
  return valid;
}

function sanitizeBatteryLevels(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k.length > 0 && k.length <= 64 && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.min(1e6, v);
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function sanitizePowerCables(raw: unknown): PowerCableRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: PowerCableRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.fromId !== 'string' || !rec.fromId || rec.fromId.length > 64) continue;
    if (typeof rec.toId !== 'string' || !rec.toId || rec.toId.length > 64) continue;
    if (rec.fromId === rec.toId) continue;
    const id =
      typeof rec.id === 'string' && rec.id && rec.id.length <= 64
        ? rec.id
        : `cab_${valid.length + 1}`;
    valid.push({ id, fromId: rec.fromId, toId: rec.toId });
  }
  return valid;
}

/**
 * Validates and normalizes untrusted JSON (Schema v1, v2, v3, or v4) into a safe MoonSaveData snapshot.
 */
export function validateMoonSaveData(raw: unknown): MoonSaveData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Ungültige Spielstandsdatei (kein JSON-Objekt).');
  }

  const obj = raw as Record<string, unknown>;
  const version = obj.schemaVersion;
  if (typeof version !== 'number' || version < 1 || version > SAVE_SCHEMA_VERSION) {
    throw new Error(`Nicht unterstützte Spielstands-Version: ${String(version)}`);
  }

  const rawPlayer = (obj.player ?? {}) as Record<string, unknown>;
  const rawSuit = (obj.suit ?? {}) as Record<string, unknown>;
  const defaultSuit = createInitialSuitVitals();

  const depletedRaw = Array.isArray(obj.depletedNodeIds) ? obj.depletedNodeIds : [];
  const depletedNodeIds = Array.from(
    new Set(depletedRaw.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length < 64)),
  );

  const rawRover = (obj.rover ?? {}) as Record<string, unknown>;
  const rawPhase =
    typeof obj.lunarCyclePhase === 'number' && Number.isFinite(obj.lunarCyclePhase)
      ? obj.lunarCyclePhase >= 0 && obj.lunarCyclePhase < 1
        ? obj.lunarCyclePhase
        : ((obj.lunarCyclePhase % 1) + 1) % 1
      : INITIAL_LUNAR_CYCLE_PHASE;

  const resourceSeedField =
    typeof obj.resourceSeed === 'number' && Number.isFinite(obj.resourceSeed)
      ? { resourceSeed: Math.floor(obj.resourceSeed) }
      : {};

  const exploredCellsField = Array.isArray(obj.exploredCells)
    ? {
        exploredCells: Array.from(
          new Set(
            obj.exploredCells.filter(
              (k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 24,
            ),
          ),
        ),
      }
    : {};

  const roverBuiltField =
    typeof obj.roverBuilt === 'boolean' ? { roverBuilt: obj.roverBuilt } : {};

  const batteryLevels = sanitizeBatteryLevels(obj.batteryLevels);
  const batteryLevelsField = batteryLevels ? { batteryLevels } : {};
  const starterRobotDockUsedField =
    typeof obj.starterRobotDockUsed === 'boolean'
      ? { starterRobotDockUsed: obj.starterRobotDockUsed }
      : {};

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    slotId: typeof obj.slotId === 'string' && obj.slotId ? obj.slotId : AUTOSAVE_SLOT_ID,
    saveName: typeof obj.saveName === 'string' && obj.saveName ? obj.saveName : 'Mond-Mission',
    worldSeed:
      typeof obj.worldSeed === 'number' && Number.isFinite(obj.worldSeed)
        ? Math.floor(obj.worldSeed)
        : DEFAULT_WORLD_SEED,
    ...resourceSeedField,
    savedAt: typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) ? obj.savedAt : Date.now(),
    playTimeSec: clampNum(obj.playTimeSec, 0, 0, 1e9),
    player: {
      x: clampNum(rawPlayer.x, DEFAULT_PLAYER_SPAWN.x, -1e6, 1e6),
      y: clampNum(rawPlayer.y, 1.5, -500, 5000),
      z: clampNum(rawPlayer.z, DEFAULT_PLAYER_SPAWN.z, -1e6, 1e6),
      yaw: clampNum(rawPlayer.yaw, DEFAULT_PLAYER_SPAWN.yaw, -1e4, 1e4),
      pitch: clampNum(rawPlayer.pitch, DEFAULT_PLAYER_SPAWN.pitch, -1.5, 1.5),
      jetpackFuel: clampNum(rawPlayer.jetpackFuel, 100, 0, 100),
      lampOn: typeof rawPlayer.lampOn === 'boolean' ? rawPlayer.lampOn : true,
    },
    suit: {
      oxygen: 100,
      power: clampNum(rawSuit.power, defaultSuit.power, 0, 100),
      suitTempC: clampNum(rawSuit.suitTempC, defaultSuit.suitTempC, -200, 200),
      health: clampNum(rawSuit.health, defaultSuit.health, 0, 100),
    },
    inventory: obj.inventory
      ? sanitizeInventory(obj.inventory as Record<string, unknown>)
      : createDefaultInventory(),
    depletedNodeIds,
    placedModules: sanitizePlacedModules(obj.placedModules),
    powerCables: sanitizePowerCables(obj.powerCables),
    baseStoredEnergy: clampNum(obj.baseStoredEnergy, 0, 0, 1e7),
    ...batteryLevelsField,
    ...starterRobotDockUsedField,
    lunarCyclePhase: rawPhase,
    rover: {
      x: clampNum(rawRover.x, DEFAULT_ROVER_SPAWN.x, -1e6, 1e6),
      y: clampNum(rawRover.y, 1.2, -500, 5000),
      z: clampNum(rawRover.z, DEFAULT_ROVER_SPAWN.z, -1e6, 1e6),
      yaw: clampNum(rawRover.yaw, DEFAULT_ROVER_SPAWN.yaw, -1e4, 1e4),
      battery: clampNum(rawRover.battery, 100, 0, 100),
      headlightsOn: typeof rawRover.headlightsOn === 'boolean' ? rawRover.headlightsOn : true,
    },
    ...roverBuiltField,
    ...exploredCellsField,
  };
}

/**
 * Encodes a MoonSaveData snapshot into a compact gzip-compressed `.moonsave` binary payload.
 */
export function encodeMoonSave(data: MoonSaveData): Uint8Array {
  const json = JSON.stringify(data);
  return gzipSync(strToU8(json), { level: 6 });
}

/**
 * Decodes either a gzip-compressed `.moonsave` binary or plain UTF-8 JSON backup into validated MoonSaveData.
 */
export function decodeMoonSave(bytes: Uint8Array): MoonSaveData {
  if (bytes.length === 0) {
    throw new Error('Die ausgewählte .moonsave-Datei ist leer.');
  }

  let jsonText: string;
  // Detect gzip magic bytes (0x1f 0x8b)
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const uncompressed = gunzipSync(bytes);
    jsonText = strFromU8(uncompressed);
  } else {
    jsonText = strFromU8(bytes);
  }

  const parsed: unknown = JSON.parse(jsonText);
  return validateMoonSaveData(parsed);
}

/** Persists a save snapshot into browser IndexedDB (100% offline). */
export async function saveGameToIndexedDb(data: MoonSaveData): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  await db.put(STORE_SAVES, { ...data, slotId: data.slotId || AUTOSAVE_SLOT_ID });
}

/** Loads a save snapshot from browser IndexedDB, returning null if none exists. */
export async function loadGameFromIndexedDb(
  slotId: string = AUTOSAVE_SLOT_ID,
): Promise<MoonSaveData | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await getDb();
    const record = await db.get(STORE_SAVES, slotId);
    return record ? validateMoonSaveData(record) : null;
  } catch (err) {
    console.warn('[MoonSurvival] Failed to load save from IndexedDB:', err);
    return null;
  }
}

/** Deletes a save slot from IndexedDB (for starting a fresh lunar mission). */
export async function clearSavedGame(slotId: string = AUTOSAVE_SLOT_ID): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  await db.delete(STORE_SAVES, slotId);
}

/** Triggers a browser file download of a compressed `.moonsave` backup. */
export function downloadMoonSaveFile(data: MoonSaveData): string {
  const bytes = encodeMoonSave(data);
  const blobBuffer = new Uint8Array(bytes.byteLength);
  blobBuffer.set(bytes);
  const blob = new Blob([blobBuffer], { type: 'application/octet-stream' });
  const now = new Date(data.savedAt);
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');
  const filename = `moonsurvival-${stamp}.moonsave`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
