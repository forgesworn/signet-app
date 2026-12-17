import { useEffect, useRef, useState } from 'react';
import { start as startCamera, type Camera, type CameraHit as QrHit } from '@forgesworn/qr/camera';
import { isNativeApp, SignetNative } from '../lib/native';
import { HANDSHAKE_COPY } from '../lib/contacts-v2-copy';
import { createHandshakeFrameReader } from '../lib/handshake-optical';

/** Match the square object-fit: cover preview, retaining the full image for
 * the separate ambiguity check. Never accept a code outside the visible view. */
export function handshakeCameraCrop(width: number, height: number) {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
}

/** Only a central, nearby QR, and no second QR in the same frame. */
export function nearbyQR(location: { topLeftCorner: { x: number; y: number }; topRightCorner: { x: number; y: number }; bottomRightCorner: { x: number; y: number }; bottomLeftCorner: { x: number; y: number } }, width: number, height: number) {
  const corners = Object.values(location);
  const minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
  const minY = Math.min(...corners.map(p => p.y)), maxY = Math.max(...corners.map(p => p.y));
  return nearbyBox((minX + maxX) / 2, (minY + maxY) / 2, maxX - minX, maxY - minY, width, height);
}
function nearbyBox(cx: number, cy: number, w: number, h: number, width: number, height: number) {
  return w * h >= width * height * .12
    && Math.abs(cx - width / 2) <= width * .25 && Math.abs(cy - height / 2) <= height * .25;
}
/** Longest side of the frame handed to the decoder. */
export const HANDSHAKE_DECODE_SIDE = 1280;
/** Least gap between decodes; the next one waits for the last to finish. */
export const HANDSHAKE_SCAN_GAP_MS = 80;
/** The one code a full camera frame may be read for, or null. A second masked read
 * checks for another code, including outside the square preview. Reject
 * any frame with multiple hits. */
export function handshakeHit(hits: readonly QrHit[], width: number, height: number): QrHit | null {
  if (hits.length !== 1 || !hits[0].text) return null;
  const [hit] = hits, crop = handshakeCameraCrop(width, height);
  const x = hit.cx - crop.x, y = hit.cy - crop.y;
  // Never accept a code that runs outside the visible square.
  const visible = x - hit.w / 2 >= 0 && y - hit.h / 2 >= 0 && x + hit.w / 2 <= crop.size && y + hit.h / 2 <= crop.size;
  return visible && nearbyBox(x, y, hit.w, hit.h, crop.size, crop.size) ? hit : null;
}
/** Mean brightness of an RGBA frame below which the lens is taken as covered. */
export const COVERED_LUMA = 18;
/** Some phones (the OnePlus 8T) silence NFC while a camera runs. Back to back,
 * the rear camera is pressed against the other phone and sees black: then the
 * camera stops for a while so the NFC tap can work, and starts again after. */
export const COVERED_AFTER_MS = 450, COVERED_REST_MS = 4000, COVERED_WARMUP_MS = 1000;
export function frameIsDark(rgba: Uint8ClampedArray): boolean {
  let sum = 0, n = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4) { sum += rgba[i] * .299 + rgba[i + 1] * .587 + rgba[i + 2] * .114; n++; }
  return n > 0 && sum / n < COVERED_LUMA;
}
export function HandshakeCamera({ facing, active, reading = true, onScan }: { facing: 'user' | 'environment'; active: boolean; reading?: boolean; onScan(data: string): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef(onScan); latest.current = onScan;
  const shouldRead = useRef(reading); shouldRead.current = reading;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false, camera: Camera | undefined, timer: ReturnType<typeof setTimeout>;
    let startedAt = 0, darkSince: number | null = null;
    setFailed(false);
    const probe = document.createElement('canvas'); probe.width = probe.height = 24;
    const readFrame = createHandshakeFrameReader();
    const covered = (v: HTMLVideoElement) => {
      const now = performance.now();
      if (now - startedAt < COVERED_WARMUP_MS) return false;
      const ctx = probe.getContext('2d', { willReadFrequently: true });
      if (!ctx) return false;
      ctx.drawImage(v, 0, 0, probe.width, probe.height);
      if (!frameIsDark(ctx.getImageData(0, 0, probe.width, probe.height).data)) { darkSince = null; return false; }
      darkSince ??= now;
      return now - darkSince >= COVERED_AFTER_MS;
    };
    const start = async () => {
      try {
        if (isNativeApp()) await SignetNative.requestCameraPermission();
        if (cancelled || !video.current) return;
        camera = startCamera(video.current, (_, frame) => {
          if (cancelled || !shouldRead.current) return;
          const hit = handshakeHit(frame.hits, frame.width, frame.height);
          if (hit) {
            const raw = readFrame(hit.text, performance.now());
            if (raw !== null) latest.current(raw);
          }
        }, {
          video: { facingMode: { exact: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          maxSide: HANDSHAKE_DECODE_SIDE,
          maxCodes: 2,
          interval: HANDSHAKE_SCAN_GAP_MS,
          onStream() { startedAt = performance.now(); darkSince = null; },
          region(v) {
            if (covered(v)) {
              camera?.stop();
              timer = setTimeout(() => { void start(); }, COVERED_REST_MS);
              return false;
            }
            return shouldRead.current ? undefined : false;
          },
          onError() { if (!cancelled) setFailed(true); },
        });
      } catch { if (!cancelled) setFailed(true); }
    };
    void start();
    return () => { cancelled = true; clearTimeout(timer); camera?.stop(); };
  }, [facing, active]);
  return <div className="handshake-camera">
    <video ref={video} autoPlay playsInline muted />
    {failed && <p role="alert">{HANDSHAKE_COPY.cameraError}</p>}
  </div>;
}
