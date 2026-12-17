/// <reference lib="webworker" />
import { decodePhoto } from './qr-decode-core';

self.onmessage = async (event: MessageEvent<{ id: number; width: number; height: number; buffer: ArrayBuffer }>) => {
  const { id, width, height, buffer } = event.data;
  try {
    const out = await decodePhoto({ width, height, data: new Uint8ClampedArray(buffer) });
    self.postMessage({ id, results: out.results, decoder: out.decoder });
  } catch {
    self.postMessage({ id, results: [], decoder: 'typescript' });
  }
};
