import type { ExportFormat, ExportScale } from '../types';

export interface DecodedImage {
  dataUrl: string;
  width: number;
  height: number;
  name: string;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image data'));
    img.src = src;
  });
}

function rgbaToPngDataUrl(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): DecodedImage {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imgData, 0, 0);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height,
    name: ''
  };
}

export async function loadImageAnyFormat(file: File, serverAvailable: boolean): Promise<DecodedImage> {
  const lower = file.name.toLowerCase();
  const ext = lower.split('.').pop() || '';

  // 1. TIFF (.tif, .tiff)
  if (ext === 'tif' || ext === 'tiff') {
    const UTIF = (await import('utif')).default;
    const buffer = await file.arrayBuffer();
    const ifds = UTIF.decode(buffer);
    if (!ifds.length) throw new Error('Empty or invalid TIFF file');
    UTIF.decodeImage(buffer, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]);
    const res = rgbaToPngDataUrl(rgba, ifds[0].width, ifds[0].height);
    return { ...res, name: file.name };
  }

  // 2. Photoshop PSD (.psd)
  if (ext === 'psd') {
    const { readPsd } = await import('ag-psd');
    const buffer = await file.arrayBuffer();
    const psd = readPsd(new Uint8Array(buffer), { skipLayerImageData: false, skipThumbnail: true });
    if (psd.canvas) {
      const c = psd.canvas as HTMLCanvasElement;
      return {
        dataUrl: c.toDataURL('image/png'),
        width: c.width,
        height: c.height,
        name: file.name
      };
    }
    throw new Error('PSD has no composite preview image. Save PSD with "Maximize Compatibility" enabled.');
  }

  // 3. HEIC / HEIF (iPhone / macOS photos)
  if (ext === 'heic' || ext === 'heif') {
    try {
      const heic2anyModule = await import('heic2any');
      const heic2any = heic2anyModule.default || (heic2anyModule as unknown as (o: unknown) => Promise<Blob>);
      const converted = await heic2any({ blob: file, toType: 'image/png' });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      const dataUrl = await readAsDataUrl(blob);
      const img = await loadHtmlImage(dataUrl);
      return { dataUrl, width: img.naturalWidth, height: img.naturalHeight, name: file.name };
    } catch (err) {
      if (serverAvailable) {
        const rawUrl = await readAsDataUrl(file);
        const res = await fetch('/api/convert/heic', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl: rawUrl })
        });
        if (res.ok) {
          const { dataUrl } = await res.json();
          const img = await loadHtmlImage(dataUrl);
          return { dataUrl, width: img.naturalWidth, height: img.naturalHeight, name: file.name };
        }
      }
      throw new Error(`Could not decode HEIC (${(err as Error).message}).`);
    }
  }

  // 4. SVG (.svg)
  if (ext === 'svg' || file.type === 'image/svg+xml') {
    const text = await file.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) throw new Error('Invalid SVG file');
    let w = parseFloat(svgEl.getAttribute('width') || '0');
    let h = parseFloat(svgEl.getAttribute('height') || '0');
    const vb = (svgEl.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if ((!w || !h) && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      w = vb[2];
      h = vb[3];
    }
    if (!w || !h) {
      w = 1024;
      h = 1024;
    }
    svgEl.setAttribute('width', String(w));
    svgEl.setAttribute('height', String(h));
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const svgDataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(serialized)))}`;
    const img = await loadHtmlImage(svgDataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, name: file.name };
  }

  // 5. Standard browser formats: PNG, JPEG, WebP, AVIF, GIF, BMP, ICO
  const rawUrl = await readAsDataUrl(file);
  const img = await loadHtmlImage(rawUrl);
  // Normalize to PNG/original high-quality canvas data URL for consistent editing across formats
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, img.naturalWidth);
  canvas.height = Math.max(1, img.naturalHeight);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  return {
    dataUrl: file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp' ? rawUrl : canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    name: file.name
  };
}

function encodeBmp(imageData: ImageData): Blob {
  const { width, height, data } = imageData;
  const rowSize = width * 4;
  const pixelArraySize = rowSize * height;
  const buf = new ArrayBuffer(54 + pixelArraySize);
  const view = new DataView(buf);
  view.setUint8(0, 0x42);
  view.setUint8(1, 0x4d);
  view.setUint32(2, 54 + pixelArraySize, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, -height, true); // top-down
  view.setUint16(26, 1, true);
  view.setUint16(28, 32, true);
  view.setUint32(34, pixelArraySize, true);

  const out = new Uint8Array(buf, 54);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    out[o] = data[o + 2]; // B
    out[o + 1] = data[o + 1]; // G
    out[o + 2] = data[o]; // R
    out[o + 3] = data[o + 3]; // A
  }
  return new Blob([buf], { type: 'image/bmp' });
}

function encodeIco(pngBytes: Uint8Array, width: number, height: number): Blob {
  const header = new ArrayBuffer(22);
  const view = new DataView(header);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true); // icon
  view.setUint16(4, 1, true); // 1 image
  view.setUint8(6, width >= 256 ? 0 : width);
  view.setUint8(7, height >= 256 ? 0 : height);
  view.setUint8(8, 0);
  view.setUint8(9, 0);
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, pngBytes.byteLength, true);
  view.setUint32(18, 22, true);
  return new Blob([header, pngBytes.buffer as ArrayBuffer], { type: 'image/x-icon' });
}

export async function exportImageAnyFormat({
  dataUrl,
  format,
  scale = '1x',
  quality = 0.94
}: {
  dataUrl: string;
  format: ExportFormat;
  scale?: ExportScale;
  quality?: number;
}): Promise<{ blob: Blob; extension: string; width: number; height: number }> {
  const img = await loadHtmlImage(dataUrl);
  let targetW = img.naturalWidth;
  let targetH = img.naturalHeight;

  if (scale === '2k') {
    const longSide = 2048;
    const ratio = longSide / Math.max(targetW, targetH);
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  } else if (scale === '4k') {
    const longSide = 3840;
    const ratio = longSide / Math.max(targetW, targetH);
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  if (format === 'svg') {
    const pngUrl = canvas.toDataURL('image/png');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">
  <image href="${pngUrl}" width="${canvas.width}" height="${canvas.height}" />
</svg>`;
    return {
      blob: new Blob([svg], { type: 'image/svg+xml' }),
      extension: 'svg',
      width: canvas.width,
      height: canvas.height
    };
  }

  if (format === 'bmp') {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { blob: encodeBmp(imageData), extension: 'bmp', width: canvas.width, height: canvas.height };
  }

  if (format === 'tiff') {
    const UTIF = (await import('utif')).default;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const ab = UTIF.encodeImage(new Uint8Array(imageData.data), canvas.width, canvas.height);
    return { blob: new Blob([ab], { type: 'image/tiff' }), extension: 'tiff', width: canvas.width, height: canvas.height };
  }

  if (format === 'ico') {
    const icoSize = Math.min(256, Math.max(64, Math.min(canvas.width, canvas.height)));
    const icoCanvas = document.createElement('canvas');
    icoCanvas.width = icoSize;
    icoCanvas.height = icoSize;
    const ictx = icoCanvas.getContext('2d')!;
    ictx.imageSmoothingEnabled = true;
    ictx.imageSmoothingQuality = 'high';
    ictx.drawImage(canvas, 0, 0, icoSize, icoSize);
    const pngBlob = await new Promise<Blob>((r) => icoCanvas.toBlob((b) => r(b!), 'image/png'));
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    return { blob: encodeIco(pngBytes, icoSize, icoSize), extension: 'ico', width: icoSize, height: icoSize };
  }

  const mime =
    format === 'jpeg'
      ? 'image/jpeg'
      : format === 'webp'
        ? 'image/webp'
        : format === 'avif'
          ? 'image/avif'
          : 'image/png';

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => {
      if (b) return resolve(b);
      canvas.toBlob((fallback) => resolve(fallback!), 'image/png');
    }, mime, quality);
  });

  const actualExt = blob.type.includes('avif')
    ? 'avif'
    : blob.type.includes('webp')
      ? 'webp'
      : blob.type.includes('jpeg')
        ? 'jpg'
        : 'png';

  return { blob, extension: actualExt, width: canvas.width, height: canvas.height };
}

export function createBlankCanvasDataUrl(width = 1024, height = 1024, fill = '#1c1d20'): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, width, height);
  return c.toDataURL('image/png');
}
