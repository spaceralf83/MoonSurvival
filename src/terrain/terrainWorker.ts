import { buildChunkMeshData, type ChunkBuildRequest } from './chunkMeshBuilder';

/**
 * Dedicated Web Worker generating lunar heightmap LOD chunks and basalt rock matrices
 * off the main thread using Zero-Copy Transferable ArrayBuffers.
 */
self.onmessage = (event: MessageEvent<ChunkBuildRequest>) => {
  const payload = buildChunkMeshData(event.data);

  const transferables: Transferable[] = [
    payload.positions.buffer,
    payload.normals.buffer,
    payload.uvs.buffer,
    payload.colors.buffer,
    payload.indices.buffer,
    payload.rockMatrices.buffer,
  ];

  self.postMessage(payload, { transfer: transferables });
};
