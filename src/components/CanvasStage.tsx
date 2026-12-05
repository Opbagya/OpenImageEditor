import React, { useEffect, useRef, useState } from 'react';
import { PinterestLogo, GoogleLogo, PexelsLogo } from './OnlineSearchModal';
import {
  Circle,
  Edit3,
  Eraser,
  ImagePlus,
  Lasso,
  Layers,
  Loader2,
  MousePointer2,
  Move,
  Pencil,
  RotateCw,
  ScanSearch,
  Square,
  Trash2,
  Type,
  Check,
  X
} from 'lucide-react';
import type {
  Adjustments,
  AttachmentItem,
  BBox,
  CropRect,
  DetectedObject,
  EditRegion,
  Point,
  SvgOverlayLayer,
  TextLayer,
  ToolMode
} from '../types';
import { buildCssFilterString, computeBBox } from '../utils/canvasMath';
import { extractImageUrlFromDrop } from './OnlineSearchModal';

let _measureCtx: CanvasRenderingContext2D | null = null;
function measureText28Px(text: string, fontFamily: string): number {
  if (typeof document === 'undefined') return Math.max(40, text.length * 14);
  if (!_measureCtx) {
    const c = document.createElement('canvas');
    _measureCtx = c.getContext('2d');
  }
  if (!_measureCtx) return Math.max(40, text.length * 14);
  _measureCtx.font = `600 28px ${fontFamily || 'Inter, system-ui, sans-serif'}`;
  return Math.max(36, _measureCtx.measureText(text).width);
}

export interface CanvasInteractiveOverlay {
  mode: 'bg-refine' | 'watermark-remove' | 'privacy-blur';
  previewDataUrl?: string | null;
  checkerboard?: boolean;
  brushMode?: 'erase' | 'restore';
  brushSizePx?: number;
  strokes?: { points: { x: number; y: number }[]; sizeNormalized: number }[];
  blurBoxes?: { x: number; y: number; w: number; h: number }[];
  blurStrength?: number;
  onAddBrushStroke?: (stroke: { points: { x: number; y: number }[]; sizeNormalized: number }) => void;
  onAddBlurBox?: (box: { x: number; y: number; w: number; h: number }) => void;
}

interface CanvasStageProps {
  baseImageDataUrl: string | null;
  interactiveOverlay?: CanvasInteractiveOverlay | null;
  previousImageDataUrl: string | null;
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  pan: { x: number; y: number };
  onZoomChange: (z: number) => void;
  onPanChange: (p: { x: number; y: number }) => void;
  onResetView: () => void;
  activeTool: ToolMode;
  onSelectTool: (t: ToolMode) => void;
  adjustments: Adjustments;
  attachments: AttachmentItem[];
  selectedAttachmentId: string | null;
  onSelectAttachment: (id: string | null) => void;
  onUpdateAttachment: (id: string, patch: Partial<AttachmentItem>) => void;
  onDeleteAttachment: (id: string) => void;
  onFlattenAttachment: (id: string) => void;
  regions: EditRegion[];
  selectedRegionId: string | null;
  onSelectRegion: (id: string | null) => void;
  onAddRegion: (region: EditRegion) => void;
  onUpdateRegion: (id: string, patch: Partial<EditRegion>) => void;
  onDeleteRegion: (id: string) => void;
  onClearRegions: () => void;
  textLayers: TextLayer[];
  selectedTextId: string | null;
  onSelectTextLayer: (id: string | null) => void;
  onAddTextLayer: (layer: TextLayer) => void;
  onUpdateTextLayer: (id: string, patch: Partial<TextLayer>) => void;
  onDeleteTextLayer: (id: string) => void;
  svgOverlays: SvgOverlayLayer[];
  onQueueItem: (targetId: string, targetTag: string, kind: 'region' | 'attachment', instruction: string) => void;
  onRunSingleEdit: (instruction: string, targetTag: string) => void;
  compareMode: boolean;
  cropRect: CropRect;
  onChangeCropRect: (next: CropRect) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  onUploadBase: () => void;
  onStartBlank: () => void;
  onDropFiles: (files: FileList, asBase?: boolean) => void;
  onDropUrl?: (url: string, asBase?: boolean) => void;
  detectedObjects?: DetectedObject[];
  showDetectedObjects?: boolean;
  scanAllObjects?: boolean;
  isScanningObjects?: boolean;
  selectedObjectId?: string | null;
  onScanObjects?: () => void;
  onScanRegion?: (bbox: BBox) => Promise<void>;
  onSelectObject?: (id: string | null) => void;
  onDismissDetectedObjects?: () => void;
  onTapCanvasPoint?: (pt: Point) => void;
  onEditDetectedObject?: (obj: DetectedObject) => void;
  onRemoveDetectedObject?: (obj: DetectedObject) => void;
  onMoveDetectedObject?: (obj: DetectedObject, nextBbox: BBox, advice?: string) => void;
  onOpenFontSearch?: (source: 'pinterest' | 'google' | 'pexels', onPicked: (dataUrl: string, name: string) => void) => void;
  onRenderStyledText?: (opts: { text: string; x: number; y: number; curve?: number; fontRefDataUrl: string; fontRefName: string }) => void;
  onResolveFontDropUrl?: (url: string) => Promise<string | null>;
}

const TOOLS: { id: ToolMode; label: string; shortcut: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'select', label: 'Select / Move', shortcut: 'V', icon: MousePointer2 },
  { id: 'pencil', label: 'Pencil Circle / Draw', shortcut: 'P', icon: Pencil },
  { id: 'circle', label: 'Circle / Oval', shortcut: 'O', icon: Circle },
  { id: 'rect', label: 'Box Select', shortcut: 'R', icon: Square },
  { id: 'lasso', label: 'Lasso Freehand', shortcut: 'L', icon: Lasso },
  { id: 'text', label: 'Add Text', shortcut: 'T', icon: Type }
];

const CROP_PRESETS: { label: string; ratio: number | null }[] = [
  { label: 'Free', ratio: null },
  { label: '1:1', ratio: 1 },
  { label: '4:5', ratio: 4 / 5 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '9:16', ratio: 9 / 16 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '3:2', ratio: 3 / 2 }
];

