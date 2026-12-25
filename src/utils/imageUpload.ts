export interface CompressedImageResult {
  dataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_RAW_BYTES = 12 * 1024 * 1024; // 12 MB source guard

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('File gambar tidak dapat dibuka atau rusak.'));
    img.src = src;
  });
}

function encodeResizedJpeg(
  img: HTMLImageElement,
  maxDim: number,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH, 1));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Perangkat tidak mendukung pemrosesan gambar.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    width,
    height,
  };
}

/**
 * Compress an uploaded image client-side into a lightweight JPEG data URL
 * so it can be stored directly in Firestore without paid cloud storage.
 */
export async function compressImageFile(
  file: File,
  options: { maxDim: number; maxChars: number; initialQuality?: number }
): Promise<CompressedImageResult> {
  if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
    throw new Error('Format gambar harus JPG, PNG, atau WebP.');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Ukuran file terlalu besar (maksimal 12 MB).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const attempts = [
    { dim: options.maxDim, quality: options.initialQuality ?? 0.78 },
    { dim: options.maxDim, quality: 0.62 },
    { dim: Math.round(options.maxDim * 0.8), quality: 0.56 },
    { dim: Math.round(options.maxDim * 0.65), quality: 0.48 },
  ];

  let lastResult = { dataUrl: '', width: 0, height: 0 };
  for (const step of attempts) {
    const encoded = encodeResizedJpeg(img, step.dim, step.quality);
    lastResult = encoded;
    if (encoded.dataUrl.length <= options.maxChars) {
      return {
        dataUrl: encoded.dataUrl,
        sizeKb: Math.max(1, Math.round((encoded.dataUrl.length * 3) / 4 / 1024)),
        width: encoded.width,
        height: encoded.height,
      };
    }
  }

  if (lastResult.dataUrl.length > options.maxChars) {
    throw new Error('Gambar masih terlalu besar setelah dikompres. Pilih foto lain yang lebih sederhana.');
  }

  return {
    dataUrl: lastResult.dataUrl,
    sizeKb: Math.max(1, Math.round((lastResult.dataUrl.length * 3) / 4 / 1024)),
    width: lastResult.width,
    height: lastResult.height,
  };
}
