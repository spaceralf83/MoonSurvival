import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';
import {
  MODULE_CATALOG,
  type ModuleKind,
  type PlacedModuleRecord,
  type SnapSocket,
} from './baseCatalog';

const SNAP_CAPTURE_RADIUS = 2.6;
const MIN_PLAYER_CLEARANCE = 1.65;
const LANDER_PAD_BLOCK_RADIUS = 3.2;

export interface PlacementCandidate {
  kind: ModuleKind;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  snappedToModuleId: string | null;
  valid: boolean;
  reason: string | null;
}

function rotateXZ(dx: number, dz: number, yaw: number): { x: number; z: number } {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: dx * c + dz * s,
    z: -dx * s + dz * c,
  };
}

function worldSocketPosition(
  mod: PlacedModuleRecord,
  socket: SnapSocket,
): { x: number; z: number; worldNormalAngle: number } {
  const rot = rotateXZ(socket.dx, socket.dz, mod.rotationY);
  return {
    x: mod.x + rot.x,
    z: mod.z + rot.z,
    worldNormalAngle: mod.rotationY + socket.normalAngle,
  };
}

/**
 * Computes ghost placement coordinates for a module in front of the player,
 * applying magnetic port-to-port snapping when close to compatible sockets
 * and validating overlaps, lander pad clearance, and player distance.
 */
export function computeBuildPlacement(params: {
  kind: ModuleKind;
  aimX: number;
  aimZ: number;
  playerX: number;
  playerZ: number;
  manualRotationY: number;
  placedModules: readonly PlacedModuleRecord[];
  canAfford: boolean;
  seed?: number;
}): PlacementCandidate {
  const {
    kind,
    aimX,
    aimZ,
    playerX,
    playerZ,
    manualRotationY,
    placedModules,
    canAfford,
    seed = DEFAULT_WORLD_SEED,
  } = params;

  const def = MODULE_CATALOG[kind];
  let x = aimX;
  let z = aimZ;
  let rotationY = manualRotationY;
  let y = sampleLunarHeight(x, z, seed);
  let snappedToModuleId: string | null = null;

  // Magnetic socket-to-socket snapping for modular structures (Habitats & Airlocks)
  if (def.sockets.length > 0 && placedModules.length > 0) {
    let bestDist = SNAP_CAPTURE_RADIUS;
    let bestPlacement: { x: number; y: number; z: number; rotationY: number; targetId: string } | null = null;

    for (const existing of placedModules) {
      const existingDef = MODULE_CATALOG[existing.kind];
      if (existingDef.sockets.length === 0) continue;

      for (const targetSocket of existingDef.sockets) {
        const ws = worldSocketPosition(existing, targetSocket);

        for (const mySocket of def.sockets) {
          // Orient new module so mySocket faces opposite to targetSocket's outward normal
          const candidateYaw = ws.worldNormalAngle + Math.PI - mySocket.normalAngle;
          const myRot = rotateXZ(mySocket.dx, mySocket.dz, candidateYaw);
          const candX = ws.x - myRot.x;
          const candZ = ws.z - myRot.z;
          const distToAim = Math.hypot(candX - aimX, candZ - aimZ);

          if (distToAim < bestDist) {
            bestDist = distToAim;
            // Match docked module Y slightly blended with terrain height so hallways stay level
            const terrainY = sampleLunarHeight(candX, candZ, seed);
            const dockedY = Math.abs(existing.y - terrainY) < 1.8 ? existing.y : terrainY;
            bestPlacement = {
              x: candX,
              y: dockedY,
              z: candZ,
              rotationY: candidateYaw,
              targetId: existing.id,
            };
          }
        }
      }
    }

    if (bestPlacement) {
      x = bestPlacement.x;
      y = bestPlacement.y;
      z = bestPlacement.z;
      rotationY = bestPlacement.rotationY;
      snappedToModuleId = bestPlacement.targetId;
    }
  }

  // Validation checks
  let valid = true;
  let reason: string | null = null;

  if (!canAfford) {
    valid = false;
    reason = 'Ressourcen fehlen';
  }

  if (valid && Math.hypot(x - playerX, z - playerZ) < def.footprintRadius + MIN_PLAYER_CLEARANCE - 0.6) {
    valid = false;
    reason = 'Zu nah am Spieler';
  }

  if (valid && Math.hypot(x, z) < LANDER_PAD_BLOCK_RADIUS + def.footprintRadius * 0.7) {
    valid = false;
    reason = 'Landepad freihalten';
  }

  if (valid) {
    for (const existing of placedModules) {
      const existingDef = MODULE_CATALOG[existing.kind];
      // Allow flush contact when magnetically snapped; otherwise enforce clearance
      const minSpacing =
        snappedToModuleId === existing.id
          ? (def.footprintRadius + existingDef.footprintRadius) * 0.78
          : (def.footprintRadius + existingDef.footprintRadius) * 0.94;
      if (Math.hypot(x - existing.x, z - existing.z) < minSpacing) {
        valid = false;
        reason = 'Kollision mit bestehendem Modul';
        break;
      }
    }
  }

  return {
    kind,
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    z: Math.round(z * 100) / 100,
    rotationY,
    snappedToModuleId,
    valid,
    reason,
  };
}

/**
 * Analytic ray-sphere targeting against placed modules (used for dismantling in Build Mode).
 */
export function findTargetedPlacedModule(
  rayOrigin: { x: number; y: number; z: number },
  rayDir: { x: number; y: number; z: number },
  placedModules: readonly PlacedModuleRecord[],
  maxDistance = 12,
): PlacedModuleRecord | null {
  let best: PlacedModuleRecord | null = null;
  let bestDist = maxDistance;

  for (const mod of placedModules) {
    const def = MODULE_CATALOG[mod.kind];
    const cx = mod.x;
    const cy = mod.y + def.size.y * 0.5;
    const cz = mod.z;

    const ox = cx - rayOrigin.x;
    const oy = cy - rayOrigin.y;
    const oz = cz - rayOrigin.z;

    const proj = ox * rayDir.x + oy * rayDir.y + oz * rayDir.z;
    if (proj < 0.6 || proj > bestDist) continue;

    const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
    const hitR = Math.max(def.footprintRadius, def.size.y * 0.6);
    if (perpSq <= hitR * hitR) {
      bestDist = proj;
      best = mod;
    }
  }

  return best;
}
