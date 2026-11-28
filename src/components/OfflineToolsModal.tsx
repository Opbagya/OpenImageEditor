import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eraser,
  EyeOff,
  FileType,
  Maximize2,
  ShieldCheck,
  Stamp,
  Upload,
  X
} from 'lucide-react';
import type { EditRegion, ExportFormat } from '../types';
import {
  applyPrivacyRedaction,
  applyWatermark,
  convertToFormat,
  inspectExifBytes,
  removeBackgroundOffline,
  resizeAndCompressImage,
  stripAllMetadata,
  triggerBlobDownload,
  type BoxRect,
  type ExifReport,
  type WatermarkPosition
} from '../utils/offlineTools';

export type OfflineToolTab = 'bg' | 'blur' | 'resize' | 'convert' | 'exif' | 'watermark';

interface OfflineToolsModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  baseWidth: number;
  baseHeight: number;
  regions: EditRegion[];
  renderFlattened: () => Promise<{ dataUrl: string; width: number; height: number }>;
  onApplyToCanvas: (next: { dataUrl: string; width: number; height: number; label: string }) => void;
}

const TOOL_TABS: { id: OfflineToolTab; label: string; icon: React.ReactNode }[] = [
  { id: 'bg', label: 'Remove BG', icon: <Eraser className="w-3.5 h-3.5" /> },
  { id: 'blur', label: 'Privacy Blur', icon: <EyeOff className="w-3.5 h-3.5" /> },
  { id: 'resize', label: 'Resize & Shrink', icon: <Maximize2 className="w-3.5 h-3.5" /> },
  { id: 'convert', label: 'Convert', icon: <FileType className="w-3.5 h-3.5" /> },
  { id: 'exif', label: 'Strip GPS/EXIF', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'watermark', label: 'Watermark', icon: <Stamp className="w-3.5 h-3.5" /> }
];

const RESIZE_PRESETS = [
  { label: 'Instagram Square', w: 1080, h: 1080 },
  { label: 'YouTube Thumb', w: 1280, h: 720 },
  { label: 'LinkedIn Banner', w: 1584, h: 396 },
  { label: 'Passport 2×2', w: 600, h: 600 }
];

const CONVERT_FORMATS: { id: ExportFormat | 'pdf'; label: string; desc: string }[] = [
  { id: 'png', label: 'PNG', desc: 'Lossless & transparent' },
  { id: 'jpeg', label: 'JPEG', desc: 'Compact photo' },
  { id: 'webp', label: 'WebP', desc: 'Modern web' },
  { id: 'pdf', label: 'PDF', desc: 'Printable document' },
  { id: 'ico', label: 'ICO', desc: 'App / browser favicon' },
  { id: 'avif', label: 'AVIF', desc: 'Ultra compact' },
  { id: 'tiff', label: 'TIFF', desc: 'Print archival' },
  { id: 'bmp', label: 'BMP', desc: 'Uncompressed bitmap' },
  { id: 'svg', label: 'SVG', desc: 'Vector wrapper' }
];

