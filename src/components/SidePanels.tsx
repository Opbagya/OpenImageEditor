import React from 'react';
import { FlipHorizontal, FlipVertical, RotateCw, Trash2, X, Check, RotateCcw } from 'lucide-react';
import type { Adjustments, HistoryVersion, SvgOverlayLayer, TextLayer } from '../types';

interface SidePanelsProps {
  adjustOpen: boolean;
  onCloseAdjust: () => void;
  adjustments: Adjustments;
  onChangeAdjustments: (next: Adjustments) => void;
  onApplyAdjustmentsPermanently: () => void;
  onTransform: (op: 'rotate90' | 'flipH' | 'flipV') => void;
  historyOpen: boolean;
  onCloseHistory: () => void;
  history: HistoryVersion[];
  historyIndex: number;
  onSelectHistory: (idx: number) => void;
  textLayers: TextLayer[];
  onRemoveTextLayer: (id: string) => void;
  svgOverlays: SvgOverlayLayer[];
  onRemoveSvgOverlay: (id: string) => void;
}

const DEFAULT_ADJ: Adjustments = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  warmth: 0,
  blur: 0,
  grayscale: 0,
  sepia: 0
};

export const SidePanels: React.FC<SidePanelsProps> = ({
  adjustOpen,
  onCloseAdjust,
  adjustments,
  onChangeAdjustments,
  onApplyAdjustmentsPermanently,
  onTransform,
  historyOpen,
  onCloseHistory,
  history,
  historyIndex,
  onSelectHistory,
  textLayers,
  onRemoveTextLayer,
  svgOverlays,
  onRemoveSvgOverlay
}) => {
  if (!adjustOpen && !historyOpen) return null;

  return (
    <aside className="fixed md:static inset-x-0 bottom-0 md:inset-auto z-40 w-full md:w-72 shrink-0 bg-[#1e1f20]/98 md:bg-[#1a1b1d] border-t md:border-t-0 md:border-l border-white/[0.08] flex flex-col max-h-[65dvh] md:max-h-full rounded-t-3xl md:rounded-none shadow-2xl">
      {adjustOpen && (
        <div className="flex flex-col h-full overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/75">Offline Adjustments</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeAdjustments(DEFAULT_ADJ)}
                data-tooltip="Reset sliders"
                aria-label="Reset sliders"
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={onCloseAdjust} className="p-1.5 rounded-lg hover:bg-white/10 text-white/60">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onTransform('rotate90')}
                className="flex flex-col items-center gap-1 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-white/80"
              >
                <RotateCw className="w-4 h-4" /> Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => onTransform('flipH')}
                className="flex flex-col items-center gap-1 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-white/80"
              >
                <FlipHorizontal className="w-4 h-4" /> Flip H
              </button>
              <button
                type="button"
                onClick={() => onTransform('flipV')}
                className="flex flex-col items-center gap-1 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-white/80"
              >
                <FlipVertical className="w-4 h-4" /> Flip V
              </button>
            </div>

            {[
              { key: 'brightness' as const, label: 'Brightness', min: 30, max: 180, unit: '%' },
              { key: 'contrast' as const, label: 'Contrast', min: 30, max: 180, unit: '%' },
              { key: 'saturate' as const, label: 'Saturation', min: 0, max: 200, unit: '%' },
              { key: 'warmth' as const, label: 'Tone / Tint', min: -50, max: 50, unit: '°' },
              { key: 'blur' as const, label: 'Blur', min: 0, max: 12, unit: 'px' },
              { key: 'grayscale' as const, label: 'B&W', min: 0, max: 100, unit: '%' },
              { key: 'sepia' as const, label: 'Vintage Sepia', min: 0, max: 100, unit: '%' }
            ].map((s) => (
              <div key={s.key}>
                <div className="flex justify-between text-xs text-white/75 mb-1">
                  <span>{s.label}</span>
                  <span className="tabular-nums text-white/55">
                    {adjustments[s.key]}
                    {s.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  value={adjustments[s.key]}
                  onChange={(e) => onChangeAdjustments({ ...adjustments, [s.key]: Number(e.target.value) })}
                  className="w-full accent-[#7baaf7]"
                />
              </div>
            ))}
          </div>

          <div className="p-3 border-t border-white/[0.08] pb-safe">
            <button
              type="button"
              onClick={onApplyAdjustmentsPermanently}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#7baaf7] text-[#0d1117] text-xs font-semibold hover:bg-[#93baf9] transition"
            >
              <Check className="w-3.5 h-3.5" /> Bake Adjustments to Version
            </button>
          </div>
        </div>
      )}

      {!adjustOpen && historyOpen && (
        <div className="flex flex-col h-full overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/75">History & Layers</span>
            <button type="button" onClick={onCloseHistory} className="p-1.5 rounded-lg hover:bg-white/10 text-white/60">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 space-y-4 overflow-y-auto flex-1 pb-safe">
            <div>
              <div className="text-[11px] font-medium text-white/50 mb-2">Version Timeline ({history.length})</div>
              {history.length === 0 ? (
                <p className="text-xs text-white/40 py-4 text-center">No versions saved yet.</p>
              ) : (
                <div className="space-y-2">
                  {[...history]
                    .map((item, idx) => ({ item, idx }))
                    .reverse()
                    .map(({ item, idx }) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectHistory(idx)}
                        className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition ${
                          idx === historyIndex
                            ? 'bg-[#7baaf7]/15 border-[#7baaf7]/50'
                            : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]'
                        }`}
                      >
                        <img src={item.dataUrl} alt={item.label} className="w-10 h-10 rounded-lg object-cover bg-black/40 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-white truncate">{item.label}</div>
                          <div className="text-[10px] text-white/50 truncate">{item.provider}</div>
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>

            {textLayers.length > 0 && (
              <div>
                <div className="text-[11px] font-medium text-white/50 mb-2">Text Layers</div>
                <div className="space-y-1.5">
                  {textLayers.map((t) => (
                    <div key={t.id} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/[0.04] text-xs">
                      <span className="truncate text-white/85">{t.text}</span>
                      <button type="button" onClick={() => onRemoveTextLayer(t.id)} className="text-white/50 hover:text-rose-300">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {svgOverlays.length > 0 && (
              <div>
                <div className="text-[11px] font-medium text-white/50 mb-2">Vector / SVG Overlays</div>
                <div className="space-y-1.5">
                  {svgOverlays.map((ov) => (
                    <div key={ov.id} className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/[0.04] text-xs">
                      <span className="truncate text-white/85">{ov.label}</span>
                      <button type="button" onClick={() => onRemoveSvgOverlay(ov.id)} className="text-white/50 hover:text-rose-300">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