function sanitizeSvg(raw: string): string {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*["']\s*javascript:[^"']*["']/gi, '');
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  baseImageDataUrl,
  interactiveOverlay = null,
  previousImageDataUrl,
  canvasWidth,
  canvasHeight,
  zoom,
  pan,
  onZoomChange,
  onPanChange,
  onResetView,
  activeTool,
  onSelectTool,
  adjustments,
  attachments,
  selectedAttachmentId,
  onSelectAttachment,
  onUpdateAttachment,
  onDeleteAttachment,
  onFlattenAttachment,
  regions,
  selectedRegionId,
  onSelectRegion,
  onAddRegion,
  onUpdateRegion,
  onDeleteRegion,
  onClearRegions,
  textLayers,
  selectedTextId,
  onSelectTextLayer,
  onAddTextLayer,
  onUpdateTextLayer,
  onDeleteTextLayer,
  svgOverlays,
  onQueueItem,
  onRunSingleEdit: _onRunSingleEdit,
  compareMode,
  cropRect,
  onChangeCropRect,
  onApplyCrop,
  onCancelCrop,
  onUploadBase,
  onStartBlank,
  onDropFiles,
  onDropUrl,
  detectedObjects = [],
  showDetectedObjects = false,
  scanAllObjects = true,
  isScanningObjects = false,
  selectedObjectId = null,
  onScanObjects,
  onScanRegion,
  onSelectObject,
  onDismissDetectedObjects,
  onTapCanvasPoint,
  onEditDetectedObject,
  onRemoveDetectedObject,
  onMoveDetectedObject,
  onOpenFontSearch,
  onRenderStyledText,
  onResolveFontDropUrl
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [framePxWidth, setFramePxWidth] = useState(600);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth || el.getBoundingClientRect().width;
      if (w > 20) setFramePxWidth(w);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [baseImageDataUrl]);

  // Non-passive wheel listener so trackpad pinch zooms ONLY the canvas (and stops cleanly at limits) instead of force-zooming the whole page
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const factor = Math.exp(-e.deltaY * 0.01);
        onZoomChangeRef.current(Number(Math.min(5, Math.max(0.5, zoomRef.current * factor)).toFixed(3)));
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [baseImageDataUrl]);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startZoom: number;
    prevZoom: number;
    lastMidX: number;
    lastMidY: number;
    curPanX: number;
    curPanY: number;
  } | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const tapCanvasRef = useRef<{ pointerId: number; x: number; y: number; pt: Point } | null>(null);
  const suppressDrawUntilAllUpRef = useRef(false);
  const [isPinching, setIsPinching] = useState(false);
  const [drawingPoints, setDrawingPoints] = useState<Point[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [dragState, setDragState] = useState<{
    kind:
      | 'move-att'
      | 'resize-att'
      | 'move-text'
      | 'resize-text'
      | 'resize-text-bl'
      | 'curve-text'
      | 'rotate-text'
      | 'move-crop'
      | 'resize-crop'
      | 'move-obj'
      | 'resize-obj';
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const [hoveredObjectId, setHoveredObjectId] = useState<string | null>(null);
  const [movedObjPreview, setMovedObjPreview] = useState<{ id: string; bbox: BBox } | null>(null);
  const [popoverInput, setPopoverInput] = useState('');
  const [textDraft, setTextDraft] = useState<
    | { mode: 'add'; x: number; y: number; value: string }
    | { mode: 'edit'; id: string; x: number; y: number; value: string; curve?: number }
    | null
  >(null);
  const [fontStyleRef, setFontStyleRef] = useState<{ dataUrl: string; name: string } | null>(null);
  const [fontDropOver, setFontDropOver] = useState(false);
  const fontFileInputRef = useRef<HTMLInputElement | null>(null);
  const [draggedObjCrop, setDraggedObjCrop] = useState<{ id: string; url: string } | null>(null);
  const objCropCacheRef = useRef<Map<string, string>>(new Map());
  const [moveAdvice, setMoveAdvice] = useState('');
  const [scanBrushActive, setScanBrushActive] = useState(false);
  const [scanBrushDrawing, setScanBrushDrawing] = useState(false);
  const [scanBrushPoints, setScanBrushPoints] = useState<Point[]>([]);
  const [scanBrushBbox, setScanBrushBbox] = useState<BBox | null>(null);

  useEffect(() => {
    if (!showDetectedObjects) {
      setScanBrushActive(false);
      setScanBrushDrawing(false);
      setScanBrushPoints([]);
      setScanBrushBbox(null);
      setMovedObjPreview(null);
      setMoveAdvice('');
    }
  }, [showDetectedObjects]);
  const [comparePos, setComparePos] = useState(50);
  const [overlayCursor, setOverlayCursor] = useState<{ x: number; y: number } | null>(null);
  const [overlayStroke, setOverlayStroke] = useState<{ points: { x: number; y: number }[]; sizeNormalized: number } | null>(null);
  const [overlayBoxStart, setOverlayBoxStart] = useState<{ x: number; y: number } | null>(null);
  const [overlayBoxCurr, setOverlayBoxCurr] = useState<{ x: number; y: number } | null>(null);

  const readFontFileAsDataUrl = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFontStyleRef({ dataUrl: reader.result, name: file.name || 'font-style.png' });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFontPopoverDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setFontDropOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      readFontFileAsDataUrl(e.dataTransfer.files[0]);
      return;
    }
    const droppedUrl = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '';
    const html = e.dataTransfer.getData('text/html') || '';
    const srcMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    const candidate = (srcMatch?.[1] || droppedUrl).trim();
    if (candidate && (/^https?:\/\//i.test(candidate) || candidate.startsWith('data:image/'))) {
      if (candidate.startsWith('data:image/')) {
        setFontStyleRef({ dataUrl: candidate, name: 'Font Style' });
      } else if (onResolveFontDropUrl) {
        const resolved = await onResolveFontDropUrl(candidate);
        if (resolved) setFontStyleRef({ dataUrl: resolved, name: 'Font Style' });
      }
    }
  };

  const extractObjectCrop = (obj: DetectedObject) => {
    if (!baseImageDataUrl) return;
    const cacheKey = `${baseImageDataUrl.slice(0, 48)}:${obj.id}`;
    const cached = objCropCacheRef.current.get(cacheKey);
    if (cached) {
      setDraggedObjCrop({ id: obj.id, url: cached });
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const nw = img.naturalWidth || 512;
        const nh = img.naturalHeight || 512;
        const sx = Math.max(0, Math.round(obj.bbox.x * nw));
        const sy = Math.max(0, Math.round(obj.bbox.y * nh));
        const sw = Math.max(8, Math.round(obj.bbox.w * nw));
        const sh = Math.max(8, Math.round(obj.bbox.h * nh));
        const scale = Math.min(1, 260 / Math.max(sw, sh));
        const tw = Math.max(8, Math.round(sw * scale));
        const th = Math.max(8, Math.round(sh * scale));
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
          const cropUrl = c.toDataURL('image/jpeg', 0.88);
          objCropCacheRef.current.set(cacheKey, cropUrl);
          setDraggedObjCrop({ id: obj.id, url: cropUrl });
        }
      } catch {
        // ignore
      }
    };
    img.src = baseImageDataUrl;
  };

  const commitTextDraft = () => {
    if (!textDraft) return;
    const trimmed = textDraft.value.trim();
    if (!trimmed) {
      setTextDraft(null);
      setFontStyleRef(null);
      return;
    }
    if (fontStyleRef && onRenderStyledText) {
      if (textDraft.mode === 'edit') {
        onDeleteTextLayer(textDraft.id);
      }
      onRenderStyledText({
        text: trimmed,
        x: textDraft.x,
        y: textDraft.y,
        curve: textDraft.mode === 'edit' ? textDraft.curve : undefined,
        fontRefDataUrl: fontStyleRef.dataUrl,
        fontRefName: fontStyleRef.name
      });
      setTextDraft(null);
      setFontStyleRef(null);
      return;
    }
    if (textDraft.mode === 'add') {
      const autoSize = Math.max(24, Math.min(44, Math.round(44 * (14 / Math.max(14, trimmed.length)))));
      const estHalfW = Math.min(0.4, (trimmed.length * autoSize * 0.55) / 1024 / 2);
      const safeX = Math.max(0.04, Math.min(0.94 - estHalfW * 2, textDraft.x));
      onAddTextLayer({
        id: `txt-${Date.now()}`,
        text: trimmed,
        x: safeX,
        y: textDraft.y,
        fontSize: autoSize,
        color: '#ffffff',
        fontFamily: 'Inter, system-ui, sans-serif',
        bgColor: 'transparent'
      });
    } else {
      onUpdateTextLayer(textDraft.id, { text: trimmed });
    }
    setTextDraft(null);
    setFontStyleRef(null);
  };
  const [dragOver, setDragOver] = useState(false);

  const selectedAttachment = attachments.find((a) => a.id === selectedAttachmentId) || null;
  const selectedRegion = regions.find((r) => r.id === selectedRegionId) || null;

  const tryCapturePointer = (el: HTMLElement, pointerId: number) => {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Synthetic or rapidly lifted pointer IDs need not throw
    }
  };

  const toNorm = (clientX: number, clientY: number): Point => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0.5, y: 0.5 };
    return {
      x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
    };
  };

  // Multi-touch two-finger pinch-to-zoom + pan across the whole canvas stage (even when image is small)
  const handleStageContainerPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select')) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      setIsDrawing(false);
      setDrawingPoints([]);
      setDragState(null);
      panDragRef.current = null;
      suppressDrawUntilAllUpRef.current = true;
      setIsPinching(true);

      pinchRef.current = {
        active: true,
        startDist: dist,
        startZoom: zoom,
        prevZoom: zoom,
        lastMidX: midX,
        lastMidY: midY,
        curPanX: pan.x,
        curPanY: pan.y
      };
      e.stopPropagation();
    }
  };

  const handleStageContainerPointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinchRef.current?.active && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const pinch = pinchRef.current;
      const nextZoom = Math.min(5, Math.max(0.5, pinch.startZoom * (dist / pinch.startDist)));
      const scaleRatio = nextZoom / pinch.prevZoom;

      const stageRect = stageRef.current?.getBoundingClientRect();
      const cx = stageRect ? stageRect.left + stageRect.width / 2 : midX;
      const cy = stageRect ? stageRect.top + stageRect.height / 2 : midY;
      const ox = pinch.lastMidX - cx;
      const oy = pinch.lastMidY - cy;

      const nextPanX = (pinch.curPanX - ox) * scaleRatio + ox + (midX - pinch.lastMidX);
      const nextPanY = (pinch.curPanY - oy) * scaleRatio + oy + (midY - pinch.lastMidY);

      pinch.prevZoom = nextZoom;
      pinch.curPanX = nextPanX;
      pinch.curPanY = nextPanY;
      pinch.lastMidX = midX;
      pinch.lastMidY = midY;

      onZoomChange(Number(nextZoom.toFixed(3)));
      onPanChange({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
      e.stopPropagation();
    }
  };

  const handleStageContainerPointerUpCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (panDragRef.current?.pointerId === e.pointerId) {
      panDragRef.current = null;
    }
    if (activePointersRef.current.size < 2 && pinchRef.current?.active) {
      pinchRef.current = null;
      setIsPinching(false);
    }
    if (activePointersRef.current.size === 0) {
      suppressDrawUntilAllUpRef.current = false;
    }
  };

  const handleStagePointerDown = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (!baseImageDataUrl) return;
    if (suppressDrawUntilAllUpRef.current || activePointersRef.current.size > 1) return;
    if ((e.target as HTMLElement).closest('[data-overlay-interactive="true"]')) return;

    const pt = toNorm(e.clientX, e.clientY);

    if (showDetectedObjects && scanBrushActive) {
      tryCapturePointer(e.currentTarget, e.pointerId);
      setScanBrushDrawing(true);
      setScanBrushBbox(null);
      setScanBrushPoints([pt]);
      return;
    }

    if (activeTool === 'select') {
      onSelectAttachment(null);
      onSelectRegion(null);
      onSelectTextLayer(null);
      tapCanvasRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, pt };
      if (zoom > 1.02 || Math.abs(pan.x) > 2 || Math.abs(pan.y) > 2) {
        tryCapturePointer(e.currentTarget, e.pointerId);
        panDragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origPanX: pan.x,
          origPanY: pan.y
        };
      }
      return;
    }

    if (activeTool === 'text') {
      onSelectAttachment(null);
      onSelectRegion(null);
      onSelectTextLayer(null);
      setTextDraft({
        mode: 'add',
        x: Math.max(0.05, Math.min(0.75, pt.x)),
        y: Math.max(0.05, Math.min(0.85, pt.y)),
        value: ''
      });
      onSelectTool('select');
      return;
    }

    if (['pencil', 'circle', 'rect', 'lasso'].includes(activeTool)) {
      tryCapturePointer(e.currentTarget, e.pointerId);
      setIsDrawing(true);
      setDrawingPoints([pt]);
      onSelectAttachment(null);
      onSelectRegion(null);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (suppressDrawUntilAllUpRef.current || activePointersRef.current.size > 1) return;

    if (panDragRef.current && panDragRef.current.pointerId === e.pointerId) {
      onPanChange({
        x: Math.round(panDragRef.current.origPanX + (e.clientX - panDragRef.current.startX)),
        y: Math.round(panDragRef.current.origPanY + (e.clientY - panDragRef.current.startY))
      });
      return;
    }

    if (dragState && frameRef.current) {
      const rect = frameRef.current.getBoundingClientRect();
      const dx = (e.clientX - dragState.startX) / rect.width;
      const dy = (e.clientY - dragState.startY) / rect.height;

      if (dragState.kind === 'move-att') {
        onUpdateAttachment(dragState.id, {
          x: Math.max(-0.1, Math.min(0.95, dragState.origX + dx)),
          y: Math.max(-0.1, Math.min(0.95, dragState.origY + dy))
        });
      } else if (dragState.kind === 'resize-att') {
        onUpdateAttachment(dragState.id, {
          w: Math.max(0.08, Math.min(1, dragState.origW + dx)),
          h: Math.max(0.08, Math.min(1, dragState.origH + dy))
        });
      } else if (dragState.kind === 'move-text') {
        onUpdateTextLayer(dragState.id, {
          x: Math.max(-0.2, Math.min(0.92, dragState.origX + dx)),
          y: Math.max(-0.05, Math.min(0.94, dragState.origY + dy))
        });
      } else if (dragState.kind === 'resize-text') {
        onUpdateTextLayer(dragState.id, {
          fontSize: Math.round(Math.max(14, Math.min(180, dragState.origW + (dx + dy) * 140)))
        });
      } else if (dragState.kind === 'resize-text-bl') {
        onUpdateTextLayer(dragState.id, {
          fontSize: Math.round(Math.max(14, Math.min(180, dragState.origW + (-dx + dy) * 140)))
        });
      } else if (dragState.kind === 'curve-text') {
        const raw = Math.round(Math.max(-100, Math.min(100, dragState.origW - dy * 300)));
        onUpdateTextLayer(dragState.id, {
          curve: Math.abs(raw) <= 4 ? 0 : raw
        });
      } else if (dragState.kind === 'rotate-text') {
        const curAngle = (Math.atan2(e.clientY - dragState.origY, e.clientX - dragState.origX) * 180) / Math.PI;
        let delta = curAngle - dragState.origW;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        let next = dragState.origH + delta;
        while (next > 180) next -= 360;
        while (next < -180) next += 360;
        for (const snap of [0, 45, -45, 90, -90, 135, -135, 180, -180]) {
          if (Math.abs(next - snap) <= 3) {
            next = snap;
            break;
          }
        }
        onUpdateTextLayer(dragState.id, { rotation: Math.round(next) });
      } else if (dragState.kind === 'move-crop') {
        onChangeCropRect({
          ...cropRect,
          x: Math.max(0, Math.min(1 - cropRect.w, dragState.origX + dx)),
          y: Math.max(0, Math.min(1 - cropRect.h, dragState.origY + dy))
        });
      } else if (dragState.kind === 'resize-crop') {
        onChangeCropRect({
          ...cropRect,
          w: Math.max(0.12, Math.min(1 - cropRect.x, dragState.origW + dx)),
          h: Math.max(0.12, Math.min(1 - cropRect.y, dragState.origH + dy))
        });
      } else if (dragState.kind === 'move-obj') {
        setMovedObjPreview({
          id: dragState.id,
          bbox: {
            x: Math.max(0, Math.min(1 - dragState.origW, dragState.origX + dx)),
            y: Math.max(0, Math.min(1 - dragState.origH, dragState.origY + dy)),
            w: dragState.origW,
            h: dragState.origH
          }
        });
      } else if (dragState.kind === 'resize-obj') {
        setMovedObjPreview({
          id: dragState.id,
          bbox: {
            x: dragState.origX,
            y: dragState.origY,
            w: Math.max(0.05, Math.min(1 - dragState.origX, dragState.origW + dx)),
            h: Math.max(0.05, Math.min(1 - dragState.origY, dragState.origH + dy))
          }
        });
      }
      return;
    }

    if (scanBrushDrawing) {
      const pt = toNorm(e.clientX, e.clientY);
      setScanBrushPoints((prev) => [...prev, pt]);
      return;
    }

    if (!isDrawing) return;
    const pt = toNorm(e.clientX, e.clientY);
    if (activeTool === 'rect' || activeTool === 'circle') {
      setDrawingPoints((prev) => (prev.length ? [prev[0], pt] : [pt]));
    } else {
      setDrawingPoints((prev) => [...prev, pt]);
    }
  };

  const handleStagePointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    const tap = tapCanvasRef.current;
    tapCanvasRef.current = null;
    const wasCleanTap =
      Boolean(tap) &&
      (!e || Math.hypot(e.clientX - tap!.x, e.clientY - tap!.y) < 7);

    panDragRef.current = null;
    if (dragState) {
      setDragState(null);
      return;
    }
    if (wasCleanTap && activeTool === 'select' && tap) {
      if (showDetectedObjects) {
        onSelectObject?.(null);
        onDismissDetectedObjects?.();
      } else {
        onTapCanvasPoint?.(tap.pt);
      }
      return;
    }
    if (scanBrushDrawing) {
      setScanBrushDrawing(false);
      if (scanBrushPoints.length >= 2) {
        const bbox = computeBBox(scanBrushPoints);
        if (bbox.w > 0.02 && bbox.h > 0.02) {
          setScanBrushBbox(bbox);
        } else {
          setScanBrushPoints([]);
        }
      }
      return;
    }
    if (!isDrawing) return;
    setIsDrawing(false);

    if (drawingPoints.length >= 2) {
      const tool = activeTool as EditRegion['tool'];
      const bbox = computeBBox(drawingPoints);
      if (bbox.w > 0.018 && bbox.h > 0.018) {
        const id = `reg-${Date.now()}`;
        const label =
          tool === 'circle' || tool === 'pencil' || tool === 'lasso'
            ? `Circled #${regions.length + 1}`
            : `Area #${regions.length + 1}`;

        onAddRegion({
          id,
          tool,
          label,
          points: drawingPoints,
          bbox,
          instruction: ''
        });
        onSelectRegion(id);
        setPopoverInput('');
      }
    }
    setDrawingPoints([]);
  };

  // Determine floating popover target (either selected @imageN or selected drawn region)
  const activeTarget = selectedAttachment
    ? {
        id: selectedAttachment.id,
        kind: 'attachment' as const,
        tag: selectedAttachment.tag,
        placeholder: `Describe changes or how to place ${selectedAttachment.tag}`,
        currentText: popoverInput || selectedAttachment.instruction || '',
        anchorX: selectedAttachment.x + selectedAttachment.w / 2,
        topY: Math.max(0.02, selectedAttachment.y),
        anchorY: Math.min(0.92, selectedAttachment.y + selectedAttachment.h)
      }
    : selectedRegion
      ? {
          id: selectedRegion.id,
          kind: 'region' as const,
          tag: selectedRegion.label,
          placeholder: `Describe changes for ${selectedRegion.label}`,
          currentText: popoverInput || selectedRegion.instruction || '',
          anchorX: selectedRegion.bbox.x + selectedRegion.bbox.w / 2,
          topY: Math.max(0.02, selectedRegion.bbox.y),
          anchorY: Math.min(0.92, selectedRegion.bbox.y + selectedRegion.bbox.h)
        }
      : null;

  const popoverPlacement = activeTarget
    ? activeTarget.anchorY <= 0.74
      ? 'below'
      : 'above'
    : 'below';

  const aspectRatio = canvasWidth / Math.max(1, canvasHeight);
  const filterCss = buildCssFilterString(adjustments);

  const renderRegionShape = (pts: Point[], tool: string, key: string, selected = false) => {
    const strokeW = selected ? 2.6 : 2;
    const fill = selected ? 'rgba(123, 170, 247, 0.30)' : 'rgba(123, 170, 247, 0.18)';
    const stroke = selected ? '#8ab4f8' : 'rgba(123, 170, 247, 0.85)';

    if (tool === 'circle' && pts.length >= 2) {
      const box = computeBBox(pts);
      return (
        <ellipse
          key={key}
          cx={(box.x + box.w / 2) * 1000}
          cy={(box.y + box.h / 2) * 1000}
          rx={Math.max(4, (box.w / 2) * 1000)}
          ry={Math.max(4, (box.h / 2) * 1000)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeW * 2}
        />
      );
    }

    if (tool === 'rect' && pts.length >= 2) {
      const box = computeBBox(pts);
      return (
        <rect
          key={key}
          x={box.x * 1000}
          y={box.y * 1000}
          width={box.w * 1000}
          height={box.h * 1000}
          rx={12}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeW * 2}
        />
      );
    }

    if (pts.length >= 2) {
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x * 1000} ${p.y * 1000}`).join(' ');
      const isClosed = tool === 'lasso';
      return (
        <path
          key={key}
          d={isClosed ? `${d} Z` : d}
          fill={isClosed ? fill : 'none'}
          stroke={stroke}
          strokeWidth={tool === 'pencil' ? 9 : strokeW * 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }
    return null;
  };

  return (
    <div
      className={`relative flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden canvas-grid transition ${
        dragOver ? 'ring-2 ring-inset ring-[#7baaf7]' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const customUrl = extractImageUrlFromDrop(e.dataTransfer);
        if (customUrl && (customUrl.startsWith('http://') || customUrl.startsWith('https://') || customUrl.startsWith('data:image/'))) {
          onDropUrl?.(customUrl, !baseImageDataUrl);
          return;
        }
        if (e.dataTransfer.files?.length) {
          onDropFiles(e.dataTransfer.files, !baseImageDataUrl);
        }
      }}
    >
      {/* Desktop Floating Left Tool Rail */}
      {baseImageDataUrl && (
        <div className="hidden md:flex flex-col gap-1 p-1.5 rounded-2xl bg-[#1e1f20]/95 border border-white/10 shadow-lg absolute left-4 top-1/2 -translate-y-1/2 z-20">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-tooltip={`${t.label} (${t.shortcut})`}
                data-tooltip-pos="right"
                aria-label={`${t.label} (${t.shortcut})`}
                onClick={() => onSelectTool(t.id)}
                className={`p-2 rounded-xl transition ${
                  active
                    ? 'bg-[#7baaf7]/25 text-[#9dc0fa] border border-[#7baaf7]/40'
                    : 'text-white/70 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          {onScanObjects && (
            <>
              <div className="h-px bg-white/10 my-0.5" />
              <button
                type="button"
                disabled={isScanningObjects}
                data-tooltip={
                  isScanningObjects
                    ? 'Scanning image elements...'
                    : showDetectedObjects && detectedObjects.length > 0
                      ? 'Hide detected elements'
                      : 'Scan & select objects (AI)'
                }
                data-tooltip-pos="right"
                aria-label="Scan and select objects"
                onClick={onScanObjects}
                className={`p-2 rounded-xl transition ${
                  showDetectedObjects && detectedObjects.length > 0
                    ? 'bg-[#7baaf7]/25 text-[#9dc0fa] border border-[#7baaf7]/40 shadow-[0_0_12px_rgba(123,170,247,0.35)]'
                    : 'text-white/75 hover:bg-white/[0.08] hover:text-white disabled:opacity-60'
                }`}
              >
                {isScanningObjects ? <Loader2 className="w-4 h-4 animate-spin text-[#9dc0fa]" /> : <ScanSearch className="w-4 h-4" />}
              </button>
              {showDetectedObjects && onScanRegion && (
                <button
                  type="button"
                  disabled={isScanningObjects}
                  data-tooltip={scanBrushActive ? 'Exit highlight brush' : 'Highlight missed object to scan'}
                  data-tooltip-pos="right"
                  aria-label="Highlight missed object to scan"
                  onClick={() => {
                    setScanBrushActive((v) => !v);
                    setScanBrushPoints([]);
                    setScanBrushBbox(null);
                  }}
                  className={`relative p-2 rounded-xl transition ${
                    scanBrushActive
                      ? 'bg-amber-400/20 text-amber-300 border border-amber-400/45 shadow-[0_0_10px_rgba(251,191,36,0.25)]'
                      : 'text-white/75 hover:bg-white/[0.08] hover:text-white disabled:opacity-50'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-300" />
                </button>
              )}
            </>
          )}

          {regions.length > 0 && (
            <>
              <div className="h-px bg-white/10 my-0.5" />
              <button
                type="button"
                data-tooltip="Clear all circled / selected annotations"
                data-tooltip-pos="right"
                aria-label="Clear all circled / selected annotations"
                onClick={onClearRegions}
                className="p-2 rounded-xl text-white/65 hover:text-white hover:bg-white/[0.08]"
              >
                <Eraser className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Crop Aspect Bar */}
      {baseImageDataUrl && activeTool === 'crop' && (
        <div className="absolute top-3 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1e1f20]/95 border border-white/10 shadow-2xl max-w-[95vw] overflow-x-auto no-scrollbar">
          {CROP_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                if (!p.ratio) {
                  onChangeCropRect({ x: 0.05, y: 0.05, w: 0.9, h: 0.9, preset: p.label });
                  return;
                }
                const targetRatio = p.ratio / aspectRatio;
                let w = 0.86;
                let h = w / targetRatio;
                if (h > 0.86) {
                  h = 0.86;
                  w = h * targetRatio;
                }
                onChangeCropRect({
                  x: (1 - w) / 2,
                  y: (1 - h) / 2,
                  w,
                  h,
                  preset: p.label
                });
              }}
              className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap ${
                cropRect.preset === p.label ? 'bg-[#7baaf7] text-[#0d1117] font-semibold' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              {p.label}
            </button>
          ))}
          <div className="w-px h-4 bg-white/10 mx-1" />
          <button
            type="button"
            onClick={onApplyCrop}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400 text-black text-xs font-semibold whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" /> Apply
          </button>
          <button
            type="button"
            onClick={onCancelCrop}
            className="p-1 rounded-full text-white/70 hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* EMPTY STATE */}
      {!baseImageDataUrl ? (
        <div className="px-4 w-full max-w-md text-center">
          <div className="rounded-3xl bg-[#1e1f20]/90 border border-white/10 p-6 md:p-8 shadow-xl space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 mx-auto flex items-center justify-center">
              <ImagePlus className="w-6 h-6 text-[#9dc0fa]" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white">Create or edit any image</h1>
              <p className="text-xs text-white/60 mt-1 leading-relaxed">
                Drop PNG, JPEG, WebP, HEIC, PSD, TIFF, SVG, AVIF, GIF, or BMP — or type a prompt below to generate with your AI key.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={onUploadBase}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold transition"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Open Image</span>
              </button>
              <button
                type="button"
                onClick={onStartBlank}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-white text-xs font-medium transition"
              >
                <Layers className="w-4 h-4" />
                <span>Blank Canvas</span>
              </button>
            </div>
            <p className="text-[11px] text-white/40">Tip: Press Ctrl/Cmd+V anytime to paste an image from Pinterest or clipboard.</p>
          </div>
        </div>
      ) : (
        /* ACTIVE IMAGE STAGE */
        <div
          ref={stageRef}
          onPointerDownCapture={handleStageContainerPointerDownCapture}
          onPointerMoveCapture={handleStageContainerPointerMoveCapture}
          onPointerUpCapture={handleStageContainerPointerUpCapture}
          onPointerCancelCapture={handleStageContainerPointerUpCapture}
          onPointerDown={(e) => {
            if (activeTool === 'select' && (zoom > 1.02 || Math.abs(pan.x) > 2 || Math.abs(pan.y) > 2)) {
              handleStagePointerDown(e);
            }
          }}
          onPointerMove={(e) => {
            if (panDragRef.current) handleStagePointerMove(e);
          }}
          onPointerUp={handleStagePointerUp}
          style={{ touchAction: 'none' }}
          className="relative flex-1 w-full h-full flex items-center justify-center p-3 md:p-8 overflow-hidden"
        >
          {/* Mobile / Touch Zoom Reset Pill when zoomed or panned */}
          {(Math.abs(zoom - 1) > 0.03 || Math.abs(pan.x) > 4 || Math.abs(pan.y) > 4) && (
            <button
              type="button"
              data-overlay-interactive="true"
              onClick={onResetView}
              className="md:hidden absolute top-3 right-3 z-30 px-2.5 py-1 rounded-full bg-[#1e1f20]/90 border border-white/15 text-[11px] font-medium text-[#e3e3e3] shadow-lg backdrop-blur-md"
            >
              {Math.round(zoom * 100)}% · Reset
            </button>
          )}

          <div
            ref={frameRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            style={{
              aspectRatio: `${canvasWidth} / ${canvasHeight}`,
              width: aspectRatio >= 1 ? `min(84vw, calc(62dvh * ${aspectRatio}))` : undefined,
              height: aspectRatio < 1 ? 'min(62dvh, 80vw)' : undefined,
              maxWidth: '100%',
              maxHeight: '100%',
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              touchAction: 'none'
            }}
            className={`relative select-none shadow-[0_16px_48px_rgba(0,0,0,0.45)] rounded-sm overflow-visible ${
              isPinching ? 'transition-none' : 'transition-transform duration-100'
            } ${
              activeTool === 'select'
                ? zoom > 1.02
                  ? 'cursor-grab active:cursor-grabbing'
                  : 'cursor-default'
                : 'cursor-crosshair'
            }`}
          >
            {/* Base image (or live tool preview with checkerboard for transparent cutouts) */}
            <div
              style={
                interactiveOverlay?.checkerboard
                  ? {
                      backgroundImage:
                        'linear-gradient(45deg, #252629 25%, transparent 25%), linear-gradient(-45deg, #252629 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #252629 75%), linear-gradient(-45deg, transparent 75%, #252629 75%)',
                      backgroundSize: '18px 18px',
                      backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px'
                    }
                  : undefined
              }
              className="w-full h-full rounded-sm bg-black/20 overflow-hidden"
            >
              <img
                src={interactiveOverlay?.previewDataUrl || baseImageDataUrl}
                alt="Canvas"
                draggable={false}
                style={{ filter: filterCss }}
                className="w-full h-full object-contain pointer-events-none block"
              />
            </div>

            {/* Direct-on-Canvas Interactive Brush / Redact Overlay */}
            {interactiveOverlay && (
              <div
                data-overlay-interactive="true"
                onPointerDown={(e) => {
                  if (e.button !== 0 || activePointersRef.current.size >= 1) return;
                  e.stopPropagation();
                  const rect = frameRef.current?.getBoundingClientRect();
                  if (!rect || rect.width <= 0 || rect.height <= 0) return;
                  tryCapturePointer(e.currentTarget, e.pointerId);
                  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  setOverlayCursor({ x: nx, y: ny });

                  if (interactiveOverlay.mode === 'privacy-blur') {
                    setOverlayBoxStart({ x: nx, y: ny });
                    setOverlayBoxCurr({ x: nx, y: ny });
                  } else {
                    const brushPx = interactiveOverlay.brushSizePx || 24;
                    const sizeNormalized = brushPx / Math.max(80, Math.min(rect.width, rect.height));
                    setOverlayStroke({ points: [{ x: nx, y: ny }], sizeNormalized });
                  }
                }}
                onPointerMove={(e) => {
                  const rect = frameRef.current?.getBoundingClientRect();
                  if (!rect || rect.width <= 0 || rect.height <= 0) return;
                  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  setOverlayCursor({ x: nx, y: ny });

                  if (interactiveOverlay.mode === 'privacy-blur' && overlayBoxStart) {
                    e.stopPropagation();
                    setOverlayBoxCurr({ x: nx, y: ny });
                  } else if (overlayStroke) {
                    e.stopPropagation();
                    setOverlayStroke((prev) =>
                      prev ? { ...prev, points: [...prev.points, { x: nx, y: ny }] } : null
                    );
                  }
                }}
                onPointerUp={(e) => {
                  if (interactiveOverlay.mode === 'privacy-blur' && overlayBoxStart && overlayBoxCurr) {
                    e.stopPropagation();
                    const x = Math.min(overlayBoxStart.x, overlayBoxCurr.x);
                    const y = Math.min(overlayBoxStart.y, overlayBoxCurr.y);
                    const w = Math.abs(overlayBoxCurr.x - overlayBoxStart.x);
                    const h = Math.abs(overlayBoxCurr.y - overlayBoxStart.y);
                    if (w > 0.01 && h > 0.01) {
                      interactiveOverlay.onAddBlurBox?.({ x, y, w, h });
                    }
                    setOverlayBoxStart(null);
                    setOverlayBoxCurr(null);
                  } else if (overlayStroke) {
                    e.stopPropagation();
                    interactiveOverlay.onAddBrushStroke?.(overlayStroke);
                    setOverlayStroke(null);
                  }
                }}
                onPointerLeave={() => setOverlayCursor(null)}
                className={`absolute inset-0 z-30 touch-none ${
                  interactiveOverlay.mode === 'privacy-blur' ? 'cursor-crosshair' : 'cursor-none'
                }`}
              >
                {/* Live brush strokes (watermark-remove or active stroke) */}
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                  {[...(interactiveOverlay.strokes || []), ...(overlayStroke ? [overlayStroke] : [])].map((s, idx) => (
                    <polyline
                      key={idx}
                      fill="none"
                      stroke={
                        interactiveOverlay.mode === 'bg-refine' && interactiveOverlay.brushMode === 'erase'
                          ? 'rgba(255,255,255,0.65)'
                          : 'rgba(123,170,247,0.65)'
                      }
                      strokeWidth={Math.max(0.8, s.sizeNormalized * 100)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={s.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                    />
                  ))}
                </svg>

                {/* Live privacy blur boxes */}
                {(interactiveOverlay.blurBoxes || []).map((b, i) => (
                  <div
                    key={i}
                    style={{
                      left: `${b.x * 100}%`,
                      top: `${b.y * 100}%`,
                      width: `${b.w * 100}%`,
                      height: `${b.h * 100}%`,
                      backdropFilter: `blur(${(interactiveOverlay.blurStrength || 6) * 1.4}px)`
                    }}
                    className="absolute border border-[#7baaf7] bg-white/15 pointer-events-none"
                  />
                ))}
                {overlayBoxStart && overlayBoxCurr && (
                  <div
                    style={{
                      left: `${Math.min(overlayBoxStart.x, overlayBoxCurr.x) * 100}%`,
                      top: `${Math.min(overlayBoxStart.y, overlayBoxCurr.y) * 100}%`,
                      width: `${Math.abs(overlayBoxCurr.x - overlayBoxStart.x) * 100}%`,
                      height: `${Math.abs(overlayBoxCurr.y - overlayBoxStart.y) * 100}%`
                    }}
                    className="absolute border border-dashed border-white bg-[#7baaf7]/20 pointer-events-none"
                  />
                )}

                {/* Live circular brush cursor */}
                {overlayCursor && interactiveOverlay.mode !== 'privacy-blur' && (
                  <div
                    style={{
                      left: `${overlayCursor.x * 100}%`,
                      top: `${overlayCursor.y * 100}%`,
                      width: (interactiveOverlay.brushSizePx || 24) / Math.max(0.25, zoom),
                      height: (interactiveOverlay.brushSizePx || 24) / Math.max(0.25, zoom),
                      borderWidth: 1.5 / Math.max(0.25, zoom)
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none ${
                      interactiveOverlay.mode === 'bg-refine' && interactiveOverlay.brushMode === 'erase'
                        ? 'border-white bg-white/15'
                        : 'border-[#7baaf7] bg-[#7baaf7]/20'
                    }`}
                  />
                )}
              </div>
            )}

            {/* Before / After Compare Overlay */}
            {compareMode && previousImageDataUrl && (
              <div className="absolute inset-0 overflow-hidden pointer-events-none" style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}>
                <img src={previousImageDataUrl} alt="Before" className="w-full h-full object-contain" />
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-medium text-white">Before</div>
              </div>
            )}
            {compareMode && previousImageDataUrl && (
              <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-medium text-white pointer-events-none">
                After
              </div>
            )}
            {compareMode && previousImageDataUrl && (
              <div
                role="slider"
                aria-label="Compare split"
                aria-valuemin={4}
                aria-valuemax={96}
                aria-valuenow={Math.round(comparePos)}
                tabIndex={0}
                data-overlay-interactive="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  tryCapturePointer(e.currentTarget, e.pointerId);
                  e.currentTarget.dataset.dragging = '1';
                  const rect = frameRef.current?.getBoundingClientRect();
                  if (rect && rect.width > 0) {
                    const pct = Math.min(96, Math.max(4, ((e.clientX - rect.left) / rect.width) * 100));
                    setComparePos(pct);
                  }
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.dataset.dragging !== '1') return;
                  e.stopPropagation();
                  const rect = frameRef.current?.getBoundingClientRect();
                  if (rect && rect.width > 0) {
                    const pct = Math.min(96, Math.max(4, ((e.clientX - rect.left) / rect.width) * 100));
                    setComparePos(pct);
                  }
                }}
                onPointerUp={(e) => {
                  delete e.currentTarget.dataset.dragging;
                }}
                onPointerCancel={(e) => {
                  delete e.currentTarget.dataset.dragging;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setComparePos((v) => Math.max(4, v - 3));
                  if (e.key === 'ArrowRight') setComparePos((v) => Math.min(96, v + 3));
                }}
                style={{ left: `${comparePos}%`, touchAction: 'none' }}
                className="absolute inset-y-0 -translate-x-1/2 w-8 z-20 flex items-center justify-center cursor-ew-resize select-none"
              >
                <div className="w-0.5 h-full bg-[#7baaf7] pointer-events-none" />
                <div className="absolute w-6 h-6 rounded-full bg-[#1e1f20] border border-[#7baaf7] text-[#9dc0fa] shadow-md flex items-center justify-center text-[10px] font-bold pointer-events-none">
                  ↔
                </div>
              </div>
            )}

            {/* SVG Overlays from Agent / Stickers */}
            {svgOverlays.map((ov) => (
              <div
                key={ov.id}
                style={{
                  left: `${ov.x * 100}%`,
                  top: `${ov.y * 100}%`,
                  width: `${ov.w * 100}%`,
                  height: `${ov.h * 100}%`
                }}
                className="absolute pointer-events-none"
                dangerouslySetInnerHTML={{ __html: sanitizeSvg(ov.svg) }}
              />
            ))}

            {/* Attached @image1, @image2 Overlays on Canvas with Dim Highlight Borders */}
            {attachments
              .filter((a) => a.mode === 'overlay')
              .map((att) => {
                const isSel = selectedAttachmentId === att.id;
                return (
                  <div
                    key={att.id}
                    data-overlay-interactive="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectAttachment(att.id);
                      onSelectRegion(null);
                      onSelectTextLayer(null);
                      setPopoverInput(att.instruction || '');
                      setDragState({
                        kind: 'move-att',
                        id: att.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: att.x,
                        origY: att.y,
                        origW: att.w,
                        origH: att.h
                      });
                    }}
                    style={{
                      left: `${att.x * 100}%`,
                      top: `${att.y * 100}%`,
                      width: `${att.w * 100}%`,
                      height: `${att.h * 100}%`,
                      opacity: att.opacity
                    }}
                    className={`absolute group cursor-move rounded-md transition-shadow ${
                      isSel
                        ? 'ring-2 ring-[#7baaf7] bg-[#7baaf7]/10 shadow-[0_0_0_4px_rgba(123,170,247,0.18)]'
                        : 'ring-1 ring-dashed ring-[#7baaf7]/55 bg-[#7baaf7]/[0.05] hover:ring-[#7baaf7]/90'
                    }`}
                  >
                    <img
                      src={att.dataUrl}
                      alt={att.tag}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-contain pointer-events-none rounded-sm"
                    />
                    <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded-md bg-[#1e1f20]/95 border border-[#7baaf7]/45 text-[10px] font-semibold text-[#9dc0fa] shadow whitespace-nowrap pointer-events-none">
                      {att.tag} {isSel ? '• drag to position' : ''}
                    </span>

                    {/* Resize corner handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectAttachment(att.id);
                        setDragState({
                          kind: 'resize-att',
                          id: att.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: att.x,
                          origY: att.y,
                          origW: att.w,
                          origH: att.h
                        });
                      }}
                      data-tooltip="Drag to resize"
                      aria-label="Drag to resize"
                      className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-nwse-resize shadow"
                    />
                  </div>
                );
              })}

            {/* Text Layers */}
            {textLayers.map((t) => {
              const isSel = selectedTextId === t.id;
              const fontPx = Math.max(10, (t.fontSize / 1024) * framePxWidth);
              return (
                <div
                  key={t.id}
                  data-overlay-interactive="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectTextLayer(t.id);
                    onSelectAttachment(null);
                    onSelectRegion(null);
                    setDragState({
                      kind: 'move-text',
                      id: t.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: t.x,
                      origY: t.y,
                      origW: 0,
                      origH: 0
                    });
                  }}
                  style={{
                    left: `${t.x * 100}%`,
                    top: `${t.y * 100}%`,
                    color: t.color,
                    backgroundColor: t.bgColor || 'transparent',
                    fontSize: `${fontPx.toFixed(1)}px`,
                    lineHeight: 1.15,
                    transform: t.rotation ? `rotate(${t.rotation}deg)` : undefined,
                    transformOrigin: 'center center',
                    textShadow:
                      !t.bgColor || t.bgColor === 'transparent' ? '0 2px 10px rgba(0,0,0,0.65)' : undefined
                  }}
                  className={`group absolute px-1.5 py-0.5 rounded font-semibold cursor-move whitespace-nowrap transition-shadow ${
                    isSel
                      ? 'ring-2 ring-[#7baaf7] border border-transparent shadow-[0_0_0_4px_rgba(123,170,247,0.18)]'
                      : 'border border-dashed border-white/25 hover:border-[#7baaf7]/70'
                  }`}
                >
                  <span>
                    {Math.abs(t.curve || 0) > 2 ? (
                      (() => {
                        const curveVal = t.curve || 0;
                        const textW = measureText28Px(t.text, t.fontFamily);
                        const theta = (Math.abs(curveVal) / 100) * Math.PI * 1.1;
                        const R = Math.max(26, textW / theta);
                        const chordW = theta <= Math.PI ? 2 * R * Math.sin(theta / 2) : 2 * R;
                        const sagH = R * (1 - Math.cos(Math.min(Math.PI, theta / 2)));
                        const vw = Math.max(48, chordW + 22);
                        const vh = Math.max(38, sagH + 36);
                        const cx = vw / 2;
                        const cy = curveVal > 0 ? 18 + R : vh - 18 - R;
                        const halfT = theta / 2;
                        const sx = cx - R * Math.sin(halfT);
                        const ex = cx + R * Math.sin(halfT);
                        const sy = curveVal > 0 ? cy - R * Math.cos(halfT) : cy + R * Math.cos(halfT);
                        const ey = sy;
                        const largeArc = theta > Math.PI ? 1 : 0;
                        const sweep = curveVal > 0 ? 1 : 0;
                        const d = `M ${sx.toFixed(1)},${sy.toFixed(1)} A ${R.toFixed(1)},${R.toFixed(1)} 0 ${largeArc},${sweep} ${ex.toFixed(1)},${ey.toFixed(1)}`;
                        return (
                          <svg
                            viewBox={`0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}`}
                            className="block overflow-visible pointer-events-none"
                            style={{
                              width: `${(vw / 28).toFixed(3)}em`,
                              height: `${(vh / 28).toFixed(3)}em`
                            }}
                          >
                            <defs>
                              <path id={`text-arc-${t.id}`} d={d} fill="none" />
                            </defs>
                            <text
                              fill={t.color}
                              fontSize="28"
                              fontWeight="600"
                              fontFamily={t.fontFamily || 'inherit'}
                              textAnchor="middle"
                              dominantBaseline="middle"
                            >
                              <textPath href={`#text-arc-${t.id}`} startOffset="50%">
                                {t.text}
                              </textPath>
                            </text>
                          </svg>
                        );
                      })()
                    ) : (
                      t.text
                    )}
                  </span>
                  {isSel && (
                    <>
                      {/* Top-Right Corner: Rotate / Angle Handle (standard in image editors) */}
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const boxEl = (e.currentTarget as HTMLElement).parentElement;
                          const rect = boxEl?.getBoundingClientRect();
                          const centerX = rect ? rect.left + rect.width / 2 : e.clientX;
                          const centerY = rect ? rect.top + rect.height / 2 : e.clientY;
                          const startAngle = (Math.atan2(e.clientY - centerY, e.clientX - centerX) * 180) / Math.PI;
                          setDragState({
                            kind: 'rotate-text',
                            id: t.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: centerX,
                            origY: centerY,
                            origW: startAngle,
                            origH: t.rotation || 0
                          });
                        }}
                        data-tooltip="Drag to rotate angle"
                        aria-label="Drag to rotate text angle"
                        className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-grab active:cursor-grabbing shadow flex items-center justify-center z-20"
                      >
                        <RotateCw className="w-2.5 h-2.5 text-[#131314]" />
                      </button>

                      {/* Bottom-Left Corner: Resize Handle (accessible even when right side reaches screen edge) */}
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDragState({
                            kind: 'resize-text-bl',
                            id: t.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: t.x,
                            origY: t.y,
                            origW: t.fontSize,
                            origH: t.fontSize
                          });
                        }}
                        data-tooltip="Drag to resize text"
                        aria-label="Drag bottom-left corner to resize text"
                        className="absolute -bottom-1.5 -left-1.5 w-4 h-4 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-nesw-resize shadow z-20"
                      />

                      {/* Bottom-Center: Curve Handle */}
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDragState({
                            kind: 'curve-text',
                            id: t.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: t.x,
                            origY: t.y,
                            origW: t.curve || 0,
                            origH: t.curve || 0
                          });
                        }}
                        data-tooltip="Drag up/down to curve text"
                        aria-label="Drag up or down to curve text"
                        className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-2.5 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-ns-resize shadow flex items-center justify-center z-20"
                      >
                        <span className="w-2.5 h-0.5 rounded-full bg-[#131314]/80" />
                      </button>

                      {/* Bottom-Right Corner: Resize Handle */}
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDragState({
                            kind: 'resize-text',
                            id: t.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: t.x,
                            origY: t.y,
                            origW: t.fontSize,
                            origH: t.fontSize
                          });
                        }}
                        data-tooltip="Drag to resize text"
                        aria-label="Drag bottom-right corner to resize text"
                        className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-nwse-resize shadow z-20"
                      />
                    </>
                  )}
                  {(dragState?.kind === 'curve-text' || dragState?.kind === 'rotate-text') && dragState.id === t.id && (
                    <div className="pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#1a1b1d]/95 border border-[#7baaf7]/40 text-[10px] font-medium text-[#7baaf7] whitespace-nowrap shadow-lg">
                      {dragState.kind === 'rotate-text'
                        ? `Angle ${(t.rotation || 0) > 0 ? '+' : ''}${Math.round(t.rotation || 0)}°`
                        : Math.abs(t.curve || 0) <= 2
                          ? 'Straight · 0°'
                          : `Curve ${(t.curve || 0) > 0 ? '+' : ''}${Math.round(t.curve || 0)}°`}
                    </div>
                  )}

                  {/* Quick Edit / Delete pill on selected (or hovered) text layer — top-left so top-right Rotate handle stays clear */}
                  <div
                    className={`absolute -top-8 left-0 flex items-center gap-1 rounded-full bg-[#1e1f20]/95 border border-white/15 px-1.5 py-0.5 shadow-lg transition-opacity ${
                      isSel ? 'opacity-100' : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
                    }`}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAttachment(null);
                        onSelectRegion(null);
                        setTextDraft({ mode: 'edit', id: t.id, x: t.x, y: t.y, value: t.text, curve: t.curve });
                      }}
                      data-tooltip="Edit text"
                      aria-label={`Edit ${t.text}`}
                      className="p-1 rounded-full text-white/75 hover:bg-white/10 hover:text-white"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTextLayer(t.id);
                      }}
                      data-tooltip="Delete text"
                      aria-label={`Delete ${t.text}`}
                      className="p-1 rounded-full text-white/75 hover:bg-white/10 hover:text-white"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Pencil / Circle / Box / Lasso / Magic / Arrow Region SVG Overlay */}
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              {regions.map((r) => renderRegionShape(r.points, r.tool, r.id, r.id === selectedRegionId))}
              {isDrawing && drawingPoints.length >= 2 && renderRegionShape(drawingPoints, activeTool, 'drawing', true)}
            </svg>

            {/* Clickable hit-boxes for regions so user can tap any drawn circle/box to edit */}
            {regions.map((r) => (
              <button
                key={r.id + '-hit'}
                type="button"
                data-overlay-interactive="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRegion(r.id);
                  onSelectAttachment(null);
                  setPopoverInput(r.instruction || '');
                }}
                style={{
                  left: `${r.bbox.x * 100}%`,
                  top: `${r.bbox.y * 100}%`,
                  width: `${r.bbox.w * 100}%`,
                  height: `${r.bbox.h * 100}%`
                }}
                aria-label={r.label}
                className="absolute bg-transparent focus:outline-none"
              />
            ))}

            {/* AI Object Segmentation Overlay (hidden temporarily while drawing with Scan Brush so user can draw freely) */}
            {showDetectedObjects &&
              !scanBrushActive &&
              [...detectedObjects]
                .map((obj, idx) => ({ obj, num: idx + 1, area: obj.bbox.w * obj.bbox.h }))
                .filter(({ obj }) => scanAllObjects || obj.id === selectedObjectId)
                .sort((a, b) => b.area - a.area)
                .map(({ obj, num }, renderIdx) => {
                const isSelected = obj.id === selectedObjectId;
                const isHovered = obj.id === hoveredObjectId;
                const preview = movedObjPreview?.id === obj.id ? movedObjPreview.bbox : null;
                const box = preview || obj.bbox;
                const hasMoved =
                  preview !== null &&
                  (Math.abs(preview.x - obj.bbox.x) > 0.015 ||
                    Math.abs(preview.y - obj.bbox.y) > 0.015 ||
                    Math.abs(preview.w - obj.bbox.w) > 0.015 ||
                    Math.abs(preview.h - obj.bbox.h) > 0.015);

                return (
                  <div
                    key={obj.id}
                    data-overlay-interactive="true"
                    onMouseEnter={() => setHoveredObjectId(obj.id)}
                    onMouseLeave={() => setHoveredObjectId((curr) => (curr === obj.id ? null : curr))}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectObject?.(obj.id);
                      onSelectRegion(null);
                      onSelectAttachment(null);
                      extractObjectCrop(obj);
                      setDragState({
                        kind: 'move-obj',
                        id: obj.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: box.x,
                        origY: box.y,
                        origW: box.w,
                        origH: box.h
                      });
                    }}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.w * 100}%`,
                      height: `${box.h * 100}%`,
                      zIndex: isSelected ? 40 : isHovered ? 30 : renderIdx + 1,
                      willChange: 'transform, left, top'
                    }}
                    className="absolute cursor-grab active:cursor-grabbing select-none"
                  >
                    {/* Live cutout preview of the dragged object following your cursor in real time */}
                    {hasMoved && draggedObjCrop?.id === obj.id && (
                      <div
                        className="absolute inset-0 rounded-2xl overflow-hidden shadow-2xl pointer-events-none"
                        style={{
                          WebkitMaskImage: 'radial-gradient(ellipse at center, black 62%, transparent 100%)',
                          maskImage: 'radial-gradient(ellipse at center, black 62%, transparent 100%)'
                        }}
                      >
                        <img
                          src={draggedObjCrop.url}
                          alt={obj.label}
                          draggable={false}
                          className="w-full h-full object-fill"
                        />
                      </div>
                    )}
                    {/* Flowing medium-width glowing contour outline hugging the element */}
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="w-full h-full overflow-visible pointer-events-none"
                      style={{
                        filter: isSelected
                          ? 'drop-shadow(0 0 8px rgba(123, 170, 247, 0.9))'
                          : isHovered
                            ? 'drop-shadow(0 0 6px rgba(167, 139, 250, 0.75))'
                            : 'drop-shadow(0 0 3px rgba(56, 189, 248, 0.45))'
                      }}
                    >
                      <defs>
                        <linearGradient id={`oie-flow-grad-${obj.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#7baaf7">
                            <animate attributeName="stop-color" values="#7baaf7;#a78bfa;#38bdf8;#7baaf7" dur="3.2s" repeatCount="indefinite" />
                          </stop>
                          <stop offset="50%" stopColor="#a78bfa">
                            <animate attributeName="stop-color" values="#a78bfa;#38bdf8;#7baaf7;#a78bfa" dur="3.2s" repeatCount="indefinite" />
                          </stop>
                          <stop offset="100%" stopColor="#38bdf8">
                            <animate attributeName="stop-color" values="#38bdf8;#7baaf7;#a78bfa;#38bdf8" dur="3.2s" repeatCount="indefinite" />
                          </stop>
                        </linearGradient>
                      </defs>
                      <rect
                        x="1.5"
                        y="1.5"
                        width="97"
                        height="97"
                        rx="14"
                        ry="14"
                        fill={isSelected ? 'rgba(123, 170, 247, 0.08)' : isHovered ? 'rgba(167, 139, 250, 0.05)' : 'none'}
                        stroke={`url(#oie-flow-grad-${obj.id})`}
                        strokeOpacity={isSelected ? 0.45 : isHovered ? 0.35 : 0.25}
                        strokeWidth={isSelected ? 2.6 : isHovered ? 2.2 : 1.7}
                        vectorEffect="non-scaling-stroke"
                      />
                      <rect
                        x="1.5"
                        y="1.5"
                        width="97"
                        height="97"
                        rx="14"
                        ry="14"
                        fill="none"
                        stroke={`url(#oie-flow-grad-${obj.id})`}
                        strokeWidth={isSelected ? 2.6 : isHovered ? 2.2 : 1.7}
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        className="oie-scan-flow"
                      />
                    </svg>
                    {(isHovered || isSelected) ? (
                      <div className="absolute -top-6 left-0 flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1a1b1d]/95 border border-[#7baaf7]/40 shadow-md text-[11px] font-medium text-[#e3e3e3] whitespace-nowrap pointer-events-none">
                        <span className="font-mono text-[#9dc0fa] font-semibold">{num}.</span>
                        <span>{obj.label}</span>
                      </div>
                    ) : (
                      <div className="absolute top-1 left-1 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#1a1b1d]/80 border border-white/15 text-[10px] font-mono font-semibold text-white/85 whitespace-nowrap pointer-events-none">
                        <span>{num}</span>
                      </div>
                    )}

                    {isSelected && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          extractObjectCrop(obj);
                          setDragState({
                            kind: 'resize-obj',
                            id: obj.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: box.x,
                            origY: box.y,
                            origW: box.w,
                            origH: box.h
                          });
                        }}
                        data-tooltip="Drag to resize object"
                        aria-label="Drag to resize object"
                        className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-nwse-resize shadow z-30"
                      />
                    )}

                    {isSelected && (
                      <div
                        data-overlay-interactive="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className={`absolute left-1/2 -translate-x-1/2 z-30 ${
                          box.y + box.h > 0.72
                            ? hasMoved
                              ? '-top-24'
                              : '-top-12'
                            : hasMoved
                              ? '-bottom-24'
                              : '-bottom-11'
                        }`}
                      >
                        {hasMoved ? (
                          <div className="w-[260px] rounded-2xl bg-[#1a1b1d]/95 backdrop-blur-xl border border-white/15 p-2 shadow-2xl space-y-1.5">
                            <input
                              type="text"
                              value={moveAdvice}
                              onChange={(e) => setMoveAdvice(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && preview) {
                                  e.preventDefault();
                                  onMoveDetectedObject?.(obj, preview, moveAdvice);
                                  setMovedObjPreview(null);
                                  setMoveAdvice('');
                                }
                              }}
                              placeholder="Advice (optional): e.g. blend behind snow..."
                              className="w-full bg-black/35 border border-white/10 rounded-xl px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/40 outline-none focus:border-[#7baaf7]"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMovedObjPreview(null);
                                  setMoveAdvice('');
                                }}
                                className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11px] text-white/80"
                              >
                                Reset
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (preview) onMoveDetectedObject?.(obj, preview, moveAdvice);
                                  setMovedObjPreview(null);
                                  setMoveAdvice('');
                                }}
                                className="flex items-center gap-1 px-3 py-1 rounded-full bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-[11px] font-semibold"
                              >
                                <Move className="w-3 h-3" />
                                <span>Blend Here</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 p-1 rounded-full bg-[#1a1b1d]/95 border border-white/15 shadow-xl whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditDetectedObject?.(obj);
                              }}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#7baaf7]/20 hover:bg-[#7baaf7]/30 text-[#9dc0fa] text-[11px] font-medium"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveDetectedObject?.(obj);
                              }}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[11px] font-medium"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Temporary Scan Brush stroke + "Scan this" button (zero cost until clicked) */}
            {showDetectedObjects && scanBrushPoints.length >= 2 && (
              <>
                <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none z-40">
                  <polyline
                    points={scanBrushPoints.map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`).join(' ')}
                    fill="rgba(251, 191, 36, 0.14)"
                    stroke="#fbbf24"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {scanBrushBbox && (
                  <div
                    data-overlay-interactive="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                      left: `${Math.min(82, Math.max(18, (scanBrushBbox.x + scanBrushBbox.w / 2) * 100))}%`,
                      top:
                        scanBrushBbox.y + scanBrushBbox.h > 0.78
                          ? `${Math.max(4, scanBrushBbox.y * 100 - 8)}%`
                          : `${Math.min(92, (scanBrushBbox.y + scanBrushBbox.h) * 100 + 2)}%`
                    }}
                    className="absolute -translate-x-1/2 z-50 flex items-center gap-1 p-1 rounded-full bg-[#1a1b1d]/95 border border-amber-400/45 shadow-xl whitespace-nowrap"
                  >
                    <button
                      type="button"
                      disabled={isScanningObjects}
                      onClick={async () => {
                        const b = scanBrushBbox;
                        setScanBrushPoints([]);
                        setScanBrushBbox(null);
                        setScanBrushActive(false);
                        await onScanRegion?.(b);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 hover:bg-amber-300 text-[#0d1117] text-[11px] font-semibold"
                    >
                      <ScanSearch className="w-3 h-3" />
                      <span>Scan this</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScanBrushPoints([]);
                        setScanBrushBbox(null);
                        setScanBrushActive(false);
                      }}
                      aria-label="Cancel highlight"
                      className="p-1 rounded-full hover:bg-white/10 text-white/70 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Crop Overlay */}
            {activeTool === 'crop' && (
              <div className="absolute inset-0 bg-black/55 pointer-events-none">
                <div
                  data-overlay-interactive="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragState({
                      kind: 'move-crop',
                      id: 'crop',
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: cropRect.x,
                      origY: cropRect.y,
                      origW: cropRect.w,
                      origH: cropRect.h
                    });
                  }}
                  style={{
                    left: `${cropRect.x * 100}%`,
                    top: `${cropRect.y * 100}%`,
                    width: `${cropRect.w * 100}%`,
                    height: `${cropRect.h * 100}%`
                  }}
                  className="absolute border-2 border-[#7baaf7] bg-white/[0.04] pointer-events-auto cursor-move"
                >
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragState({
                        kind: 'resize-crop',
                        id: 'crop',
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: cropRect.x,
                        origY: cropRect.y,
                        origW: cropRect.w,
                        origH: cropRect.h
                      });
                    }}
                    className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-[#7baaf7] border-2 border-[#131314] cursor-nwse-resize"
                  />
                </div>
              </div>
            )}

            {/* DESKTOP TEXT LAYER FLOATING POPOVER (Matches Pencil / Circle popover) */}
            {textDraft && (
              <div
                data-overlay-interactive="true"
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setFontDropOver(true);
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  setFontDropOver(false);
                }}
                onDrop={handleFontPopoverDrop}
                style={{
                  left: `${Math.min(78, Math.max(22, textDraft.x * 100))}%`,
                  top: `${Math.min(92, textDraft.y * 100 + 4)}%`,
                  transform: `translateX(-50%) scale(${1 / Math.max(0.25, zoom)})`,
                  transformOrigin: 'top center'
                }}
                className="hidden md:block absolute z-30 w-[370px] max-w-[92vw]"
              >
                <div className="w-3 h-3 bg-[#242527] border-l border-t border-white/15 rotate-45 mx-auto -mb-1.5" />
                <div
                  className={`rounded-2xl bg-[#242527]/95 backdrop-blur-xl border shadow-xl p-2.5 space-y-2 transition ${
                    fontDropOver ? 'border-[#7baaf7] ring-2 ring-[#7baaf7]/30' : 'border-white/15'
                  }`}
                >
                  <input
                    ref={fontFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readFontFileAsDataUrl(f);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-semibold text-[#9dc0fa]">
                      {textDraft.mode === 'add' ? 'Add text' : 'Edit text'}
                    </span>
                    <div className="flex items-center gap-1">
                      {textDraft.mode === 'edit' && (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTextLayer(textDraft.id);
                            setTextDraft(null);
                            setFontStyleRef(null);
                          }}
                          data-tooltip="Delete text"
                          aria-label="Delete text"
                          className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTextDraft(null);
                          setFontStyleRef(null);
                        }}
                        aria-label="Cancel text"
                        className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {fontStyleRef && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-[#7baaf7]/35 px-2 py-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={fontStyleRef.dataUrl}
                          alt="Font style reference"
                          className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[#9dc0fa] truncate">Font style matched</div>
                          <div className="text-[10px] text-white/50 truncate">{fontStyleRef.name}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFontStyleRef(null)}
                        aria-label="Remove style reference"
                        className="p-1 rounded-lg hover:bg-white/10 text-white/50 hover:text-white shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      value={textDraft.value}
                      onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                      onPaste={(e) => {
                        const items = Array.from(e.clipboardData?.items || []);
                        const imgItem = items.find((it) => it.type.startsWith('image/'));
                        const file = imgItem?.getAsFile();
                        if (file) {
                          e.preventDefault();
                          readFontFileAsDataUrl(file);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitTextDraft();
                        } else if (e.key === 'Escape') {
                          setTextDraft(null);
                          setFontStyleRef(null);
                        }
                      }}
                      placeholder={fontStyleRef ? 'Type your words in this font style...' : 'Type text to place on image...'}
                      className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-white/40 outline-none px-1.5"
                    />
                    <button
                      type="button"
                      disabled={!textDraft.value.trim()}
                      onClick={commitTextDraft}
                      className="px-3 py-1.5 rounded-full bg-[#7baaf7] hover:bg-[#93baf9] disabled:opacity-35 text-xs font-semibold text-[#0d1117] shrink-0 transition"
                    >
                      {fontStyleRef ? 'Render Style' : textDraft.mode === 'add' ? 'Add' : 'Save'}
                    </button>
                  </div>

                  <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenFontSearch?.('pinterest', (dataUrl, name) => setFontStyleRef({ dataUrl, name }))
                            }
                            data-tooltip="Find font style on Pinterest"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-white/85 transition"
                          >
                            <PinterestLogo className="w-3.5 h-3.5" />
                            <span>Pinterest</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenFontSearch?.('google', (dataUrl, name) => setFontStyleRef({ dataUrl, name }))
                            }
                            data-tooltip="Find font style on Google Images"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-white/85 transition"
                          >
                            <GoogleLogo className="w-3.5 h-3.5" />
                            <span>Google</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenFontSearch?.('pexels', (dataUrl, name) => setFontStyleRef({ dataUrl, name }))
                            }
                            data-tooltip="Find font style on Pexels"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-white/85 transition"
                          >
                            <PexelsLogo className="w-3.5 h-3.5" />
                            <span>Pexels</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => fontFileInputRef.current?.click()}
                          data-tooltip="Attach font screenshot"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-white/80 transition"
                        >
                          <ImagePlus className="w-3 h-3" />
                          <span>Attach</span>
                        </button>
                      </div>
                      <p className="text-[10.5px] leading-snug text-white/50 px-0.5">
                        Tip: Saw a font or text style on Pinterest, Google Images, or Pexels? Search above or drag/attach its image here — we&apos;ll write your words in that exact style right here.
                      </p>
                    </div>
                </div>
              </div>
            )}

            {/* DESKTOP GOOGLE-PICS FLOATING POPOVER ("Describe changes for ... | Add") */}
            {activeTarget && (
              <div
                data-overlay-interactive="true"
                style={{
                  left: `${Math.min(78, Math.max(22, activeTarget.anchorX * 100))}%`,
                  ...(popoverPlacement === 'above'
                    ? {
                        bottom: `${Math.min(92, (1 - activeTarget.topY) * 100 + 2)}%`,
                        transform: `translateX(-50%) scale(${1 / Math.max(0.25, zoom)})`,
                        transformOrigin: 'bottom center'
                      }
                    : {
                        top: `${Math.min(94, activeTarget.anchorY * 100 + 2)}%`,
                        transform: `translateX(-50%) scale(${1 / Math.max(0.25, zoom)})`,
                        transformOrigin: 'top center'
                      })
                }}
                className="hidden md:block absolute z-30 w-[390px] max-w-[92vw]"
              >
                {/* Upward triangle pointer when placed below */}
                {popoverPlacement === 'below' && (
                  <div className="w-3 h-3 bg-[#242527] border-l border-t border-white/15 rotate-45 mx-auto -mb-1.5" />
                )}
                <div className="rounded-2xl bg-[#242527]/95 backdrop-blur-xl border border-white/15 shadow-2xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[11px] font-semibold text-[#9dc0fa]">{activeTarget.tag}</span>
                    <div className="flex items-center gap-1">
                      {activeTarget.kind === 'attachment' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onFlattenAttachment(activeTarget.id)}
                            data-tooltip="Composite directly onto image offline"
                            className="px-2 py-0.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10px] text-white/90"
                          >
                            Flatten
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAttachment(activeTarget.id, {
                                mode: selectedAttachment?.mode === 'overlay' ? 'reference' : 'overlay'
                              })
                            }
                            className="px-2 py-0.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10px] text-white/80"
                          >
                            Ref Only
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          activeTarget.kind === 'attachment'
                            ? onDeleteAttachment(activeTarget.id)
                            : onDeleteRegion(activeTarget.id)
                        }
                        data-tooltip="Remove"
                        aria-label="Remove"
                        className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={popoverInput}
                      onChange={(e) => {
                        setPopoverInput(e.target.value);
                        if (activeTarget.kind === 'attachment') {
                          onUpdateAttachment(activeTarget.id, { instruction: e.target.value });
                        } else {
                          onUpdateRegion(activeTarget.id, { instruction: e.target.value });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && popoverInput.trim()) {
                          onQueueItem(activeTarget.id, activeTarget.tag, activeTarget.kind, popoverInput.trim());
                          setPopoverInput('');
                          onSelectAttachment(null);
                          onSelectRegion(null);
                        }
                      }}
                      placeholder={activeTarget.placeholder}
                      className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-white/40 outline-none px-1.5"
                    />
                    <button
                      type="button"
                      disabled={!popoverInput.trim()}
                      onClick={() => {
                        onQueueItem(activeTarget.id, activeTarget.tag, activeTarget.kind, popoverInput.trim());
                        setPopoverInput('');
                        onSelectAttachment(null);
                        onSelectRegion(null);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[#7baaf7] hover:bg-[#93baf9] disabled:opacity-35 text-xs font-semibold text-[#0d1117] shrink-0 transition"
                    >
                      Add
                    </button>
                  </div>
                </div>
                {/* Downward triangle pointer when placed above */}
                {popoverPlacement === 'above' && (
                  <div className="w-3 h-3 bg-[#242527] border-r border-b border-white/15 rotate-45 mx-auto -mt-1.5" />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MOBILE TEXT LAYER INLINE BAR */}
      {baseImageDataUrl && textDraft && (
        <div
          data-overlay-interactive="true"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setFontDropOver(true);
          }}
          onDragLeave={(e) => {
            e.stopPropagation();
            setFontDropOver(false);
          }}
          onDrop={handleFontPopoverDrop}
          className="md:hidden w-full px-3 pb-2 z-30"
        >
          <div className="rounded-2xl bg-[#242527] border border-[#7baaf7]/40 p-2.5 shadow-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#9dc0fa]">
                {textDraft.mode === 'add' ? 'Add text' : 'Edit text'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setTextDraft(null);
                  setFontStyleRef(null);
                }}
                aria-label="Cancel text"
                className="p-1 rounded-lg text-white/65 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {fontStyleRef && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-[#7baaf7]/35 px-2 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <img src={fontStyleRef.dataUrl} alt="Font style" className="w-7 h-7 rounded object-cover shrink-0" />
                  <span className="text-[11px] text-[#9dc0fa] truncate">Font style: {fontStyleRef.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFontStyleRef(null)}
                  className="p-1 text-white/50 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={textDraft.value}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitTextDraft();
                  }
                }}
                placeholder={fontStyleRef ? 'Type your words in this font style...' : 'Type text to place on image...'}
                className="flex-1 min-w-0 bg-black/30 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                disabled={!textDraft.value.trim()}
                onClick={commitTextDraft}
                className="px-3 py-2 rounded-xl bg-[#7baaf7] disabled:opacity-40 text-xs font-semibold text-[#0d1117] shrink-0"
              >
                {fontStyleRef ? 'Render' : textDraft.mode === 'add' ? 'Add' : 'Save'}
              </button>
            </div>
            <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onOpenFontSearch?.('pinterest', (dataUrl, name) => setFontStyleRef({ dataUrl, name }))}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-white/85"
                  >
                    <PinterestLogo className="w-3.5 h-3.5" />
                    <span>Pinterest</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFontSearch?.('google', (dataUrl, name) => setFontStyleRef({ dataUrl, name }))}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-white/85"
                  >
                    <GoogleLogo className="w-3.5 h-3.5" />
                    <span>Google</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFontSearch?.('pexels', (dataUrl, name) => setFontStyleRef({ dataUrl, name }))}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-white/85"
                  >
                    <PexelsLogo className="w-3.5 h-3.5" />
                    <span>Pexels</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fontFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-white/80"
                  >
                    <ImagePlus className="w-3 h-3" />
                    <span>Attach</span>
                  </button>
                </div>
                <p className="text-[10px] leading-snug text-white/50">
                  Tip: Saw a font style on Pinterest, Google Images, or Pexels? Search above or attach its image here — we&apos;ll write your words in that exact style.
                </p>
              </div>
          </div>
        </div>
      )}

      {/* MOBILE INLINE POPOVER BAR (Prevents off-screen distortion on Android / iOS) */}
      {baseImageDataUrl && activeTarget && (
        <div
          data-overlay-interactive="true"
          className="md:hidden w-full px-3 pb-2 z-30"
        >
          <div className="rounded-2xl bg-[#242527] border border-[#7baaf7]/40 p-2.5 shadow-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#9dc0fa] truncate">{activeTarget.tag}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeTarget.kind === 'attachment' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onFlattenAttachment(activeTarget.id)}
                      className="px-2 py-1 rounded-full bg-white/10 text-[11px] text-white"
                    >
                      Flatten
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAttachment(activeTarget.id, {
                          mode: selectedAttachment?.mode === 'overlay' ? 'reference' : 'overlay'
                        })
                      }
                      className="px-2 py-1 rounded-full bg-white/10 text-[11px] text-white"
                    >
                      Ref Only
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    activeTarget.kind === 'attachment'
                      ? onDeleteAttachment(activeTarget.id)
                      : onDeleteRegion(activeTarget.id)
                  }
                  className="p-1 rounded-lg text-white/65 hover:text-white hover:bg-white/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={popoverInput}
                onChange={(e) => {
                  setPopoverInput(e.target.value);
                  if (activeTarget.kind === 'attachment') {
                    onUpdateAttachment(activeTarget.id, { instruction: e.target.value });
                  } else {
                    onUpdateRegion(activeTarget.id, { instruction: e.target.value });
                  }
                }}
                placeholder={activeTarget.placeholder}
                className="flex-1 min-w-0 bg-black/30 rounded-xl px-2.5 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                disabled={!popoverInput.trim()}
                onClick={() => {
                  onQueueItem(activeTarget.id, activeTarget.tag, activeTarget.kind, popoverInput.trim());
                  setPopoverInput('');
                  onSelectAttachment(null);
                  onSelectRegion(null);
                }}
                className="px-3 py-2 rounded-xl bg-white/15 disabled:opacity-40 text-xs font-medium text-white shrink-0"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Horizontal Tool Rail (cleanly above PromptBar, zero text wrapping) */}
      {baseImageDataUrl && (
        <div className="flex md:hidden items-center gap-1.5 w-full px-3 pb-1.5 overflow-x-auto no-scrollbar shrink-0">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTool(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 border transition ${
                  active
                    ? 'bg-[#7baaf7]/20 border-[#7baaf7]/50 text-[#9dc0fa]'
                    : 'bg-[#1e1f20] border-white/[0.08] text-white/75'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label.split(' ')[0]}</span>
              </button>
            );
          })}
          {onScanObjects && (
            <button
              type="button"
              disabled={isScanningObjects}
              onClick={onScanObjects}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 border transition ${
                showDetectedObjects && detectedObjects.length > 0
                  ? 'bg-[#7baaf7]/20 border-[#7baaf7]/50 text-[#9dc0fa]'
                  : 'bg-[#1e1f20] border-white/[0.08] text-white/80'
              }`}
            >
              {isScanningObjects ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
              <span>{isScanningObjects ? 'Scanning...' : 'Scan'}</span>
            </button>
          )}
          {regions.length > 0 && (
            <button
              type="button"
              onClick={onClearRegions}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 bg-white/[0.06] border border-white/15 text-white/85"
            >
              <Eraser className="w-3.5 h-3.5" /> Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
};
