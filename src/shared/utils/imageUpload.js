export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_PHOTO_DIMENSION = 800;
export const MAX_PHOTO_BYTES = 500 * 1024;
export const MAX_ACHIEVEMENT_DIMENSION = 1200;
export const MAX_ACHIEVEMENT_BYTES = 1024 * 1024;

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('Canvas image export is unavailable in this browser.'));
      return;
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to process image.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export function computeResizedDimensions(width, height, maxDimension = MAX_PHOTO_DIMENSION) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const largest = Math.max(width, height);
  if (largest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function prepareResizedImage(
  file,
  { maxDimension = MAX_PHOTO_DIMENSION, maxBytes = MAX_PHOTO_BYTES, label = 'photo' } = {},
) {
  if (!file || !ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  const { width, height } = computeResizedDimensions(srcWidth, srcHeight, maxDimension);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas image resizer.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const preferredMime = file.type;
  let blob = await canvasToBlob(
    canvas,
    preferredMime,
    preferredMime === 'image/png' ? undefined : 0.88,
  );

  if (blob.size > maxBytes) {
    const fallbackMime = preferredMime === 'image/png' ? 'image/webp' : preferredMime;
    for (const quality of [0.8, 0.68, 0.55, 0.42]) {
      blob = await canvasToBlob(canvas, fallbackMime, quality);
      if (blob.size <= maxBytes) break;
    }
  }

  if (blob.size > maxBytes) {
    const kb = Math.round(maxBytes / 1024);
    throw new Error(`Resized ${label} still exceeds ${kb} KB. Please choose a smaller image.`);
  }

  const previewUrl =
    typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';

  return {
    blob,
    previewUrl,
    mimeType: blob.type || preferredMime,
    width,
    height,
    size: blob.size,
  };
}

/**
 * Validate file type (JPEG, PNG, WebP), resize to <= 800px longest side on a canvas,
 * compress within 500 KB if needed, and return `{ blob, previewUrl, mimeType, width, height, size }`.
 */
export async function prepareProfilePhoto(file) {
  return prepareResizedImage(file, {
    maxDimension: MAX_PHOTO_DIMENSION,
    maxBytes: MAX_PHOTO_BYTES,
    label: 'photo',
  });
}

/**
 * Validate file type (JPEG, PNG, WebP), resize to <= 1200px longest side on a canvas,
 * compress within 1 MB if needed, and return `{ blob, previewUrl, mimeType, width, height, size }`.
 */
export async function prepareAchievementPhoto(file) {
  return prepareResizedImage(file, {
    maxDimension: MAX_ACHIEVEMENT_DIMENSION,
    maxBytes: MAX_ACHIEVEMENT_BYTES,
    label: 'achievement image',
  });
}
