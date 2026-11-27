import type {
  Adjustments,
  AttachmentItem,
  BBox,
  CropRect,
  EditRegion,
  Point,
  SvgOverlayLayer,
  TextLayer
} from '../types';

export function computeBBox(points: Point[]): BBox {
  if (!points.length) return { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = 0.012;
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const w = Math.min(1 - x, Math.max(0.03, maxX - minX + pad * 2));
  const h = Math.min(1 - y, Math.max(0.03, maxY - minY + pad * 2));
  return { x, y, w, h };
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

export function buildCssFilterString(adj: Adjustments): string {
  const parts = [
    `brightness(${adj.brightness}%)`,
    `contrast(${adj.contrast}%)`,
    `saturate(${adj.saturate}%)`
  ];
  if (adj.blur > 0) parts.push(`blur(${adj.blur}px)`);
  if (adj.grayscale > 0) parts.push(`grayscale(${adj.grayscale}%)`);
  if (adj.sepia > 0) parts.push(`sepia(${adj.sepia}%)`);
  if (adj.warmth !== 0) parts.push(`hue-rotate(${Math.round(adj.warmth * 0.45)}deg)`);
  return parts.join(' ');
}

export async function flattenCompositeToDataUrl({
  baseImageDataUrl,
  width,
  height,
  adjustments,
  attachments,
  textLayers,
  svgOverlays,
  cropRect,
  flipH = false,
  flipV = false,
  rotateDeg = 0
}: {
  baseImageDataUrl: string | null;
  width: number;
  height: number;
  adjustments: Adjustments;
  attachments: AttachmentItem[];
  textLayers: TextLayer[];
  svgOverlays: SvgOverlayLayer[];
  cropRect?: CropRect | null;
  flipH?: boolean;
  flipV?: boolean;
  rotateDeg?: number;
}): Promise<{ dataUrl: string; width: number; height: number }> {
  const swap = rotateDeg % 180 !== 0;
  const fullW = swap ? height : width;
  const fullH = swap ? width : height;

  const stage = document.createElement('canvas');
  stage.width = fullW;
  stage.height = fullH;
  const ctx = stage.getContext('2d')!;

  ctx.save();
  ctx.translate(fullW / 2, fullH / 2);
  ctx.rotate((rotateDeg * Math.PI) / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.filter = buildCssFilterString(adjustments);

  if (baseImageDataUrl) {
    const baseImg = await loadImg(baseImageDataUrl);
    ctx.drawImage(baseImg, -width / 2, -height / 2, width, height);
  } else {
    ctx.fillStyle = '#1d1e22';
    ctx.fillRect(-width / 2, -height / 2, width, height);
  }
  ctx.restore();

  // Draw overlay attachments (only those marked 'overlay', not 'reference')
  for (const att of attachments) {
    if (att.mode !== 'overlay') continue;
    const attImg = await loadImg(att.dataUrl);
    ctx.save();
    ctx.globalAlpha = att.opacity ?? 1;
    ctx.drawImage(attImg, att.x * fullW, att.y * fullH, att.w * fullW, att.h * fullH);
    ctx.restore();
  }

  // Draw SVG overlays (from Claude/Agent or stickers)
  for (const ov of svgOverlays) {
    const encoded = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(ov.svg)))}`;
    const svgImg = await loadImg(encoded).catch(() => null);
    if (svgImg) {
      ctx.drawImage(svgImg, ov.x * fullW, ov.y * fullH, ov.w * fullW, ov.h * fullH);
    }
  }

  // Draw text layers
  for (const t of textLayers) {
    const pxSize = Math.round((t.fontSize / 1024) * fullW);
    ctx.save();
    ctx.font = `600 ${pxSize}px ${t.fontFamily || 'Inter, system-ui, sans-serif'}`;
    ctx.textBaseline = 'top';
    const x = t.x * fullW;
    const y = t.y * fullH;
    if (t.bgColor && t.bgColor !== 'transparent') {
      const metrics = ctx.measureText(t.text);
      const padX = pxSize * 0.35;
      const padY = pxSize * 0.2;
      ctx.fillStyle = t.bgColor;
      ctx.beginPath();
      ctx.roundRect(x - padX, y - padY, metrics.width + padX * 2, pxSize * 1.25 + padY * 2, pxSize * 0.25);
      ctx.fill();
    }
    ctx.fillStyle = t.color || '#ffffff';
    ctx.fillText(t.text, x, y);
    ctx.restore();
  }

  if (cropRect && (cropRect.w < 0.999 || cropRect.h < 0.999 || cropRect.x > 0.001 || cropRect.y > 0.001)) {
    const cx = Math.max(0, Math.round(cropRect.x * fullW));
    const cy = Math.max(0, Math.round(cropRect.y * fullH));
    const cw = Math.max(16, Math.round(cropRect.w * fullW));
    const ch = Math.max(16, Math.round(cropRect.h * fullH));
    const cropped = document.createElement('canvas');
    cropped.width = cw;
    cropped.height = ch;
    cropped.getContext('2d')!.drawImage(stage, cx, cy, cw, ch, 0, 0, cw, ch);
    return { dataUrl: cropped.toDataURL('image/png'), width: cw, height: ch };
  }

  return { dataUrl: stage.toDataURL('image/png'), width: fullW, height: fullH };
}

export async function generateMaskAndAnnotatedImages({
  baseImageDataUrl,
  width,
  height,
  regions,
  attachments
}: {
  baseImageDataUrl: string | null;
  width: number;
  height: number;
  regions: EditRegion[];
  attachments: AttachmentItem[];
}): Promise<{ maskDataUrl: string | null; annotatedDataUrl: string | null }> {
  if (!baseImageDataUrl || (regions.length === 0 && attachments.every((a) => a.mode === 'reference'))) {
    return { maskDataUrl: null, annotatedDataUrl: null };
  }

  // 1. Binary edit mask (white = edit here, black = keep) + transparent alpha channel for OpenAI edits API
  let maskDataUrl: string | null = null;
  if (regions.length > 0) {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const mctx = maskCanvas.getContext('2d')!;
    mctx.fillStyle = '#000000';
    mctx.fillRect(0, 0, width, height);
    mctx.fillStyle = '#ffffff';
    mctx.strokeStyle = '#ffffff';
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';

    for (const r of regions) {
      if (r.tool === 'rect') {
        mctx.fillRect(r.bbox.x * width, r.bbox.y * height, r.bbox.w * width, r.bbox.h * height);
      } else if (r.tool === 'circle') {
        mctx.beginPath();
        mctx.ellipse(
          (r.bbox.x + r.bbox.w / 2) * width,
          (r.bbox.y + r.bbox.h / 2) * height,
          Math.max(4, (r.bbox.w / 2) * width),
          Math.max(4, (r.bbox.h / 2) * height),
          0,
          0,
          Math.PI * 2
        );
        mctx.fill();
      } else if (r.tool === 'lasso' || r.tool === 'magic') {
        if (r.points.length >= 3) {
          mctx.beginPath();
          mctx.moveTo(r.points[0].x * width, r.points[0].y * height);
          for (let i = 1; i < r.points.length; i++) {
            mctx.lineTo(r.points[i].x * width, r.points[i].y * height);
          }
          mctx.closePath();
          mctx.fill();
        } else {
          mctx.fillRect(r.bbox.x * width, r.bbox.y * height, r.bbox.w * width, r.bbox.h * height);
        }
      } else if (r.tool === 'pencil') {
        if (r.points.length >= 2) {
          mctx.lineWidth = Math.max(18, Math.round(Math.min(width, height) * 0.032));
          mctx.beginPath();
          mctx.moveTo(r.points[0].x * width, r.points[0].y * height);
          for (let i = 1; i < r.points.length; i++) {
            mctx.lineTo(r.points[i].x * width, r.points[i].y * height);
          }
          mctx.stroke();
        }
      }
    }
    maskDataUrl = maskCanvas.toDataURL('image/png');
  }

  // 2. Visual annotated guide for vision-capable AI models (Gemini / Claude / OpenRouter)
  const annCanvas = document.createElement('canvas');
  annCanvas.width = width;
  annCanvas.height = height;
  const actx = annCanvas.getContext('2d')!;
  const baseImg = await loadImg(baseImageDataUrl);
  actx.drawImage(baseImg, 0, 0, width, height);

  for (const r of regions) {
    actx.save();
    actx.fillStyle = 'rgba(123, 170, 247, 0.28)';
    actx.strokeStyle = '#7baaf7';
    actx.lineWidth = Math.max(3, Math.round(width * 0.004));
    if (r.tool === 'rect') {
      actx.fillRect(r.bbox.x * width, r.bbox.y * height, r.bbox.w * width, r.bbox.h * height);
      actx.strokeRect(r.bbox.x * width, r.bbox.y * height, r.bbox.w * width, r.bbox.h * height);
    } else if (r.tool === 'circle') {
      actx.beginPath();
      actx.ellipse(
        (r.bbox.x + r.bbox.w / 2) * width,
        (r.bbox.y + r.bbox.h / 2) * height,
        Math.max(4, (r.bbox.w / 2) * width),
        Math.max(4, (r.bbox.h / 2) * height),
        0,
        0,
        Math.PI * 2
      );
      actx.fill();
      actx.stroke();
    } else if (r.points.length >= 2) {
      actx.beginPath();
      actx.moveTo(r.points[0].x * width, r.points[0].y * height);
      for (let i = 1; i < r.points.length; i++) {
        actx.lineTo(r.points[i].x * width, r.points[i].y * height);
      }
      if (r.tool === 'lasso' || r.tool === 'magic') {
        actx.closePath();
        actx.fill();
      }
      actx.stroke();
    }
    actx.restore();
  }

  for (const att of attachments) {
    if (att.mode !== 'overlay') continue;
    const attImg = await loadImg(att.dataUrl).catch(() => null);
    if (attImg) {
      actx.save();
      actx.globalAlpha = att.opacity ?? 0.92;
      actx.drawImage(attImg, att.x * width, att.y * height, att.w * width, att.h * height);
      actx.strokeStyle = '#7baaf7';
      actx.setLineDash([8, 6]);
      actx.lineWidth = Math.max(2, Math.round(width * 0.003));
      actx.strokeRect(att.x * width, att.y * height, att.w * width, att.h * height);
      actx.restore();
    }
  }

  return { maskDataUrl, annotatedDataUrl: annCanvas.toDataURL('image/png') };
}

/**
 * Converts a black-background/white-stroke mask into an RGBA PNG where editable
 * areas are transparent (alpha = 0) and preserved areas are opaque (alpha = 255),
 * as required by OpenAI's /v1/images/edits endpoint.
 */
export async function toOpenAiAlphaMaskBlob(maskDataUrl: string): Promise<Blob> {
  const img = await loadImg(maskDataUrl);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const isEditable = d[i] > 128;
    d[i] = 0;
    d[i + 1] = 0;
    d[i + 2] = 0;
    d[i + 3] = isEditable ? 0 : 255;
  }
  ctx.putImageData(id, 0, 0);
  return new Promise((resolve) => c.toBlob((b) => resolve(b!), 'image/png'));
}

export async function dataUrlToPngBlob(dataUrl: string): Promise<Blob> {
  const img = await loadImg(dataUrl);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return new Promise((resolve) => c.toBlob((b) => resolve(b!), 'image/png'));
}

/**
 * Offline smart object/color region selector (flood-fill + boundary polygon).
 */
export async function magicSelectRegion(
  baseImageDataUrl: string,
  normX: number,
  normY: number,
  tolerance = 36
): Promise<{ bbox: BBox; points: Point[] }> {
  const img = await loadImg(baseImageDataUrl);
  const sampleW = 160;
  const sampleH = Math.max(60, Math.round((img.naturalHeight / img.naturalWidth) * sampleW));
  const c = document.createElement('canvas');
  c.width = sampleW;
  c.height = sampleH;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  const sx = Math.min(sampleW - 1, Math.max(0, Math.round(normX * sampleW)));
  const sy = Math.min(sampleH - 1, Math.max(0, Math.round(normY * sampleH)));
  const startIdx = (sy * sampleW + sx) * 4;
  const r0 = data[startIdx];
  const g0 = data[startIdx + 1];
  const b0 = data[startIdx + 2];

  const visited = new Uint8Array(sampleW * sampleH);
  const queue = [sy * sampleW + sx];
  visited[sy * sampleW + sx] = 1;

  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;
  let count = 0;

  while (queue.length > 0 && count < sampleW * sampleH) {
    const idx = queue.pop()!;
    const x = idx % sampleW;
    const y = (idx - x) / sampleW;
    count++;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x + 1 < sampleW ? idx + 1 : -1,
      y > 0 ? idx - sampleW : -1,
      y + 1 < sampleH ? idx + sampleW : -1
    ];
    for (const n of neighbors) {
      if (n < 0 || visited[n]) continue;
      const p = n * 4;
      const dist =
        Math.abs(data[p] - r0) + Math.abs(data[p + 1] - g0) + Math.abs(data[p + 2] - b0);
      if (dist <= tolerance * 3) {
        visited[n] = 1;
        queue.push(n);
      }
    }
  }

  const bbox: BBox = {
    x: Math.max(0, minX / sampleW),
    y: Math.max(0, minY / sampleH),
    w: Math.max(0.06, (maxX - minX + 1) / sampleW),
    h: Math.max(0.06, (maxY - minY + 1) / sampleH)
  };
  const points: Point[] = [
    { x: bbox.x, y: bbox.y },
    { x: bbox.x + bbox.w, y: bbox.y },
    { x: bbox.x + bbox.w, y: bbox.y + bbox.h },
    { x: bbox.x, y: bbox.y + bbox.h }
  ];
  return { bbox, points };
}
