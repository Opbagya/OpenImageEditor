import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ExternalLink,
  Plus,
  Search,
  Sparkles,
  X,
  Image as ImageIcon,
  Check,
  RotateCw,
  Link2
} from 'lucide-react';

export type OnlineSource = 'pinterest' | 'google' | 'pexels';

interface OnlineSearchModalProps {
  open: boolean;
  initialSource?: OnlineSource;
  onClose: () => void;
  onSelectImage: (dataUrlOrHttpUrl: string, asBase?: boolean) => void;
}

export interface ImageResult {
  id: string;
  title: string;
  thumbnail: string;
  full: string;
  author?: string;
  source: OnlineSource;
  sourceUrl?: string;
}

// Extract and clean image URLs from drag-and-drop payloads
export function cleanImageUrl(rawUrl: string): string {
  let url = rawUrl.trim();
  url = url.replace(/&amp;/g, '&');

  // Google Images redirect: https://www.google.com/imgres?imgurl=https%3A%2F%2F...
  if (url.includes('google.') && url.includes('imgurl=')) {
    const m = url.match(/[?&]imgurl=([^&]+)/);
    if (m?.[1]) {
      try {
        return decodeURIComponent(m[1]);
      } catch {}
    }
  }

  // Bing Images redirect: ...&mediaurl=https%3A%2F%2F...
  if (url.includes('mediaurl=')) {
    const m = url.match(/[?&]mediaurl=([^&]+)/);
    if (m?.[1]) {
      try {
        return decodeURIComponent(m[1]);
      } catch {}
    }
  }

  return url;
}

export function extractImageUrlFromDrop(dataTransfer: DataTransfer): string | null {
  // 1. Custom app payload
  const oie = dataTransfer.getData('application/x-oie-image');
  if (oie) return cleanImageUrl(oie);

  // 2. Check text/html for <img src="...">
  const html = dataTransfer.getData('text/html');
  if (html) {
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match?.[1]) {
      return cleanImageUrl(match[1]);
    }
  }

  // 3. Check uri-list or text/plain
  const raw = dataTransfer.getData('text/uri-list') || dataTransfer.getData('text/plain');
  if (raw) {
    return cleanImageUrl(raw);
  }

  return null;
}

// Authentic brand SVG logos
export const PinterestLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="12" fill="#E60023" />
    <path
      fill="#FFFFFF"
      d="M12.017 3.5c-4.694 0-8.5 3.806-8.5 8.5 0 3.593 2.235 6.666 5.394 7.915-.075-.672-.142-1.704.03-2.438.155-.664.997-4.225.997-4.225s-.255-.51-.255-1.264c0-1.185.687-2.07 1.542-2.07.727 0 1.078.546 1.078 1.2 0 .73-.465 1.824-.706 2.837-.2.848.425 1.54 1.262 1.54 1.515 0 2.68-1.597 2.68-3.902 0-2.04-1.466-3.466-3.56-3.466-2.424 0-3.847 1.818-3.847 3.696 0 .732.282 1.518.634 1.944.07.085.08.16.059.246-.064.267-.208.847-.236.965-.037.156-.123.189-.285.114-1.065-.496-1.73-2.052-1.73-3.303 0-2.688 1.953-5.158 5.63-5.158 2.956 0 5.253 2.106 5.253 4.922 0 2.937-1.851 5.3-4.42 5.3-.863 0-1.674-.449-1.952-.979l-.531 2.026c-.192.74-.712 1.668-1.06 2.233.799.247 1.644.381 2.52.381 4.694 0 8.5-3.806 8.5-8.5 0-4.694-3.806-8.5-8.5-8.5z"
    />
  </svg>
);

export const GoogleLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24">
    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.13C3.26 21.41 7.34 24 12 24z" />
    <path fill="#FBBC05" d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.57H1.25C.45 8.16 0 9.98 0 12c0 2.02.45 3.84 1.25 5.43l4.03-3.14z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.59 1.25 6.57l4.03 3.14c.95-2.83 3.6-4.96 6.72-4.96z" />
  </svg>
);

// Official Pexels logo from user reference image inlined so it never fails on subpaths or offline
export const PEXELS_ICON_DATA_URL = "data:image/png;base64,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";

export const PexelsLogo: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg
    viewBox="0 0 256 256"
    className={`${className} shrink-0 select-none overflow-hidden rounded-[24%]`}
    fill="none"
  >
    <rect width="256" height="256" fill="#191919" />
    <path
      d="M 0 157.5 H 146.5 A 48.5 48.5 0 1 0 97.5 109 V 256"
      stroke="#FFFFFF"
      strokeWidth="32"
      strokeLinecap="square"
      fill="none"
    />
  </svg>
);

