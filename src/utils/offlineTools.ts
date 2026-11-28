import { exportImageAnyFormat } from './imageFormats';
import type { ExportFormat } from '../types';

export interface BoxRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface ExifReport {
  hasMetadata: boolean;
  tags: { label: string; value: string }[];
  originalBytes: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = src;
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image data'));
    reader.readAsDataURL(blob);
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const webkitSave = (
    window as unknown as {
      webkit?: { messageHandlers?: { oieSaveFile?: { postMessage: (msg: { filename: string; base64: string }) => void } } };
    }
  ).webkit?.messageHandlers?.oieSaveFile;

  if (webkitSave) {
    blob.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      webkitSave.postMessage({ filename, base64: btoa(binary) });
    });
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 1. Offline AI Background Removal via @imgly/background-removal (bundled isnet_quint8) */
export async function removeBackgroundOffline(
  dataUrl: string,
  bgColor: string | 'transparent',
  onProgress?: (label: string) => void
): Promise<{ dataUrl: string; cutoutUrl: string; width: number; height: number }> {
  onProgress?.('Preparing offline cutout...');
  const { removeBackground } = await import('@imgly/background-removal');

  const inputRes = await fetch(dataUrl);
  const inputBlob = await inputRes.blob();
  const publicPath = new URL('./bg-models/', window.location.href).href;

  const cutoutBlob = await removeBackground(inputBlob, {
    publicPath,
    model: 'isnet_quint8',
    output: { format: 'image/png', quality: 1 },
    progress: (key: string, current: number, total: number) => {
      if (total > 0) {
        const pct = Math.min(100, Math.round((current / total) * 100));
        onProgress?.(key.includes('fetch') ? `Loading local model (${pct}%)...` : `Cutting out subject (${pct}%)...`);
      }
    }
  });

  const cutoutUrl = await blobToDataUrl(cutoutBlob);
  const composite = await compositeCutoutWithBg(cutoutUrl, bgColor);
  return { ...composite, cutoutUrl };
}

