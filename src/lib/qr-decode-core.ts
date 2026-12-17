// Picked photos already have pixels. Keep them in their own worker and
// use the same bounding boxes and masked reads as the live camera.
import { createDecoder, type ImageLike } from '@forgesworn/qr';
import { readCodes, type CameraHit } from '@forgesworn/qr/camera';

export type QrHit = CameraHit;
export interface QrDecodeOutput {
  results: QrHit[];
  decoder: 'typescript';
}

export async function decodePhoto(frame: ImageLike): Promise<QrDecodeOutput> {
  return { results: readCodes(createDecoder(), frame, 4), decoder: 'typescript' };
}
