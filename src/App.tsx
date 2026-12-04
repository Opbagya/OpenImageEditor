import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { CanvasStage } from './components/CanvasStage';
import { PromptBar } from './components/PromptBar';
import { SettingsModal, DEFAULT_AGENTS } from './components/SettingsModal';
import { WelcomeSetupModal } from './components/WelcomeSetupModal';
import { ExportModal } from './components/ExportModal';
import { OnlineSearchModal, cleanImageUrl, openFloatingTab, type OnlineSource } from './components/OnlineSearchModal';
import { SidePanels } from './components/SidePanels';
import { FastTooltip } from './components/FastTooltip';
import type {
  Adjustments,
  AgentInfo,
  AttachmentItem,
  BBox,
  CropRect,
  DetectedObject,
  EditRegion,
  HistoryVersion,
  Point,
  ProjectState,
  ProvidersState,
  QueuedEdit,
  SvgOverlayLayer,
  ToolMode
} from './types';
import { createBlankCanvasDataUrl, loadImageAnyFormat } from './utils/imageFormats';
import {
  cropFaceReferencesFromBase,
  flattenCompositeToDataUrl,
  generateMaskAndAnnotatedImages,
  preserveFacesAndUneditedPixels
} from './utils/canvasMath';
import {
  activateProvider,
  checkLocalStudio,
  detectObjectsWithAi,
  fetchAgentBridgeInfo,
  fetchProvidersState,
  loadSavedProject,
  persistProject,
  runAiEdit,
  saveLanPin,
  saveProvider
} from './utils/studioClient';

const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  warmth: 0,
  blur: 0,
  grayscale: 0,
  sepia: 0
};

const EMPTY_PROJECT: ProjectState = {
  id: 'default',
  name: 'Untitled image',
  updatedAt: Date.now(),
  canvasWidth: 1024,
  canvasHeight: 1024,
  baseImageDataUrl: null,
  attachments: [],
  regions: [],
  textLayers: [],
  svgOverlays: [],
  queue: [],
  history: [],
  historyIndex: -1,
  adjustments: DEFAULT_ADJUSTMENTS
};

