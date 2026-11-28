import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ExternalLink,
  Plus,
  Search,
  Sparkles,
  X,
  Image as ImageIcon,
  Check,
  Maximize2,
  Minimize2,
  RefreshCw,
  Link2
} from 'lucide-react';

export type OnlineSource = 'pinterest' | 'google' | 'pexels' | 'pixabay';

interface OnlineSearchModalProps {
  open: boolean;
  initialSource?: OnlineSource;
  onClose: () => void;
  onSelectImage: (dataUrlOrHttpUrl: string, asBase?: boolean) => void;
}

interface ImageResult {
  id: string;
  title: string;
  thumbnail: string;
  full: string;
  author?: string;
  source: OnlineSource;
  sourceUrl?: string;
}

// Built-in curated high-res inspirations so window is instantly full of ideas
const CURATED_INSPIRATIONS: Record<OnlineSource, ImageResult[]> = {
  pinterest: [
    {
      id: 'pin-1',
      title: 'Emerald Aurora Borealis Night Sky',
      thumbnail: 'https://images.unsplash.com/photo-1579033461380-adb47c3eb938?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1579033461380-adb47c3eb938?w=1600&auto=format&fit=crop&q=90',
      author: 'Vincent Guth',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=aurora+borealis'
    },
    {
      id: 'pin-2',
      title: 'Cyberpunk Neon City Reflections',
      thumbnail: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?w=1600&auto=format&fit=crop&q=90',
      author: 'Aleksandar Pasaric',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=cyberpunk+aesthetic'
    },
    {
      id: 'pin-3',
      title: 'Minimalist Matte Studio Headphones',
      thumbnail: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=1600&auto=format&fit=crop&q=90',
      author: 'C-Headphones',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=minimalist+product+design'
    },
    {
      id: 'pin-4',
      title: 'Dramatic Moody Mountain Sunset',
      thumbnail: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1600&auto=format&fit=crop&q=90',
      author: 'Bailey Zindel',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=mountain+aesthetic'
    },
    {
      id: 'pin-5',
      title: 'Retro Sunglasses & Vintage Film Grain',
      thumbnail: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=1600&auto=format&fit=crop&q=90',
      author: 'Ethan Robertson',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=vintage+sunglasses+aesthetic'
    },
    {
      id: 'pin-6',
      title: 'Lush Botanical Leaves Dark Mood',
      thumbnail: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=1600&auto=format&fit=crop&q=90',
      author: 'Forest Moods',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=dark+botanical+wallpaper'
    }
  ],
  google: [
    {
      id: 'goog-1',
      title: 'Golden Hour Mountain Lake Landscape',
      thumbnail: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1600&auto=format&fit=crop&q=90',
      author: 'Luka Vovk',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    },
    {
      id: 'goog-2',
      title: 'Modern Architecture Concrete Curve',
      thumbnail: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=1600&auto=format&fit=crop&q=90',
      author: 'Joel Filipe',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    },
    {
      id: 'goog-3',
      title: 'Deep Space Galaxy Nebula Stars',
      thumbnail: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=1600&auto=format&fit=crop&q=90',
      author: 'NASA Starfield',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    },
    {
      id: 'goog-4',
      title: 'Clean Minimal Quartz Textured Surface',
      thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=1600&auto=format&fit=crop&q=90',
      author: 'Texture Studio',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    }
  ],
  pexels: [
    {
      id: 'pex-1',
      title: 'Snowy Pine Forest Trail in Winter',
      thumbnail: 'https://images.unsplash.com/photo-1483921020237-2ff51e8e4b22?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1483921020237-2ff51e8e4b22?w=1600&auto=format&fit=crop&q=90',
      author: 'Pexels Collection',
      source: 'pexels',
      sourceUrl: 'https://www.pexels.com'
    },
    {
      id: 'pex-2',
      title: 'Emerald Green Glowing Lights',
      thumbnail: 'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?w=1600&auto=format&fit=crop&q=90',
      author: 'Night Explorer',
      source: 'pexels',
      sourceUrl: 'https://www.pexels.com'
    },
    {
      id: 'pex-3',
      title: 'Warm Candle Coffee Lifestyle',
      thumbnail: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=1600&auto=format&fit=crop&q=90',
      author: 'Warm Tones',
      source: 'pexels',
      sourceUrl: 'https://www.pexels.com'
    }
  ],
  pixabay: [
    {
      id: 'pix-1',
      title: 'Vibrant Cosmic Galaxy Nebula',
      thumbnail: 'https://images.unsplash.com/photo-1538370965046-79c0d6907d47?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1538370965046-79c0d6907d47?w=1600&auto=format&fit=crop&q=90',
      author: 'Pixabay Artist',
      source: 'pixabay',
      sourceUrl: 'https://pixabay.com'
    },
    {
      id: 'pix-2',
      title: 'Golden Sunset Ocean Horizon',
      thumbnail: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&auto=format&fit=crop&q=90',
      author: 'Ocean Vibes',
      source: 'pixabay',
      sourceUrl: 'https://pixabay.com'
    },
    {
      id: 'pix-3',
      title: 'Atmospheric Foggy Forest Dawn',
      thumbnail: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1600&auto=format&fit=crop&q=90',
      author: 'Morning Pine',
      source: 'pixabay',
      sourceUrl: 'https://pixabay.com'
    }
  ]
};

