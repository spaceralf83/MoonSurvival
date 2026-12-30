import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';
import {
  STARSHIP_PAD_BLOCK_RADIUS,
  STARSHIP_TERMINAL_PORTS,
} from '../world/StarshipBase';
import {
  MODULE_CATALOG,
  type ModuleKind,
  type PlacedModuleRecord,
  type SnapSocket,
} from './baseCatalog';

const SNAP_CAPTURE_RADIUS = 2.8;
const MIN_PLAYER_CLEARANCE = 1.65;

/** Maximum horizontal build radius (m) around a placed 3D-Drucker. */
export const PRINTER_BUILD_RADIUS = 18.0;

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

export interface TargetedPowerNode {
  id: string;
  name: string;
  isStarship: boolean;
  kind?: ModuleKind;
  terminalX: number;
  terminalY: number;
  terminalZ: number;
  distance: number;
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
 * Checks whether a world XZ coordinate lies within direct build proximity of any placed 3D-Drucker
 * (optionally requiring that 3D-Drucker to be powered).
 */
export function isWithinPrinterBuildRadius(
  x: number,
  z: number,
  placedModules: readonly PlacedModuleRecord[],
  poweredModuleIds?: readonly string[],
): boolean {
  const poweredSet = poweredModuleIds ? new Set(poweredModuleIds) : null;
  for (const mod of placedModules) {
    if (mod.kind !== 'printer_3d') continue;
    if (poweredSet && !poweredSet.has(mod.id)) continue;
    if (Math.hypot(x - mod.x, z - mod.z) <= PRINTER_BUILD_RADIUS) {
      return true;
    }
  }
  return false;
}

/**
 * Computes ghost placement coordinates for a module in front of the player,
 * applying magnetic port-to-port snapping when close to compatible sockets
 * and validating 3D-Drucker power & proximity, Rover charging dock prerequisite,
 * free starter Robot dock, overlaps, Starship landing zone clearance, and player distance.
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
  tierUnlocked?: boolean;
  roverAlreadyBuilt?: boolean;
  poweredModuleIds?: readonly string[];
  starterRobotDockAvailable?: boolean;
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
    tierUnlocked = true,
    roverAlreadyBuilt = false,
    poweredModuleIds,
    starterRobotDockAvailable = false,
    seed = DEFAULT_WORLD_SEED,
  } = params;

  const def = MODULE_CATALOG[kind];
  let x = aimX;
  let z = aimZ;
  let rotationY = manualRotationY;
  let y = sampleLunarHeight(x, z, seed);
  let snappedToModuleId: string | null = null;

  // Magnetic socket-to-socket snapping for modular pressurized structures (Habitats, Domes, Airlocks, Hydroponics, Labs)
  if (def.sockets.length > 0 && placedModules.length > 0) {
    let bestDist = SNAP_CAPTURE_RADIUS;
    let bestPlacement: { x: number; y: number; z: number; rotationY: number; targetId: string } | null = null;

    for (const existing of placedModules) {
      const existingDef = MODULE_CATALOG[existing.kind];
      if (existingDef.sockets.length === 0) continue;

      for (const targetSocket of existingDef.sockets) {
        const ws = worldSocketPosition(existing, targetSocket);

        for (const mySocket of def.sockets) {
          const candidateYaw = ws.worldNormalAngle + Math.PI - mySocket.normalAngle;
          const myRot = rotateXZ(mySocket.dx, mySocket.dz, candidateYaw);
          const candX = ws.x - myRot.x;
          const candZ = ws.z - myRot.z;
          const distToAim = Math.hypot(candX - aimX, candZ - aimZ);

          if (distToAim < bestDist) {
            bestDist = distToAim;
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
  const isFreeStarterRobotDock = kind === 'charging_dock' && starterRobotDockAvailable;

  if (!tierUnlocked) {
    valid = false;
    reason = `Tech-Stufe ${def.tier} noch gesperrt`;
  }

  // Cornerstone rule: 3D-Drucker must be placed & powered first (except for the 1x free starter Robot Charging Dock)
  if (valid && kind !== 'printer_3d' && !isFreeStarterRobotDock) {
    const printers = placedModules.filter((m) => m.kind === 'printer_3d');
    if (printers.length === 0) {
      valid = false;
      reason = 'Zuerst 3D-Drucker platzieren';
    } else if (kind === 'lunar_rover' && roverAlreadyBuilt) {
      valid = false;
      reason = 'Mond-Rover bereits gebaut';
    } else if (
      kind === 'lunar_rover' &&
      !placedModules.some((m) => m.kind === 'rover_charging_dock')
    ) {
      valid = false;
      reason = 'Zuerst Rover-Ladestation bauen';
    } else if (
      poweredModuleIds !== undefined &&
      !printers.some((p) => poweredModuleIds.includes(p.id))
    ) {
      valid = false;
      reason = '3D-Drucker hat keinen Strom — ans Stromnetz anschließen';
    } else if (!isWithinPrinterBuildRadius(x, z, placedModules, poweredModuleIds)) {
      valid = false;
      reason = `Nur in direkter Nähe eines bestromten 3D-Druckers baubar (max. ${PRINTER_BUILD_RADIUS} m)`;
    }
  }

  if (valid && !isFreeStarterRobotDock && !canAfford) {
    valid = false;
    reason = 'Ressourcen fehlen';
  }

  if (valid && Math.hypot(x - playerX, z - playerZ) < def.footprintRadius + MIN_PLAYER_CLEARANCE - 0.6) {
    valid = false;
    reason = 'Zu nah am Roboter';
  }

  if (valid && Math.hypot(x, z) < STARSHIP_PAD_BLOCK_RADIUS + def.footprintRadius * 0.72) {
    valid = false;
    reason = 'Starship-Landezone freihalten';
  }

  if (valid) {
    for (const existing of placedModules) {
      const existingDef = MODULE_CATALOG[existing.kind];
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
  maxDistance = 14,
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

/**
 * Analytic ray-sphere targeting against both placed base modules AND all landed SpaceX Starship
 * external power terminals so the player can seamlessly wire power cables to/from any Starship port.
 */
export function findTargetedPowerNode(
  rayOrigin: { x: number; y: number; z: number },
  rayDir: { x: number; y: number; z: number },
  placedModules: readonly PlacedModuleRecord[],
  starshipGroundY: number,
  maxDistance = 18,
  starshipPortPositions?: Readonly<Record<string, { x: number; y: number; z: number }>>,
): TargetedPowerNode | null {
  let best: TargetedPowerNode | null = null;
  let bestDist = maxDistance;

  // 1. Check all Starship external power junction ports
  for (const port of STARSHIP_TERMINAL_PORTS) {
    const pos = starshipPortPositions?.[port.id];
    const tx = pos ? pos.x : port.x;
    const ty = pos ? pos.y : starshipGroundY + port.y;
    const tz = pos ? pos.z : port.z;
    const ox = tx - rayOrigin.x;
    const oy = ty - rayOrigin.y;
    const oz = tz - rayOrigin.z;
    const proj = ox * rayDir.x + oy * rayDir.y + oz * rayDir.z;
    if (proj >= 0.5 && proj <= bestDist) {
      const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
      const hitR = 2.1;
      if (perpSq <= hitR * hitR) {
        bestDist = proj;
        best = {
          id: port.id,
          name: port.label,
          isStarship: true,
          terminalX: tx,
          terminalY: ty,
          terminalZ: tz,
          distance: Math.round(proj * 10) / 10,
        };
      }
    }
  }

  // 2. Check all placed modules
  for (const mod of placedModules) {
    const def = MODULE_CATALOG[mod.kind];
    const cx = mod.x;
    const cy = mod.y + def.size.y * 0.5;
    const cz = mod.z;

    const ox = cx - rayOrigin.x;
    const oy = cy - rayOrigin.y;
    const oz = cz - rayOrigin.z;

    const proj = ox * rayDir.x + oy * rayDir.y + oz * rayDir.z;
    if (proj < 0.5 || proj > bestDist) continue;

    const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
    const hitR = Math.max(def.footprintRadius + 0.35, def.size.y * 0.65);
    if (perpSq <= hitR * hitR) {
      bestDist = proj;
      best = {
        id: mod.id,
        name: def.name,
        isStarship: false,
        kind: mod.kind,
        terminalX: mod.x,
        terminalY: mod.y + def.terminalHeight,
        terminalZ: mod.z,
        distance: Math.round(proj * 10) / 10,
      };
    }
  }

  return best;
}

export interface TargetedPowerCable {
  id: string;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  distance: number;
}

/**
 * Analytic ray targeting against sagging 3D catenary power cables so the player can
 * aim directly at any hanging power cable to remove it cleanly.
 */
export function findTargetedPowerCable(
  rayOrigin: { x: number; y: number; z: number },
  rayDir: { x: number; y: number; z: number },
  cables: readonly { id: string; fromId: string; toId: string }[],
  placedModules: readonly PlacedModuleRecord[],
  starshipGroundY: number,
  maxDistance = 16,
  starshipPortPositions?: Readonly<Record<string, { x: number; y: number; z: number }>>,
): TargetedPowerCable | null {
  if (cables.length === 0) return null;

  const resolveEndpoint = (
    id: string,
  ): { x: number; y: number; z: number; name: string } | null => {
    const port = STARSHIP_TERMINAL_PORTS.find((p) => p.id === id);
    if (port || id === 'starship_core') {
      const p = port ?? STARSHIP_TERMINAL_PORTS[0];
      const pos = starshipPortPositions?.[id] ?? starshipPortPositions?.[p.id];
      return {
        x: pos ? pos.x : p.x,
        y: pos ? pos.y : starshipGroundY + p.y,
        z: pos ? pos.z : p.z,
        name: port ? port.label : 'Starship-Port 1 (O)',
      };
    }
    const mod = placedModules.find((m) => m.id === id);
    if (!mod) return null;
    const def = MODULE_CATALOG[mod.kind];
    return {
      x: mod.x,
      y: mod.y + def.terminalHeight,
      z: mod.z,
      name: def.name,
    };
  };

  let best: TargetedPowerCable | null = null;
  let bestDist = maxDistance;
  const hitRadiusSq = 0.58 * 0.58;
  const samples = 14;

  for (const cable of cables) {
    const start = resolveEndpoint(cable.fromId);
    const end = resolveEndpoint(cable.toId);
    if (!start || !end) continue;

    const span = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
    if (span < 0.2) continue;
    const sag = Math.min(1.85, Math.max(0.18, span * 0.065));

    // Sample interior points along the catenary arc (excluding endpoints so module terminals take priority)
    for (let i = 1; i < samples; i++) {
      const t = i / samples;
      const px = start.x + (end.x - start.x) * t;
      const pz = start.z + (end.z - start.z) * t;
      const py = start.y + (end.y - start.y) * t - sag * (4 * t * (1 - t));

      const ox = px - rayOrigin.x;
      const oy = py - rayOrigin.y;
      const oz = pz - rayOrigin.z;
      const proj = ox * rayDir.x + oy * rayDir.y + oz * rayDir.z;
      if (proj < 0.5 || proj > bestDist) continue;

      const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
      if (perpSq <= hitRadiusSq) {
        bestDist = proj;
        best = {
          id: cable.id,
          fromId: cable.fromId,
          toId: cable.toId,
          fromName: start.name,
          toName: end.name,
          distance: Math.round(proj * 10) / 10,
        };
      }
    }
  }

  return best;
}