export const OfflineToolsModal: React.FC<OfflineToolsModalProps> = ({
  open,
  onClose,
  projectName,
  baseWidth,
  baseHeight,
  regions,
  renderFlattened,
  onApplyToCanvas
}) => {
  const [tab, setTab] = useState<OfflineToolTab>('bg');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewW, setPreviewW] = useState(baseWidth);
  const [previewH, setPreviewH] = useState(baseHeight);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  // 1. Remove BG
  const [bgFill, setBgFill] = useState<'transparent' | '#ffffff' | '#131314' | '#7baaf7'>('transparent');

  // 2. Privacy Blur
  const [blurMode, setBlurMode] = useState<'pixelate' | 'blur'>('pixelate');
  const [blurStrength, setBlurStrength] = useState(6);
  const [boxes, setBoxes] = useState<BoxRect[]>([]);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurr, setDragCurr] = useState<{ x: number; y: number } | null>(null);
  const blurImgRef = useRef<HTMLDivElement>(null);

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

  // 6. Watermark
  const [wmText, setWmText] = useState('© OpenImageEditor');
  const [wmPos, setWmPos] = useState<WatermarkPosition>('bottom-right');
  const [wmOpacity, setWmOpacity] = useState(0.55);
  const [wmSize, setWmSize] = useState(4);
  const [wmColor, setWmColor] = useState('#ffffff');

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setDoneMsg(null);
    setTargetW(baseWidth);
    setTargetH(baseHeight);
    renderFlattened()
      .then((res) => {
        setPreviewUrl(res.dataUrl);
        setPreviewW(res.width);
        setPreviewH(res.height);
        setTargetW(res.width);
        setTargetH(res.height);
      })
      .catch(() => {});
  }, [open, baseWidth, baseHeight, renderFlattened]);

  if (!open) return null;

  const safeSlug = (projectName || 'image').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();

  const handleRunBg = async () => {
    if (!previewUrl) return;
    setErrorMsg(null);
    setDoneMsg(null);
    setBusyMsg('Loading offline cutout model...');
    try {
      const res = await removeBackgroundOffline(previewUrl, bgFill, (m) => setBusyMsg(m));
      onApplyToCanvas({ ...res, label: 'Removed Background' });
      onClose();
    } catch (e) {
      setErrorMsg((e as Error).message || 'Background removal failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleBlurPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = blurImgRef.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDragStart({ x, y });
    setDragCurr({ x, y });
  };

  const handleBlurPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart || !blurImgRef.current) return;
    const rect = blurImgRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDragCurr({ x, y });
  };

  const handleBlurPointerUp = () => {
    if (dragStart && dragCurr) {
      const x = Math.min(dragStart.x, dragCurr.x);
      const y = Math.min(dragStart.y, dragCurr.y);
      const w = Math.abs(dragCurr.x - dragStart.x);
      const h = Math.abs(dragCurr.y - dragStart.y);
      if (w > 0.015 && h > 0.015) {
        setBoxes((prev) => [...prev, { x, y, w, h }]);
      }
    }
    setDragStart(null);
    setDragCurr(null);
  };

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
      onApplyToCanvas({ ...res, label: blurMode === 'pixelate' ? 'Privacy Pixelate' : 'Privacy Blur' });
      onClose();
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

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
        setDoneMsg(`Downloaded ${res.width}×${res.height}px (${kb} KB)`);
      } else {
        onApplyToCanvas({
          dataUrl: res.dataUrl,
          width: res.width,
          height: res.height,
          label: `Resized ${res.width}×${res.height}`
        });
        onClose();
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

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

  const handleInspectExifFile = async (file: File) => {
    const buf = new Uint8Array(await file.arrayBuffer());
    const report = inspectExifBytes(buf);
    setExifReport(report);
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
        setDoneMsg('Downloaded clean copy with 0 EXIF/GPS tags.');
      } else {
        onApplyToCanvas({ ...cleaned, label: 'Stripped Metadata' });
        onClose();
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleApplyWatermark = async () => {
    if (!previewUrl) return;
    setErrorMsg(null);
    setBusyMsg('Adding watermark...');
    try {
      const res = await applyWatermark({
        dataUrl: previewUrl,
        text: wmText,
        position: wmPos,
        opacity: wmOpacity,
        sizePercent: wmSize,
        color: wmColor
      });
      onApplyToCanvas({ ...res, label: 'Watermark' });
      onClose();
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4">
      <div className="w-full md:max-w-2xl h-[90dvh] md:h-[84dvh] rounded-t-3xl md:rounded-3xl bg-[#1a1b1d] border border-white/10 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[#e3e3e3]">Offline Tools</h2>
            <p className="text-xs text-white/55">100% in your browser — no API key, no internet, no uploads.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close tools" className="p-2 rounded-full hover:bg-white/10 text-white/75">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tool Tabs */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-white/[0.06] bg-[#161718] overflow-x-auto no-scrollbar shrink-0">
          {TOOL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg(null);
                setDoneMsg(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition ${
                tab === t.id
                  ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40'
                  : 'text-white/65 hover:bg-white/[0.06]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 pb-safe">
          {!previewUrl && tab !== 'exif' ? (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-6 text-center text-xs text-white/60">
              Open or drop an image onto the canvas first to use this tool.
            </div>
          ) : (
            <>
              {/* 1. REMOVE BACKGROUND */}
              {tab === 'bg' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
                    <div className="text-sm font-semibold text-white">1-Click Background Remover</div>
                    <p className="text-xs text-white/60 leading-relaxed">
                      Cuts out the person or product cleanly with smooth edges — runs locally in your browser with zero API key.
                    </p>

                    <div>
                      <div className="text-[11px] text-white/55 mb-2">Background after cutout</div>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { id: 'transparent' as const, label: 'Transparent PNG' },
                          { id: '#ffffff' as const, label: 'Pure White' },
                          { id: '#131314' as const, label: 'Dark Studio' },
                          { id: '#7baaf7' as const, label: 'Soft Blue' }
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setBgFill(opt.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs border transition ${
                              bgFill === opt.id
                                ? 'bg-[#7baaf7]/20 border-[#7baaf7]/50 text-[#9dc0fa]'
                                : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/[0.08]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={handleRunBg}
                      className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold disabled:opacity-50 transition"
                    >
                      {busyMsg || 'Remove Background'}
                    </button>
                  </div>
                </div>
              )}

              {/* 2. PRIVACY BLUR / PIXELATE */}
              {tab === 'blur' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(['pixelate', 'blur'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setBlurMode(m)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize ${
                            blurMode === m
                              ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40'
                              : 'bg-white/[0.06] text-white/75'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-white/70">
                      <span>Strength</span>
                      <input
                        type="range"
                        min={2}
                        max={10}
                        value={blurStrength}
                        onChange={(e) => setBlurStrength(Number(e.target.value))}
                        className="w-24 accent-[#7baaf7]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      {regions.length > 0 && (
                        <button
                          type="button"
                          onClick={handleImportCanvasRegions}
                          className="px-2.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[11px] text-white/85"
                        >
                          Import Canvas Boxes
                        </button>
                      )}
                      {boxes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setBoxes([])}
                          className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-white/70"
                        >
                          Clear ({boxes.length})
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-white/55">
                    Click and drag boxes over faces, passwords, or license plates below:
                  </p>

                  <div className="flex justify-center bg-black/40 rounded-2xl p-3 border border-white/[0.08]">
                    <div
                      ref={blurImgRef}
                      onPointerDown={handleBlurPointerDown}
                      onPointerMove={handleBlurPointerMove}
                      onPointerUp={handleBlurPointerUp}
                      className="relative inline-block max-h-[42dvh] select-none touch-none cursor-crosshair overflow-hidden rounded-xl"
                    >
                      <img src={previewUrl!} alt="Redact preview" className="max-h-[42dvh] w-auto block pointer-events-none" />
                      {boxes.map((b, i) => (
                        <div
                          key={i}
                          style={{
                            left: `${b.x * 100}%`,
                            top: `${b.y * 100}%`,
                            width: `${b.w * 100}%`,
                            height: `${b.h * 100}%`,
                            backdropFilter: blurMode === 'blur' ? `blur(${blurStrength * 1.6}px)` : `blur(${blurStrength}px)`
                          }}
                          className="absolute border-2 border-[#7baaf7] bg-white/15"
                        />
                      ))}
                      {dragStart && dragCurr && (
                        <div
                          style={{
                            left: `${Math.min(dragStart.x, dragCurr.x) * 100}%`,
                            top: `${Math.min(dragStart.y, dragCurr.y) * 100}%`,
                            width: `${Math.abs(dragCurr.x - dragStart.x) * 100}%`,
                            height: `${Math.abs(dragCurr.y - dragStart.y) * 100}%`
                          }}
                          className="absolute border-2 border-dashed border-white bg-[#7baaf7]/25"
                        />
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={boxes.length === 0 || Boolean(busyMsg)}
                    onClick={handleApplyBlur}
                    className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold disabled:opacity-40 transition"
                  >
                    {busyMsg || `Apply ${blurMode === 'pixelate' ? 'Pixelation' : 'Blur'} (${boxes.length} area${boxes.length === 1 ? '' : 's'})`}
                  </button>
                </div>
              )}

              {/* 3. RESIZE & COMPRESS */}
              {tab === 'resize' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {RESIZE_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setTargetW(p.w);
                          setTargetH(p.h);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/85"
                      >
                        {p.label} ({p.w}×{p.h})
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-white/55 mb-1">Width (px)</label>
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
                        className="w-full bg-black/35 border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-white/55 mb-1">Height (px)</label>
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
                        className="w-full bg-black/35 border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                    <input type="checkbox" checked={lockAspect} onChange={(e) => setLockAspect(e.target.checked)} className="accent-[#7baaf7]" />
                    <span>Keep original proportions</span>
                  </label>

                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2.5">
                    <div className="text-xs font-medium text-white">Target File Size Limit (optional)</div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'No limit', val: null },
                        { label: 'Under 200 KB', val: 200 },
                        { label: 'Under 500 KB', val: 500 },
                        { label: 'Under 1 MB', val: 1024 }
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setMaxKb(opt.val)}
                          className={`px-3 py-1.5 rounded-xl text-xs border ${
                            maxKb === opt.val
                              ? 'bg-[#7baaf7]/20 border-[#7baaf7]/40 text-[#9dc0fa]'
                              : 'bg-white/[0.04] border-white/10 text-white/75'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] text-white/55">Format:</span>
                      {[
                        { id: 'image/jpeg' as const, label: 'JPEG' },
                        { id: 'image/webp' as const, label: 'WebP' },
                        { id: 'image/png' as const, label: 'PNG' }
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setResizeFormat(f.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] ${
                            resizeFormat === f.id ? 'bg-white/15 text-white' : 'text-white/60 hover:bg-white/[0.06]'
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
                      className="flex-1 py-2.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-semibold text-white"
                    >
                      Apply to Canvas
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => handleResize(true)}
                      className="flex-1 py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download File</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 4. CONVERT TO ANY FORMAT */}
              {tab === 'convert' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    {CONVERT_FORMATS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setConvFormat(f.id)}
                        className={`text-left p-3 rounded-2xl border transition ${
                          convFormat === f.id
                            ? 'bg-[#7baaf7]/15 border-[#7baaf7]/50 text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-white/80 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="text-xs font-semibold">{f.label}</div>
                        <div className="text-[11px] text-white/50 mt-0.5">{f.desc}</div>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={handleConvert}
                    className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{busyMsg || `Convert & Save as .${convFormat.toUpperCase()}`}</span>
                  </button>
                </div>
              )}

              {/* 5. STRIP GPS & CAMERA INFO */}
              {tab === 'exif' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
                    <div className="text-sm font-semibold text-white">Strip GPS Location & Camera Info</div>
                    <p className="text-xs text-white/60 leading-relaxed">
                      Phone photos often hide your exact GPS coordinates, phone model, and timestamps inside the file. Inspect any raw photo or clean your current canvas before sharing.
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
                      className="w-full py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{exifFileName ? `Inspecting: ${exifFileName}` : 'Pick a raw phone photo to inspect (optional)'}</span>
                    </button>

                    {exifReport && (
                      <div className="rounded-xl bg-black/40 border border-white/[0.08] p-3 text-xs space-y-1.5">
                        {exifReport.hasMetadata ? (
                          <>
                            <div className="text-amber-300 font-medium">
                              Found {exifReport.tags.length} hidden metadata block(s):
                            </div>
                            {exifReport.tags.map((t, i) => (
                              <div key={i} className="flex justify-between text-white/75 text-[11px]">
                                <span>{t.label}</span>
                                <span className="text-white/50">{t.value}</span>
                              </div>
                            ))}
                          </>
                        ) : (
                          <div className="text-emerald-300 inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Clean! No hidden EXIF or GPS blocks detected.</span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex gap-2">
                      {previewUrl && !exifFileUrl && (
                        <button
                          type="button"
                          disabled={Boolean(busyMsg)}
                          onClick={() => handleStripExif(false)}
                          className="flex-1 py-2.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-semibold text-white"
                        >
                          Clean Canvas Version
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={(!previewUrl && !exifFileUrl) || Boolean(busyMsg)}
                        onClick={() => handleStripExif(true)}
                        className="flex-1 py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Strip All &amp; Download Clean Copy</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 6. WATERMARK */}
              {tab === 'watermark' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-white/55 mb-1">Watermark text</label>
                    <input
                      type="text"
                      value={wmText}
                      onChange={(e) => setWmText(e.target.value)}
                      placeholder="© Your Name or @handle"
                      className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['bottom-right', 'Bottom Right'],
                        ['bottom-left', 'Bottom Left'],
                        ['top-right', 'Top Right'],
                        ['top-left', 'Top Left'],
                        ['center', 'Center'],
                        ['tiled', 'Tiled Grid']
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setWmPos(id)}
                        className={`px-3 py-1.5 rounded-xl text-xs border ${
                          wmPos === id
                            ? 'bg-[#7baaf7]/20 border-[#7baaf7]/40 text-[#9dc0fa]'
                            : 'bg-white/[0.04] border-white/10 text-white/75'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-3 items-center">
                    <div>
                      <label className="block text-[11px] text-white/55 mb-1">Opacity ({Math.round(wmOpacity * 100)}%)</label>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={wmOpacity}
                        onChange={(e) => setWmOpacity(Number(e.target.value))}
                        className="w-full accent-[#7baaf7]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-white/55 mb-1">Size ({wmSize}%)</label>
                      <input
                        type="range"
                        min={2}
                        max={10}
                        step={0.5}
                        value={wmSize}
                        onChange={(e) => setWmSize(Number(e.target.value))}
                        className="w-full accent-[#7baaf7]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-white/55 mb-1">Color</label>
                      <div className="flex gap-2">
                        {['#ffffff', '#000000', '#7baaf7'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setWmColor(c)}
                            style={{ backgroundColor: c }}
                            className={`w-6 h-6 rounded-full border-2 ${wmColor === c ? 'border-[#7baaf7] scale-110' : 'border-white/25'}`}
                            aria-label={`Color ${c}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!wmText.trim() || Boolean(busyMsg)}
                    onClick={handleApplyWatermark}
                    className="w-full py-2.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold disabled:opacity-40 transition"
                  >
                    {busyMsg || 'Apply Watermark to Canvas'}
                  </button>
                </div>
              )}
            </>
          )}

          {errorMsg && <div className="rounded-xl bg-white/[0.06] border border-white/15 px-3 py-2 text-xs text-[#e3e3e3]">{errorMsg}</div>}
          {doneMsg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200 inline-flex items-center gap-1.5 w-full">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{doneMsg}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