const SUGGESTIONS = [
  'Aurora Borealis',
  'Cyberpunk Neon',
  'Retro Sunglasses',
  'Moody Mountain',
  'Studio Product',
  'Golden Hour',
  'Minimalist Texture',
  'Dark Botanical',
  'Sunset Beach'
];

export const OnlineSearchModal: React.FC<OnlineSearchModalProps> = ({
  open,
  initialSource = 'pinterest',
  onClose,
  onSelectImage
}) => {
  const [source, setSource] = useState<OnlineSource>(initialSource);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ImageResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pastedUrl, setPastedUrl] = useState('');
  const [addedId, setAddedId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setSource(initialSource);
      setResults(CURATED_INSPIRATIONS[initialSource] || CURATED_INSPIRATIONS.pinterest);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [open, initialSource]);

  const searchOpenverse = useCallback(async (searchQuery: string, currentSource: OnlineSource) => {
    if (!searchQuery.trim()) {
      setResults(CURATED_INSPIRATIONS[currentSource] || CURATED_INSPIRATIONS.pinterest);
      return;
    }
    setIsLoading(true);
    try {
      const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(searchQuery)}&page_size=20`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Search failed');
      const data = await res.json();
      const list: ImageResult[] = (data.results || []).map((r: { id: string; title: string; url: string; creator?: string; foreign_landing_url?: string }) => ({
        id: r.id,
        title: r.title || searchQuery,
        thumbnail: r.url,
        full: r.url,
        author: r.creator || 'Community Creator',
        source: currentSource,
        sourceUrl: r.foreign_landing_url || ''
      }));
      setResults(list.length > 0 ? list : CURATED_INSPIRATIONS[currentSource]);
    } catch {
      // Fallback filter on curated list
      const fallback = CURATED_INSPIRATIONS[currentSource].filter((i) =>
        i.title.toLowerCase().includes(searchQuery.toLowerCase())
      );
      setResults(fallback.length > 0 ? fallback : CURATED_INSPIRATIONS[currentSource]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSourceChange = (s: OnlineSource) => {
    setSource(s);
    if (query.trim()) {
      searchOpenverse(query, s);
    } else {
      setResults(CURATED_INSPIRATIONS[s] || CURATED_INSPIRATIONS.pinterest);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    searchOpenverse(query, source);
  };

  const handleAdd = (img: ImageResult, asBase = false) => {
    setAddedId(img.id);
    onSelectImage(img.full, asBase);
    setTimeout(() => setAddedId(null), 1800);
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedUrl.trim()) return;
    onSelectImage(pastedUrl.trim(), false);
    setPastedUrl('');
  };

  const getSourceWebUrl = () => {
    const q = encodeURIComponent(query || 'inspiration');
    if (source === 'pinterest') return `https://www.pinterest.com/search/pins/?q=${q}`;
    if (source === 'google') return `https://www.google.com/search?tbm=isch&q=${q}`;
    if (source === 'pexels') return `https://www.pexels.com/search/${q}/`;
    return `https://pixabay.com/images/search/${q}/`;
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-end sm:items-center justify-end sm:justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      {/* Curved-edge Mobile/Desktop floating window matching Google Pics dark mode */}
      <div
        className={`w-full ${
          isExpanded ? 'max-w-4xl h-[92dvh]' : 'max-w-xl h-[84dvh]'
        } rounded-t-[32px] sm:rounded-[32px] bg-[#161719]/98 border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden transition-all duration-200`}
      >
        {/* Header with Source Tabs & Controls */}
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.08] bg-[#1a1b1e] shrink-0">
          {/* Source Logos */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {/* Pinterest */}
            <button
              type="button"
              onClick={() => handleSourceChange('pinterest')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                source === 'pinterest'
                  ? 'bg-[#e60023] text-white shadow-md shadow-[#e60023]/30'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/75'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white text-[#e60023] font-black text-[10px] flex items-center justify-center leading-none">
                P
              </span>
              <span>Pinterest</span>
            </button>

            {/* Google */}
            <button
              type="button"
              onClick={() => handleSourceChange('google')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                source === 'google'
                  ? 'bg-white text-[#202124] shadow-md'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/75'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-[#4285f4] text-white font-black text-[10px] flex items-center justify-center leading-none">
                G
              </span>
              <span>Google</span>
            </button>

            {/* Pexels */}
            <button
              type="button"
              onClick={() => handleSourceChange('pexels')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                source === 'pexels'
                  ? 'bg-[#05a081] text-white shadow-md shadow-[#05a081]/30'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/75'
              }`}
            >
              <span className="w-4 h-4 rounded-md bg-white text-[#05a081] font-black text-[10px] flex items-center justify-center leading-none">
                P
              </span>
              <span>Pexels</span>
            </button>

            {/* Pixabay */}
            <button
              type="button"
              onClick={() => handleSourceChange('pixabay')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                source === 'pixabay'
                  ? 'bg-[#00ab6b] text-white shadow-md shadow-[#00ab6b]/30'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/75'
              }`}
            >
              <span className="w-4 h-4 rounded-md bg-white text-[#00ab6b] font-black text-[9px] flex items-center justify-center leading-none">
                Px
              </span>
              <span>Pixabay</span>
            </button>
          </div>

          {/* Window Action controls */}
          <div className="flex items-center gap-1 shrink-0">
            <a
              href={getSourceWebUrl()}
              target="_blank"
              rel="noopener noreferrer"
              data-tooltip={`Open in ${source}`}
              aria-label={`Open in ${source}`}
              className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/[0.08] transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="hidden sm:inline-flex p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/[0.08] transition"
              data-tooltip={isExpanded ? 'Compact view' : 'Expand view'}
              aria-label="Toggle size"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close online image browser"
              className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/[0.08] transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar + Quick Suggestions */}
        <div className="p-3.5 space-y-2 border-b border-white/[0.06] bg-[#18191b] shrink-0">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 text-white/40 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${source === 'pinterest' ? 'Pinterest inspiration' : source === 'google' ? 'Google Images' : source}... (or drag photo onto canvas)`}
              className="w-full pl-10 pr-20 py-2.5 rounded-2xl bg-black/40 border border-white/10 text-xs text-white placeholder-white/40 focus:outline-none focus:border-[#7baaf7] transition"
            />
            <button
              type="submit"
              disabled={isLoading}
              className="absolute right-1.5 px-3 py-1.5 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold transition flex items-center gap-1.5"
            >
              {isLoading ? <RefreshCw className="w-3 h-3 animate-spin" /> : <span>Search</span>}
            </button>
          </form>

          {/* Instant Inspiration Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            <span className="text-[10px] text-white/45 flex items-center gap-1 shrink-0">
              <Sparkles className="w-3 h-3 text-[#9dc0fa]" />
              Inspo:
            </span>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setQuery(s);
                  searchOpenverse(s, source);
                }}
                className="px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-[11px] text-white/75 whitespace-nowrap transition"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Results Masonry Grid (with Drag & Drop + Add to Canvas) */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          <div className="flex items-center justify-between text-[11px] text-white/55 px-1">
            <span>
              💡 <strong>Drag any photo</strong> directly onto the canvas, or click <strong>+ Attach</strong>
            </span>
            <span className="text-[10px]">{results.length} photos</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {results.map((img) => {
              const wasAdded = addedId === img.id;
              return (
                <div
                  key={img.id}
                  draggable={true}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-oie-image', img.full);
                    e.dataTransfer.setData('text/uri-list', img.full);
                    e.dataTransfer.setData('text/plain', img.full);
                  }}
                  className="group relative rounded-2xl overflow-hidden bg-black/40 border border-white/10 hover:border-[#7baaf7]/60 transition shadow-md cursor-grab active:cursor-grabbing flex flex-col justify-between"
                >
                  <img
                    src={img.thumbnail}
                    alt={img.title}
                    loading="lazy"
                    className="w-full aspect-[4/5] object-cover group-hover:scale-[1.02] transition duration-200"
                  />

                  {/* Gradient Overlay & Actions */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition p-2.5 flex flex-col justify-between pointer-events-none group-hover:pointer-events-auto">
                    <div className="flex justify-end">
                      {img.sourceUrl && (
                        <a
                          href={img.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-tooltip="View source"
                          className="p-1.5 rounded-full bg-black/60 text-white/80 hover:text-white"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-white line-clamp-1 leading-snug">{img.title}</div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleAdd(img, false)}
                          className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-[11px] font-semibold transition shadow-sm"
                        >
                          {wasAdded ? <Check className="w-3 h-3 text-emerald-900" /> : <Plus className="w-3 h-3" />}
                          <span>{wasAdded ? 'Added' : 'Attach'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdd(img, true)}
                          data-tooltip="Set as canvas background"
                          className="p-1 rounded-xl bg-white/[0.15] hover:bg-white/[0.25] text-white text-[10px] font-medium"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Direct Link / Pin URL input at bottom */}
          <form
            onSubmit={handlePasteSubmit}
            className="mt-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center gap-2"
          >
            <Link2 className="w-4 h-4 text-white/40 shrink-0" />
            <input
              type="url"
              value={pastedUrl}
              onChange={(e) => setPastedUrl(e.target.value)}
              placeholder="Or paste any direct photo / Pinterest image link here..."
              className="flex-1 bg-transparent text-xs text-white placeholder-white/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!pastedUrl.trim()}
              className="px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-xs font-medium text-white disabled:opacity-40 transition"
            >
              Add
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
