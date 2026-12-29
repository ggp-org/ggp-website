import { MAX_BUG_SCREENSHOT_BYTES } from './bugReport.js';

export interface AttachedBugScreenshot {
  id: string;
  name: string;
  blob: Blob;
  contentType: string;
  sizeBytes: number;
  width: number;
  height: number;
  previewDataUrl: string;
}

export class BugScreenshotCancelledError extends Error {
  constructor(message = 'Screen capture was cancelled.') {
    super(message);
    this.name = 'BugScreenshotCancelledError';
  }
}

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_RAW_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1920;
const MAX_PREVIEW_DIMENSION = 480;

let nextShotSeq = 1;

function makeShotId(): string {
  nextShotSeq += 1;
  return `shot-${Date.now()}-${nextShotSeq}`;
}

export function canCaptureTab(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  );
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image preview.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = globalThis.setTimeout(() => {
      reject(new Error('Timed out decoding image file.'));
    }, 4000);
    img.onload = () => {
      globalThis.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      globalThis.clearTimeout(timer);
      reject(new Error('Could not decode image file.'));
    };
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function scaleDimensions(srcW: number, srcH: number, maxDim: number): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) {
    return { width: 1, height: 1 };
  }
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale))
  };
}

function extensionForMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return 'img';
}

function ensureExtension(name: string, mime: string): string {
  const base = name.replace(/\.[a-z0-9]+$/i, '').trim() || 'screenshot';
  return `${base}.${extensionForMime(mime)}`;
}

async function encodeCanvasToScreenshot(
  canvas: HTMLCanvasElement,
  nameHint: string,
  originalBlob?: Blob
): Promise<AttachedBugScreenshot> {
  const attempts: Array<{ type: string; quality?: number }> = [
    { type: 'image/webp', quality: 0.88 },
    { type: 'image/jpeg', quality: 0.86 },
    { type: 'image/jpeg', quality: 0.72 },
    { type: 'image/png' }
  ];

  let chosenBlob: Blob | null = null;
  for (const attempt of attempts) {
    const candidate = await canvasToBlob(canvas, attempt.type, attempt.quality);
    if (!candidate || candidate.size === 0) continue;
    if (!ALLOWED_TYPES.has(candidate.type)) continue;
    if (candidate.size <= MAX_BUG_SCREENSHOT_BYTES) {
      chosenBlob = candidate;
      break;
    }
  }

  if (!chosenBlob && originalBlob && ALLOWED_TYPES.has(originalBlob.type) && originalBlob.size <= MAX_BUG_SCREENSHOT_BYTES) {
    chosenBlob = originalBlob;
  }

  if (!chosenBlob) {
    throw new Error('Image is too large even after compression (max 5 MB).');
  }

  let previewDataUrl = '';
  try {
    const previewSize = scaleDimensions(canvas.width, canvas.height, MAX_PREVIEW_DIMENSION);
    const previewCanvas = document.createElement('canvas');
    previewCanvas.width = previewSize.width;
    previewCanvas.height = previewSize.height;
    const pctx = previewCanvas.getContext('2d');
    if (pctx) {
      pctx.drawImage(canvas, 0, 0, previewSize.width, previewSize.height);
      previewDataUrl = previewCanvas.toDataURL('image/jpeg', 0.78);
    }
  } catch {
    previewDataUrl = '';
  }

  if (!previewDataUrl) {
    previewDataUrl = await readBlobAsDataUrl(chosenBlob);
  }

  const contentType = chosenBlob.type || 'image/png';
  return {
    id: makeShotId(),
    name: ensureExtension(nameHint, contentType),
    blob: chosenBlob,
    contentType,
    sizeBytes: chosenBlob.size,
    width: canvas.width,
    height: canvas.height,
    previewDataUrl
  };
}

export async function reencodeScreenshotFile(
  file: File | Blob,
  nameHint?: string
): Promise<AttachedBugScreenshot> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) {
    throw new Error('Only PNG, JPEG, and WebP images are supported.');
  }
  if (file.size === 0) {
    throw new Error('Selected image file is empty.');
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    throw new Error('Image file is too large (max 20 MB before compression).');
  }

  const rawName = nameHint || ('name' in file && file.name ? file.name : `screenshot.${extensionForMime(mime)}`);

  if (typeof document === 'undefined') {
    throw new Error('Image processing is not available in this environment.');
  }

  let srcWidth = 0;
  let srcHeight = 0;
  let drawSource: CanvasImageSource | null = null;
  let bitmapToClose: ImageBitmap | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        bitmapToClose = bitmap;
        drawSource = bitmap;
        srcWidth = bitmap.width;
        srcHeight = bitmap.height;
      } catch {
        // Fall back to HTMLImageElement + data URL below
      }
    }

    if (!drawSource) {
      const dataUrl = await readBlobAsDataUrl(file);
      try {
        const img = await loadImageElement(dataUrl);
        drawSource = img;
        srcWidth = img.naturalWidth || img.width;
        srcHeight = img.naturalHeight || img.height;
      } catch {
        if (file.size <= MAX_BUG_SCREENSHOT_BYTES) {
          return {
            id: makeShotId(),
            name: ensureExtension(rawName, mime),
            blob: file,
            contentType: mime,
            sizeBytes: file.size,
            width: 0,
            height: 0,
            previewDataUrl: dataUrl
          };
        }
        throw new Error('Could not process image file.');
      }
    }

    const { width, height } = scaleDimensions(srcWidth, srcHeight, MAX_IMAGE_DIMENSION);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (file.size <= MAX_BUG_SCREENSHOT_BYTES) {
        const previewDataUrl = await readBlobAsDataUrl(file);
        return {
          id: makeShotId(),
          name: ensureExtension(rawName, mime),
          blob: file,
          contentType: mime,
          sizeBytes: file.size,
          width: srcWidth,
          height: srcHeight,
          previewDataUrl
        };
      }
      throw new Error('Could not create image canvas.');
    }

    ctx.drawImage(drawSource, 0, 0, width, height);
    return await encodeCanvasToScreenshot(canvas, rawName, file);
  } finally {
    if (bitmapToClose && typeof bitmapToClose.close === 'function') {
      bitmapToClose.close();
    }
  }
}

export async function captureCurrentTabScreenshot(): Promise<AttachedBugScreenshot> {
  if (!canCaptureTab()) {
    throw new Error('Screen capture is not supported in this browser. You can upload or paste an image instead.');
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser' } as MediaTrackConstraints,
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include'
    } as DisplayMediaStreamOptions);
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
      throw new BugScreenshotCancelledError();
    }
    throw new Error(err instanceof Error ? err.message : 'Unable to capture the current tab.');
  }

  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Timed out waiting for screen frame.')), 5000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Failed reading captured frame.'));
      };
    });

    await video.play();
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    const srcWidth = video.videoWidth;
    const srcHeight = video.videoHeight;
    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new Error('Captured frame was empty.');
    }

    const { width, height } = scaleDimensions(srcWidth, srcHeight, MAX_IMAGE_DIMENSION);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not draw captured frame.');
    }
    ctx.drawImage(video, 0, 0, width, height);
    video.srcObject = null;

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    return await encodeCanvasToScreenshot(canvas, `page-capture-${timestamp}.webp`);
  } finally {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}
