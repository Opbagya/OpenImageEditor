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
    const curve = Number(t.curve || 0);
    const rotationRad = ((Number(t.rotation || 0) || 0) * Math.PI) / 180;
    ctx.save();
    ctx.font = `600 ${pxSize}px ${t.fontFamily || 'Inter, system-ui, sans-serif'}`;
    ctx.textBaseline = 'top';
    const x = t.x * fullW;
    const y = t.y * fullH;
    const metrics = ctx.measureText(t.text);

    if (Math.abs(curve) > 2 && t.text.length > 0) {
      const chars = Array.from(t.text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const totalW = Math.max(metrics.width, widths.reduce((a, b) => a + b, 0), pxSize * 2);
      const theta = (Math.abs(curve) / 100) * Math.PI * 1.1;
      const R = Math.max(pxSize * 0.9, totalW / theta);
      const chordW = theta <= Math.PI ? 2 * R * Math.sin(theta / 2) : 2 * R;
      const sagH = R * (1 - Math.cos(Math.min(Math.PI, theta / 2)));
      const boxW = chordW + pxSize * 0.8;
      const boxH = sagH + pxSize * 1.3;
      const boxCx = x + boxW / 2;
      const boxCy = y + boxH / 2;

      ctx.translate(boxCx, boxCy);
      if (rotationRad) ctx.rotate(rotationRad);

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillStyle = t.color || '#ffffff';
      if (!t.bgColor || t.bgColor === 'transparent') {
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = Math.max(4, pxSize * 0.2);
        ctx.shadowOffsetY = Math.max(1, pxSize * 0.06);
      }

      const topPeakLocalY = -boxH / 2 + pxSize * 0.65;
      const botPeakLocalY = boxH / 2 - pxSize * 0.65;
      const centerY = curve > 0 ? topPeakLocalY + R : botPeakLocalY - R;

      let acc = 0;
      for (let i = 0; i < chars.length; i++) {
        const u = (acc + widths[i] / 2) / totalW - 0.5; // -0.5 .. +0.5
        acc += widths[i];
        const a = u * theta;
        if (curve > 0) {
          // Upward rainbow arch
          const lx = R * Math.sin(a);
          const ly = centerY - R * Math.cos(a);
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(a);
          ctx.fillText(chars[i], 0, 0);
          ctx.restore();
        } else {
          // Downward smile arch
          const lx = R * Math.sin(a);
          const ly = centerY + R * Math.cos(a);
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(-a);
          ctx.fillText(chars[i], 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
      continue;
    }

    const boxW = metrics.width + pxSize * 0.35;
    const boxH = pxSize * 1.25;
    ctx.translate(x + boxW / 2, y + boxH / 2);
    if (rotationRad) ctx.rotate(rotationRad);

    if (t.bgColor && t.bgColor !== 'transparent') {
      const padX = pxSize * 0.35;
      const padY = pxSize * 0.2;
      ctx.fillStyle = t.bgColor;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2 - padX, -boxH / 2 - padY, metrics.width + padX * 2, boxH + padY * 2, pxSize * 0.25);
      ctx.fill();
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = Math.max(4, pxSize * 0.2);
      ctx.shadowOffsetY = Math.max(1, pxSize * 0.06);
    }
    ctx.fillStyle = t.color || '#ffffff';
    ctx.fillText(t.text, -boxW / 2, -boxH / 2);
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
      } else if (r.tool === 'lasso') {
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
      if (r.tool === 'lasso') {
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

type BrowserFaceDetector = {
  detect: (img: HTMLImageElement) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>>;
};

async function detectLocalFaceBoxes(img: HTMLImageElement): Promise<BBox[]> {
  try {
    const FaceDetectorCtor = (
      globalThis as unknown as {
        FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => BrowserFaceDetector;
      }
    ).FaceDetector;
    if (!FaceDetectorCtor) return [];
    const detector = new FaceDetectorCtor({ fastMode: false, maxDetectedFaces: 16 });
    const faces = await detector.detect(img);
    const w = img.naturalWidth || 1;
    const h = img.naturalHeight || 1;
    return (faces || [])
      .map((f) => f.boundingBox)
      .filter((b) => b && b.width > 4 && b.height > 4)
      .map((b) => ({
        x: Math.max(0, b.x / w),
        y: Math.max(0, b.y / h),
        w: Math.min(1, b.width / w),
        h: Math.min(1, b.height / h)
      }));
  } catch {
    return [];
  }
}

/**
 * Slices crisp 512px close-up face crops directly from the full-res original photo
 * so image generation models can see every eye, eyebrow, nose, mouth, jawline, and
 * skin detail even in wide/full-body photos.
 */
export async function cropFaceReferencesFromBase(
  baseDataUrl: string,
  faceBoxes: BBox[],
  maxCrops = 4
): Promise<string[]> {
  if (!baseDataUrl || !faceBoxes.length) return [];
  const img = await loadImg(baseDataUrl).catch(() => null);
  if (!img) return [];
  const iw = img.naturalWidth || 1024;
  const ih = img.naturalHeight || 1024;
  const out: string[] = [];

  for (const box of faceBoxes.slice(0, maxCrops)) {
    // Expand crop moderately for full head + hairline context in reference (NOT for pixel stamping)
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const cw = Math.min(1, Math.max(0.08, box.w * 1.45));
    const ch = Math.min(1, Math.max(0.08, box.h * 1.45));
    const sx = Math.max(0, Math.round((cx - cw / 2) * iw));
    const sy = Math.max(0, Math.round((cy - ch / 2) * ih));
    const sw = Math.max(16, Math.min(iw - sx, Math.round(cw * iw)));
    const sh = Math.max(16, Math.min(ih - sy, Math.round(ch * ih)));

    const scale = 512 / Math.max(sw, sh);
    const tw = Math.max(128, Math.round(sw * scale));
    const th = Math.max(128, Math.round(sh * scale));

    const c = document.createElement('canvas');
    c.width = tw;
    c.height = th;
    const ctx = c.getContext('2d');
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
    out.push(c.toDataURL('image/jpeg', 0.94));
  }
  return out;
}

/**
 * Safeguards facial identity and unedited background pixels after an AI edit:
 * 1) When `preserveOutsideRegions` is true and `regions` are provided, composites AI pixels
 *    ONLY inside the padded, softly feathered edit regions onto the full-resolution original image.
 * 2) When `allowFaceChanges` is false, detects faces locally via browser FaceDetector (plus any
 *    provided `protectedFaceBoxes`) and restores original high-res face pixels with a smooth feather
 *    wherever the user did not intentionally target that face.
 */
export async function preserveFacesAndUneditedPixels({
  originalDataUrl,
  aiDataUrl,
  regions = [],
  preserveOutsideRegions = false,
  allowFaceChanges = false,
  allowPixelFaceStamp = true,
  protectedFaceBoxes = []
}: {
  originalDataUrl: string;
  aiDataUrl: string;
  regions?: EditRegion[];
  preserveOutsideRegions?: boolean;
  allowFaceChanges?: boolean;
  allowPixelFaceStamp?: boolean;
  protectedFaceBoxes?: BBox[];
}): Promise<{ dataUrl: string; width: number; height: number }> {
  const [origImg, aiImg] = await Promise.all([loadImg(originalDataUrl), loadImg(aiDataUrl)]);
  const origW = origImg.naturalWidth || aiImg.naturalWidth || 1024;
  const origH = origImg.naturalHeight || aiImg.naturalHeight || 1024;
  const aiW = aiImg.naturalWidth || origW;
  const aiH = aiImg.naturalHeight || origH;

  const origAspect = origW / Math.max(1, origH);
  const aiAspect = aiW / Math.max(1, aiH);
  const aspectMismatch = Math.abs(aiAspect - origAspect) > 0.025;

  // Never non-uniformly stretch aiImg into origW x origH (causes elongated/squashed people).
  // For full-scene edits whose aspect ratio drifted, preserve aiImg's true natural dimensions.
  const w = !preserveOutsideRegions && aspectMismatch ? aiW : origW;
  const h = !preserveOutsideRegions && aspectMismatch ? aiH : origH;

  const drawAiProportional = (targetCtx: CanvasRenderingContext2D) => {
    if (Math.abs(aiAspect - w / Math.max(1, h)) <= 0.025) {
      targetCtx.drawImage(aiImg, 0, 0, w, h);
      return;
    }
    // Proportional cover draw so localized edits never stretch people vertically or horizontally
    const scale = Math.max(w / Math.max(1, aiW), h / Math.max(1, aiH));
    const dw = aiW * scale;
    const dh = aiH * scale;
    const dx = (w - dw) / 2;
    const dy = (h - dh) / 2;
    targetCtx.drawImage(aiImg, dx, dy, dw, dh);
  };

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;

  if (preserveOutsideRegions && regions.length > 0) {
    // Base = 100% original pixels at full resolution
    ctx.drawImage(origImg, 0, 0, w, h);

    // Build feathered region mask from padded regions
    const featherPx = Math.max(12, Math.round(Math.min(w, h) * 0.022));
    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const mctx = mask.getContext('2d')!;
    mctx.clearRect(0, 0, w, h);
    mctx.filter = `blur(${featherPx}px)`;
    mctx.fillStyle = '#ffffff';
    for (const r of regions) {
      const padX = Math.max(0.025, r.bbox.w * 0.14);
      const padY = Math.max(0.025, r.bbox.h * 0.14);
      const rx = Math.max(0, r.bbox.x - padX) * w;
      const ry = Math.max(0, r.bbox.y - padY) * h;
      const rw = Math.min(1, r.bbox.w + padX * 2) * w;
      const rh = Math.min(1, r.bbox.h + padY * 2) * h;
      if (r.tool === 'circle') {
        mctx.beginPath();
        mctx.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
        mctx.fill();
      } else {
        const rad = Math.min(rw, rh) * 0.12;
        mctx.beginPath();
        mctx.roundRect(rx, ry, rw, rh, rad);
        mctx.fill();
      }
    }
    mctx.filter = 'none';

    const aiMasked = document.createElement('canvas');
    aiMasked.width = w;
    aiMasked.height = h;
    const actx = aiMasked.getContext('2d')!;
    actx.drawImage(mask, 0, 0);
    actx.globalCompositeOperation = 'source-in';
    drawAiProportional(actx);
    ctx.drawImage(aiMasked, 0, 0);
  } else {
    drawAiProportional(ctx);
  }

  if (!allowFaceChanges && allowPixelFaceStamp && !aspectMismatch) {
    const localFaces = await detectLocalFaceBoxes(origImg);
    // Prefer browser FaceDetector tight boxes when available; otherwise use AI-detected tight face boxes
    const allFaces = localFaces.length > 0 ? localFaces : protectedFaceBoxes;
    const uneditedFaces = allFaces.filter((fb) => {
      if (!preserveOutsideRegions || regions.length === 0) return true;
      // Restore face unless a user edit region specifically targets inside this face box
      return !regions.some((r) => {
        const cx = r.bbox.x + r.bbox.w / 2;
        const cy = r.bbox.y + r.bbox.h / 2;
        return cx >= fb.x && cx <= fb.x + fb.w && cy >= fb.y && cy <= fb.y + fb.h;
      });
    });

    if (uneditedFaces.length > 0) {
      const fMask = document.createElement('canvas');
      fMask.width = w;
      fMask.height = h;
      const fctx = fMask.getContext('2d')!;
      const fBlur = Math.max(4, Math.round(Math.min(w, h) * 0.007));
      fctx.filter = `blur(${fBlur}px)`;
      fctx.fillStyle = '#ffffff';
      for (const fb of uneditedFaces) {
        // Inner facial core only (78% width x 82% height) so zero background around hair/ears leaks
        const cx = (fb.x + fb.w / 2) * w;
        const cy = (fb.y + fb.h / 2) * h;
        const rx = Math.max(4, fb.w * w * 0.39);
        const ry = Math.max(4, fb.h * h * 0.41);
        fctx.beginPath();
        fctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.filter = 'none';

      const origFaces = document.createElement('canvas');
      origFaces.width = w;
      origFaces.height = h;
      const octx = origFaces.getContext('2d')!;
      octx.drawImage(fMask, 0, 0);
      octx.globalCompositeOperation = 'source-in';
      octx.drawImage(origImg, 0, 0, w, h);
      ctx.drawImage(origFaces, 0, 0);
    }
  }

  return { dataUrl: out.toDataURL('image/png'), width: w, height: h };
}