export async function compositeCutoutWithBg(
  cutoutUrl: string,
  bgColor: string | 'transparent'
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(cutoutUrl);
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;

  if (bgColor === 'transparent') {
    return { dataUrl: cutoutUrl, width: w, height: h };
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

export interface BrushStroke {
  points: { x: number; y: number }[]; // normalized 0..1
  sizeNormalized: number; // brush diameter relative to min(w, h)
  mode: 'erase' | 'restore';
}

/** Fast in-memory touch-up session so strokes never re-decode full PNGs */
export class CutoutTouchupSession {
  readonly width: number;
  readonly height: number;
  private origCanvas: HTMLCanvasElement;
  private baseCutCanvas: HTMLCanvasElement;
  private workCanvas: HTMLCanvasElement;
  private strokes: BrushStroke[] = [];

  private constructor(width: number, height: number, origCanvas: HTMLCanvasElement, baseCutCanvas: HTMLCanvasElement) {
    this.width = width;
    this.height = height;
    this.origCanvas = origCanvas;
    this.baseCutCanvas = baseCutCanvas;
    this.workCanvas = document.createElement('canvas');
    this.workCanvas.width = width;
    this.workCanvas.height = height;
    this.workCanvas.getContext('2d')!.drawImage(baseCutCanvas, 0, 0);
  }

  static async create(originalUrl: string, cutoutUrl: string): Promise<CutoutTouchupSession> {
    const [origImg, cutImg] = await Promise.all([loadImage(originalUrl), loadImage(cutoutUrl)]);
    const w = cutImg.naturalWidth || origImg.naturalWidth || 1024;
    const h = cutImg.naturalHeight || origImg.naturalHeight || 1024;

    const origCanvas = document.createElement('canvas');
    origCanvas.width = w;
    origCanvas.height = h;
    origCanvas.getContext('2d')!.drawImage(origImg, 0, 0, w, h);

    const baseCutCanvas = document.createElement('canvas');
    baseCutCanvas.width = w;
    baseCutCanvas.height = h;
    baseCutCanvas.getContext('2d')!.drawImage(cutImg, 0, 0, w, h);

    return new CutoutTouchupSession(w, h, origCanvas, baseCutCanvas);
  }

  private paintStroke(ctx: CanvasRenderingContext2D, stroke: BrushStroke) {
    if (stroke.points.length === 0) return;
    const w = this.width;
    const h = this.height;
    const radius = Math.max(2, (stroke.sizeNormalized * Math.min(w, h)) / 2);

    if (stroke.mode === 'erase') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = radius * 2;
      ctx.shadowColor = 'rgba(0,0,0,1)';
      ctx.shadowBlur = Math.max(2, radius * 0.25);
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      if (stroke.points.length === 1) ctx.lineTo(stroke.points[0].x * w + 0.1, stroke.points[0].y * h + 0.1);
      ctx.stroke();
      ctx.restore();
    } else {
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = w;
      maskCanvas.height = h;
      const mctx = maskCanvas.getContext('2d')!;
      mctx.lineCap = 'round';
      mctx.lineJoin = 'round';
      mctx.lineWidth = radius * 2;
      mctx.strokeStyle = '#ffffff';
      mctx.beginPath();
      mctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        mctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      if (stroke.points.length === 1) mctx.lineTo(stroke.points[0].x * w + 0.1, stroke.points[0].y * h + 0.1);
      mctx.stroke();
      mctx.globalCompositeOperation = 'source-in';
      mctx.drawImage(this.origCanvas, 0, 0);
      ctx.drawImage(maskCanvas, 0, 0);
    }
  }

  addStroke(stroke: BrushStroke, bgColor: string | 'transparent'): string {
    this.strokes.push(stroke);
    this.paintStroke(this.workCanvas.getContext('2d')!, stroke);
    return this.renderComposite(bgColor);
  }

  undo(bgColor: string | 'transparent'): string {
    this.strokes.pop();
    const ctx = this.workCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.drawImage(this.baseCutCanvas, 0, 0);
    for (const s of this.strokes) this.paintStroke(ctx, s);
    return this.renderComposite(bgColor);
  }

  renderComposite(bgColor: string | 'transparent'): string {
    if (bgColor === 'transparent') return this.workCanvas.toDataURL('image/png');
    const c = document.createElement('canvas');
    c.width = this.width;
    c.height = this.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.drawImage(this.workCanvas, 0, 0);
    return c.toDataURL('image/png');
  }
}

/** 6. Offline Watermark / Object Remover (Inward Boundary Diffusion Inpainting) */
export async function removeWatermarkOffline(
  dataUrl: string,
  strokes: { points: { x: number; y: number }[]; sizeNormalized: number }[]
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  // Build binary mask of painted watermark regions
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mctx = maskCanvas.getContext('2d')!;
  const minDim = Math.min(w, h);
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';
  mctx.strokeStyle = '#ffffff';

  for (const s of strokes) {
    if (s.points.length === 0) continue;
    mctx.lineWidth = Math.max(4, s.sizeNormalized * minDim);
    mctx.beginPath();
    mctx.moveTo(s.points[0].x * w, s.points[0].y * h);
    for (let i = 1; i < s.points.length; i++) {
      mctx.lineTo(s.points[i].x * w, s.points[i].y * h);
    }
    if (s.points.length === 1) {
      mctx.lineTo(s.points[0].x * w + 0.1, s.points[0].y * h + 0.1);
    }
    mctx.stroke();
  }

  const imgData = ctx.getImageData(0, 0, w, h);
  const maskData = mctx.getImageData(0, 0, w, h);
  const px = imgData.data;
  const mpx = maskData.data;

  // 0 = known, 1 = unknown (to fill)
  const unknown = new Uint8Array(w * h);
  let remaining = 0;
  for (let i = 0; i < w * h; i++) {
    if (mpx[i * 4] > 64) {
      unknown[i] = 1;
      remaining++;
    }
  }

  // Peel unknown pixels inward layer-by-layer from known boundary pixels
  const dirs = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  let safety = 0;
  while (remaining > 0 && safety < 400) {
    safety++;
    const filledThisPass: number[] = [];
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (!unknown[idx]) continue;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;
        for (let d = 0; d < 8; d++) {
          const nIdx = idx + dirs[d];
          if (!unknown[nIdx]) {
            const wt = d < 4 ? 1.0 : 0.707;
            const p = nIdx * 4;
            rSum += px[p] * wt;
            gSum += px[p + 1] * wt;
            bSum += px[p + 2] * wt;
            weightSum += wt;
          }
        }
        if (weightSum > 0) {
          const p = idx * 4;
          px[p] = Math.round(rSum / weightSum);
          px[p + 1] = Math.round(gSum / weightSum);
          px[p + 2] = Math.round(bSum / weightSum);
          px[p + 3] = 255;
          filledThisPass.push(idx);
        }
      }
    }
    if (filledThisPass.length === 0) break;
    for (let i = 0; i < filledThisPass.length; i++) {
      unknown[filledThisPass[i]] = 0;
    }
    remaining -= filledThisPass.length;
  }

  // Gentle 2-pass smoothing strictly inside the originally masked area for seamless blending
  const origMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (mpx[i * 4] > 64) origMask[i] = 1;
  }
  const copy = new Uint8ClampedArray(px);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (!origMask[idx]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        for (let d = 0; d < 8; d++) {
          const p = (idx + dirs[d]) * 4;
          r += copy[p];
          g += copy[p + 1];
          b += copy[p + 2];
        }
        const p = idx * 4;
        px[p] = Math.round((copy[p] * 2 + r) / 10);
        px[p + 1] = Math.round((copy[p + 1] * 2 + g) / 10);
        px[p + 2] = Math.round((copy[p + 2] * 2 + b) / 10);
      }
    }
    copy.set(px);
  }

  ctx.putImageData(imgData, 0, 0);
  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

