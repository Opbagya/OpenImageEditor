import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eraser,
  EyeOff,
  FileType,
  Maximize2,
  Paintbrush,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X
} from 'lucide-react';
import type { EditRegion, ExportFormat } from '../types';
import type { CanvasInteractiveOverlay } from './CanvasStage';
import {
  applyCutoutTouchupStrokes,
  applyPrivacyRedaction,
  compositeCutoutWithBg,
  convertToFormat,
  inspectExifBytes,
  removeBackgroundOffline,
  removeWatermarkOffline,
  resizeAndCompressImage,
  stripAllMetadata,
  triggerBlobDownload,
  type BoxRect,
  type BrushStroke,
  type ExifReport
} from '../utils/offlineTools';

export type OfflineToolTab = 'bg' | 'blur' | 'resize' | 'convert' | 'exif' | 'watermark-remove';

interface OfflineToolsModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  baseWidth: number;
  baseHeight: number;
  regions: EditRegion[];
  renderFlattened: () => Promise<{ dataUrl: string; width: number; height: number }>;
  onOverlayChange: (overlay: CanvasInteractiveOverlay | null) => void;
  onApplyToCanvas: (next: { dataUrl: string; width: number; height: number; label: string }) => void;
}

const TOOL_TABS: { id: OfflineToolTab; label: string; icon: React.ReactNode }[] = [
  { id: 'bg', label: 'Remove BG', icon: <Eraser className="w-3.5 h-3.5" /> },
  { id: 'blur', label: 'Privacy Blur', icon: <EyeOff className="w-3.5 h-3.5" /> },
  { id: 'resize', label: 'Resize & Shrink', icon: <Maximize2 className="w-3.5 h-3.5" /> },
  { id: 'convert', label: 'Convert', icon: <FileType className="w-3.5 h-3.5" /> },
  { id: 'exif', label: 'Strip GPS/EXIF', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'watermark-remove', label: 'Remove Watermark', icon: <Sparkles className="w-3.5 h-3.5" /> }
];

const RESIZE_PRESETS = [
  { label: 'IG Square', w: 1080, h: 1080 },
  { label: 'YT Thumb', w: 1280, h: 720 },
  { label: 'LinkedIn', w: 1584, h: 396 },
  { label: 'Passport', w: 600, h: 600 }
];

const CONVERT_FORMATS: { id: ExportFormat | 'pdf'; label: string }[] = [
  { id: 'png', label: 'PNG' },
  { id: 'jpeg', label: 'JPEG' },
  { id: 'webp', label: 'WebP' },
  { id: 'pdf', label: 'PDF' },
  { id: 'ico', label: 'ICO' },
  { id: 'avif', label: 'AVIF' },
  { id: 'tiff', label: 'TIFF' },
  { id: 'bmp', label: 'BMP' },
  { id: 'svg', label: 'SVG' }
];

