import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  AtSign,
  ChevronDown,
  Pencil,
  Plus,
  Type,
  X,
  Eye,
  Layers
} from 'lucide-react';
import type { AgentInfo, AttachmentItem, CustomKeyConfig, EditRegion, ProviderInfo, QueuedEdit, ToolMode } from '../types';
import { PinterestLogo, GoogleLogo, PexelsLogo } from './OnlineSearchModal';

interface PromptBarProps {
  prompt: string;
  onChangePrompt: (val: string) => void;
  attachments: AttachmentItem[];
  onSelectAttachment: (id: string) => void;
  onToggleAttachmentMode: (id: string) => void;
  onRemoveAttachment: (id: string) => void;
  regions: EditRegion[];
  queue: QueuedEdit[];
  onRemoveQueueItem: (id: string) => void;
  onAttachClick: () => void;
  activeTool: ToolMode;
  onTogglePencil: () => void;
  onToggleText?: () => void;
  onSubmit: () => void;
  isRunning: boolean;
  providers: ProviderInfo[];
  customKey?: CustomKeyConfig;
  activeProviderId: string;
  serverAvailable?: boolean;
  agents?: AgentInfo[];
  onSelectProvider: (id: string) => void;
  onSelectModel?: (providerId: string, model: string) => void;
  onOpenSettings: (tab?: 'providers' | 'agents') => void;
  variants: string[];
  onPickVariant: (dataUrl: string) => void;
  hasBaseImage: boolean;
  onOpenOnlineSearch?: (source: 'pinterest' | 'google' | 'pexels') => void;
}

const MODEL_TAGS: Record<string, string> = {
  auto: 'Auto',
  'gemini-3.1-flash-image': 'Balanced',
  'gemini-3-pro-image': 'Heavy',
  'gemini-3.1-flash-lite-image': 'Light',
  'gemini-2.5-flash-image': 'Fast',
  'gpt-image-2.6-flare': 'Balanced',
  'gpt-image-2.6-sunburst': 'Heavy',
  'gpt-image-2.5-flare': 'Light',
  'gpt-image-2.5-sunburst': 'Legacy',
  'claude-sonnet-4-20250514': 'Balanced',
  'claude-3-7-sonnet-latest': 'Heavy',
  'claude-3-5-haiku-latest': 'Light'
};

const PROVIDER_TIERS: Record<
  string,
  Array<{ tier: 'Auto' | 'Light' | 'Balanced' | 'Heavy'; model: string; hint: string }>
> = {
  google: [
    { tier: 'Auto', model: 'auto', hint: 'Auto · selects gemini-3.1-flash-image for portraits' },
    { tier: 'Light', model: 'gemini-3.1-flash-lite-image', hint: 'Light · gemini-3.1-flash-lite-image for fast swaps' },
    { tier: 'Balanced', model: 'gemini-3.1-flash-image', hint: 'Balanced · gemini-3.1-flash-image for daily realism' },
    { tier: 'Heavy', model: 'gemini-3-pro-image', hint: 'Heavy · gemini-3-pro-image for complex multi-layer scenes' }
  ],
  openai: [
    { tier: 'Auto', model: 'auto', hint: 'Auto · selects gpt-image-2.6-flare for portraits' },
    { tier: 'Light', model: 'gpt-image-2.5-flare', hint: 'Light · gpt-image-2.5-flare for fast edits' },
    { tier: 'Balanced', model: 'gpt-image-2.6-flare', hint: 'Balanced · gpt-image-2.6-flare for daily realism' },
    { tier: 'Heavy', model: 'gpt-image-2.6-sunburst', hint: 'Heavy · gpt-image-2.6-sunburst for complex scenes' }
  ],
  anthropic: [
    { tier: 'Auto', model: 'auto', hint: 'Auto · selects claude-sonnet-4 for vision & SVG' },
    { tier: 'Light', model: 'claude-3-5-haiku-latest', hint: 'Light · claude-3-5-haiku for quick SVG & prompts' },
    { tier: 'Balanced', model: 'claude-sonnet-4-20250514', hint: 'Balanced · claude-sonnet-4 for vision & SVG' },
    { tier: 'Heavy', model: 'claude-3-7-sonnet-latest', hint: 'Heavy · claude-3-7-sonnet for deep layout analysis' }
  ]
};