export function App() {
  const [serverAvailable, setServerAvailable] = useState(false);
  const [requiresPin, setRequiresPin] = useState(false);
  const [pinEntry, setPinEntry] = useState('');

  const [project, setProject] = useState<ProjectState>(EMPTY_PROJECT);
  const [providersState, setProvidersState] = useState<ProvidersState | null>(null);

  const [activeTool, setActiveTool] = useState<ToolMode>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);
  const [showInstallHint, setShowInstallHint] = useState(() => {
    try {
      const isStandalone =
        window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone);
      const dismissed = localStorage.getItem('oie_install_dismissed') === '1';
      return !isStandalone && !dismissed && new URLSearchParams(window.location.search).get('install') === '1';
    } catch {
      return false;
    }
  });
  const [selectedAttachmentId, setSelectedAttachmentId] = useState<string | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);

  const [prompt, setPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [variants, setVariants] = useState<string[]>([]);
  const [agentsList, setAgentsList] = useState<AgentInfo[]>(DEFAULT_AGENTS);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'providers' | 'agents'>('providers');
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [detectedObjects, setDetectedObjects] = useState<DetectedObject[]>([]);
  const [showDetectedObjects, setShowDetectedObjects] = useState(false);
  const [scanAllObjects, setScanAllObjects] = useState(false);
  const [isScanningObjects, setIsScanningObjects] = useState(false);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const fontPickCallbackRef = useRef<((dataUrl: string, name: string) => void) | null>(null);
  const detectedCacheRef = useRef<Map<string, DetectedObject[]>>(new Map());
  const faceCacheRef = useRef<Map<string, BBox[]>>(new Map());

  const resolveProtectedFaceBoxes = async (baseDataUrl: string, targetProviderId: string): Promise<BBox[]> => {
    const cached = faceCacheRef.current.get(baseDataUrl);
    if (cached) return cached;

    // Tight face-only AI scan so both close-up crops & inner-face guard stay accurate on any browser
    try {
      const faces = await detectObjectsWithAi(serverAvailable, {
        providerId: targetProviderId,
        baseImageDataUrl: baseDataUrl,
        facesOnly: true
      });
      if (faces?.length) {
        const tight = faces.map((f) => f.bbox);
        faceCacheRef.current.set(baseDataUrl, tight);
        return tight;
      }
    } catch {
      // Fallback below
    }

    // Fallback: narrow inner head estimate (never full body/shoulder width, so no background leaks)
    const fromDetected = detectedObjects
      .filter((o) => /\b(person|man|woman|boy|girl|face|couple|people|child|kid)\b/i.test(o.label))
      .map((o) => {
        const headW = Math.min(0.14, o.bbox.w * 0.36);
        const headH = Math.min(0.16, o.bbox.h * 0.18);
        return {
          x: o.bbox.x + (o.bbox.w - headW) / 2,
          y: o.bbox.y + o.bbox.h * 0.02,
          w: headW,
          h: headH
        };
      });
    if (fromDetected.length > 0) {
      faceCacheRef.current.set(baseDataUrl, fromDetected);
    }
    return fromDetected;
  };
  const [exportOpen, setExportOpen] = useState(false);
  const [onlineSearchOpen, setOnlineSearchOpen] = useState(false);
  const [onlineSearchSource, setOnlineSearchSource] = useState<OnlineSource>('pinterest');
  const [compareMode, setCompareMode] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84, preset: 'Free' });

  const [toast, setToast] = useState<{ text: string; kind: 'info' | 'error' } | null>(null);

  const baseFileInputRef = useRef<HTMLInputElement>(null);
  const attachFileInputRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<ProjectState>(project);
  projectRef.current = project;

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ text, kind });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  }, []);

  // Boot & detect Local Studio vs Standalone Offline Mode + live WebSocket sync
  useEffect(() => {
    let ws: WebSocket | null = null;
    (async () => {
      const studio = await checkLocalStudio();
      setServerAvailable(studio.available);
      setRequiresPin(Boolean(studio.requiresPin));

      if (!studio.requiresPin) {
        const [pState, saved] = await Promise.all([
          fetchProvidersState(studio.available),
          loadSavedProject(studio.available)
        ]);
        setProvidersState(pState);
        if (saved) setProject({ ...EMPTY_PROJECT, ...saved });
        try {
          const seenWelcome = localStorage.getItem('oie_onboarding_done');
          const hasKey =
            Boolean(pState?.customKey?.configured && pState?.customKey?.enabled) ||
            Boolean(pState?.providers?.some((p) => p.configured));
          if (!seenWelcome && !hasKey) {
            setWelcomeOpen(true);
          }
        } catch {
          // ignore storage restrictions
        }
      }

      if (studio.available && !studio.requiresPin) {
        fetchAgentBridgeInfo(studio.available).then((info) => {
          if (info?.agents) setAgentsList(info.agents);
        }).catch(() => {});
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws`);
        ws.onmessage = async (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event === 'project-reload') {
              const latest = await loadSavedProject(true);
              if (latest) {
                setProject({ ...EMPTY_PROJECT, ...latest });
                showToast(`Updated by agent: ${msg.data?.label || 'New edit'}`);
              }
            } else if (msg.event === 'providers-updated') {
              const pState = await fetchProvidersState(true);
              setProvidersState(pState);
            }
          } catch {
            // ignore malformed ws message
          }
        };
      }
    })();
    return () => ws?.close();
  }, [showToast]);

  // Persist project changes cleanly
  useEffect(() => {
    if (requiresPin) return;
    const t = setTimeout(() => {
      persistProject(serverAvailable, project);
    }, 280);
    return () => clearTimeout(t);
  }, [project, serverAvailable, requiresPin]);

  const commitVersion = useCallback((dataUrl: string, width: number, height: number, label: string, provider: string, prev: ProjectState): ProjectState => {
    const version: HistoryVersion = {
      id: `v-${Date.now()}`,
      label,
      provider,
      dataUrl,
      createdAt: Date.now()
    };
    const sliced = prev.history.slice(0, prev.historyIndex + 1);
    const nextHistory = [...sliced, version].slice(-25);
    return {
      ...prev,
      baseImageDataUrl: dataUrl,
      canvasWidth: width,
      canvasHeight: height,
      history: nextHistory,
      historyIndex: nextHistory.length - 1,
      adjustments: DEFAULT_ADJUSTMENTS
    };
  }, []);

  const handleOpenBaseFiles = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    try {
      const decoded = await loadImageAnyFormat(file, serverAvailable);
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Untitled image';
      setProject((prev) => ({
        ...commitVersion(decoded.dataUrl, decoded.width, decoded.height, `Opened ${file.name}`, 'local', {
          ...prev,
          name: prev.baseImageDataUrl ? prev.name : cleanName,
          regions: [],
          attachments: [],
          queue: [],
          textLayers: [],
          svgOverlays: []
        })
      }));
      setZoom(1);
      setPan({ x: 0, y: 0 });
      showToast(`Loaded ${file.name} (${decoded.width}×${decoded.height})`);
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  // Auto-names attached files @image1, @image2, ... and places them onto the canvas with dim highlight border!
  const handleAttachFiles = async (files: FileList) => {
    try {
      const list = Array.from(files);
      for (const file of list) {
        const decoded = await loadImageAnyFormat(file, serverAvailable);
        const snap = projectRef.current;

        if (!snap.baseImageDataUrl) {
          const nextState = commitVersion(decoded.dataUrl, decoded.width, decoded.height, `Opened ${file.name}`, 'local', {
            ...snap,
            name: file.name.replace(/\.[^.]+$/, '') || snap.name
          });
          projectRef.current = nextState;
          setProject(nextState);
          showToast(`Loaded ${file.name} (${decoded.width}×${decoded.height})`);
          continue;
        }

        const existingNums = snap.attachments.map((a) => Number(a.tag.replace('@image', '')) || 0);
        const nextNum = Math.max(0, ...existingNums, snap.attachments.length) + 1;
        const assignedTag = `@image${nextNum}`;
        const createdId = `att-${Date.now()}-${nextNum}`;

        const aspect = decoded.width / Math.max(1, decoded.height);
        const w = 0.34;
        const h = Math.min(0.65, Math.max(0.14, (w * (snap.canvasWidth / snap.canvasHeight)) / aspect));

        const item: AttachmentItem = {
          id: createdId,
          tag: assignedTag,
          name: file.name,
          dataUrl: decoded.dataUrl,
          naturalWidth: decoded.width,
          naturalHeight: decoded.height,
          x: 0.33,
          y: 0.25,
          w,
          h,
          opacity: 1,
          mode: 'overlay',
          instruction: ''
        };

        const nextState = { ...snap, attachments: [...snap.attachments, item] };
        projectRef.current = nextState;
        setProject(nextState);
        setSelectedAttachmentId(createdId);
        setSelectedRegionId(null);
        setSelectedTextId(null);
        setActiveTool('select');
        showToast(`Attached ${assignedTag} — drag on canvas to position, then describe edit`);
      }
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  const resolveWebImageToDataUrl = async (url: string): Promise<string | null> => {
    if (url.startsWith('data:image/')) return url;
    if (serverAvailable) {
      try {
        const res = await fetch('/api/proxy-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.dataUrl) return data.dataUrl;
        }
      } catch {
        // fall through
      }
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || 768;
          c.height = img.naturalHeight || 768;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            return resolve(c.toDataURL('image/jpeg', 0.9));
          }
        } catch {
          // tainted
        }
        resolve(null);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  };

  const handleRenderStyledText = async ({
    text,
    x,
    y,
    fontRefDataUrl,
    fontRefName,
    curve
  }: {
    text: string;
    x: number;
    y: number;
    fontRefDataUrl: string;
    fontRefName: string;
    curve?: number;
  }) => {
    if (!project.baseImageDataUrl) return;
    setIsRunning(true);
    try {
      const targetProviderId = selectedAgentId ? `agent:${selectedAgentId}` : providersState?.activeProvider || 'google';
      const [fastBase, fastFontRef, protectedHeads] = await Promise.all([
        compressForAi(project.baseImageDataUrl, 1920, 'image/jpeg', 0.94),
        compressForAi(fontRefDataUrl, 1024, 'image/jpeg', 0.92),
        resolveProtectedFaceBoxes(project.baseImageDataUrl, targetProviderId)
      ]);
      const faceReferences = await cropFaceReferencesFromBase(project.baseImageDataUrl, protectedHeads);
      const boxW = Math.min(0.54, Math.max(0.16, text.length * 0.026));
      const boxH = 0.11;
      const bx = Math.max(0.02, Math.min(0.98 - boxW, x - boxW / 2));
      const by = Math.max(0.02, Math.min(0.98 - boxH, y - boxH / 2));
      const px = Math.round((bx + boxW / 2) * 100);
      const py = Math.round((by + boxH / 2) * 100);
      const ymin = Math.round(by * 1000);
      const xmin = Math.round(bx * 1000);
      const ymax = Math.round((by + boxH) * 1000);
      const xmax = Math.round((bx + boxW) * 1000);
      const curveInstruction =
        Math.abs(curve || 0) > 2
          ? ` Arrange the text along a smooth ${(curve || 0) > 0 ? 'upward rainbow' : 'downward smile'} arc (~${Math.abs(Math.round(curve || 0))}% curvature).`
          : '';
      const stylePrompt =
        `TYPOGRAPHY STYLE TRANSFER (EXACT POSITION & SIZE LOCK): Render the exact text "${text}" onto the base image STRICTLY inside box_2d=[${ymin}, ${xmin}, ${ymax}, ${xmax}] (centered at x=${px}%, y=${py}%, max width ~${Math.round(boxW * 100)}%, max height ~${Math.round(boxH * 100)}%).${curveInstruction} ` +
        `CRITICAL PLACEMENT & FRAMING RULES: 1) Place "${text}" ONLY inside that exact target box — do NOT shift it to another wall, shelf, or corner, and do NOT enlarge it beyond ${Math.round(boxW * 100)}% width. 2) NEVER zoom in, crop, or enlarge the base photo — keep the exact full original framing 100% intact. ` +
        `3) You MUST faithfully copy the EXACT lettering style shown in @fontref: replicate its exact letter shapes, mixed/varied fonts or ransom-note/cutout/hand-drawn/calligraphy/3D/chrome/brush style, exact color palette per letter or word, textures, outlines, stickers/accents, tilt, and graphic finish. ` +
        `Do NOT substitute a generic sans-serif or generic neon glow font—the rendered letters for "${text}" must look unmistakably like they belong to the exact same design set as @fontref. ` +
        `4) Ignore any white/plain background behind the letters in @fontref (render ONLY the styled letters "${text}" directly onto the scene), match the scene's ambient lighting/surface depth, and keep all faces and unedited regions 100% unchanged.`;

      const res = await runAiEdit(serverAvailable, {
        providerId: targetProviderId,
        prompt: stylePrompt,
        baseImageDataUrl: fastBase || project.baseImageDataUrl,
        faceReferences,
        attachments: [
          {
            id: `fontref-${Date.now()}`,
            tag: '@fontref',
            name: fontRefName || 'font-style',
            dataUrl: fastFontRef || fontRefDataUrl,
            width: 768,
            height: 768,
            x: bx,
            y: by,
            w: boxW,
            h: boxH,
            mode: 'reference',
            opacity: 1,
            instruction: `Use the exact font & lettering style of @fontref to write "${text}" strictly inside box_2d=[${ymin}, ${xmin}, ${ymax}, ${xmax}].`
          }
        ],
        regions: [],
        queue: []
      });

      if (res.images?.length > 0) {
        const rawFirst = res.images[0];
        const guarded = await preserveFacesAndUneditedPixels({
          originalDataUrl: project.baseImageDataUrl,
          aiDataUrl: rawFirst,
          preserveOutsideRegions: false,
          allowFaceChanges: false,
          protectedFaceBoxes: protectedHeads
        }).catch(() => ({ dataUrl: rawFirst, width: project.canvasWidth, height: project.canvasHeight }));
        const safeUrl = guarded.dataUrl;
        setVariants([safeUrl, ...res.images.slice(1)]);

        const fallbackTextObj: DetectedObject = {
          id: `obj-text-${Date.now()}`,
          label: text.slice(0, 28),
          bbox: { x: bx, y: by, w: boxW, h: boxH }
        };
        setProject((prev) => ({
          ...commitVersion(
            safeUrl,
            guarded.width || prev.canvasWidth,
            guarded.height || prev.canvasHeight,
            `Text: "${text.slice(0, 26)}"`,
            `${res.provider} (${res.model})`,
            prev
          )
        }));
        setDetectedObjects((prevObjs) => {
          const merged = [...prevObjs.filter((o) => o.label !== fallbackTextObj.label), fallbackTextObj];
          detectedCacheRef.current.set(safeUrl, merged);
          return merged;
        });
        // Keep photo clean until the user taps the element or opens Scan
        setScanAllObjects(false);
        setShowDetectedObjects(false);
        setSelectedObjectId(null);

        // Snap the cached box to the ACTUAL rendered text location on the new image
        detectObjectsWithAi(serverAvailable, {
          providerId: targetProviderId,
          baseImageDataUrl: safeUrl,
          knownTexts: [text]
        })
          .then((found) => {
            if (!found?.length) return;
            const normTarget = text.trim().toLowerCase();
            const match =
              found.find((o) => {
                const l = o.label.toLowerCase();
                return l === normTarget || l.includes(normTarget) || normTarget.includes(l);
              }) || found[0];
            if (match && projectRef.current.baseImageDataUrl === safeUrl) {
              const sorted = [...found].sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h);
              detectedCacheRef.current.set(safeUrl, sorted);
              setDetectedObjects(sorted);
            }
          })
          .catch(() => {
            // Keep fallback box in cache if scan is unavailable
          });
      } else if (res.textReply) {
        showToast(res.textReply.slice(0, 140));
      }
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setIsRunning(false);
    }
  };

  const handleAttachFromUrl = async (rawUrl: string, asBase = false) => {
    const url = cleanImageUrl(rawUrl);
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('data:image/'))) {
      showToast('Invalid image link', 'error');
      return;
    }

    try {
      showToast('Adding image to canvas...');

      const applyImageToProject = (dataUrl: string, width: number, height: number) => {
        const w = width || 1024;
        const h = height || 1024;
        if (asBase || !projectRef.current.baseImageDataUrl) {
          setProject((prev) =>
            commitVersion(dataUrl, w, h, 'Added from Web', 'local', {
              ...prev,
              name: prev.name && prev.name !== 'Untitled' ? prev.name : 'online-photo'
            })
          );
          showToast('Set as canvas background');
        } else {
          const snap = projectRef.current;
          const existingNums = snap.attachments.map((a) => Number(a.tag.replace('@image', '')) || 0);
          const nextNum = Math.max(0, ...existingNums, snap.attachments.length) + 1;
          const assignedTag = `@image${nextNum}`;
          const item: AttachmentItem = {
            id: `att-${Date.now()}-${nextNum}`,
            tag: assignedTag,
            name: `web-photo-${nextNum}`,
            dataUrl,
            naturalWidth: w,
            naturalHeight: h,
            x: 0.3,
            y: 0.2,
            w: 0.4,
            h: Math.min(0.65, Math.max(0.14, (0.4 * (snap.canvasWidth / snap.canvasHeight)) / (w / h))),
            opacity: 1,
            mode: 'overlay',
            instruction: ''
          };
          setProject((prev) => ({ ...prev, attachments: [...prev.attachments, item] }));
          setSelectedAttachmentId(item.id);
          showToast(`Attached ${assignedTag}`);
        }
      };

      // 1. If it's already a data: URL:
      if (url.startsWith('data:image/')) {
        const img = new Image();
        img.onload = () => applyImageToProject(url, img.naturalWidth, img.naturalHeight);
        img.onerror = () => applyImageToProject(url, 1024, 1024);
        img.src = url;
        return;
      }

      // 2. Fetch as blob directly (converts to base64 dataUrl so it is 100% immune to CORS canvas breaks)
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (res.ok) {
          const blob = await res.blob();
          if (blob.type.startsWith('image/') || blob.size > 0) {
            const reader = new FileReader();
            reader.onload = () => {
              const dataUrl = reader.result as string;
              const img = new Image();
              img.onload = () => applyImageToProject(dataUrl, img.naturalWidth, img.naturalHeight);
              img.onerror = () => applyImageToProject(dataUrl, 1024, 1024);
              img.src = dataUrl;
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
      } catch {
        // Fallback to server proxy or Image() element loader
      }

      // 2b. If local desktop server is running, proxy the image server-side (bypasses CORS so canvas never taints)
      if (serverAvailable) {
        try {
          const proxyRes = await fetch('/api/proxy-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
          });
          if (proxyRes.ok) {
            const proxyData = await proxyRes.json();
            if (proxyData?.dataUrl) {
              const img = new Image();
              img.onload = () => applyImageToProject(proxyData.dataUrl, img.naturalWidth, img.naturalHeight);
              img.onerror = () => applyImageToProject(proxyData.dataUrl, 1024, 1024);
              img.src = proxyData.dataUrl;
              return;
            }
          }
        } catch {
          // Fall through to CORS Image loader
        }
      }

      // 3. Fallback: Load via Image element with crossOrigin='anonymous' and no-referrer
      const imgWithCors = new Image();
      imgWithCors.crossOrigin = 'anonymous';
      imgWithCors.referrerPolicy = 'no-referrer';
      imgWithCors.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = imgWithCors.naturalWidth || 1024;
          c.height = imgWithCors.naturalHeight || 1024;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(imgWithCors, 0, 0);
            const dataUrl = c.toDataURL('image/jpeg', 0.95);
            applyImageToProject(dataUrl, c.width, c.height);
            return;
          }
        } catch {
          // Canvas tainted
        }
        showToast('Site blocked direct drag — right-click "Copy image" and press Cmd/Ctrl+V!', 'error');
      };

      imgWithCors.onerror = () => {
        showToast('Site blocked direct drag — right-click "Copy image" and press Cmd/Ctrl+V!', 'error');
      };

      imgWithCors.src = url;
    } catch {
      showToast('Failed to add image from web', 'error');
    }
  };

  // Capture PWA install prompt (only shown when explicitly requested via ?install=1 and not yet installed/dismissed)
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    const onInstalled = () => {
      try {
        localStorage.setItem('oie_install_dismissed', '1');
      } catch {}
      setInstallPrompt(null);
      setShowInstallHint(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Prevent browser trackpad/touch pinch from force-zooming the whole page (browser menu zoom still works)
  useEffect(() => {
    const blockPinchWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    const blockGesture = (e: Event) => {
      e.preventDefault();
    };
    window.addEventListener('wheel', blockPinchWheel, { passive: false });
    window.addEventListener('gesturestart', blockGesture, { passive: false } as AddEventListenerOptions);
    window.addEventListener('gesturechange', blockGesture, { passive: false } as AddEventListenerOptions);
    window.addEventListener('gestureend', blockGesture, { passive: false } as AddEventListenerOptions);
    return () => {
      window.removeEventListener('wheel', blockPinchWheel);
      window.removeEventListener('gesturestart', blockGesture);
      window.removeEventListener('gesturechange', blockGesture);
      window.removeEventListener('gestureend', blockGesture);
    };
  }, []);

  // Paste from clipboard (Ctrl/Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        e.preventDefault();
        handleAttachFiles(items);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedTextId) {
          e.preventDefault();
          setProject((p) => ({ ...p, textLayers: p.textLayers.filter((t) => t.id !== selectedTextId) }));
          setSelectedTextId(null);
        } else if (selectedAttachmentId) {
          e.preventDefault();
          setProject((p) => ({ ...p, attachments: p.attachments.filter((a) => a.id !== selectedAttachmentId) }));
          setSelectedAttachmentId(null);
        } else if (selectedRegionId) {
          e.preventDefault();
          setProject((p) => ({ ...p, regions: p.regions.filter((r) => r.id !== selectedRegionId) }));
          setSelectedRegionId(null);
        }
      } else if (e.key.toLowerCase() === 'v') setActiveTool('select');
      else if (e.key.toLowerCase() === 'p') setActiveTool('pencil');
      else if (e.key.toLowerCase() === 'o') setActiveTool('circle');
      else if (e.key.toLowerCase() === 'r') setActiveTool('rect');
      else if (e.key.toLowerCase() === 'l') setActiveTool('lasso');
      else if (e.key.toLowerCase() === 't') setActiveTool('text');
      else if (
        showDetectedObjects &&
        detectedObjects.length > 0 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        /^[1-9]$/.test(e.key)
      ) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < detectedObjects.length) {
          e.preventDefault();
          setSelectedObjectId(detectedObjects[idx].id);
          setSelectedRegionId(null);
          setSelectedAttachmentId(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleUndo = () => {
    setProject((prev) => {
      if (prev.historyIndex <= 0) return prev;
      const idx = prev.historyIndex - 1;
      const v = prev.history[idx];
      return { ...prev, historyIndex: idx, baseImageDataUrl: v.dataUrl };
    });
  };

  const handleRedo = () => {
    setProject((prev) => {
      if (prev.historyIndex >= prev.history.length - 1) return prev;
      const idx = prev.historyIndex + 1;
      const v = prev.history[idx];
      return { ...prev, historyIndex: idx, baseImageDataUrl: v.dataUrl };
    });
  };

  const handleFlattenAttachment = async (attId: string) => {
    const att = project.attachments.find((a) => a.id === attId);
    if (!att) return;
    const flat = await flattenCompositeToDataUrl({
      baseImageDataUrl: project.baseImageDataUrl,
      width: project.canvasWidth,
      height: project.canvasHeight,
      adjustments: project.adjustments,
      attachments: [att],
      textLayers: [],
      svgOverlays: []
    });
    setProject((prev) => ({
      ...commitVersion(flat.dataUrl, flat.width, flat.height, `Composited ${att.tag}`, 'offline', prev),
      attachments: prev.attachments.filter((a) => a.id !== attId)
    }));
    setSelectedAttachmentId(null);
    showToast(`Saved ${att.tag} onto canvas`);
  };

  const compressForAi = (dataUrl: string | null | undefined, maxDim = 1536, mime: 'image/jpeg' | 'image/png' = 'image/jpeg', quality = 0.88): Promise<string | null> => {
    if (!dataUrl) return Promise.resolve(null);
    return new Promise((res) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const w = img.naturalWidth || 1024;
        const h = img.naturalHeight || 1024;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        if (scale === 1 && dataUrl.length < 700_000) return res(dataUrl);
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        const ctx = c.getContext('2d');
        if (!ctx) return res(dataUrl);
        try {
          ctx.drawImage(img, 0, 0, tw, th);
          res(c.toDataURL(mime, quality));
        } catch {
          res(dataUrl);
        }
      };
      img.onerror = () => res(dataUrl);
      img.src = dataUrl;
    });
  };

  const handleExecuteEdit = async (
    overridePrompt?: string,
    regionsOverride?: EditRegion[],
    postEditObjects?: DetectedObject[]
  ) => {
    setIsRunning(true);
    try {
      const targetProviderId = selectedAgentId ? `agent:${selectedAgentId}` : providersState?.activeProvider || 'google';
      const needsPixelMask = targetProviderId === 'openai';
      const activeRegions = regionsOverride ?? project.regions;

      const { maskDataUrl, annotatedDataUrl } = await generateMaskAndAnnotatedImages({
        baseImageDataUrl: project.baseImageDataUrl,
        width: project.canvasWidth,
        height: project.canvasHeight,
        regions: activeRegions,
        attachments: project.attachments
      });

      const combinedPromptText = [overridePrompt || prompt || '', ...activeRegions.map((r) => r.instruction)].join(' ');
      const allowFaceChanges =
        /\b(face|faces|smile|eyes|nose|mouth|beard|hair|makeup|glasses|sunglasses|portrait|person|people|man|woman|boy|girl|outfit|clothes|dress|shirt|jacket|skin|age)\b/i.test(
          combinedPromptText
        );

      const [fastBase, fastAnnotated, fastMask, fastAttachments, protectedHeads] = await Promise.all([
        compressForAi(project.baseImageDataUrl, 1920, 'image/jpeg', 0.94),
        compressForAi(annotatedDataUrl, 768, 'image/jpeg', 0.78),
        needsPixelMask ? compressForAi(maskDataUrl, 1024, 'image/png') : Promise.resolve(null),
        Promise.all(
          project.attachments.map(async (a) => ({
            ...a,
            dataUrl: (await compressForAi(a.dataUrl, 1024, 'image/jpeg', 0.85)) || a.dataUrl
          }))
        ),
        !allowFaceChanges && project.baseImageDataUrl
          ? resolveProtectedFaceBoxes(project.baseImageDataUrl, targetProviderId)
          : Promise.resolve([] as BBox[])
      ]);

      const faceReferences =
        !allowFaceChanges && project.baseImageDataUrl && protectedHeads.length > 0
          ? await cropFaceReferencesFromBase(project.baseImageDataUrl, protectedHeads)
          : [];

      const effectiveQueue: QueuedEdit[] = [...project.queue];
      for (const r of activeRegions) {
        if (r.instruction.trim() && !effectiveQueue.some((q) => q.targetId === r.id)) {
          effectiveQueue.push({ id: `q-${r.id}`, targetId: r.id, targetTag: r.label, kind: 'region', instruction: r.instruction.trim() });
        }
      }
      for (const a of project.attachments) {
        if (a.instruction.trim() && !effectiveQueue.some((q) => q.targetId === a.id)) {
          effectiveQueue.push({ id: `q-${a.id}`, targetId: a.id, targetTag: a.tag, kind: 'attachment', instruction: a.instruction.trim() });
        }
      }

      const res = await runAiEdit(serverAvailable, {
        providerId: targetProviderId,
        prompt: overridePrompt ?? prompt,
        baseImageDataUrl: fastBase || project.baseImageDataUrl,
        maskDataUrl: fastMask,
        annotatedDataUrl: fastAnnotated,
        faceReferences,
        attachments: fastAttachments,
        regions: activeRegions,
        queue: effectiveQueue
      });

      if (res.svgOverlay) {
        const nextSvg: SvgOverlayLayer = {
          id: `svg-${Date.now()}`,
          label: (overridePrompt || prompt || 'Agent SVG').slice(0, 32),
          svg: res.svgOverlay,
          x: 0.15,
          y: 0.15,
          w: 0.7,
          h: 0.7
        };
        setProject((prev) => ({ ...prev, svgOverlays: [...prev.svgOverlays, nextSvg] }));
        showToast('Added vector SVG overlay');
      }

      if (res.images?.length > 0) {
        const rawFirst = res.images[0];
        const isGlobalPrompt = /\b(entire image|whole photo|whole image|entire photo|everywhere|relight all|color grade)\b/i.test(
          combinedPromptText
        );
        const isBackgroundSwap = /\b(background|backdrop|eiffel|paris|beach|mountain|scene|location|setting|put us|place us|put me|place me|teleport|replace bg|behind us|behind me|behind them|move us|take us)\b/i.test(
          combinedPromptText
        );
        const shouldPreserveOutside = activeRegions.length > 0 && !isGlobalPrompt && !isBackgroundSwap;

        const guarded = project.baseImageDataUrl
          ? await preserveFacesAndUneditedPixels({
              originalDataUrl: project.baseImageDataUrl,
              aiDataUrl: rawFirst,
              regions: activeRegions,
              preserveOutsideRegions: shouldPreserveOutside,
              allowFaceChanges,
              allowPixelFaceStamp: !isBackgroundSwap,
              protectedFaceBoxes: protectedHeads
            }).catch(() => ({ dataUrl: rawFirst, width: project.canvasWidth, height: project.canvasHeight }))
          : { dataUrl: rawFirst, width: project.canvasWidth, height: project.canvasHeight };

        const first = guarded.dataUrl;
        setVariants([first, ...res.images.slice(1)]);

        setProject((prev) => ({
          ...commitVersion(
            first,
            guarded.width || prev.canvasWidth,
            guarded.height || prev.canvasHeight,
            (overridePrompt || prompt || 'AI Edit').slice(0, 42),
            `${res.provider} (${res.model})`,
            prev
          ),
          regions: [],
          queue: []
        }));
        setPrompt('');
        setSelectedAttachmentId(null);
        setSelectedRegionId(null);

        // Keep canvas clean after AI edit (no uninvited tracking borders); silently cache elements for tap-to-select
        setScanAllObjects(false);
        setShowDetectedObjects(false);
        setSelectedObjectId(null);

        if (postEditObjects && postEditObjects.length > 0) {
          const sorted = [...postEditObjects].sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h);
          detectedCacheRef.current.set(first, sorted);
          setDetectedObjects(sorted);
        } else {
          const nonRemovalRegions = activeRegions.filter(
            (r) => !String(r.instruction || '').trim().toLowerCase().startsWith('remove ')
          );
          if (nonRemovalRegions.length > 0) {
            const created: DetectedObject[] = nonRemovalRegions.map((r, idx) => ({
              id: `obj-edit-${Date.now()}-${idx}`,
              label: (r.instruction || r.label || overridePrompt || prompt || 'Edited element').slice(0, 28),
              bbox: r.bbox
            }));
            setDetectedObjects((prevObjs) => {
              const kept = prevObjs.filter(
                (o) =>
                  !created.some(
                    (c) =>
                      Math.abs(o.bbox.x - c.bbox.x) < 0.08 &&
                      Math.abs(o.bbox.y - c.bbox.y) < 0.08
                  )
              );
              const merged = [...kept, ...created].sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h);
              detectedCacheRef.current.set(first, merged);
              return merged;
            });
          } else {
            // Silently cache detected objects in background (never pop borders open unless user taps an element or clicks Scan)
            const editText = (overridePrompt || prompt || '').trim();
            if (editText && !editText.toLowerCase().startsWith('remove ')) {
              detectObjectsWithAi(serverAvailable, {
                providerId: targetProviderId,
                baseImageDataUrl: first
              })
                .then((objs) => {
                  if (!objs?.length) return;
                  const sorted = [...objs].sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h);
                  detectedCacheRef.current.set(first, sorted);
                  if (projectRef.current.baseImageDataUrl === first) {
                    setDetectedObjects(sorted);
                  }
                })
                .catch(() => {
                  // Silent background cache — ignore if unavailable
                });
            }
          }
        }
      } else if (res.textReply) {
        showToast(res.textReply.slice(0, 140));
        if (res.refinedPrompt) setPrompt(res.refinedPrompt);
      }
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setIsRunning(false);
    }
  };

  const handleScanObjects = async () => {
    if (!project.baseImageDataUrl) return;
    if (showDetectedObjects && scanAllObjects && detectedObjects.length > 0) {
      setShowDetectedObjects(false);
      setScanAllObjects(false);
      setSelectedObjectId(null);
      return;
    }
    const cached = detectedCacheRef.current.get(project.baseImageDataUrl);
    if (cached && cached.length > 0) {
      setDetectedObjects(cached);
      setScanAllObjects(true);
      setShowDetectedObjects(true);
      return;
    }
    setIsScanningObjects(true);
    try {
      const knownTexts = Array.from(
        new Set(
          project.history
            .slice(0, project.historyIndex + 1)
            .map((v) => {
              const m = String(v.label || '').match(/^Text:\s*"(.+?)"$/);
              return m ? m[1].trim() : '';
            })
            .filter(Boolean)
        )
      );
      const objects = await detectObjectsWithAi(serverAvailable, {
        providerId: selectedAgentId ? `agent:${selectedAgentId}` : providersState?.activeProvider || 'google',
        baseImageDataUrl: project.baseImageDataUrl,
        knownTexts
      });
      if (!objects.length) {
        showToast('No distinct objects detected in this image');
        return;
      }
      // Sort largest area first so smaller objects render on top and are easy to hover/click
      const sorted = [...objects].sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h);
      detectedCacheRef.current.set(project.baseImageDataUrl, sorted);
      setDetectedObjects(sorted);
      setScanAllObjects(true);
      setShowDetectedObjects(true);
      setSelectedObjectId(null);
      showToast(`Detected ${sorted.length} element${sorted.length === 1 ? '' : 's'} — hover, click, or press 1–${Math.min(9, sorted.length)}`);
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setIsScanningObjects(false);
    }
  };

  const handleTapCanvasPoint = (pt: Point) => {
    if (!project.baseImageDataUrl) return;
    const pool = detectedCacheRef.current.get(project.baseImageDataUrl) || detectedObjects;
    if (!pool.length) return;
    // Find smallest-area element containing the tapped coordinate
    const pad = 0.012;
    const hits = pool
      .filter(
        (o) =>
          pt.x >= o.bbox.x - pad &&
          pt.x <= o.bbox.x + o.bbox.w + pad &&
          pt.y >= o.bbox.y - pad &&
          pt.y <= o.bbox.y + o.bbox.h + pad
      )
      .sort((a, b) => a.bbox.w * a.bbox.h - b.bbox.w * b.bbox.h);
    if (hits.length > 0) {
      setDetectedObjects(pool);
      setScanAllObjects(false);
      setShowDetectedObjects(true);
      setSelectedObjectId(hits[0].id);
    }
  };

  const handleDismissDetectedObjects = () => {
    setSelectedObjectId(null);
    setShowDetectedObjects(false);
    setScanAllObjects(false);
  };

  const objectToRectRegion = (obj: DetectedObject, instruction = ''): EditRegion => {
    const { x, y, w, h } = obj.bbox;
    return {
      id: `reg-obj-${Date.now()}`,
      tool: 'rect',
      label: obj.label,
      points: [
        { x, y },
        { x: x + w, y: y + h }
      ],
      bbox: obj.bbox,
      instruction
    };
  };

  const handleEditDetectedObject = (obj: DetectedObject) => {
    const reg = objectToRectRegion(obj);
    setProject((p) => ({ ...p, regions: [...p.regions, reg] }));
    setSelectedRegionId(reg.id);
    setShowDetectedObjects(false);
    setSelectedObjectId(null);
  };

  const handleRemoveDetectedObject = async (obj: DetectedObject) => {
    const reg = objectToRectRegion(obj, `Remove the ${obj.label} cleanly and fill the background naturally.`);
    setProject((p) => ({ ...p, regions: [reg] }));
    setShowDetectedObjects(false);
    setSelectedObjectId(null);
    showToast(`Removing ${obj.label}...`);
    await handleExecuteEdit(`Remove the ${obj.label} cleanly and fill the background naturally.`, [reg]);
  };

  const handleScanRegion = async (bbox: BBox) => {
    if (!project.baseImageDataUrl) return;
    setIsScanningObjects(true);
    try {
      const found = await detectObjectsWithAi(serverAvailable, {
        providerId: selectedAgentId ? `agent:${selectedAgentId}` : providersState?.activeProvider || 'google',
        baseImageDataUrl: project.baseImageDataUrl,
        targetBbox: bbox
      });
      if (!found.length) {
        showToast('Could not identify an object in that highlighted spot', 'error');
        return;
      }
      const added = found[0];
      setDetectedObjects((prev) => {
        const merged = [...prev, added].sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h);
        if (project.baseImageDataUrl) {
          detectedCacheRef.current.set(project.baseImageDataUrl, merged);
        }
        return merged;
      });
      setShowDetectedObjects(true);
      setSelectedObjectId(added.id);
      showToast(`Detected "${added.label}" — drag, resize, or edit`);
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setIsScanningObjects(false);
    }
  };

  const handleMoveDetectedObject = async (obj: DetectedObject, nextBbox: BBox, advice?: string) => {
    const srcReg = {
      ...objectToRectRegion(
        obj,
        `COMPLETELY ERASE ${obj.label} from this original spot and fill ONLY with seamless natural surrounding background texture. NEVER invent new objects or buildings here.`
      ),
      label: `Original ${obj.label} (ERASE & FILL BACKGROUND)`
    };
    const toW = Math.round(nextBbox.w * 100);
    const toH = Math.round(nextBbox.h * 100);
    const scalePct = Math.round(
      Math.sqrt((nextBbox.w * nextBbox.h) / Math.max(0.0001, obj.bbox.w * obj.bbox.h)) * 100
    );
    const dstReg = {
      ...objectToRectRegion(
        { ...obj, bbox: nextBbox },
        `Place the moved ${obj.label} right here (width=${toW}%, height=${toH}%, ~${scalePct}% scale) and blend seamlessly.`
      ),
      id: `reg-obj-dst-${Date.now()}`,
      label: `Target for ${obj.label} (MOVE HERE)`
    };
    const moveRegions = [srcReg, dstReg];
    setProject((p) => ({ ...p, regions: moveRegions }));
    setShowDetectedObjects(false);
    setSelectedObjectId(null);
    const fromX = Math.round((obj.bbox.x + obj.bbox.w / 2) * 100);
    const fromY = Math.round((obj.bbox.y + obj.bbox.h / 2) * 100);
    const toX = Math.round((nextBbox.x + nextBbox.w / 2) * 100);
    const toY = Math.round((nextBbox.y + nextBbox.h / 2) * 100);
    const sy1 = Math.round(obj.bbox.y * 1000);
    const sx1 = Math.round(obj.bbox.x * 1000);
    const sy2 = Math.round((obj.bbox.y + obj.bbox.h) * 1000);
    const sx2 = Math.round((obj.bbox.x + obj.bbox.w) * 1000);
    const ty1 = Math.round(nextBbox.y * 1000);
    const tx1 = Math.round(nextBbox.x * 1000);
    const ty2 = Math.round((nextBbox.y + nextBbox.h) * 1000);
    const tx2 = Math.round((nextBbox.x + nextBbox.w) * 1000);
    const extraAdvice = advice?.trim() ? ` Additional user instruction: "${advice.trim()}".` : '';
    const updatedMovedObjects = detectedObjects.map((d) =>
      d.id === obj.id ? { ...d, bbox: nextBbox } : d
    );
    showToast(`Moving & blending ${obj.label}...`);
    await handleExecuteEdit(
      `OBJECT RELOCATION (ZERO DUPLICATES & EXACT SIZE LOCK): ` +
        `1) COMPLETELY ERASE "${obj.label}" from Selection #1 (box_2d=[${sy1}, ${sx1}, ${sy2}, ${sx2}], center ${fromX}%, ${fromY}%). Reconstruct Selection #1 using ONLY the uninterrupted background behind it (wall, shelf, arch, snow, sky, grass, floor, trees — match the exact textures adjacent to Selection #1). DO NOT leave any trace, ghost, or duplicate of "${obj.label}" in Selection #1, and DO NOT invent unrelated objects there. ` +
        `2) PLACE that "${obj.label}" STRICTLY inside Selection #2 (box_2d=[${ty1}, ${tx1}, ${ty2}, ${tx2}], center ${toX}%, ${toY}%, exact width ${toW}% x height ${toH}%, ~${scalePct}% scale). NEVER enlarge it beyond Selection #2, NEVER shift it outside Selection #2, and NEVER zoom or crop the photo. There must be ONLY ONE "${obj.label}" in the final image (at Selection #2). ` +
        `3) Match Selection #2's exact local lighting, surface/architectural context, color temperature, contact shadows, perspective, and depth-of-field blur.${extraAdvice}`,
      moveRegions,
      updatedMovedObjects
    );
  };

  if (requiresPin) {
    return (
      <div className="h-[100dvh] w-screen bg-[#131314] flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl bg-[#1e1f20] border border-white/10 p-6 space-y-4 text-center shadow-2xl">
          <img src="./icon.svg" alt="OpenImageEditor" className="w-10 h-10 rounded-xl mx-auto" />
          <div>
            <h1 className="text-base font-semibold text-white">Pair with Desktop Studio</h1>
            <p className="text-xs text-white/60 mt-1">Enter the 6-digit Pairing PIN shown in your Mac/Windows terminal.</p>
          </div>
          <input
            type="text"
            inputMode="numeric"
            placeholder="6-digit PIN"
            value={pinEntry}
            onChange={(e) => setPinEntry(e.target.value)}
            className="w-full text-center tracking-[0.25em] bg-black/40 border border-white/15 rounded-xl py-2.5 text-sm text-white outline-none"
          />
          <button
            type="button"
            onClick={() => {
              saveLanPin(pinEntry);
              window.location.reload();
            }}
            className="w-full py-2.5 rounded-xl bg-[#7baaf7] text-[#0d1117] font-semibold text-sm"
          >
            Unlock Session
          </button>
        </div>
      </div>
    );
  }

  const activeAgentMeta = selectedAgentId
    ? agentsList.find((a) => a.id === selectedAgentId) || DEFAULT_AGENTS.find((a) => a.id === selectedAgentId)
    : undefined;
  const activeProviderMeta = providersState?.providers.find((p) => p.id === providersState.activeProvider);
  const activeHeaderLabel = activeAgentMeta
    ? activeAgentMeta.name
    : providersState?.activeProvider === 'custom' && providersState?.customKey
      ? providersState.customKey.name || providersState.customKey.model || 'Your key'
      : activeProviderMeta?.shortName || 'Gemini';
  const activeHeaderConnected = activeAgentMeta
    ? true
    : providersState?.activeProvider === 'custom'
      ? Boolean(providersState?.customKey?.configured && providersState?.customKey?.enabled)
      : Boolean(activeProviderMeta?.configured);
  const previousVersion = (() => {
    const isTransformOnly = (label?: string) =>
      /^(rotate90|flipH|flipV|rotate_cw|rotate_ccw|rotate_180|flip_h|flip_v)$/i.test(String(label || '').trim());
    for (let i = project.historyIndex - 1; i >= 0; i--) {
      const entry = project.history[i];
      if (entry && !isTransformOnly(entry.label)) return entry.dataUrl;
    }
    return project.history[0]?.dataUrl || null;
  })();

  return (
    <div className="h-[100dvh] w-screen flex flex-col bg-[#131314] text-[#e3e3e3] overflow-hidden">
      {/* Hidden File Inputs */}
      <input
        ref={baseFileInputRef}
        type="file"
        accept="image/*,.psd,.tif,.tiff,.heic,.heif,.svg,.avif,.webp,.bmp,.ico"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleOpenBaseFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={attachFileInputRef}
        type="file"
        multiple
        accept="image/*,.psd,.tif,.tiff,.heic,.heif,.svg,.avif,.webp,.bmp,.ico"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleAttachFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <TopBar
        projectName={project.name}
        onRename={(name) => setProject((p) => ({ ...p, name }))}
        onNewBlank={() => {
          const blank = createBlankCanvasDataUrl(1024, 1024);
          setProject(commitVersion(blank, 1024, 1024, 'Blank Canvas', 'local', { ...EMPTY_PROJECT, name: 'Blank canvas' }));
        }}
        onUploadBase={() => baseFileInputRef.current?.click()}
        onClearCanvas={() => {
          setProject(EMPTY_PROJECT);
          setVariants([]);
          setSelectedAttachmentId(null);
          setSelectedRegionId(null);
          setSelectedTextId(null);
        }}
        canUndo={project.historyIndex > 0}
        canRedo={project.historyIndex < project.history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
        zoom={zoom}
        onZoomChange={(z) => {
          if (z === 'fit') {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          } else {
            setZoom(z);
          }
        }}
        activeTool={activeTool}
        onToggleCrop={() => setActiveTool((t) => (t === 'crop' ? 'select' : 'crop'))}
        compareMode={compareMode}
        onToggleCompare={() => setCompareMode((v) => !v)}
        canCompare={project.history.length >= 2}
        adjustOpen={adjustOpen}
        onToggleAdjust={() => {
          setAdjustOpen((v) => !v);
          setHistoryOpen(false);
          setOnlineSearchOpen(false);
        }}
        historyOpen={historyOpen}
        onToggleHistory={() => {
          setHistoryOpen((v) => !v);
          setAdjustOpen(false);
          setOnlineSearchOpen(false);
        }}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenOnlineSearch={(src) => {
          setAdjustOpen(false);
          setHistoryOpen(false);
          setOnlineSearchSource(src);
          // 1. Immediately open authentic live companion tab / mini window
          const popup = openFloatingTab(src);
          const brandName = src === 'pinterest' ? 'Pinterest' : src === 'google' ? 'Google Images' : 'Pexels';
          if (!popup || popup.closed || typeof popup.closed === 'undefined') {
            // If browser blocked popup window, open the in-app modal as a 1-click launchpad
            setOnlineSearchOpen(true);
            showToast(`Click Launch below to open live ${brandName} tab`, 'info');
          } else {
            showToast(`Opened live ${brandName} tab! Drag photos directly onto canvas.`, 'info');
          }
        }}
        serverAvailable={serverAvailable}
        activeProviderName={activeHeaderLabel}
        activeProviderConnected={activeHeaderConnected}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <CanvasStage
            baseImageDataUrl={project.baseImageDataUrl}
            previousImageDataUrl={previousVersion}
            canvasWidth={project.canvasWidth}
            canvasHeight={project.canvasHeight}
            zoom={zoom}
            pan={pan}
            onZoomChange={(nextZoom) => setZoom(Math.max(0.5, Math.min(5, nextZoom)))}
            onPanChange={setPan}
            onResetView={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            onDropUrl={(url, asBase) => handleAttachFromUrl(url, asBase)}
            detectedObjects={detectedObjects}
            showDetectedObjects={showDetectedObjects}
            scanAllObjects={scanAllObjects}
            isScanningObjects={isScanningObjects}
            selectedObjectId={selectedObjectId}
            onScanObjects={handleScanObjects}
            onScanRegion={handleScanRegion}
            onSelectObject={setSelectedObjectId}
            onDismissDetectedObjects={handleDismissDetectedObjects}
            onTapCanvasPoint={handleTapCanvasPoint}
            onEditDetectedObject={handleEditDetectedObject}
            onRemoveDetectedObject={handleRemoveDetectedObject}
            onMoveDetectedObject={handleMoveDetectedObject}
            onOpenFontSearch={(src, onPicked) => {
              fontPickCallbackRef.current = onPicked;
              setOnlineSearchSource(src);
              const popup = openFloatingTab(src);
              const brandName = src === 'pinterest' ? 'Pinterest' : src === 'google' ? 'Google Images' : 'Pexels';
              if (!popup || popup.closed || typeof popup.closed === 'undefined') {
                setOnlineSearchOpen(true);
                showToast(`Pick or drag a font style image from ${brandName}`, 'info');
              } else {
                showToast(`Opened ${brandName}! Drag or copy-paste any font image right into the Text box.`, 'info');
              }
            }}
            onResolveFontDropUrl={async (url) => {
              const dataUrl = await resolveWebImageToDataUrl(url);
              if (!dataUrl) {
                showToast('Site blocked direct drag — right-click "Copy image" and paste (Cmd/Ctrl+V) in the Text box!', 'error');
              }
              return dataUrl;
            }}
            onRenderStyledText={handleRenderStyledText}
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            adjustments={project.adjustments}
            attachments={project.attachments}
            selectedAttachmentId={selectedAttachmentId}
            onSelectAttachment={setSelectedAttachmentId}
            onUpdateAttachment={(id, patch) =>
              setProject((p) => ({
                ...p,
                attachments: p.attachments.map((a) => (a.id === id ? { ...a, ...patch } : a))
              }))
            }
            onDeleteAttachment={(id) => {
              setProject((p) => ({ ...p, attachments: p.attachments.filter((a) => a.id !== id) }));
              setSelectedAttachmentId(null);
            }}
            onFlattenAttachment={handleFlattenAttachment}
            regions={project.regions}
            selectedRegionId={selectedRegionId}
            onSelectRegion={setSelectedRegionId}
            onAddRegion={(r) => setProject((p) => ({ ...p, regions: [...p.regions, r] }))}
            onUpdateRegion={(id, patch) =>
              setProject((p) => ({
                ...p,
                regions: p.regions.map((r) => (r.id === id ? { ...r, ...patch } : r))
              }))
            }
            onDeleteRegion={(id) => {
              setProject((p) => ({ ...p, regions: p.regions.filter((r) => r.id !== id) }));
              setSelectedRegionId(null);
            }}
            onClearRegions={() => {
              setProject((p) => ({ ...p, regions: [] }));
              setSelectedRegionId(null);
            }}
            textLayers={project.textLayers}
            selectedTextId={selectedTextId}
            onSelectTextLayer={(id) => {
              setSelectedTextId(id);
              if (id) {
                setSelectedAttachmentId(null);
                setSelectedRegionId(null);
              }
            }}
            onAddTextLayer={(t) => {
              setProject((p) => ({ ...p, textLayers: [...p.textLayers, t] }));
              setSelectedTextId(t.id);
              setSelectedAttachmentId(null);
              setSelectedRegionId(null);
            }}
            onUpdateTextLayer={(id, patch) =>
              setProject((p) => ({
                ...p,
                textLayers: p.textLayers.map((t) => (t.id === id ? { ...t, ...patch } : t))
              }))
            }
            onDeleteTextLayer={(id) => {
              setProject((p) => ({ ...p, textLayers: p.textLayers.filter((t) => t.id !== id) }));
              if (selectedTextId === id) setSelectedTextId(null);
            }}
            svgOverlays={project.svgOverlays}
            onQueueItem={(targetId, targetTag, kind, instruction) => {
              const item: QueuedEdit = { id: `q-${Date.now()}`, targetId, targetTag, kind, instruction };
              setProject((p) => ({ ...p, queue: [...p.queue.filter((x) => x.targetId !== targetId), item] }));
              showToast(`Queued edit for ${targetTag}`);
            }}
            onRunSingleEdit={(instruction) => handleExecuteEdit(instruction)}
            compareMode={compareMode}
            cropRect={cropRect}
            onChangeCropRect={setCropRect}
            onApplyCrop={async () => {
              const flat = await flattenCompositeToDataUrl({
                baseImageDataUrl: project.baseImageDataUrl,
                width: project.canvasWidth,
                height: project.canvasHeight,
                adjustments: project.adjustments,
                attachments: [],
                textLayers: [],
                svgOverlays: [],
                cropRect
              });
              setProject((prev) => commitVersion(flat.dataUrl, flat.width, flat.height, `Crop (${cropRect.preset})`, 'offline', prev));
              setActiveTool('select');
              setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84, preset: 'Free' });
            }}
            onCancelCrop={() => setActiveTool('select')}
            onUploadBase={() => baseFileInputRef.current?.click()}
            onStartBlank={() => {
              const blank = createBlankCanvasDataUrl(1024, 1024);
              setProject((prev) => commitVersion(blank, 1024, 1024, 'Blank Canvas', 'local', prev));
            }}
            onDropFiles={(files, asBase) => {
              if (asBase) handleOpenBaseFiles(files);
              else handleAttachFiles(files);
            }}
          />

          <PromptBar
            onOpenOnlineSearch={(src) => {
              setAdjustOpen(false);
              setHistoryOpen(false);
              setOnlineSearchSource(src);
              const popup = openFloatingTab(src);
              const brandName = src === 'pinterest' ? 'Pinterest' : src === 'google' ? 'Google Images' : 'Pexels';
              if (!popup || popup.closed || typeof popup.closed === 'undefined') {
                setOnlineSearchOpen(true);
                showToast(`Click Launch below to open live ${brandName} tab`, 'info');
              } else {
                showToast(`Opened live ${brandName} tab! Drag photos directly onto canvas.`, 'info');
              }
            }}
            prompt={prompt}
            onChangePrompt={setPrompt}
            attachments={project.attachments}
            onSelectAttachment={(id) => {
              setSelectedAttachmentId(id);
              setSelectedRegionId(null);
              setSelectedTextId(null);
            }}
            onToggleAttachmentMode={(id) =>
              setProject((p) => ({
                ...p,
                attachments: p.attachments.map((a) =>
                  a.id === id ? { ...a, mode: a.mode === 'overlay' ? 'reference' : 'overlay' } : a
                )
              }))
            }
            onRemoveAttachment={(id) => {
              setProject((p) => ({ ...p, attachments: p.attachments.filter((a) => a.id !== id) }));
              if (selectedAttachmentId === id) setSelectedAttachmentId(null);
            }}
            regions={project.regions}
            queue={project.queue}
            onRemoveQueueItem={(id) => setProject((p) => ({ ...p, queue: p.queue.filter((q) => q.id !== id) }))}
            onAttachClick={() => attachFileInputRef.current?.click()}
            activeTool={activeTool}
            onTogglePencil={() => setActiveTool((t) => (t === 'pencil' ? 'select' : 'pencil'))}
            onToggleText={() => setActiveTool((t) => (t === 'text' ? 'select' : 'text'))}
            onSubmit={() => handleExecuteEdit()}
            isRunning={isRunning}
            providers={providersState?.providers || []}
            customKey={providersState?.customKey}
            activeProviderId={selectedAgentId ? `agent:${selectedAgentId}` : providersState?.activeProvider || 'google'}
            serverAvailable={serverAvailable}
            agents={agentsList}
            onSelectProvider={async (id) => {
              if (id.startsWith('agent:')) {
                const agId = id.slice(6);
                setSelectedAgentId(agId);
                const ag = agentsList.find((a) => a.id === agId);
                if (!serverAvailable) {
                  showToast(`Selected ${ag?.name || agId}. Send an edit to copy its prompt for your CLI.`);
                }
                return;
              }
              setSelectedAgentId(null);
              const next = await activateProvider(serverAvailable, id);
              setProvidersState(next);
            }}
            onSelectModel={async (providerId, model) => {
              setSelectedAgentId(null);
              const next = await saveProvider(serverAvailable, { providerId, model, setActive: true });
              setProvidersState(next);
            }}
            onOpenSettings={(tab = 'providers') => {
              setSettingsTab(tab);
              setSettingsOpen(true);
            }}
            variants={variants}
            onPickVariant={(url) => {
              const img = new Image();
              img.onload = () => {
                setProject((prev) =>
                  commitVersion(url, img.naturalWidth || prev.canvasWidth, img.naturalHeight || prev.canvasHeight, 'Picked Variant', 'ai', prev)
                );
              };
              img.src = url;
            }}
            hasBaseImage={Boolean(project.baseImageDataUrl)}
          />
        </div>

        <SidePanels
          adjustOpen={adjustOpen}
          onCloseAdjust={() => setAdjustOpen(false)}
          adjustments={project.adjustments}
          onChangeAdjustments={(adj) => setProject((p) => ({ ...p, adjustments: adj }))}
          onApplyAdjustmentsPermanently={async () => {
            const flat = await flattenCompositeToDataUrl({
              baseImageDataUrl: project.baseImageDataUrl,
              width: project.canvasWidth,
              height: project.canvasHeight,
              adjustments: project.adjustments,
              attachments: project.attachments,
              textLayers: project.textLayers,
              svgOverlays: project.svgOverlays
            });
            setProject((prev) => ({
              ...commitVersion(flat.dataUrl, flat.width, flat.height, 'Baked Adjustments', 'offline', prev),
              attachments: prev.attachments.filter((a) => a.mode === 'reference'),
              textLayers: [],
              svgOverlays: []
            }));
            setAdjustOpen(false);
            showToast('Adjustments saved as new version');
          }}
          onTransform={async (op) => {
            const flat = await flattenCompositeToDataUrl({
              baseImageDataUrl: project.baseImageDataUrl,
              width: project.canvasWidth,
              height: project.canvasHeight,
              adjustments: project.adjustments,
              attachments: [],
              textLayers: [],
              svgOverlays: [],
              rotateDeg: op === 'rotate90' ? 90 : 0,
              flipH: op === 'flipH',
              flipV: op === 'flipV'
            });
            setProject((prev) => commitVersion(flat.dataUrl, flat.width, flat.height, op, 'offline', prev));
          }}
          historyOpen={historyOpen}
          onCloseHistory={() => setHistoryOpen(false)}
          history={project.history}
          historyIndex={project.historyIndex}
          onSelectHistory={(idx) => {
            const v = project.history[idx];
            if (!v) return;
            const img = new Image();
            img.onload = () => {
              setProject((p) => ({
                ...p,
                historyIndex: idx,
                baseImageDataUrl: v.dataUrl,
                canvasWidth: img.naturalWidth || p.canvasWidth,
                canvasHeight: img.naturalHeight || p.canvasHeight
              }));
            };
            img.src = v.dataUrl;
          }}
          textLayers={project.textLayers}
          onRemoveTextLayer={(id) => setProject((p) => ({ ...p, textLayers: p.textLayers.filter((t) => t.id !== id) }))}
          svgOverlays={project.svgOverlays}
          onRemoveSvgOverlay={(id) => setProject((p) => ({ ...p, svgOverlays: p.svgOverlays.filter((s) => s.id !== id) }))}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        serverAvailable={serverAvailable}
        providersState={providersState}
        onProvidersUpdated={setProvidersState}
        onSelectAgent={(agId) => setSelectedAgentId(agId)}
      />

      <WelcomeSetupModal
        open={welcomeOpen}
        onClose={() => {
          setWelcomeOpen(false);
          try {
            localStorage.setItem('oie_onboarding_done', '1');
          } catch {
            // ignore
          }
        }}
        onOpenApiKeys={() => setSettingsOpen(true)}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        projectName={project.name}
        baseWidth={project.canvasWidth}
        baseHeight={project.canvasHeight}
        renderFlattened={() =>
          flattenCompositeToDataUrl({
            baseImageDataUrl: project.baseImageDataUrl,
            width: project.canvasWidth,
            height: project.canvasHeight,
            adjustments: project.adjustments,
            attachments: project.attachments,
            textLayers: project.textLayers,
            svgOverlays: project.svgOverlays
          })
        }
      />

      <OnlineSearchModal
        open={onlineSearchOpen}
        initialSource={onlineSearchSource}
        onClose={() => {
          setOnlineSearchOpen(false);
          fontPickCallbackRef.current = null;
        }}
        onSelectImage={async (url, asBase) => {
          if (fontPickCallbackRef.current) {
            const cb = fontPickCallbackRef.current;
            fontPickCallbackRef.current = null;
            const dataUrl = await resolveWebImageToDataUrl(url);
            if (dataUrl) cb(dataUrl, 'Font Style');
            setOnlineSearchOpen(false);
            return;
          }
          handleAttachFromUrl(url, asBase);
        }}
      />

      {/* Optional 1-Click Install Banner (only shown on ?install=1 before install/dismiss) */}
      {showInstallHint && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-white/15 bg-[#1e1f20]/95 text-[#e3e3e3] shadow-2xl backdrop-blur-md max-w-[92vw]">
          <span className="text-xs leading-snug">
            {installPrompt
              ? 'Install OpenImageEditor on your device for 1-click offline launch.'
              : /macintosh/i.test(navigator.userAgent) && !/chrome|chromium|edg/i.test(navigator.userAgent)
                ? 'In Safari on Mac, click File → Add to Dock to keep OpenImageEditor offline with zero warnings.'
                : 'Click the Install app icon in your browser address bar to add OpenImageEditor to your computer.'}
          </span>
          {installPrompt && (
            <button
              type="button"
              onClick={async () => {
                await installPrompt.prompt();
                try {
                  localStorage.setItem('oie_install_dismissed', '1');
                } catch {}
                setInstallPrompt(null);
                setShowInstallHint(false);
              }}
              className="px-3 py-1 rounded-full bg-[#7baaf7] text-[#0d1117] text-xs font-semibold shrink-0"
            >
              Install
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem('oie_install_dismissed', '1');
              } catch {}
              setInstallPrompt(null);
              setShowInstallHint(false);
            }}
            className="text-xs text-white/60 hover:text-white shrink-0 px-1"
            aria-label="Dismiss install hint"
          >
            ✕
          </button>
        </div>
      )}

      {/* Fast Instant Tooltip Layer (~90ms, 1s quicker than OS hover delay) */}
      <FastTooltip />

      {/* Non-blocking Toast (standard neutral webapp font colour — never yellow or red) */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-2xl text-xs font-medium shadow-2xl border border-white/15 bg-[#1e1f20]/95 text-[#e3e3e3] backdrop-blur-md max-w-[90vw] sm:max-w-lg max-h-40 overflow-y-auto text-center leading-relaxed pointer-events-auto">
          {toast.text}
        </div>
      )}
    </div>
  );
}
export default App;