export const OfflineToolsModal: React.FC<OfflineToolsModalProps> = ({
  open,
  onClose,
  projectName,
  baseWidth,
  baseHeight,
  regions,
  renderFlattened,
  onOverlayChange,
  onApplyToCanvas
}) => {
  const [tab, setTab] = useState<OfflineToolTab>('bg');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewW, setPreviewW] = useState(baseWidth);
  const [previewH, setPreviewH] = useState(baseHeight);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  // 1. Remove BG + Direct-on-Canvas Touch-up Brush
  const [bgFill, setBgFill] = useState<'transparent' | '#ffffff' | '#131314' | '#7baaf7'>('transparent');
  const [rawCutoutUrl, setRawCutoutUrl] = useState<string | null>(null);
  const [editedCutoutUrl, setEditedCutoutUrl] = useState<string | null>(null);
  const [compositedBgPreview, setCompositedBgPreview] = useState<string | null>(null);
  const [bgBrushMode, setBgBrushMode] = useState<'erase' | 'restore'>('erase');
  const [bgBrushSize, setBgBrushSize] = useState(28);
  const [bgStrokes, setBgStrokes] = useState<BrushStroke[]>([]);

  // 2. Privacy Blur (Direct-on-Canvas Boxes)
  const [blurMode, setBlurMode] = useState<'pixelate' | 'blur'>('pixelate');
  const [blurStrength, setBlurStrength] = useState(6);
  const [boxes, setBoxes] = useState<BoxRect[]>([]);

  // 3. Resize & Shrink
  const [targetW, setTargetW] = useState(baseWidth);
  const [targetH, setTargetH] = useState(baseHeight);
  const [lockAspect, setLockAspect] = useState(true);
  const [maxKb, setMaxKb] = useState<number | null>(null);
  const [resizeFormat, setResizeFormat] = useState<'image/jpeg' | 'image/webp' | 'image/png'>('image/jpeg');

  // 4. Convert
  const [convFormat, setConvFormat] = useState<ExportFormat | 'pdf'>('png');

  // 5. Strip GPS/EXIF
  const [exifReport, setExifReport] = useState<ExifReport | null>(null);
  const [exifFileUrl, setExifFileUrl] = useState<string | null>(null);
  const [exifFileName, setExifFileName] = useState<string | null>(null);
  const exifInputRef = useRef<HTMLInputElement>(null);

  // 6. Remove Watermark (Direct-on-Canvas Inpaint Brush)
  const [wmBrushSize, setWmBrushSize] = useState(24);
  const [wmStrokes, setWmStrokes] = useState<{ points: { x: number; y: number }[]; sizeNormalized: number }[]>([]);

  useEffect(() => {
    if (!open) {
      onOverlayChange(null);
      return;
    }
    setErrorMsg(null);
    setDoneMsg(null);
    renderFlattened()
      .then((res) => {
        setPreviewUrl(res.dataUrl);
        setPreviewW(res.width);
        setPreviewH(res.height);
        setTargetW(res.width);
        setTargetH(res.height);
        setRawCutoutUrl(null);
        setEditedCutoutUrl(null);
        setCompositedBgPreview(null);
        setBgStrokes([]);
        setBoxes([]);
        setWmStrokes([]);
      })
      .catch(() => {});
  }, [open, baseWidth, baseHeight, renderFlattened, onOverlayChange]);

  // Keep composited preview in sync when bgFill or editedCutoutUrl changes
  useEffect(() => {
    if (!editedCutoutUrl) {
      setCompositedBgPreview(null);
      return;
    }
    let cancelled = false;
    compositeCutoutWithBg(editedCutoutUrl, bgFill)
      .then((res) => {
        if (!cancelled) setCompositedBgPreview(res.dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [editedCutoutUrl, bgFill]);

  // Sync active canvas overlay so painting/boxing happens directly on the zoomed main canvas
  useEffect(() => {
    if (!open || !previewUrl) {
      onOverlayChange(null);
      return;
    }

    if (tab === 'bg' && editedCutoutUrl) {
      onOverlayChange({
        mode: 'bg-refine',
        previewDataUrl: compositedBgPreview || editedCutoutUrl,
        checkerboard: bgFill === 'transparent',
        brushMode: bgBrushMode,
        brushSizePx: bgBrushSize,
        onAddBrushStroke: async (stroke) => {
          if (!previewUrl || !rawCutoutUrl) return;
          const next = [...bgStrokes, { ...stroke, mode: bgBrushMode }];
          setBgStrokes(next);
          const updated = await applyCutoutTouchupStrokes(previewUrl, rawCutoutUrl, next);
          setEditedCutoutUrl(updated);
        }
      });
      return;
    }

    if (tab === 'blur') {
      onOverlayChange({
        mode: 'privacy-blur',
        blurBoxes: boxes,
        blurStrength,
        onAddBlurBox: (box) => setBoxes((prev) => [...prev, box])
      });
      return;
    }

    if (tab === 'watermark-remove') {
      onOverlayChange({
        mode: 'watermark-remove',
        brushSizePx: wmBrushSize,
        strokes: wmStrokes,
        onAddBrushStroke: (stroke) => setWmStrokes((prev) => [...prev, stroke])
      });
      return;
    }

    onOverlayChange(null);
  }, [
    open,
    tab,
    previewUrl,
    editedCutoutUrl,
    compositedBgPreview,
    bgFill,
    bgBrushMode,
    bgBrushSize,
    bgStrokes,
    rawCutoutUrl,
    boxes,
    blurStrength,
    wmBrushSize,
    wmStrokes,
    onOverlayChange
  ]);

  if (!open) return null;

  const safeSlug = (projectName || 'image').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();

  // --- 1. Background Removal ---
  const handleRunBg = async () => {
    if (!previewUrl) return;
    setErrorMsg(null);
    setDoneMsg(null);
    setBusyMsg('Loading offline cutout model...');
    try {
      const res = await removeBackgroundOffline(previewUrl, bgFill, (m) => setBusyMsg(m));
      setRawCutoutUrl(res.cutoutUrl);
      setEditedCutoutUrl(res.cutoutUrl);
      setBgStrokes([]);
      setDoneMsg('Previewing on canvas — zoom & brush directly on the photo, then click Apply.');
    } catch (e) {
      setErrorMsg((e as Error).message || 'Background removal failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleApplyCutout = async () => {
    if (!editedCutoutUrl) return;
    setBusyMsg('Applying cutout...');
    try {
      const finalImg = await compositeCutoutWithBg(editedCutoutUrl, bgFill);
      setRawCutoutUrl(null);
      setEditedCutoutUrl(null);
      setBgStrokes([]);
      onOverlayChange(null);
      onApplyToCanvas({ ...finalImg, label: 'Removed Background' });
      setDoneMsg('Saved to canvas.');
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  // --- 2. Privacy Blur ---
  const handleImportCanvasRegions = () => {
    const imported: BoxRect[] = regions.map((r) => ({
      x: r.bbox.x / Math.max(1, previewW),
      y: r.bbox.y / Math.max(1, previewH),
      w: r.bbox.w / Math.max(1, previewW),
      h: r.bbox.h / Math.max(1, previewH)
    }));
    if (imported.length > 0) setBoxes((prev) => [...prev, ...imported]);
  };

  const handleApplyBlur = async () => {
    if (!previewUrl || boxes.length === 0) return;
    setErrorMsg(null);
    setBusyMsg('Applying privacy redaction...');
    try {
      const res = await applyPrivacyRedaction(previewUrl, boxes, blurMode, blurStrength);
      setPreviewUrl(res.dataUrl);
      setBoxes([]);
      onApplyToCanvas({ ...res, label: blurMode === 'pixelate' ? 'Privacy Pixelate' : 'Privacy Blur' });
      setDoneMsg('Applied to canvas.');
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  // --- 3. Resize ---
  const handleResize = async (downloadOnly: boolean) => {
    if (!previewUrl) return;
    setErrorMsg(null);
    setDoneMsg(null);
    setBusyMsg('Resizing & optimizing...');
    try {
      const res = await resizeAndCompressImage({
        dataUrl: previewUrl,
        targetWidth: targetW,
        targetHeight: targetH,
        maxBytes: maxKb ? maxKb * 1024 : null,
        format: resizeFormat
      });
      const kb = (res.blob.size / 1024).toFixed(1);
      if (downloadOnly) {
        const ext = resizeFormat === 'image/png' ? 'png' : resizeFormat === 'image/webp' ? 'webp' : 'jpg';
        triggerBlobDownload(res.blob, `${safeSlug}-${res.width}x${res.height}.${ext}`);
        setDoneMsg(`Saved ${res.width}×${res.height}px (${kb} KB)`);
      } else {
        setPreviewUrl(res.dataUrl);
        onApplyToCanvas({
          dataUrl: res.dataUrl,
          width: res.width,
          height: res.height,
          label: `Resized ${res.width}×${res.height}`
        });
        setDoneMsg(`Resized canvas (${kb} KB)`);
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  // --- 4. Convert ---
  const handleConvert = async () => {
    if (!previewUrl) return;
    setErrorMsg(null);
    setBusyMsg(`Converting to ${convFormat.toUpperCase()}...`);
    try {
      const { blob, extension } = await convertToFormat(previewUrl, convFormat, 0.94);
      triggerBlobDownload(blob, `${safeSlug}.${extension}`);
      setDoneMsg(`Saved ${safeSlug}.${extension} (${(blob.size / 1024).toFixed(1)} KB)`);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  // --- 5. Strip EXIF ---
  const handleInspectExifFile = async (file: File) => {
    const buf = new Uint8Array(await file.arrayBuffer());
    setExifReport(inspectExifBytes(buf));
    setExifFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setExifFileUrl(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleStripExif = async (downloadOnly: boolean) => {
    const src = exifFileUrl || previewUrl;
    if (!src) return;
    setErrorMsg(null);
    setBusyMsg('Stripping GPS & camera metadata...');
    try {
      const cleaned = await stripAllMetadata(src);
      if (downloadOnly) {
        const name = exifFileName ? exifFileName.replace(/\.[^.]+$/, '') : safeSlug;
        triggerBlobDownload(cleaned.blob, `${name}-clean.png`);
        setDoneMsg('Downloaded clean copy (0 EXIF/GPS tags).');
      } else {
        onApplyToCanvas({ ...cleaned, label: 'Stripped Metadata' });
        setDoneMsg('Canvas cleaned.');
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  // --- 6. Remove Watermark ---
  const handleRunRemoveWatermark = async () => {
    if (!previewUrl || wmStrokes.length === 0) return;
    setErrorMsg(null);
    setBusyMsg('Removing watermark...');
    try {
      const res = await removeWatermarkOffline(previewUrl, wmStrokes);
      setPreviewUrl(res.dataUrl);
      setWmStrokes([]);
      onApplyToCanvas({ ...res, label: 'Removed Watermark' });
      setDoneMsg('Watermark removed on canvas.');
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <aside
      aria-label="Offline Tools"
      style={{ transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)' }}
      className="fixed md:static inset-x-0 bottom-0 md:inset-auto z-40 w-full md:w-[320px] shrink-0 bg-[#161718] border-t md:border-t-0 md:border-r border-white/[0.08] flex flex-col max-h-[60dvh] md:max-h-full rounded-t-3xl md:rounded-none shadow-2xl md:shadow-none transition-[transform,opacity] duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] shrink-0">
        <div>
          <h2 className="text-[13px] font-semibold text-[#e3e3e3] tracking-[-0.01em]">Offline Tools</h2>
          <p className="text-[11px] text-white/45">On-device · zero API key</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tools"
          className="p-1.5 rounded-lg hover:bg-white/[0.08] active:scale-[0.95] text-white/65 transition-[transform,background-color] duration-150"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Clean 2-column tool grid */}
      <div className="grid grid-cols-2 gap-1.5 p-3 border-b border-white/[0.07] shrink-0">
        {TOOL_TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg(null);
                setDoneMsg(null);
              }}
              className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-[12px] font-medium text-left active:scale-[0.97] transition-[transform,background-color,color,border-color] duration-150 ${
                active
                  ? 'bg-[#7baaf7]/15 text-[#9dc0fa] border border-[#7baaf7]/35'
                  : 'bg-white/[0.03] text-white/75 border border-transparent hover:bg-white/[0.07] hover:text-white'
              }`}
            >
              <span className="shrink-0">{t.icon}</span>
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Tool Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-safe">
        {!previewUrl && tab !== 'exif' ? (
          <p className="text-xs text-white/50 py-6 text-center">
            Open or drop an image onto the canvas first.
          </p>
        ) : (
          <>
            {/* 1. REMOVE BACKGROUND + DIRECT CANVAS BRUSH */}
            {tab === 'bg' && (
              <div className="space-y-3.5">
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-white/55">Background fill</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'transparent' as const, label: 'Transparent' },
                      { id: '#ffffff' as const, label: 'Pure White' },
                      { id: '#131314' as const, label: 'Dark Studio' },
                      { id: '#7baaf7' as const, label: 'Soft Blue' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBgFill(opt.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[12px] border active:scale-[0.97] transition-[transform,background-color,border-color] duration-150 ${
                          bgFill === opt.id
                            ? 'bg-[#7baaf7]/15 border-[#7baaf7]/40 text-[#9dc0fa]'
                            : 'bg-white/[0.03] border-white/[0.07] text-white/70 hover:bg-white/[0.07]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!editedCutoutUrl ? (
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={handleRunBg}
                    className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] active:scale-[0.98] text-[#0d1117] text-xs font-semibold disabled:opacity-50 transition-[transform,background-color] duration-150"
                  >
                    {busyMsg || 'Remove Background'}
                  </button>
                ) : (
                  <div className="pt-3 border-t border-white/[0.07] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-white/90">Refine on Canvas</span>
                      {bgStrokes.length > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!previewUrl || !rawCutoutUrl) return;
                            const next = bgStrokes.slice(0, -1);
                            setBgStrokes(next);
                            const updated = await applyCutoutTouchupStrokes(previewUrl, rawCutoutUrl, next);
                            setEditedCutoutUrl(updated);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-white/60 hover:text-white"
                        >
                          <RotateCcw className="w-3 h-3" /> Undo
                        </button>
                      )}
                    </div>

                    <p className="text-[11px] text-white/50 leading-relaxed">
                      Zoom in on the photo and paint directly over missed edges or parts to restore. Nothing is saved until you click Apply.
                    </p>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBgBrushMode('erase')}
                        className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[12px] border transition ${
                          bgBrushMode === 'erase'
                            ? 'bg-white/15 border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/[0.07] text-white/65'
                        }`}
                      >
                        <Eraser className="w-3.5 h-3.5" /> Erase BG
                      </button>
                      <button
                        type="button"
                        onClick={() => setBgBrushMode('restore')}
                        className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[12px] border transition ${
                          bgBrushMode === 'restore'
                            ? 'bg-[#7baaf7]/20 border-[#7baaf7]/45 text-[#9dc0fa]'
                            : 'bg-white/[0.03] border-white/[0.07] text-white/65'
                        }`}
                      >
                        <Paintbrush className="w-3.5 h-3.5" /> Restore
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
                      <span>Brush Size</span>
                      <input
                        type="range"
                        min={6}
                        max={80}
                        value={bgBrushSize}
                        onChange={(e) => setBgBrushSize(Number(e.target.value))}
                        className="flex-1 accent-[#7baaf7]"
                      />
                      <span className="tabular-nums w-9 text-right text-white/80">{bgBrushSize}px</span>
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRawCutoutUrl(null);
                          setEditedCutoutUrl(null);
                          setBgStrokes([]);
                          setDoneMsg(null);
                        }}
                        className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-white/80"
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyMsg)}
                        onClick={handleApplyCutout}
                        className="flex-1 py-2 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] active:scale-[0.98] text-[#0d1117] text-xs font-semibold transition-[transform,background-color] duration-150"
                      >
                        {busyMsg || 'Apply Cutout'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2. PRIVACY BLUR / PIXELATE */}
            {tab === 'blur' && (
              <div className="space-y-3.5">
                <p className="text-[11px] text-white/55 leading-relaxed">
                  Drag boxes directly on the photo on the right to blur or pixelate faces, passwords, or license plates.
                </p>

                <div className="grid grid-cols-2 gap-1.5">
                  {(['pixelate', 'blur'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBlurMode(m)}
                      className={`py-1.5 rounded-lg text-[12px] font-medium capitalize border transition ${
                        blurMode === m
                          ? 'bg-[#7baaf7]/15 text-[#9dc0fa] border-[#7baaf7]/40'
                          : 'bg-white/[0.03] text-white/70 border-white/[0.07]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-[11px] text-white/60">
                  <span>Strength</span>
                  <input
                    type="range"
                    min={2}
                    max={10}
                    value={blurStrength}
                    onChange={(e) => setBlurStrength(Number(e.target.value))}
                    className="flex-1 accent-[#7baaf7]"
                  />
                  <span className="tabular-nums w-5 text-right text-white/80">{blurStrength}</span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-white/50 tabular-nums">{boxes.length} box(es) drawn</span>
                  <div className="flex gap-1.5">
                    {regions.length > 0 && (
                      <button
                        type="button"
                        onClick={handleImportCanvasRegions}
                        className="px-2 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-white/85"
                      >
                        Use Canvas Boxes
                      </button>
                    )}
                    {boxes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBoxes([])}
                        className="px-2 py-1 rounded-md bg-white/[0.06] text-white/65 hover:text-white"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={boxes.length === 0 || Boolean(busyMsg)}
                  onClick={handleApplyBlur}
                  className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] active:scale-[0.98] text-[#0d1117] text-xs font-semibold disabled:opacity-40 transition-[transform,background-color] duration-150"
                >
                  {busyMsg || `Apply to Canvas (${boxes.length})`}
                </button>
              </div>
            )}

            {/* 3. RESIZE & SHRINK */}
            {tab === 'resize' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {RESIZE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setTargetW(p.w);
                        setTargetH(p.h);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-left text-[11px] text-white/80 tabular-nums"
                    >
                      <div className="font-medium text-white/90">{p.label}</div>
                      <div className="text-white/45">{p.w}×{p.h}</div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-white/50 mb-1">Width</label>
                    <input
                      type="number"
                      min={16}
                      max={8192}
                      value={targetW}
                      onChange={(e) => {
                        const nw = Math.max(16, Number(e.target.value) || 16);
                        setTargetW(nw);
                        if (lockAspect && previewW > 0) setTargetH(Math.max(16, Math.round((nw * previewH) / previewW)));
                      }}
                      className="w-full bg-black/35 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white tabular-nums outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-white/50 mb-1">Height</label>
                    <input
                      type="number"
                      min={16}
                      max={8192}
                      value={targetH}
                      onChange={(e) => {
                        const nh = Math.max(16, Number(e.target.value) || 16);
                        setTargetH(nh);
                        if (lockAspect && previewH > 0) setTargetW(Math.max(16, Math.round((nh * previewW) / previewH)));
                      }}
                      className="w-full bg-black/35 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white tabular-nums outline-none"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] text-white/70 cursor-pointer">
                  <input type="checkbox" checked={lockAspect} onChange={(e) => setLockAspect(e.target.checked)} className="accent-[#7baaf7]" />
                  <span>Keep proportions</span>
                </label>

                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div className="text-[11px] font-medium text-white/60">Max File Size (optional)</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: 'No limit', val: null },
                      { label: '< 200 KB', val: 200 },
                      { label: '< 500 KB', val: 500 },
                      { label: '< 1 MB', val: 1024 }
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setMaxKb(opt.val)}
                        className={`py-1.5 rounded-lg text-[11px] border tabular-nums ${
                          maxKb === opt.val
                            ? 'bg-[#7baaf7]/15 border-[#7baaf7]/40 text-[#9dc0fa]'
                            : 'bg-white/[0.03] border-white/[0.07] text-white/70'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    {[
                      { id: 'image/jpeg' as const, label: 'JPEG' },
                      { id: 'image/webp' as const, label: 'WebP' },
                      { id: 'image/png' as const, label: 'PNG' }
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setResizeFormat(f.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] ${
                          resizeFormat === f.id ? 'bg-white/15 text-white' : 'text-white/55 hover:bg-white/[0.06]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={() => handleResize(false)}
                    className="flex-1 py-2 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] active:scale-[0.98] text-xs font-medium text-white"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={() => handleResize(true)}
                    className="flex-1 py-2 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] active:scale-[0.98] text-[#0d1117] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                </div>
              </div>
            )}

            {/* 4. CONVERT */}
            {tab === 'convert' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {CONVERT_FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setConvFormat(f.id)}
                      className={`py-2 rounded-xl border text-xs font-medium active:scale-[0.97] transition-[transform,background-color,border-color] duration-150 ${
                        convFormat === f.id
                          ? 'bg-[#7baaf7]/15 border-[#7baaf7]/45 text-[#9dc0fa]'
                          : 'bg-white/[0.03] border-white/[0.07] text-white/75 hover:bg-white/[0.07]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyMsg)}
                  onClick={handleConvert}
                  className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] active:scale-[0.98] text-[#0d1117] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{busyMsg || `Save as .${convFormat.toUpperCase()}`}</span>
                </button>
              </div>
            )}

            {/* 5. STRIP GPS & CAMERA INFO */}
            {tab === 'exif' && (
              <div className="space-y-3">
                <p className="text-[11px] text-white/60 leading-relaxed">
                  Removes hidden GPS coordinates, phone model, and timestamps before you share a photo.
                </p>

                <input
                  ref={exifInputRef}
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp,image/tiff"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleInspectExifFile(f);
                  }}
                />

                <button
                  type="button"
                  onClick={() => exifInputRef.current?.click()}
                  className="w-full py-2 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="truncate">{exifFileName || 'Inspect raw photo file'}</span>
                </button>

                {exifReport && (
                  <div className="rounded-xl bg-black/35 border border-white/[0.07] p-2.5 text-[11px] space-y-1">
                    {exifReport.hasMetadata ? (
                      <>
                        <div className="text-amber-300 font-medium">Found {exifReport.tags.length} hidden block(s):</div>
                        {exifReport.tags.map((t, i) => (
                          <div key={i} className="flex justify-between text-white/70">
                            <span>{t.label}</span>
                            <span className="text-white/45 tabular-nums">{t.value}</span>
                          </div>
                        ))}
                      </>
                    ) : (
                      <div className="text-emerald-300 inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Clean — no EXIF/GPS tags found.</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  {previewUrl && !exifFileUrl && (
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => handleStripExif(false)}
                      className="w-full py-2 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] text-xs font-medium text-white"
                    >
                      Clean Active Canvas
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={(!previewUrl && !exifFileUrl) || Boolean(busyMsg)}
                    onClick={() => handleStripExif(true)}
                    className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Strip All &amp; Download</span>
                  </button>
                </div>
              </div>
            )}

            {/* 6. REMOVE WATERMARK (DIRECT CANVAS INPAINT BRUSH) */}
            {tab === 'watermark-remove' && (
              <div className="space-y-3.5">
                <p className="text-[11px] text-white/60 leading-relaxed">
                  Zoom in and paint directly over a corner logo, date stamp, or watermark on the photo. Works best on clean backgrounds; for complex faces use AI / Coding Agent.
                </p>

                <div className="flex items-center gap-2 text-[11px] text-white/60">
                  <span>Brush Size</span>
                  <input
                    type="range"
                    min={6}
                    max={60}
                    value={wmBrushSize}
                    onChange={(e) => setWmBrushSize(Number(e.target.value))}
                    className="flex-1 accent-[#7baaf7]"
                  />
                  <span className="tabular-nums w-9 text-right text-white/80">{wmBrushSize}px</span>
                  {wmStrokes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setWmStrokes([])}
                      className="text-white/60 hover:text-white underline ml-1"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={wmStrokes.length === 0 || Boolean(busyMsg)}
                  onClick={handleRunRemoveWatermark}
                  className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] active:scale-[0.98] text-[#0d1117] text-xs font-semibold disabled:opacity-40 transition-[transform,background-color] duration-150"
                >
                  {busyMsg || 'Remove Watermark'}
                </button>
              </div>
            )}
          </>
        )}

        {errorMsg && <div className="rounded-xl bg-white/[0.05] border border-white/15 px-3 py-2 text-[11px] text-[#e3e3e3]">{errorMsg}</div>}
        {doneMsg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-[11px] text-emerald-200 inline-flex items-center gap-1.5 w-full">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{doneMsg}</span>
          </div>
        )}
      </div>
    </aside>
  );
};
