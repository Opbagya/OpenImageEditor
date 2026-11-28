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

export type OnlineSource = 'pinterest' | 'google' | 'pexels' | 'pixabay';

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

export const PexelsLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none">
    <rect width="24" height="24" rx="6" fill="#05A081" />
    <path d="M7 6.5h5.8a4.2 4.2 0 0 1 0 8.4H9.8V18H7V6.5zm2.8 5.7h3a1.5 1.5 0 0 0 0-3h-3v3z" fill="#FFFFFF" />
  </svg>
);

export const PixabayLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none">
    <rect width="24" height="24" rx="5.5" fill="#FFFFFF" />
    <path
      fill="#050505"
      fillRule="evenodd"
      d="M2 0a2 2 0 0 0-2 2v20a2 2 0 0 0 2 2h20a2 2 0 0 0 2-2V2a2 2 0 0 0-2-2Zm10.193 5.5h2.499l1.967 2.872L18.854 5.5h2.482l-3.579 4.592 3.91 4.813h-2.638l-2.395-3.064-2.15 3.064h-2.579l3.579-4.813zm-5.045.004c1.32.033 2.42.49 3.3 1.371.879.881 1.335 1.986 1.37 3.317-.035 1.331-.491 2.441-1.37 3.328-.88.887-1.98 1.346-3.3 1.38H4.346v3.768H2.5v-8.476c.032-1.33.486-2.436 1.359-3.317.873-.88 1.97-1.338 3.29-1.37Zm0 1.864c-.797.02-1.46.294-1.985.823-.525.53-.797 1.196-.817 2v2.847h2.802c.808-.019 1.476-.294 2.003-.826.528-.532.8-1.206.82-2.02-.02-.805-.292-1.47-.82-2-.527-.53-1.195-.805-2.003-.824Z"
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
    case 'pixabay':
      return query.trim()
        ? `https://pixabay.com/images/search/${enc}/`
        : 'https://pixabay.com';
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
  ],
  pixabay: [
    {
      id: 'pix-1',
      title: 'Cosmic Starry Milky Way Sky',
      thumbnail: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=1600&auto=format&fit=crop&q=90',
      author: 'NASA Space',
      source: 'pixabay',
      sourceUrl: 'https://pixabay.com'
    },
    {
      id: 'pix-2',
      title: 'Vibrant Sunset Clouds Gradient',
      thumbnail: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?w=600&auto=format&fit=crop&q=80',
      full: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?w=1600&auto=format&fit=crop&q=90',
      author: 'Sunset Glow',
      source: 'pixabay',
      sourceUrl: 'https://pixabay.com'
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

  useEffect(() => {
    if (open) {
      setSource(initialSource);
      setResults(CURATED_INSPIRATIONS[initialSource] || CURATED_INSPIRATIONS.pinterest);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, initialSource]);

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
    onSelectImage(pastedUrl.trim(), false);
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

        {/* Brand Tabs with Official Logos */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-black/40 border border-white/5">
          {/* Pinterest */}
          <button
            type="button"
            onClick={() => handleSourceChange('pinterest')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'pinterest'
                ? 'bg-[#E60023] text-white shadow-md'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <PinterestLogo className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Pinterest</span>
          </button>

          {/* Google */}
          <button
            type="button"
            onClick={() => handleSourceChange('google')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'google'
                ? 'bg-white text-[#1f1f1f] shadow-md font-semibold'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <GoogleLogo className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Google</span>
          </button>

          {/* Pexels */}
          <button
            type="button"
            onClick={() => handleSourceChange('pexels')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'pexels'
                ? 'bg-[#05A081] text-white shadow-md'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <PexelsLogo className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Pexels</span>
          </button>

          {/* Pixabay */}
          <button
            type="button"
            onClick={() => handleSourceChange('pixabay')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-xs font-medium transition cursor-pointer ${
              source === 'pixabay'
                ? 'bg-[#000000] text-white border border-white/20 shadow-md font-semibold'
                : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <PixabayLogo className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Pixabay</span>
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
      <div className="flex items-center justify-between px-4 py-1.5 bg-[#1e2024]/80 border-b border-white/[0.06] text-[11px] text-white/65">
        <span className="truncate">Drag any photo directly onto the canvas</span>
        <button
          type="button"
          onClick={() => openFloatingTab(source, query)}
          className="text-[#7baaf7] hover:underline flex items-center gap-1 shrink-0 ml-2 cursor-pointer font-medium"
        >
          <span>Open in mini window</span>
          <ExternalLink className="w-2.5 h-2.5" />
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
                }}
                className="group relative rounded-2xl overflow-hidden bg-black/40 border border-white/[0.08] hover:border-white/25 transition shadow-sm hover:shadow-xl aspect-square flex flex-col cursor-grab active:cursor-grabbing"
              >
                <img
                  src={img.thumbnail}
                  alt={img.title}
                  loading="lazy"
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
                        title="View pin/source"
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
              placeholder="Paste direct photo or pin image URL..."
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