export const getSourceWebUrl = (source: OnlineSource, query = '') => {
  const enc = encodeURIComponent(query.trim() || 'aesthetic wallpaper photography');
  switch (source) {
    case 'pinterest':
      return query.trim()
        ? `https://www.pinterest.com/search/pins/?q=${enc}`
        : 'https://www.pinterest.com/today/';
    case 'google':
      return query.trim()
        ? `https://www.google.com/search?tbm=isch&q=${enc}`
        : 'https://images.google.com';
    case 'pexels':
      return query.trim()
        ? `https://www.pexels.com/search/${enc}/`
        : 'https://www.pexels.com';
  }
};

export const openFloatingTab = (source: OnlineSource, query = '') => {
  const url = getSourceWebUrl(source, query);
  const width = 520;
  const height = 740;
  const left = Math.max(20, window.screen.width - width - 24);
  const top = 70;
  window.open(
    url,
    `OIE_Tab_${source}`,
    `width=${width},height=${height},left=${left},top=${top},popup=1,location=yes,status=no,resizable=yes,scrollbars=yes`
  );
};

// Rich default inspirations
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
      title: 'Retro Sunglasses & Summer Aesthetic',
      thumbnail: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=1600&auto=format&fit=crop&q=90',
      author: 'Ethan Robertson',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=vintage+sunglasses+aesthetic'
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
      title: 'Minimalist Matte Studio Headphones',
      thumbnail: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=1600&auto=format&fit=crop&q=90',
      author: 'C-Headphones',
      source: 'pinterest',
      sourceUrl: 'https://www.pinterest.com/search/pins/?q=minimalist+product+design'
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
      title: 'Classic Vintage Aviator Sunglasses',
      thumbnail: 'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?w=1600&auto=format&fit=crop&q=90',
      author: 'Aviator Vintage',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    },
    {
      id: 'goog-3',
      title: 'Neon Tokyo Alleyway at Night',
      thumbnail: 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?w=1600&auto=format&fit=crop&q=90',
      author: 'Masashi Wakui',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    },
    {
      id: 'goog-4',
      title: 'Desert Dunes at Twilight',
      thumbnail: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=1600&auto=format&fit=crop&q=90',
      author: 'Jeremy Bishop',
      source: 'google',
      sourceUrl: 'https://images.google.com'
    }
  ],
  pexels: [
    {
      id: 'pex-1',
      title: 'Tropical Ocean Waves & Foam',
      thumbnail: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&auto=format&fit=crop&q=90',
      author: 'Sean Oulashin',
      source: 'pexels',
      sourceUrl: 'https://www.pexels.com'
    },
    {
      id: 'pex-2',
      title: 'Urban Street Style & Sunglasses',
      thumbnail: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1600&auto=format&fit=crop&q=90',
      author: 'Aiony Haust',
      source: 'pexels',
      sourceUrl: 'https://www.pexels.com'
    },
    {
      id: 'pex-3',
      title: 'Misty Pine Forest Trail',
      thumbnail: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1600&auto=format&fit=crop&q=90',
      author: 'David Vig',
      source: 'pexels',
      sourceUrl: 'https://www.pexels.com'
    }
  ]
};

