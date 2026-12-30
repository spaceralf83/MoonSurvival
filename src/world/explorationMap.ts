import { DEFAULT_WORLD_SEED, sampleLunarSurface } from '../terrain/lunarHeightmap';
import { ICE_CRATER_THRESHOLD } from './resourceNodes';

/** Grid resolution in meters per explored map cell. */
export const EXPLORATION_CELL_SIZE = 12;

export interface ExploredCellInfo {
  gx: number;
  gz: number;
  /** Normalized terrain elevation shade in [0, 1] for subtle relief rendering. */
  shade: number;
  /** True when the cell lies inside a deep cold crater (ice zone). */
  isColdCrater: boolean;
}

export interface ExplorationMapSnapshot {
  cellSize: number;
  cells: ExploredCellInfo[];
  exploredCount: number;
  /** Approximate explored lunar surface area in square meters. */
  exploredAreaM2: number;
}

export function worldToCellCoord(coord: number): number {
  return Math.floor(coord / EXPLORATION_CELL_SIZE);
}

export function makeCellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function parseCellKey(key: string): { gx: number; gz: number } | null {
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const gx = Number(parts[0]);
  const gz = Number(parts[1]);
  if (!Number.isInteger(gx) || !Number.isInteger(gz)) return null;
  return { gx, gz };
}

/**
 * Tracks explored lunar surface cells around the Optimus robot and Rover so the
 * Tesla-style Rover navigation map can display only discovered terrain, craters,
 * and landmarks.
 */
export class ExplorationMapTracker {
  private readonly worldSeed: number;
  private readonly cells = new Map<string, ExploredCellInfo>();
  private cachedSnapshot: ExplorationMapSnapshot | null = null;
  private lastRevealGx = Number.NaN;
  private lastRevealGz = Number.NaN;
  private lastRevealRadius = -1;

  constructor(worldSeed: number = DEFAULT_WORLD_SEED, initialCellKeys: string[] = []) {
    this.worldSeed = worldSeed;
    if (initialCellKeys.length > 0) {
      this.restoreCellKeys(initialCellKeys);
    } else {
      // Always reveal the immediate Starship landing apron on mission start
      this.revealAround(0, 0, 26);
    }
  }

  private createCellInfo(gx: number, gz: number): ExploredCellInfo {
    const cx = (gx + 0.5) * EXPLORATION_CELL_SIZE;
    const cz = (gz + 0.5) * EXPLORATION_CELL_SIZE;
    const surf = sampleLunarSurface(cx, cz, this.worldSeed);
    // Map lunar height (~ -4m .. +6m) into [0, 1] subtle grayscale relief
    const shade = Math.max(0, Math.min(1, (surf.height + 4.0) / 10.0));
    return {
      gx,
      gz,
      shade: Math.round(shade * 100) / 100,
      isColdCrater: surf.craterDelta <= ICE_CRATER_THRESHOLD,
    };
  }

  /**
   * Reveals all map cells within `radiusMeters` of world position (x, z).
   * Returns true if at least one new cell was discovered.
   */
  public revealAround(x: number, z: number, radiusMeters: number): boolean {
    const centerGx = worldToCellCoord(x);
    const centerGz = worldToCellCoord(z);
    if (
      centerGx === this.lastRevealGx &&
      centerGz === this.lastRevealGz &&
      radiusMeters <= this.lastRevealRadius
    ) {
      return false;
    }

    this.lastRevealGx = centerGx;
    this.lastRevealGz = centerGz;
    this.lastRevealRadius = radiusMeters;

    const cellRadius = Math.ceil(radiusMeters / EXPLORATION_CELL_SIZE);
    const radiusSq = radiusMeters * radiusMeters;
    let added = false;

    for (let dz = -cellRadius; dz <= cellRadius; dz++) {
      for (let dx = -cellRadius; dx <= cellRadius; dx++) {
        const gx = centerGx + dx;
        const gz = centerGz + dz;
        const cellCenterX = (gx + 0.5) * EXPLORATION_CELL_SIZE;
        const cellCenterZ = (gz + 0.5) * EXPLORATION_CELL_SIZE;
        const ddx = cellCenterX - x;
        const ddz = cellCenterZ - z;
        if (ddx * ddx + ddz * ddz > radiusSq) continue;

        const key = makeCellKey(gx, gz);
        if (!this.cells.has(key)) {
          this.cells.set(key, this.createCellInfo(gx, gz));
          added = true;
        }
      }
    }

    if (added) {
      this.cachedSnapshot = null;
    }
    return added;
  }

  public getCellKeys(): string[] {
    return Array.from(this.cells.keys());
  }

  public restoreCellKeys(keys: string[]): void {
    this.cells.clear();
    this.lastRevealGx = Number.NaN;
    this.lastRevealGz = Number.NaN;
    this.lastRevealRadius = -1;
    this.cachedSnapshot = null;

    for (const key of keys) {
      const parsed = parseCellKey(key);
      if (!parsed) continue;
      const normKey = makeCellKey(parsed.gx, parsed.gz);
      if (!this.cells.has(normKey)) {
        this.cells.set(normKey, this.createCellInfo(parsed.gx, parsed.gz));
      }
    }

    if (this.cells.size === 0) {
      this.revealAround(0, 0, 26);
    }
  }

  public reset(): void {
    this.cells.clear();
    this.lastRevealGx = Number.NaN;
    this.lastRevealGz = Number.NaN;
    this.lastRevealRadius = -1;
    this.cachedSnapshot = null;
    this.revealAround(0, 0, 26);
  }

  public getSnapshot(): ExplorationMapSnapshot {
    if (!this.cachedSnapshot) {
      const list = Array.from(this.cells.values());
      this.cachedSnapshot = {
        cellSize: EXPLORATION_CELL_SIZE,
        cells: list,
        exploredCount: list.length,
        exploredAreaM2: list.length * EXPLORATION_CELL_SIZE * EXPLORATION_CELL_SIZE,
      };
    }
    return this.cachedSnapshot;
  }
}

export function createEmptyExplorationSnapshot(): ExplorationMapSnapshot {
  return {
    cellSize: EXPLORATION_CELL_SIZE,
    cells: [],
    exploredCount: 0,
    exploredAreaM2: 0,
  };
}
