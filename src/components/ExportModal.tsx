import React, { useState } from 'react';
import { Download, X, Sparkles } from 'lucide-react';
import type { ExportFormat, ExportScale } from '../types';
import { exportImageAnyFormat } from '../utils/imageFormats';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  baseWidth: number;
  baseHeight: number;
  renderFlattened: () => Promise<{ dataUrl: string; width: number; height: number }>;
}

const FORMATS: { id: ExportFormat; label: string; desc: string }[] = [
  { id: 'png', label: 'PNG', desc: 'Lossless with transparency' },
  { id: 'jpeg', label: 'JPEG', desc: 'Compact photo format' },
  { id: 'webp', label: 'WebP', desc: 'Modern web & high quality' },
  { id: 'avif', label: 'AVIF', desc: 'Next-gen ultra compression' },
  { id: 'svg', label: 'SVG', desc: 'Scalable vector wrapper' },
  { id: 'tiff', label: 'TIFF', desc: 'Print & archival raster' },
  { id: 'bmp', label: 'BMP', desc: 'Uncompressed Windows bitmap' },
  { id: 'ico', label: 'ICO', desc: 'App & browser favicon' }
];

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  projectName,
  baseWidth,
  baseHeight,
  renderFlattened
}) => {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<ExportScale>('1x');
  const [quality, setQuality] = useState(94);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleDownload = async () => {
    setExporting(true);
    setError(null);
    try {
      const flat = await renderFlattened();
      const { blob, extension } = await exportImageAnyFormat({
        dataUrl: flat.dataUrl,
        format,
        scale,
        quality: quality / 100
      });
      const safeName = (projectName || 'image').replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();
      const filename = `${safeName}-${scale}.${extension}`;
      const webkitSave = (window as unknown as { webkit?: { messageHandlers?: { oieSaveFile?: { postMessage: (msg: { filename: string; base64: string }) => void } } } })
        .webkit?.messageHandlers?.oieSaveFile;
      if (webkitSave) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        webkitSave.postMessage({ filename, base64: btoa(binary) });
        onClose();
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4">
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-3xl bg-[#1e1f20] border border-white/10 shadow-2xl overflow-hidden pb-safe">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-white">Export & Upscale</h2>
            <p className="text-xs text-white/55">Original {baseWidth} × {baseHeight}px • 100% offline processing</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-white/70">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75dvh] overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-white/70 mb-2">File Format</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    format === f.id
                      ? 'bg-[#7baaf7]/15 border-[#7baaf7]/60 text-white'
                      : 'bg-white/[0.03] border-white/[0.08] text-white/75 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-xs font-semibold">{f.label}</div>
                  <div className="text-[10px] text-white/50 truncate">{f.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-white/70 mb-2">Resolution / Upscale</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: '1x' as ExportScale, title: 'Original (1x)', sub: `${baseWidth}×${baseHeight}` },
                { id: '2k' as ExportScale, title: 'Upscale 2K', sub: '2048px long edge' },
                { id: '4k' as ExportScale, title: 'Upscale 4K', sub: '3840px long edge' }
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScale(s.id)}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    scale === s.id
                      ? 'bg-[#7baaf7]/15 border-[#7baaf7]/60 text-white'
                      : 'bg-white/[0.03] border-white/[0.08] text-white/75 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-1 text-xs font-semibold">
                    {s.id !== '1x' && <Sparkles className="w-3 h-3 text-[#7baaf7]" />}
                    <span>{s.title}</span>
                  </div>
                  <div className="text-[10px] text-white/50">{s.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {(format === 'jpeg' || format === 'webp' || format === 'avif') && (
            <div>
              <div className="flex justify-between text-xs text-white/75 mb-1.5">
                <span>Quality</span>
                <span className="tabular-nums">{quality}%</span>
              </div>
              <input
                type="range"
                min={40}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full accent-[#7baaf7]"
              />
            </div>
          )}

          {error && <div className="text-xs text-[#e3e3e3] bg-[#26272b] border border-white/15 p-2.5 rounded-xl">{error}</div>}

          <button
            type="button"
            disabled={exporting}
            onClick={handleDownload}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] font-semibold text-sm transition disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Rendering & Exporting...' : `Download .${format.toUpperCase()}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