/** 2. Privacy Blur / Pixelate Tool */
export async function applyPrivacyRedaction(
  dataUrl: string,
  boxes: BoxRect[],
  mode: 'pixelate' | 'blur',
  strength: number // 1..10
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  for (const b of boxes) {
    const rx = Math.max(0, Math.round(b.x * w));
    const ry = Math.max(0, Math.round(b.y * h));
    const rw = Math.max(4, Math.min(w - rx, Math.round(b.w * w)));
    const rh = Math.max(4, Math.min(h - ry, Math.round(b.h * h)));

    if (mode === 'pixelate') {
      const blockSize = Math.max(6, Math.round((Math.min(w, h) / 140) * (strength * 0.65)));
      const sw = Math.max(1, Math.round(rw / blockSize));
      const sh = Math.max(1, Math.round(rh / blockSize));
      const tmp = document.createElement('canvas');
      tmp.width = sw;
      tmp.height = sh;
      const tctx = tmp.getContext('2d')!;
      tctx.imageSmoothingEnabled = false;
      tctx.drawImage(canvas, rx, ry, rw, rh, 0, 0, sw, sh);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, sw, sh, rx, ry, rw, rh);
      ctx.restore();
    } else {
      const blurPx = Math.max(4, Math.round(strength * 3.5));
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.filter = `blur(${blurPx}px)`;
      // Draw slightly expanded region so blur edges don't bleed transparency
      const pad = blurPx * 2;
      ctx.drawImage(
        img,
        Math.max(0, rx - pad),
        Math.max(0, ry - pad),
        Math.min(w - Math.max(0, rx - pad), rw + pad * 2),
        Math.min(h - Math.max(0, ry - pad), rh + pad * 2),
        Math.max(0, rx - pad),
        Math.max(0, ry - pad),
        Math.min(w - Math.max(0, rx - pad), rw + pad * 2),
        Math.min(h - Math.max(0, ry - pad), rh + pad * 2)
      );
      ctx.restore();
    }
  }

  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

/** 3. Smart Resize & Target File Size Compressor */
export async function resizeAndCompressImage(opts: {
  dataUrl: string;
  targetWidth: number;
  targetHeight: number;
  maxBytes?: number | null;
  format?: 'image/jpeg' | 'image/webp' | 'image/png';
}): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  const img = await loadImage(opts.dataUrl);
  let w = Math.max(16, Math.round(opts.targetWidth));
  let h = Math.max(16, Math.round(opts.targetHeight));
  const mime = opts.maxBytes && opts.format === 'image/png' ? 'image/jpeg' : opts.format || 'image/jpeg';

  const renderAt = (rw: number, rh: number, q: number): Promise<Blob> => {
    const c = document.createElement('canvas');
    c.width = rw;
    c.height = rh;
    const ctx = c.getContext('2d')!;
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, rw, rh);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, rw, rh);
    return new Promise((resolve, reject) => {
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Compression failed'))), mime, q);
    });
  };

  if (!opts.maxBytes) {
    const blob = await renderAt(w, h, 0.92);
    return { dataUrl: await blobToDataUrl(blob), blob, width: w, height: h };
  }

  // Binary search quality first, then gently scale down if still above maxBytes
  let bestBlob: Blob | null = null;
  for (let pass = 0; pass < 4; pass++) {
    let lo = 0.12;
    let hi = 0.95;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      const b = await renderAt(w, h, mid);
      if (b.size <= opts.maxBytes) {
        bestBlob = b;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (bestBlob) break;
    w = Math.max(64, Math.round(w * 0.8));
    h = Math.max(64, Math.round(h * 0.8));
  }

  const finalBlob = bestBlob || (await renderAt(w, h, 0.2));
  return { dataUrl: await blobToDataUrl(finalBlob), blob: finalBlob, width: w, height: h };
}