const SUGGESTED_TAGS = [
  'Retro Sunglasses',
  'Aurora Borealis',
  'Cyberpunk Neon',
  'Moody Mountain',
  'Studio Portrait',
  'Tokyo Street',
  'Minimalist Product',
  'Sunset Ocean'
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
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchLiveImages = useCallback(async (searchQuery: string, currentSource: OnlineSource) => {
    if (!searchQuery.trim()) {
      setResults(CURATED_INSPIRATIONS[currentSource] || CURATED_INSPIRATIONS.pinterest);
      return;
    }
    setIsLoading(true);
    const trimmed = searchQuery.trim();

    try {
      // 1. Try Openverse search
      const openverseUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(trimmed)}&page_size=24`;
      const res = await fetch(openverseUrl);
      if (res.ok) {
        const data = await res.json();
        const list: ImageResult[] = (data.results || []).map((r: { id: string; title: string; url: string; creator?: string; foreign_landing_url?: string }) => ({
          id: `ov-${r.id}`,
          title: r.title || trimmed,
          thumbnail: r.url,
          full: r.url,
          author: r.creator || 'Community Creator',
          source: currentSource,
          sourceUrl: r.foreign_landing_url || ''
        }));
        if (list.length >= 3) {
          setResults(list);
          setIsLoading(false);
          return;
        }
      }
    } catch {
      // Openverse failed or CORS restricted, proceed to Wikimedia
    }

    try {
      // 2. Multi-tier fallback: Wikimedia Commons high-res images
      const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(trimmed)}&gsrnamespace=6&gsrlimit=20&prop=pageimages|imageinfo&iiprop=url&pithumbsize=600&format=json&origin=*`;
      const wikiRes = await fetch(wikiUrl);
      if (wikiRes.ok) {
        const data = await wikiRes.json();
        const pages = Object.values(data?.query?.pages || {}) as Array<{
          pageid: number;
          title: string;
          thumbnail?: { source: string };
          imageinfo?: Array<{ url: string }>;
        }>;
        const wikiList: ImageResult[] = pages
          .map((p) => {
            const thumb = p.thumbnail?.source || p.imageinfo?.[0]?.url;
            const full = p.imageinfo?.[0]?.url || thumb;
            return {
              id: `wiki-${p.pageid}`,
              title: p.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' '),
              thumbnail: thumb || '',
              full: full || '',
              author: 'Wikimedia Commons',
              source: currentSource,
              sourceUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`
            };
          })
          .filter((i) => Boolean(i.thumbnail));

        if (wikiList.length > 0) {
          setResults(wikiList);
          setIsLoading(false);
          return;
        }
      }
    } catch {
      // proceed to curated fallback
    }

    // 3. Fallback: filter curated or return default
    const fallback = (CURATED_INSPIRATIONS[currentSource] || CURATED_INSPIRATIONS.pinterest).filter((i) =>
      i.title.toLowerCase().includes(trimmed.toLowerCase())
    );
    setResults(fallback.length > 0 ? fallback : (CURATED_INSPIRATIONS[currentSource] || CURATED_INSPIRATIONS.pinterest));
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      setSource(initialSource);
      if (query.trim()) {
        fetchLiveImages(query, initialSource);
      } else {
        setResults(CURATED_INSPIRATIONS[initialSource] || CURATED_INSPIRATIONS.pinterest);
      }
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, initialSource, fetchLiveImages]);

  // Debounced live search: searches automatically as user types without requiring manual click
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      if (query.trim()) {
        fetchLiveImages(query, source);
      } else {
        setResults(CURATED_INSPIRATIONS[source] || CURATED_INSPIRATIONS.pinterest);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, source, open, fetchLiveImages]);

  const handleSourceChange = (s: OnlineSource) => {
    setSource(s);
    if (query.trim()) {
      fetchLiveImages(query, s);
    } else {
      setResults(CURATED_INSPIRATIONS[s] || CURATED_INSPIRATIONS.pinterest);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchLiveImages(query, source);
  };

  const handleAdd = (img: ImageResult, asBase = false) => {
    setAddedId(img.id);
    onSelectImage(img.full, asBase);
    setTimeout(() => setAddedId(null), 1800);
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedUrl.trim()) return;
    onSelectImage(cleanImageUrl(pastedUrl.trim()), false);
    setPastedUrl('');
  };

  if (!open) return null;

  return (
    /* RIGHT-SIDE DOCKED / FLOATING CURVED TAB (Just like offline tools!) */
    <aside
      role="dialog"
      aria-label="Online Inspiration Tab"
      className="fixed right-3 top-16 bottom-20 z-40 flex flex-col w-[380px] sm:w-[440px] max-w-[calc(100vw-24px)] rounded-[28px] border border-white/10 bg-[#161719]/98 backdrop-blur-2xl shadow-2xl overflow-hidden transition-all duration-200 select-none animate-in slide-in-from-right-4"
    >
      {/* Top Header & Source Switcher Tabs */}
      <div className="flex flex-col border-b border-white/10 bg-[#1a1b1d]/90 px-4 pt-3.5 pb-2.5 gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-white/90 tracking-tight">Online Inspiration</span>
            <span className="text-[10px] font-medium text-white/40 uppercase tracking-wider">Tab</span>
          </div>
          <div className="flex items-center gap-1.5">
            {/* Launch Native Floating Curved Tab */}
            <button
              type="button"
              onClick={() => openFloatingTab(source, query)}
              title="Open full interactive website in a native curved floating window"
              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/85 text-[11px] font-medium transition cursor-pointer"
            >
              <ExternalLink className="w-3 h-3 text-white/70" />
              <span>Launch Tab</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3 Brand Tabs with Official Logos (Pinterest, Google, Pexels) */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-black/40 border border-white/5">
          {/* Pinterest */}
          <button
            type="button"
            onClick={() => handleSourceChange('pinterest')}
            className={`flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'pinterest'
                ? 'bg-[#E60023] text-white shadow-md'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <PinterestLogo className="w-4 h-4 shrink-0" />
            <span className="font-semibold">Pinterest</span>
          </button>

          {/* Google */}
          <button
            type="button"
            onClick={() => handleSourceChange('google')}
            className={`flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'google'
                ? 'bg-white text-[#1f1f1f] shadow-md font-semibold'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <GoogleLogo className="w-4 h-4 shrink-0" />
            <span className="font-semibold">Google</span>
          </button>

          {/* Pexels */}
          <button
            type="button"
            onClick={() => handleSourceChange('pexels')}
            className={`flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'pexels'
                ? 'bg-[#05A081] text-white shadow-md'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <PexelsLogo className="w-4 h-4 shrink-0" />
            <span className="font-semibold">Pexels</span>
          </button>
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="px-4 pt-3 pb-2 border-b border-white/[0.06] bg-[#141517]">
        <form onSubmit={handleSearchSubmit} className="relative flex items-center">
          <Search className="w-4 h-4 text-white/40 absolute left-3 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${source === 'pinterest' ? 'Pinterest pins' : source === 'google' ? 'Google Images' : source}...`}
            className="w-full pl-9 pr-20 py-2 rounded-full bg-white/[0.06] border border-white/10 text-white placeholder-white/35 text-xs focus:outline-none focus:border-[#7baaf7] transition"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="absolute right-1 px-3 py-1 rounded-full bg-[#7baaf7] hover:bg-[#8ab4f8] text-[#0d1117] text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
          </button>
        </form>

        {/* Quick Inspo Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-2 no-scrollbar">
          <Sparkles className="w-3 h-3 text-[#fdd663] shrink-0" />
          {SUGGESTED_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setQuery(tag);
                fetchLiveImages(tag, source);
              }}
              className="text-[11px] whitespace-nowrap px-2.5 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white transition cursor-pointer"
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Floating browser extension preview banner */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#1e2024]/90 border-b border-white/[0.08] text-[11px] text-white/75 shrink-0">
        <span className="truncate">Drag photo to canvas, or:</span>
        <button
          type="button"
          onClick={() => openFloatingTab(source, query)}
          className="text-[#7baaf7] hover:text-[#9dc0fa] flex items-center gap-1.5 shrink-0 ml-2 cursor-pointer font-semibold bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1 rounded-xl transition"
        >
          <span>Open live {source}</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      {/* Image Results Scroll Grid */}
      <div className="flex-1 overflow-y-auto p-3 overscroll-contain">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-white/40">
            <RotateCw className="w-6 h-6 animate-spin text-[#7baaf7]" />
            <span className="text-xs">Fetching real {source} inspirations...</span>
          </div>
        ) : results.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-2 text-white/40 text-center px-4">
            <ImageIcon className="w-8 h-8 opacity-40" />
            <p className="text-xs">No photos found for "{query}".</p>
            <button
              type="button"
              onClick={() => openFloatingTab(source, query)}
              className="mt-2 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white transition flex items-center gap-1.5 cursor-pointer"
            >
              <span>Search live {source} instead</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {results.map((img) => (
              <div
                key={img.id}
                draggable={true}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', img.full);
                  e.dataTransfer.setData('application/x-oie-image', img.full);
                  e.dataTransfer.setData('text/uri-list', img.full);
                  e.dataTransfer.setData('text/html', `<img src="${img.full}" alt="${img.title}"/>`);
                }}
                className="group relative rounded-2xl overflow-hidden bg-black/40 border border-white/[0.08] hover:border-white/25 transition shadow-sm hover:shadow-xl aspect-square flex flex-col cursor-grab active:cursor-grabbing"
              >
                <img
                  src={img.thumbnail}
                  alt={img.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-300 pointer-events-none"
                />

                {/* Hover Action Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-2 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium text-white/80 line-clamp-1 max-w-[70%]">
                      {img.title}
                    </span>
                    {img.sourceUrl && (
                      <a
                        href={img.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="View source"
                        className="w-6 h-6 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center backdrop-blur-sm transition"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAdd(img, false)}
                      className="flex-1 py-1.5 px-2 rounded-xl bg-[#7baaf7] hover:bg-[#8ab4f8] text-[#0d1117] text-[11px] font-bold flex items-center justify-center gap-1 shadow transition cursor-pointer"
                    >
                      {addedId === img.id ? (
                        <>
                          <Check className="w-3 h-3" /> Attached
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3" /> Attach
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdd(img, true)}
                      title="Set as Canvas Background Image"
                      className="py-1.5 px-2 rounded-xl bg-black/75 hover:bg-black text-white text-[10px] font-medium border border-white/20 transition cursor-pointer"
                    >
                      Base
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Link Paste / Direct Web Input */}
      <div className="p-3 border-t border-white/[0.08] bg-[#141517]">
        <form onSubmit={handlePasteSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Link2 className="w-3.5 h-3.5 text-white/35 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              value={pastedUrl}
              onChange={(e) => setPastedUrl(e.target.value)}
              placeholder="Paste direct photo link..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-white placeholder-white/30 text-xs focus:outline-none focus:border-[#7baaf7]"
            />
          </div>
          <button
            type="submit"
            disabled={!pastedUrl.trim()}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium disabled:opacity-40 transition cursor-pointer"
          >
            Add
          </button>
        </form>
      </div>
    </aside>
  );
};
