import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const publicWasmDir = join(rootDir, 'public', 'wasm');

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

function copyFile(src, dest) {
  if (!existsSync(src)) {
    throw new Error(`[sync-offline-assets] Required binary missing: ${src}`);
  }
  ensureDir(dirname(dest));
  copyFileSync(src, dest);
}

// Clean any legacy havok copy (HavokPhysics.wasm is bundled directly via Vite ?url without duplication)
const legacyHavokDir = join(publicWasmDir, 'havok');
if (existsSync(legacyHavokDir)) {
  rmSync(legacyHavokDir, { recursive: true, force: true });
}

// Sync KTX2 / Basis Universal / ZSTD Transcoder WASM & JS (Zero-CDN local bundle)
const ktx2SrcDir = join(rootDir, 'node_modules', '@babylonjs', 'ktx2decoder', 'wasm');
const ktx2DestDir = join(publicWasmDir, 'ktx2');
if (!existsSync(ktx2SrcDir)) {
  throw new Error(`[sync-offline-assets] Required KTX2 wasm directory missing: ${ktx2SrcDir}`);
}
ensureDir(ktx2DestDir);

let ktx2Count = 0;
for (const entry of readdirSync(ktx2SrcDir)) {
  if (entry.endsWith('.wasm') || entry.endsWith('.js')) {
    copyFile(join(ktx2SrcDir, entry), join(ktx2DestDir, entry));
    ktx2Count += 1;
  }
}

console.log(`[sync-offline-assets] Synced ${ktx2Count} KTX2 transcoder files into public/wasm/ktx2/`);
