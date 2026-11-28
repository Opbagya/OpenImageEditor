import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Crop,
  Download,
  History,
  Layers,
  MoreHorizontal,
  Plus,
  Redo2,
  Settings,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Undo2,
  ZoomIn,
  ZoomOut,
  FilePlus2,
  Trash2,
  Edit3
} from 'lucide-react';
import type { ToolMode } from '../types';
import { PinterestLogo, GoogleLogo, PexelsLogo, PixabayLogo } from './OnlineSearchModal';

interface TopBarProps {
  projectName: string;
  onRename: (name: string) => void;
  onNewBlank: () => void;
  onUploadBase: () => void;
  onClearCanvas: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoomChange: (z: number | 'fit') => void;
  activeTool: ToolMode;
  onToggleCrop: () => void;
  compareMode: boolean;
  onToggleCompare: () => void;
  canCompare: boolean;
  adjustOpen: boolean;
  onToggleAdjust: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
  serverAvailable?: boolean;
  activeProviderName: string;
  activeProviderConnected: boolean;
  onOpenOnlineSearch?: (source: 'pinterest' | 'google' | 'pexels' | 'pixabay') => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  onRename,
  onNewBlank,
  onUploadBase,
  onClearCanvas,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomChange,
  activeTool,
  onToggleCrop,
  compareMode,
  onToggleCompare,
  canCompare,
  adjustOpen,
  onToggleAdjust,
  historyOpen,
  onToggleHistory,
  onOpenExport,
  onOpenSettings,
  activeProviderName,
  activeProviderConnected,
  onOpenOnlineSearch
}) => {
  const [docMenuOpen, setDocMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(projectName);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNameDraft(projectName);
  }, [projectName]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDocMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const commitName = () => {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    if (trimmed) onRename(trimmed);
    else setNameDraft(projectName);
  };

  return (
    <header
      ref={menuRef}
      className="relative z-30 w-full shrink-0 border-b border-white/[0.06] bg-[#131314]/95 backdrop-blur-md pt-safe"
    >
      {/* DESKTOP TOP BAR (>= 768px) */}
      <div className="hidden md:flex items-center justify-between h-14 px-4 gap-3">
        {/* Left: Brand + Document Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <a
            href="https://openimageeditor.onkars.workers.dev"
            target="_blank"
            rel="noopener noreferrer"
            data-tooltip="Open OpenImageEditor Website"
            className="flex items-center gap-2 shrink-0 rounded-lg px-1 py-0.5 hover:bg-white/[0.06] transition"
          >
            <img src="./icon.svg" alt="OpenImageEditor" className="w-7 h-7 rounded-lg shadow-sm" />
            <span className="text-[15px] font-medium tracking-tight text-white whitespace-nowrap">
              OpenImageEditor
            </span>
          </a>

          <span className="text-white/20 select-none">/</span>

          <div className="relative min-w-0">
            {editingName ? (
              <input
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitName();
                  if (e.key === 'Escape') {
                    setNameDraft(projectName);
                    setEditingName(false);
                  }
                }}
                className="bg-[#28292a] text-sm text-white px-2.5 py-1 rounded-lg border border-[#7baaf7]/50 outline-none w-48"
              />
            ) : (
              <button
                type="button"
                onClick={() => setDocMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-sm text-[#e3e3e3] transition min-w-0"
              >
                <span className="truncate max-w-[180px]">{projectName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-white/60 shrink-0" />
              </button>
            )}

            {docMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-56 rounded-2xl bg-[#1e1f20] border border-white/10 shadow-2xl p-1.5 z-50">
                <button
                  type="button"
                  onClick={() => {
                    setDocMenuOpen(false);
                    setEditingName(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-xl hover:bg-white/[0.07] text-[#e3e3e3]"
                >
                  <Edit3 className="w-3.5 h-3.5 text-white/70" /> Rename image
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocMenuOpen(false);
                    onUploadBase();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-xl hover:bg-white/[0.07] text-[#e3e3e3]"
                >
                  <Plus className="w-3.5 h-3.5 text-white/70" /> Open image file...
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocMenuOpen(false);
                    onNewBlank();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-xl hover:bg-white/[0.07] text-[#e3e3e3]"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-white/70" /> New blank canvas
                </button>
                <div className="my-1 border-t border-white/[0.08]" />
                <button
                  type="button"
                  onClick={() => {
                    setDocMenuOpen(false);
                    onClearCanvas();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-xl hover:bg-white/[0.07] text-[#e3e3e3]"
                >
                  <Trash2 className="w-3.5 h-3.5 text-white/65" /> Reset project
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center Floating Pill Toolbar (Google Pics signature pill) */}
        <div className="flex items-center gap-0.5 bg-[#1e1f20] border border-white/[0.08] rounded-full px-2 py-1 shadow-lg shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            data-tooltip="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo (Ctrl/Cmd+Z)"
            className="p-1.5 rounded-full text-white/80 hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            data-tooltip="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo (Ctrl/Cmd+Shift+Z)"
            className="p-1.5 rounded-full text-white/80 hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-1" />

          <button
            type="button"
            onClick={() => onZoomChange(Math.max(0.25, +(zoom - 0.15).toFixed(2)))}
            data-tooltip="Zoom out"
            aria-label="Zoom out"
            className="p-1.5 rounded-full text-white/80 hover:bg-white/[0.08] transition"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onZoomChange('fit')}
            data-tooltip="Fit to screen"
            className="px-2 py-1 rounded-full text-xs font-medium text-white/85 hover:bg-white/[0.08] tabular-nums whitespace-nowrap"
          >
            {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(4, +(zoom + 0.15).toFixed(2)))}
            data-tooltip="Zoom in"
            aria-label="Zoom in"
            className="p-1.5 rounded-full text-white/80 hover:bg-white/[0.08] transition"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-1" />

          <button
            type="button"
            onClick={onToggleCrop}
            data-tooltip="Crop & aspect ratio"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${
              activeTool === 'crop'
                ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40'
                : 'text-white/85 hover:bg-white/[0.08]'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>Crop</span>
          </button>

          <button
            type="button"
            onClick={onToggleAdjust}
            data-tooltip="Brightness, color & transforms"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${
              adjustOpen
                ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40'
                : 'text-white/85 hover:bg-white/[0.08]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Adjust</span>
          </button>

          {canCompare && (
            <button
              type="button"
              onClick={onToggleCompare}
              data-tooltip="Before / After Split Compare"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition ${
                compareMode
                  ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40'
                  : 'text-white/85 hover:bg-white/[0.08]'
              }`}
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5" />
              <span>Compare</span>
            </button>
          )}
        </div>

        {/* Online Photos & Inspiration: Pinterest, Google, Pexels, Pixabay */}
        {onOpenOnlineSearch && (
          <div className="hidden xl:flex items-center gap-1.5 px-2 py-1 rounded-full bg-[#1e1f20]/90 border border-white/10 shrink-0 shadow-sm">
            {/* Pinterest */}
            <button
              type="button"
              onClick={() => onOpenOnlineSearch('pinterest')}
              data-tooltip="Pinterest Inspiration Tab"
              aria-label="Pinterest"
              className="w-6 h-6 rounded-full flex items-center justify-center transition shadow-sm hover:scale-110 active:scale-95 cursor-pointer overflow-hidden hover:brightness-110"
            >
              <PinterestLogo className="w-5 h-5" />
            </button>
            {/* Google */}
            <button
              type="button"
              onClick={() => onOpenOnlineSearch('google')}
              data-tooltip="Google Images Tab"
              aria-label="Google Images"
              className="w-6 h-6 rounded-full bg-white/95 flex items-center justify-center transition shadow-sm hover:scale-110 active:scale-95 cursor-pointer p-0.5 hover:brightness-105"
            >
              <GoogleLogo className="w-4 h-4" />
            </button>
            {/* Pexels */}
            <button
              type="button"
              onClick={() => onOpenOnlineSearch('pexels')}
              data-tooltip="Pexels Stock Photos Tab"
              aria-label="Pexels"
              className="w-6 h-6 rounded-full flex items-center justify-center transition shadow-sm hover:scale-110 active:scale-95 cursor-pointer overflow-hidden hover:brightness-110"
            >
              <PexelsLogo className="w-5 h-5" />
            </button>
            {/* Pixabay */}
            <button
              type="button"
              onClick={() => onOpenOnlineSearch('pixabay')}
              data-tooltip="Pixabay Assets Tab"
              aria-label="Pixabay"
              className="w-6 h-6 rounded-full flex items-center justify-center transition shadow-sm hover:scale-110 active:scale-95 cursor-pointer overflow-hidden hover:brightness-110"
            >
              <PixabayLogo className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onUploadBase}
            data-tooltip="Open / Replace base image"
            aria-label="Open / Replace base image"
            className="p-2 rounded-full text-white/80 hover:bg-white/[0.08] transition"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            data-tooltip="Download / Export (PNG, JPEG, WebP, SVG, TIFF, ICO, 2K/4K)"
            aria-label="Download / Export"
            className="p-2 rounded-full text-white/80 hover:bg-white/[0.08] transition"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleHistory}
            data-tooltip="Version history & layers"
            aria-label="Version history & layers"
            className={`p-2 rounded-full transition ${
              historyOpen ? 'bg-white/[0.12] text-white' : 'text-white/80 hover:bg-white/[0.08]'
            }`}
          >
            <Layers className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            data-tooltip="AI keys & Settings"
            className="flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full bg-[#1e1f20] hover:bg-[#28292a] border border-white/10 text-xs font-medium text-white/90 transition whitespace-nowrap"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                activeProviderConnected ? 'bg-emerald-400' : 'bg-white/30'
              }`}
            />
            <span className="hidden xl:inline">{activeProviderName}</span>
            <Settings className="w-3.5 h-3.5 text-white/75" />
          </button>
        </div>
      </div>

      {/* MOBILE / ANDROID / iOS COMPACT HEADER (< 768px) */}
      <div className="flex md:hidden items-center justify-between h-12 px-3 gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <a
            href="https://openimageeditor.onkars.workers.dev"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="OpenImageEditor Website"
            className="shrink-0"
          >
            <img src="./icon.svg" alt="OpenImageEditor" className="w-6 h-6 rounded-md" />
          </a>
          <span className="text-sm font-medium text-white truncate min-w-0">{projectName}</span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            className="p-2 rounded-full text-white/85 disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Redo"
            className="p-2 rounded-full text-white/85 disabled:opacity-30"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export"
            className="p-2 rounded-full text-white/85"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings and Agents"
            className="relative p-2 rounded-full text-white/85"
          >
            <Settings className="w-4 h-4" />
            <span
              className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                activeProviderConnected ? 'bg-emerald-400' : 'bg-white/30'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="More tools"
            className="p-2 rounded-full text-white/85"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="absolute right-3 top-12 w-52 rounded-2xl bg-[#1e1f20] border border-white/10 shadow-2xl p-1.5 z-50">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onUploadBase();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl hover:bg-white/[0.07]"
            >
              <Plus className="w-4 h-4" /> Open image file
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onToggleCrop();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl hover:bg-white/[0.07]"
            >
              <Crop className="w-4 h-4" /> Crop & Aspect Ratio
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onToggleAdjust();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl hover:bg-white/[0.07]"
            >
              <SlidersHorizontal className="w-4 h-4" /> Offline Adjustments
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onToggleHistory();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl hover:bg-white/[0.07]"
            >
              <History className="w-4 h-4" /> History & Layers
            </button>
            {canCompare && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onToggleCompare();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl hover:bg-white/[0.07]"
              >
                <SplitSquareHorizontal className="w-4 h-4" /> Before / After
              </button>
            )}
            {onOpenOnlineSearch && (
              <>
                <div className="my-1 border-t border-white/10" />
                <div className="px-3 py-1 text-[10px] font-semibold text-white/45 uppercase tracking-wider">
                  Online Inspiration
                </div>
                <div className="grid grid-cols-4 gap-1 px-2 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenOnlineSearch('pinterest');
                    }}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/[0.08] transition"
                  >
                    <span className="w-7 h-7 rounded-full flex items-center justify-center">
                      <PinterestLogo className="w-6 h-6" />
                    </span>
                    <span className="text-[10px] text-white/75 font-medium">Pinterest</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenOnlineSearch('google');
                    }}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/[0.08] transition"
                  >
                    <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center p-1">
                      <GoogleLogo className="w-5 h-5" />
                    </span>
                    <span className="text-[10px] text-white/75 font-medium">Google</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenOnlineSearch('pexels');
                    }}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/[0.08] transition"
                  >
                    <span className="w-7 h-7 rounded-full flex items-center justify-center">
                      <PexelsLogo className="w-6 h-6" />
                    </span>
                    <span className="text-[10px] text-white/75 font-medium">Pexels</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenOnlineSearch('pixabay');
                    }}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/[0.08] transition"
                  >
                    <span className="w-7 h-7 rounded-full flex items-center justify-center">
                      <PixabayLogo className="w-6 h-6" />
                    </span>
                    <span className="text-[10px] text-white/75 font-medium">Pixabay</span>
                  </button>
                </div>
              </>
            )}
            <div className="my-1 border-t border-white/10" />
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNewBlank();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl hover:bg-white/[0.07]"
            >
              <FilePlus2 className="w-4 h-4" /> New blank canvas
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onClearCanvas();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs text-left rounded-xl text-[#e3e3e3] hover:bg-white/[0.07]"
            >
              <Trash2 className="w-4 h-4 text-white/65" /> Reset project
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