function tierForModel(providerId: string, model: string | undefined): string {
  if (!model || model === 'auto') return 'Auto';
  const tiers = PROVIDER_TIERS[providerId];
  const found = tiers?.find((t) => t.model === model);
  if (found) return found.tier;
  return MODEL_TAGS[model] || 'Custom';
}

export const PromptBar: React.FC<PromptBarProps> = ({
  prompt,
  onChangePrompt,
  attachments,
  onSelectAttachment,
  onToggleAttachmentMode,
  onRemoveAttachment,
  regions,
  queue,
  onRemoveQueueItem,
  onAttachClick,
  activeTool,
  onTogglePencil,
  onToggleText,
  onSubmit,
  isRunning,
  providers,
  customKey,
  activeProviderId,
  serverAvailable = false,
  agents = [],
  onSelectProvider,
  onSelectModel,
  onOpenSettings,
  variants,
  onPickVariant,
  hasBaseImage,
  onOpenOnlineSearch
}) => {
  const [providerOpen, setProviderOpen] = useState(false);
  const [tierPickerFor, setTierPickerFor] = useState<string | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setProviderOpen(false);
        setTierPickerFor(null);
        setMentionOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const agentItems = agents.length
    ? agents
    : [
        { id: 'claude-code', name: 'Claude Code', installed: false },
        { id: 'opencode', name: 'OpenCode', installed: false },
        { id: 'codex', name: 'OpenAI Codex CLI', installed: false },
        { id: 'antigravity', name: 'Antigravity', installed: false }
      ];
  const activeAgent = activeProviderId.startsWith('agent:')
    ? agentItems.find((a) => `agent:${a.id}` === activeProviderId)
    : undefined;
  const activeProvider = providers.find((p) => p.id === activeProviderId) || providers[0];
  const activeLabel = activeAgent
    ? activeAgent.name
    : activeProviderId === 'custom' && customKey
      ? customKey.name || customKey.model || 'Your key'
      : activeProvider?.shortName || 'Gemini';

  const mentionCandidates = [
    ...attachments.map((a) => ({ tag: a.tag, desc: a.name })),
    ...regions.map((r, i) => ({ tag: `@selection${i + 1}`, desc: r.label }))
  ];

  const handleTextChange = (val: string) => {
    onChangePrompt(val);
    const cursor = textareaRef.current?.selectionStart ?? val.length;
    const beforeCursor = val.slice(0, cursor);
    if (/(^|\s)@[a-zA-Z0-9]*$/.test(beforeCursor) && mentionCandidates.length > 0) {
      setMentionOpen(true);
    } else {
      setMentionOpen(false);
    }
  };

  const insertTag = (tag: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChangePrompt(`${prompt} ${tag} `.trimStart());
      setMentionOpen(false);
      return;
    }
    const cursor = el.selectionStart ?? prompt.length;
    const before = prompt.slice(0, cursor).replace(/@[a-zA-Z0-9]*$/, '');
    const after = prompt.slice(cursor);
    const spacer = before.length > 0 && !before.endsWith(' ') ? ' ' : '';
    const next = `${before}${spacer}${tag} ${after}`;
    onChangePrompt(next);
    setMentionOpen(false);
    setTimeout(() => el.focus(), 0);
  };

  const canSend = Boolean(prompt.trim() || queue.length > 0 || attachments.some((a) => a.instruction.trim()) || regions.some((r) => r.instruction.trim()));

  return (
    <div className="relative z-20 w-full shrink-0 px-3 md:px-6 pb-safe pt-1 flex flex-col items-center">
      {/* Multi-variant strip when generated */}
      {variants.length > 1 && (
        <div className="w-full max-w-3xl mb-2 flex items-center gap-2 overflow-x-auto no-scrollbar px-1">
          <span className="text-[11px] text-white/55 whitespace-nowrap shrink-0">Variants:</span>
          {variants.map((v, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onPickVariant(v)}
              className="shrink-0 rounded-xl overflow-hidden border border-white/15 hover:border-[#7baaf7] transition"
            >
              <img src={v} alt={`Variant ${idx + 1}`} className="w-12 h-12 object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* Main Google-Pics style dark rounded prompt container */}
      <div
        ref={boxRef}
        className="relative w-full max-w-3xl rounded-[24px] bg-[#1e1f20]/95 border border-white/10 shadow-[0_12px_32px_rgba(0,0,0,0.4)] p-2.5 md:p-3"
      >
        {/* Popovers rendered at outer container level so overflow-x-auto never clips them */}
        {providerOpen && (
          <div className="absolute left-3 sm:left-auto sm:right-14 bottom-full mb-2 w-[310px] rounded-2xl bg-[#1e1f21] border border-white/10 shadow-2xl p-2 z-50 max-h-[65dvh] overflow-y-auto">
            <div className="flex items-center justify-between px-2 py-1 mb-1">
              <span className="text-[10.5px] font-semibold tracking-wider uppercase text-white/45">Model Engine</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-white/65">
                Ready
              </span>
            </div>

            <div className="space-y-1">
              {providers.map((p) => {
                const isSelected = p.id === activeProviderId;
                const isReady = Boolean(p.configured);
                const modelList = p.models || [];
                const currentModel = p.selectedModel || 'auto';
                const currentTier = tierForModel(p.id, currentModel);
                const isTierExpanded = isSelected && isReady && tierPickerFor === p.id && modelList.length > 0;

                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      if (!isReady) return;
                      onSelectProvider(p.id);
                      if (tierPickerFor && tierPickerFor !== p.id) setTierPickerFor(null);
                    }}
                    className={`rounded-xl px-2.5 py-2 transition ${
                      !isReady
                        ? 'opacity-55 cursor-default border border-transparent'
                        : isSelected
                          ? 'bg-[#282a2e] border border-white/12 cursor-pointer'
                          : 'border border-transparent hover:bg-white/[0.05] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[13px] font-medium ${isSelected && isReady ? 'text-white' : 'text-white/75'}`}>
                        {p.shortName}
                      </span>

                      <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                        {!isReady ? (
                          <div className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-white/25 shrink-0" />
                            <span className="text-[11px] text-white/45">Not set</span>
                          </div>
                        ) : (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Configured & ready" />
                            {modelList.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectProvider(p.id);
                                  setTierPickerFor((curr) => (curr === p.id && isSelected ? null : p.id));
                                }}
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                                  isSelected
                                    ? 'bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/10'
                                    : 'text-white/60 hover:text-white/85'
                                }`}
                              >
                                <span>{currentTier}</span>
                                <ChevronDown
                                  className={`w-3 h-3 transition-transform ${isTierExpanded ? 'rotate-180' : ''}`}
                                />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Scalable dynamic model list shown ONLY for configured & active provider when clicked */}
                    {isTierExpanded && (
                      <div className="mt-2 pt-2 border-t border-white/10 space-y-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectProvider(p.id);
                            onSelectModel?.(p.id, 'auto');
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition ${
                            currentModel === 'auto'
                              ? 'bg-[#7baaf7]/15 text-white'
                              : 'text-white/75 hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`text-[11px] w-3 shrink-0 ${currentModel === 'auto' ? 'text-[#7baaf7]' : 'text-transparent'}`}>
                              ✓
                            </span>
                            <span className="text-xs font-medium">Auto</span>
                          </div>
                          <span className="text-[10.5px] text-white/55 truncate">Smart · Picks best model per edit</span>
                        </button>

                        {modelList.map((m) => {
                          const active = currentModel === m;
                          const tag = MODEL_TAGS[m];
                          const shortName = m.replace('-20250514', '').replace('-latest', '');
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                onSelectProvider(p.id);
                                onSelectModel?.(p.id, m);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition ${
                                active
                                  ? 'bg-[#7baaf7]/15 text-white'
                                  : 'text-white/80 hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`text-[11px] w-3 shrink-0 ${active ? 'text-[#7baaf7]' : 'text-transparent'}`}>
                                  ✓
                                </span>
                                <span className="text-[11.5px] font-mono truncate">{shortName}</span>
                              </div>
                              {tag && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.07] text-white/65 shrink-0">
                                  {tag}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {customKey?.enabled && customKey?.configured && (
              <button
                key="custom"
                type="button"
                onClick={() => {
                  onSelectProvider('custom');
                  setProviderOpen(false);
                  setTierPickerFor(null);
                }}
                className={`mt-1 w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] ${
                  activeProviderId === 'custom'
                    ? 'bg-[#282a2e] border border-white/12 text-white'
                    : 'text-white/75 hover:bg-white/[0.05]'
                }`}
              >
                <span className="truncate">{customKey.name || customKey.model}</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              </button>
            )}

            {/* Desktop-only Coding Agents (hidden on mobile phones) */}
            <div className="hidden md:block">
              <div className="my-2 border-t border-white/10" />
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-[10.5px] font-semibold tracking-wider uppercase text-white/45">Coding agents</span>
                {serverAvailable && (
                  <span className="text-[10px] text-emerald-400 font-mono">Live Bridge</span>
                )}
              </div>
              {(() => {
                const activeOrPresent = agentItems.filter((ag) => ag.installed || activeProviderId === `agent:${ag.id}`);
                if (activeOrPresent.length === 0) {
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setProviderOpen(false);
                        setTierPickerFor(null);
                        onOpenSettings('agents');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-white/60 hover:bg-white/[0.06] hover:text-white transition"
                    >
                      <span>Connect Desktop Agent</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.08] text-[#9dc0fa]">1 command ↗</span>
                    </button>
                  );
                }
                return activeOrPresent.map((ag) => {
                  const isSelected = activeProviderId === `agent:${ag.id}`;
                  return (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => {
                        setProviderOpen(false);
                        setTierPickerFor(null);
                        if (!serverAvailable) {
                          onOpenSettings('agents');
                          return;
                        }
                        onSelectProvider(`agent:${ag.id}`);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition ${
                        isSelected
                          ? 'bg-[#282a2e] border border-white/12 text-white'
                          : 'text-white/75 hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="font-medium">{ag.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10.5px] text-emerald-400/85">Ready</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        )}
        {/* @ Mention Autocomplete Popover */}
        {mentionOpen && mentionCandidates.length > 0 && (
          <div className="absolute left-3 bottom-full mb-2 w-64 rounded-2xl bg-[#242527] border border-white/15 shadow-xl p-1.5 z-40">
            <div className="px-2.5 py-1 text-[11px] font-medium text-white/50">Reference in prompt</div>
            {mentionCandidates.map((m) => (
              <button
                key={m.tag}
                type="button"
                onClick={() => insertTag(m.tag)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.08] text-left"
              >
                <span className="text-xs font-semibold text-[#9dc0fa]">{m.tag}</span>
                <span className="text-[11px] text-white/55 truncate">{m.desc}</span>
              </button>
            ))}
          </div>
        )}

        {/* Bottom Attachments & Edit Queue Strip */}
        {(attachments.length > 0 || queue.length > 0) && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-1.5 border-b border-white/[0.07]">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-xl bg-white/[0.05] border border-white/[0.09] shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectAttachment(att.id);
                    insertTag(att.tag);
                  }}
                  className="flex items-center gap-1.5 text-left"
                  data-tooltip={`Select ${att.tag} on canvas & insert tag`}
                >
                  <img src={att.dataUrl} alt={att.tag} className="w-6 h-6 rounded-lg object-cover bg-black/40" />
                  <span className="text-xs font-semibold text-[#9dc0fa] whitespace-nowrap">{att.tag}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleAttachmentMode(att.id)}
                  data-tooltip={att.mode === 'overlay' ? 'Placed on canvas (click for Ref Only)' : 'Reference only (click to place on canvas)'}
                  className="p-1 rounded-md hover:bg-white/10 text-white/60"
                >
                  {att.mode === 'overlay' ? <Layers className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Remove ${att.tag}`}
                  className="p-0.5 rounded-lg hover:bg-white/10 text-white/55 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            {queue.map((q, idx) => (
              <div
                key={q.id}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#7baaf7]/15 border border-[#7baaf7]/30 shrink-0 max-w-[220px]"
              >
                <span className="text-[11px] font-semibold text-[#9dc0fa] shrink-0">#{idx + 1}</span>
                <span className="text-[11px] text-white/90 truncate">
                  {q.targetTag}: {q.instruction}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveQueueItem(q.id)}
                  className="text-white/60 hover:text-white shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Prompt Input */}
        <textarea
          ref={textareaRef}
          rows={1}
          value={prompt}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (canSend && !isRunning) onSubmit();
            }
          }}
          placeholder={
            hasBaseImage
              ? `Edit this image with ${activeLabel} (or type @image1)...`
              : `Describe an image to generate with ${activeLabel}...`
          }
          className="w-full resize-none bg-transparent px-2 py-1 text-sm text-white placeholder:text-white/40 outline-none max-h-28 leading-relaxed"
        />

        {/* Controls Footer Row inside Prompt Box */}
        <div className="flex items-center justify-between gap-2 pt-1.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
            {/* + Attach Image */}
            <button
              type="button"
              onClick={onAttachClick}
              data-tooltip="Attach image (@image1, @image2...)"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/85 whitespace-nowrap shrink-0 transition"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Attach</span>
            </button>

            {/* Quick @ button if attachments exist */}
            {mentionCandidates.length > 0 && (
              <button
                type="button"
                onClick={() => setMentionOpen((v) => !v)}
                data-tooltip="Insert @image tag"
                aria-label="Insert @image tag"
                className="p-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-[#9dc0fa] shrink-0"
              >
                <AtSign className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Pencil quick toggle */}
            {hasBaseImage && (
              <button
                type="button"
                onClick={onTogglePencil}
                data-tooltip="Circle or draw to show AI where to edit"
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 transition ${
                  activeTool === 'pencil'
                    ? 'bg-[#7baaf7]/25 text-[#9dc0fa] border border-[#7baaf7]/40'
                    : 'bg-white/[0.05] hover:bg-white/[0.11] text-white/80'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pencil</span>
              </button>
            )}

            {/* Text tool toggle */}
            {hasBaseImage && onToggleText && (
              <button
                type="button"
                onClick={onToggleText}
                data-tooltip="Add or edit text on canvas (T)"
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 transition ${
                  activeTool === 'text'
                    ? 'bg-[#7baaf7]/25 text-[#9dc0fa] border border-[#7baaf7]/40'
                    : 'bg-white/[0.05] hover:bg-white/[0.11] text-white/80'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>Text</span>
              </button>
            )}

            {/* Agent / Provider Switcher */}
            <button
              type="button"
              onClick={() => {
                setProviderOpen((v) => !v);
                setMentionOpen(false);
              }}
              data-tooltip="Switch AI model or Coding Agent"
              aria-haspopup="menu"
              aria-expanded={providerOpen}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.11] text-xs text-white/85 whitespace-nowrap shrink-0"
            >
              <span>{activeLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-white/60" />
            </button>

            {/* Online Photos & Inspiration: Pinterest, Google, Pexels */}
            {onOpenOnlineSearch && (
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenOnlineSearch('pinterest')}
                  data-tooltip="Pinterest Inspiration Tab"
                  aria-label="Pinterest"
                  className="w-5 h-5 rounded-full flex items-center justify-center transition hover:scale-110 active:scale-95 cursor-pointer overflow-hidden hover:brightness-110"
                >
                  <PinterestLogo className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOnlineSearch('google')}
                  data-tooltip="Google Images Tab"
                  aria-label="Google Images"
                  className="w-5 h-5 rounded-full bg-white/95 flex items-center justify-center transition hover:scale-110 active:scale-95 cursor-pointer p-0.5 hover:brightness-105"
                >
                  <GoogleLogo className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOnlineSearch('pexels')}
                  data-tooltip="Pexels Stock Photos Tab"
                  aria-label="Pexels"
                  className="w-5 h-5 rounded-full flex items-center justify-center transition hover:scale-110 active:scale-95 cursor-pointer overflow-hidden hover:brightness-110"
                >
                  <PexelsLogo className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Send / Execute Queue Button */}
          <button
            type="button"
            disabled={!canSend || isRunning}
            onClick={onSubmit}
            data-tooltip="Run edit"
            aria-label="Run edit"
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
              canSend && !isRunning
                ? 'bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] shadow-md'
                : 'bg-white/[0.08] text-white/35 cursor-not-allowed'
            }`}
          >
            {isRunning ? (
              <span className="w-4 h-4 rounded-full border-2 border-[#0d1117]/30 border-t-[#0d1117] animate-spin" />
            ) : (
              <ArrowUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
