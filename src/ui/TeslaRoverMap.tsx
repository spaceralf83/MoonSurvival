import { useEffect, useRef } from 'preact/hooks';
import { useStore } from '../state/useStore';

const MAP_WIDTH = 276;
const MAP_HEIGHT = 128;
/** World meters represented per CSS pixel on the Tesla nav radar. */
const METERS_PER_PX = 1.45;

function formatArea(areaM2: number): string {
  if (areaM2 >= 10000) {
    return `${(areaM2 / 10000).toFixed(1)} ha`;
  }
  if (areaM2 >= 1000) {
    return `${(areaM2 / 1000).toFixed(1)}k m²`;
  }
  return `${Math.round(areaM2)} m²`;
}

/**
 * Tesla Vehicle Touchscreen-inspired Lunar Navigation Map shown bottom-center
 * while driving the Lunar Exploration Rover. Displays explored terrain relief,
 * discovered cold craters, placed base modules, Starship home waypoint, and
 * the iconic Tesla blue navigation arrow.
 */
export function TeslaRoverMap() {
  const rover = useStore((s) => s.rover);
  const exploration = useStore((s) => s.exploration);
  const mapModules = useStore((s) => s.mapModules);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const distToStarship = Math.round(Math.hypot(rover.x, rover.z));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(MAP_WIDTH * dpr);
    const targetH = Math.round(MAP_HEIGHT * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Deep obsidian fog-of-war background
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    const cx = MAP_WIDTH * 0.5;
    const cy = MAP_HEIGHT * 0.5;
    const pxPerMeter = 1 / METERS_PER_PX;

    // North-up world-to-screen projection (+X right, +Z up/north)
    const toScreenX = (wx: number) => cx + (wx - rover.x) * pxPerMeter;
    const toScreenY = (wz: number) => cy - (wz - rover.z) * pxPerMeter;

    // 2. Subtle Tesla dark-mode vector grid lines (40m spacing)
    const gridStepM = 40;
    const startX = Math.floor((rover.x - cx * METERS_PER_PX) / gridStepM) * gridStepM;
    const endX = rover.x + cx * METERS_PER_PX;
    const startZ = Math.floor((rover.z - cy * METERS_PER_PX) / gridStepM) * gridStepM;
    const endZ = rover.z + cy * METERS_PER_PX;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wx = startX; wx <= endX; wx += gridStepM) {
      const sx = Math.round(toScreenX(wx)) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, MAP_HEIGHT);
    }
    for (let wz = startZ; wz <= endZ; wz += gridStepM) {
      const sy = Math.round(toScreenY(wz)) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(MAP_WIDTH, sy);
    }
    ctx.stroke();

    // 3. Explored lunar terrain cells (subtle dark relief + cool blue tint for cold ice craters)
    const cellPx = exploration.cellSize * pxPerMeter;
    for (const cell of exploration.cells) {
      const wx = cell.gx * exploration.cellSize;
      const wz = (cell.gz + 1) * exploration.cellSize;
      const sx = toScreenX(wx);
      const sy = toScreenY(wz);

      if (sx + cellPx < 0 || sx > MAP_WIDTH || sy + cellPx < 0 || sy > MAP_HEIGHT) {
        continue;
      }

      if (cell.isColdCrater) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      } else {
        const lum = Math.round(24 + cell.shade * 26);
        ctx.fillStyle = `rgb(${lum}, ${lum + 5}, ${lum + 13})`;
      }
      ctx.fillRect(sx - 0.4, sy - 0.4, cellPx + 0.8, cellPx + 0.8);
    }

    // 4. Subtle radar range ring around rover (40m sensor radius)
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 40 * pxPerMeter, 0, Math.PI * 2);
    ctx.stroke();

    // 5. Placed base modules
    for (const mod of mapModules) {
      const sx = toScreenX(mod.x);
      const sy = toScreenY(mod.z);
      if (sx < -6 || sx > MAP_WIDTH + 6 || sy < -6 || sy > MAP_HEIGHT + 6) continue;
      ctx.fillStyle = mod.powered ? '#22c55e' : '#a1a1aa';
      ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
    }

    // 6. SpaceX Starship home waypoint at (0, 0)
    const shipX = toScreenX(0);
    const shipY = toScreenY(0);
    const shipOnScreen =
      shipX >= 10 && shipX <= MAP_WIDTH - 10 && shipY >= 10 && shipY <= MAP_HEIGHT - 10;

    if (shipOnScreen) {
      ctx.save();
      ctx.translate(shipX, shipY);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();

      ctx.font = '600 8px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.textAlign = 'center';
      ctx.fillText('STARSHIP', 0, -8);
      ctx.restore();
    } else {
      // Edge indicator pointing back to Starship
      const angle = Math.atan2(shipY - cy, shipX - cx);
      const pad = 12;
      const edgeX = Math.max(pad, Math.min(MAP_WIDTH - pad, cx + Math.cos(angle) * (MAP_WIDTH * 0.45)));
      const edgeY = Math.max(pad, Math.min(MAP_HEIGHT - pad, cy + Math.sin(angle) * (MAP_HEIGHT * 0.42)));

      ctx.save();
      ctx.translate(edgeX, edgeY);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-3, -3.5);
      ctx.lineTo(-1.5, 0);
      ctx.lineTo(-3, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 7. Iconic Tesla Blue Navigation Arrow for the Rover at center
    // headingDeg: 0 = +Z (North/Up), 90 = +X (East/Right)
    const headingRad = (rover.headingDeg * Math.PI) / 180;
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle blue pulse halo
    ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(headingRad);
    ctx.fillStyle = '#3b82f6';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.2, 5.5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.2, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 8. Corner North indicator & 50m scale bar
    ctx.font = '600 8px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.textAlign = 'right';
    ctx.fillText('N', MAP_WIDTH - 7, 13);

    const scalePx = Math.round(50 * pxPerMeter);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(8, MAP_HEIGHT - 8);
    ctx.lineTo(8 + scalePx, MAP_HEIGHT - 8);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.fillText('50m', 8, MAP_HEIGHT - 12);

    ctx.restore();
  }, [rover.x, rover.z, rover.headingDeg, exploration, mapModules]);

  return (
    <div class="spx-panel-solid pointer-events-auto overflow-hidden rounded-xl border-white/15">
      <div class="flex items-center justify-between border-b border-white/8 px-3 py-1">
        <div class="flex items-center gap-1.5">
          <span class="h-1.5 w-1.5 rounded-full bg-blue-500" />
          <span class="spx-label text-[9px] text-zinc-300">TESLA NAV · KARTE</span>
        </div>
        <div class="flex items-center gap-2 spx-num text-[9px] text-zinc-400">
          <span>{formatArea(exploration.exploredAreaM2)}</span>
          <span class="text-white/15">|</span>
          <span class="text-zinc-200">STARSHIP {distToStarship}m</span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        style={{ width: `${MAP_WIDTH}px`, height: `${MAP_HEIGHT}px` }}
        class="block"
        aria-label="Tesla Navigationskarte der erforschten Mondumgebung"
      />
    </div>
  );
}