/** 4. Convert to Any Format (including valid single-page PDF) */
export async function convertToFormat(
  dataUrl: string,
  format: ExportFormat | 'pdf',
  quality = 0.92
): Promise<{ blob: Blob; extension: string }> {
  if (format !== 'pdf') {
    return exportImageAnyFormat({ dataUrl, format, scale: '1x', quality });
  }

  // Build minimal valid PDF embedding JPEG image bytes (100% offline, zero dependencies)
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const jpgBlob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PDF encoding failed'))), 'image/jpeg', quality);
  });
  const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let len = 0;
  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    len += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    len += b.length;
  };

  pushStr('%PDF-1.4\n');
  offsets.push(len);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets.push(len);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  offsets.push(len);
  pushStr(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
  offsets.push(len);
  pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`);
  pushBytes(jpgBytes);
  pushStr('\nendstream\nendobj\n');
  const contentStream = `q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(len);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefPos = len;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  return { blob: new Blob(chunks as BlobPart[], { type: 'application/pdf' }), extension: 'pdf' };
}

/** 5. Inspect & Strip EXIF / GPS / Camera Metadata */
export function inspectExifBytes(bytes: Uint8Array): ExifReport {
  const tags: { label: string; value: string }[] = [];
  // Check JPEG SOI 0xFFD8
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2;
    while (pos + 4 < bytes.length) {
      if (bytes[pos] !== 0xff) break;
      const marker = bytes[pos + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
      const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (marker === 0xe1 && segLen > 8) {
        const header = String.fromCharCode(...bytes.subarray(pos + 4, Math.min(bytes.length, pos + 10)));
        if (header.startsWith('Exif')) {
          tags.push({ label: 'EXIF Camera Block', value: `${segLen} bytes (Camera, Date, or GPS)` });
        } else if (header.startsWith('http')) {
          tags.push({ label: 'XMP / Adobe Metadata', value: `${segLen} bytes` });
        }
      } else if (marker === 0xed) {
        tags.push({ label: 'IPTC / Photoshop Block', value: `${segLen} bytes` });
      } else if (marker === 0xfe) {
        tags.push({ label: 'Embedded Comment', value: `${segLen} bytes` });
      }
      pos += 2 + segLen;
    }
  }
  return {
    hasMetadata: tags.length > 0,
    tags,
    originalBytes: bytes.length
  };
}

export async function stripAllMetadata(dataUrl: string): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to clean image'))), 'image/png');
  });
  return { dataUrl: await blobToDataUrl(blob), blob, width: w, height: h };
}

/** 6. Pure-Code Watermark / Stamp */
export type WatermarkPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center' | 'tiled';

export async function applyWatermark(opts: {
  dataUrl: string;
  text: string;
  position: WatermarkPosition;
  opacity: number; // 0.1..1
  sizePercent: number; // 2..12
  color: string;
}): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(opts.dataUrl);
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const label = opts.text.trim();
  if (!label) return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };

  const fontSize = Math.max(14, Math.round((Math.min(w, h) * opts.sizePercent) / 100));
  const pad = Math.max(16, Math.round(fontSize * 0.85));

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, opts.opacity));
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = opts.color;
  ctx.shadowColor = opts.color === '#000000' ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.14));

  if (opts.position === 'tiled') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(label).width;
    const stepX = Math.max(textW + fontSize * 2.5, w / 3.5);
    const stepY = Math.max(fontSize * 4, h / 4);
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 6);
    for (let y = -h; y <= h; y += stepY) {
      for (let x = -w; x <= w; x += stepX) {
        ctx.fillText(label, x, y);
      }
    }
  } else {
    let x = w - pad;
    let y = h - pad;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';

    if (opts.position === 'bottom-left') {
      x = pad;
      y = h - pad;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
    } else if (opts.position === 'top-left') {
      x = pad;
      y = pad;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    } else if (opts.position === 'top-right') {
      x = w - pad;
      y = pad;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
    } else if (opts.position === 'center') {
      x = w / 2;
      y = h / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    ctx.fillText(label, x, y);
  }

  ctx.restore();
  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}
