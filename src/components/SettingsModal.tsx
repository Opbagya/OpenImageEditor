import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Terminal,
  X
} from 'lucide-react';
import type { AgentBridgeInfo, CustomApiFormat, ProvidersState } from '../types';
import {
  activateProvider,
  fetchAgentBridgeInfo,
  saveProvider,
  testProvider
} from '../utils/studioClient';

interface SettingsModalProps {
  open: boolean;
  initialTab?: 'providers' | 'agents';
  onClose: () => void;
  serverAvailable: boolean;
  providersState: ProvidersState | null;
  onProvidersUpdated: (next: ProvidersState) => void;
}

const DEFAULT_AGENTS = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    docsUrl: 'https://docs.anthropic.com/en/docs/claude-code/overview',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    command: 'npx -y github:Opbagya/OpenImageEditor open && claude',
    prompt: 'Read .openimageeditor/SKILL.md and edit the active image in OpenImageEditor.'
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    docsUrl: 'https://opencode.ai/docs',
    keyUrl: 'https://opencode.ai/docs/providers',
    command: 'npx -y github:Opbagya/OpenImageEditor open && opencode',
    prompt: 'Read .openimageeditor/SKILL.md and update the open canvas with your edits.'
  },
  {
    id: 'codex',
    name: 'OpenAI Codex CLI',
    docsUrl: 'https://github.com/openai/codex',
    keyUrl: 'https://platform.openai.com/api-keys',
    command: 'npx -y github:Opbagya/OpenImageEditor open && codex',
    prompt: 'Follow .openimageeditor/SKILL.md to inspect circled areas and edit the image.'
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    docsUrl: 'https://antigravity.google',
    keyUrl: 'https://aistudio.google.com/apikey',
    command: 'npx -y github:Opbagya/OpenImageEditor open .',
    prompt: 'Read .openimageeditor/SKILL.md and inspect .openimageeditor/exports/current-canvas.png before editing.'
  }
];

const FORMAT_DEFAULT_ADDR: Record<CustomApiFormat, string> = {
  'openai-responses': 'https://api.openai.com/v1',
  'openai-images': 'https://api.openai.com/v1',
  'openai-chat': 'https://api.openai.com/v1',
  'anthropic-messages': 'https://api.anthropic.com',
  'google-gemini': 'https://generativelanguage.googleapis.com/v1beta'
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'providers',
  onClose,
  serverAvailable,
  providersState,
  onProvidersUpdated
}) => {
  const [tab, setTab] = useState<'providers' | 'agents'>(initialTab);
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  const [draftModels, setDraftModels] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ id: string; msg: string } | null>(null);
  const [agentInfo, setAgentInfo] = useState<AgentBridgeInfo | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // "Your own key" form state matching OpenFilm
  const [customExpanded, setCustomExpanded] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customFormat, setCustomFormat] = useState<CustomApiFormat>('openai-responses');
  const [customAddress, setCustomAddress] = useState('https://api.openai.com/v1');
  const [customModel, setCustomModel] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !providersState?.customKey) return;
    setCustomName(providersState.customKey.name || '');
    setCustomFormat(providersState.customKey.format || 'openai-responses');
    setCustomAddress(providersState.customKey.address || 'https://api.openai.com/v1');
    setCustomModel(providersState.customKey.model || '');
  }, [open, providersState?.customKey]);

  useEffect(() => {
    if (!open) return;
    fetchAgentBridgeInfo(serverAvailable).then(setAgentInfo).catch(() => {});
  }, [open, serverAvailable]);

  if (!open || !providersState) return null;

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const commitDraftsIfAny = async (providerId: string, setActive?: boolean) => {
    const hasKey = draftKeys[providerId]?.trim();
    const hasModel = draftModels[providerId];
    if (!hasKey && !hasModel && !setActive) return providersState;
    const next = await saveProvider(serverAvailable, {
      providerId,
      apiKey: hasKey ? draftKeys[providerId] : undefined,
      model: hasModel,
      setActive
    });
    onProvidersUpdated(next);
    if (hasKey) {
      setDraftKeys((prev) => {
        const copy = { ...prev };
        delete copy[providerId];
        return copy;
      });
    }
    return next;
  };

  const handleClose = async () => {
    // Auto-save any typed keys so pasting a key and closing never loses it
    for (const id of Object.keys(draftKeys)) {
      if (draftKeys[id]?.trim()) {
        await commitDraftsIfAny(id, false).catch(() => {});
      }
    }
    onClose();
  };

  const handleSave = async (providerId: string, setActive = true) => {
    setFeedback(null);
    try {
      await commitDraftsIfAny(providerId, setActive);
      setFeedback({ id: providerId, msg: 'Saved on this device.' });
    } catch (e) {
      setFeedback({ id: providerId, msg: (e as Error).message });
    }
  };

  const handleClearKey = async (providerId: string) => {
    const next = await saveProvider(serverAvailable, { providerId, apiKey: '' });
    onProvidersUpdated(next);
    setFeedback({ id: providerId, msg: 'Key removed.' });
  };

  const handleTest = async (providerId: string) => {
    setTestingId(providerId);
    setFeedback(null);
    try {
      await commitDraftsIfAny(providerId, false);
      const res = await testProvider(serverAvailable, providerId);
      setFeedback({
        id: providerId,
        msg: res.ok ? res.message || 'Connected.' : res.error || 'Could not verify key.'
      });
    } catch (e) {
      setFeedback({ id: providerId, msg: (e as Error).message });
    } finally {
      setTestingId(null);
    }
  };

  const handleCheckAndSaveCustom = async () => {
    setTestingId('custom');
    setFeedback(null);
    try {
      const next = await saveProvider(serverAvailable, {
        providerId: 'custom',
        apiKey: customApiKey.trim() ? customApiKey.trim() : undefined,
        setActive: true,
        customConfig: {
          enabled: true,
          name: customName.trim(),
          format: customFormat,
          address: customAddress.trim(),
          model: customModel.trim()
        }
      });
      onProvidersUpdated(next);
      setCustomApiKey('');
      const res = await testProvider(serverAvailable, 'custom');
      setFeedback({
        id: 'custom',
        msg: res.ok ? res.message || 'Saved and verified.' : res.error || 'Saved, check address/key.'
      });
      if (res.ok) setCustomExpanded(false);
    } catch (e) {
      setFeedback({ id: 'custom', msg: (e as Error).message });
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleCustom = async () => {
    const nextEnabled = !providersState.customKey.enabled;
    const next = await saveProvider(serverAvailable, {
      providerId: 'custom',
      setActive: nextEnabled && providersState.customKey.configured,
      customConfig: { enabled: nextEnabled }
    });
    onProvidersUpdated(next);
    if (nextEnabled && !providersState.customKey.configured) {
      setCustomExpanded(true);
    }
  };

  const agentsList = agentInfo?.agents?.length ? agentInfo.agents : DEFAULT_AGENTS;
  const ck = providersState.customKey;

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4">
      <div className="w-full md:max-w-2xl h-[88dvh] md:h-[82dvh] rounded-t-3xl md:rounded-3xl bg-[#1a1b1d] border border-white/10 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#e3e3e3]">Settings</h2>
            <p className="text-xs text-white/55 truncate">Your keys stay on your own device, and each goes only to its service.</p>
          </div>
          <button type="button" onClick={handleClose} aria-label="Close settings" className="p-2 rounded-full hover:bg-white/10 text-white/75">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 2-tab switcher */}
        <div className="flex items-center gap-2 px-5 py-2.5 border-b border-white/[0.06] bg-[#161718] shrink-0">
          <button
            type="button"
            onClick={() => setTab('providers')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
              tab === 'providers' ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40' : 'text-white/65 hover:bg-white/[0.06]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>AI Keys</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('agents')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
              tab === 'agents' ? 'bg-[#7baaf7]/20 text-[#9dc0fa] border border-[#7baaf7]/40' : 'text-white/65 hover:bg-white/[0.06]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Coding Agents</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-3 pb-safe">
          {tab === 'providers' && (
            <>
              {/* Standard Providers: Google Gemini, OpenAI, Anthropic Claude */}
              {providersState.providers.map((p) => {
                const isActive = providersState.activeProvider === p.id;
                const draftKey = draftKeys[p.id] ?? '';
                const modelVal = draftModels[p.id] ?? p.selectedModel;
                return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-4 transition ${
                      isActive ? 'bg-[#222428] border-[#7baaf7]/50' : 'bg-white/[0.025] border-white/[0.08]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#e3e3e3]">{p.name}</span>
                          {p.configured && (
                            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-white/[0.08] text-white/80">
                              <CheckCircle2 className="w-3 h-3" />
                              {p.last4 ? `Saved ••••${p.last4}` : 'Ready'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-white/55 mt-0.5">{p.description}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={p.keyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#9dc0fa] whitespace-nowrap"
                        >
                          <span>{p.keyLabel}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            await commitDraftsIfAny(p.id, true);
                            const next = await activateProvider(serverAvailable, p.id);
                            onProvidersUpdated(next);
                          }}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                            isActive
                              ? 'bg-[#7baaf7] text-[#0d1117]'
                              : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
                          }`}
                        >
                          {isActive ? 'Active' : 'Use'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                      <div>
                        <label className="block text-[11px] text-white/55 mb-1">API Key</label>
                        <input
                          type="password"
                          autoComplete="off"
                          placeholder={p.last4 ? `Saved ••••${p.last4} (paste to change)` : 'Paste API key...'}
                          value={draftKey}
                          onChange={(e) => setDraftKeys((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSave(p.id, true);
                          }}
                          className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-white/55 mb-1">Model</label>
                        <select
                          value={modelVal}
                          onChange={async (e) => {
                            const m = e.target.value;
                            setDraftModels((prev) => ({ ...prev, [p.id]: m }));
                            const next = await saveProvider(serverAvailable, { providerId: p.id, model: m });
                            onProvidersUpdated(next);
                          }}
                          className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                        >
                          {p.models.map((m) => (
                            <option key={m} value={m} className="bg-[#1e1f20]">
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSave(p.id, true)}
                          className="px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-medium text-white"
                        >
                          Save &amp; Use
                        </button>
                        <button
                          type="button"
                          disabled={testingId === p.id}
                          onClick={() => handleTest(p.id)}
                          className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs text-white/80 disabled:opacity-50"
                        >
                          {testingId === p.id ? 'Checking...' : 'Test'}
                        </button>
                        {p.configured && (
                          <button
                            type="button"
                            onClick={() => handleClearKey(p.id)}
                            className="px-2.5 py-1.5 rounded-xl text-xs text-white/60 hover:bg-white/10 hover:text-white"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      {feedback?.id === p.id && <span className="text-xs text-[#e3e3e3]/85">{feedback.msg}</span>}
                    </div>
                  </div>
                );
              })}

              {/* "Your own key" BYOK Card (OpenFilm style) */}
              <div
                className={`rounded-2xl border p-4 transition ${
                  providersState.activeProvider === 'custom'
                    ? 'bg-[#222428] border-[#7baaf7]/50'
                    : 'bg-white/[0.025] border-white/[0.08]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0">
                      <KeyRound className="w-4 h-4 text-white/80" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#e3e3e3]">Your own key</div>
                      <div className="text-xs text-white/55 truncate">
                        {ck.configured
                          ? `${ck.name || ck.model}${ck.last4 ? ` · ••••${ck.last4}` : ''}`
                          : 'Not set up'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCustomExpanded((v) => !v)}
                      className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white"
                    >
                      {customExpanded ? 'Hide' : ck.configured ? 'Edit' : 'Set up'}
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={ck.enabled}
                      aria-label="Enable your own key"
                      onClick={handleToggleCustom}
                      className={`w-10 h-6 rounded-full p-0.5 transition ${
                        ck.enabled ? 'bg-[#7baaf7]' : 'bg-white/20'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                          ck.enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {customExpanded && (
                  <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1.5 sm:gap-3">
                      <label className="text-xs text-white/70">Name</label>
                      <input
                        type="text"
                        placeholder="Shown in the editor (the model, when empty)"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1.5 sm:gap-3">
                      <label className="text-xs text-white/70">API format</label>
                      <select
                        value={customFormat}
                        onChange={(e) => {
                          const nextFmt = e.target.value as CustomApiFormat;
                          setCustomFormat(nextFmt);
                          setCustomAddress(FORMAT_DEFAULT_ADDR[nextFmt]);
                        }}
                        className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      >
                        <option value="openai-responses" className="bg-[#1e1f20]">OpenAI Responses</option>
                        <option value="openai-images" className="bg-[#1e1f20]">OpenAI Images</option>
                        <option value="openai-chat" className="bg-[#1e1f20]">OpenAI Chat / Compatible</option>
                        <option value="anthropic-messages" className="bg-[#1e1f20]">Anthropic Messages</option>
                        <option value="google-gemini" className="bg-[#1e1f20]">Google Gemini</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1.5 sm:gap-3">
                      <label className="text-xs text-white/70">Address</label>
                      <input
                        type="url"
                        placeholder="https://api.openai.com/v1"
                        value={customAddress}
                        onChange={(e) => setCustomAddress(e.target.value)}
                        className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1.5 sm:gap-3">
                      <label className="text-xs text-white/70">Model</label>
                      <input
                        type="text"
                        placeholder="The model's name, as the service names it"
                        value={customModel}
                        onChange={(e) => setCustomModel(e.target.value)}
                        className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1.5 sm:gap-3">
                      <label className="text-xs text-white/70">API key</label>
                      <input
                        type="password"
                        autoComplete="off"
                        placeholder={ck.last4 ? `Saved ••••${ck.last4} (paste to replace)` : 'Paste your API key'}
                        value={customApiKey}
                        onChange={(e) => setCustomApiKey(e.target.value)}
                        className="w-full bg-black/35 border border-white/10 focus:border-[#7baaf7]/60 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      {feedback?.id === 'custom' ? (
                        <span className="text-xs text-[#e3e3e3]/85">{feedback.msg}</span>
                      ) : (
                        <span className="text-[11px] text-white/45">Works with any compatible endpoint or model.</span>
                      )}

                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setCustomExpanded(false)}
                          className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-white/85"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={testingId === 'custom'}
                          onClick={handleCheckAndSaveCustom}
                          className="px-3.5 py-1.5 rounded-xl bg-[#e3e3e3] hover:bg-white text-[#131314] text-xs font-semibold disabled:opacity-50"
                        >
                          {testingId === 'custom' ? 'Checking...' : 'Check and save'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!customExpanded && feedback?.id === 'custom' && (
                  <div className="mt-2 text-xs text-[#e3e3e3]/85">{feedback.msg}</div>
                )}
              </div>

              <p className="text-[11px] text-white/45 leading-relaxed px-1 pt-1">
                Your keys stay on this device, and each goes only to its service.
              </p>
            </>
          )}

          {tab === 'agents' && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 text-xs text-white/75 leading-relaxed space-y-1">
                <div className="font-semibold text-white">Why use a Coding Agent?</div>
                <p>
                  Using a key in <strong>AI Keys</strong> calls Gemini or OpenAI directly with your own API billing.
                  Using a <strong>Coding Agent</strong> (like Antigravity or Claude Code on your computer) lets that agent create/edit images for you directly and send updates live to this screen without using your personal API quota.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {agentsList.map((ag) => (
                  <div key={ag.id} className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{ag.name}</span>
                      <div className="flex items-center gap-2">
                        <a
                          href={ag.keyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-[#9dc0fa] hover:underline inline-flex items-center gap-1"
                        >
                          Get Key <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={ag.docsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-white/60 hover:underline inline-flex items-center gap-1"
                        >
                          Docs <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    <div className="bg-black/45 rounded-xl p-2.5 text-[11px] font-mono text-white/80 break-all">
                      {ag.command}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(ag.id + '-cmd', ag.command)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === ag.id + '-cmd' ? 'Copied!' : 'Copy Cmd'}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(ag.id + '-prompt', ag.prompt)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-[#7baaf7]/20 hover:bg-[#7baaf7]/30 text-xs text-[#9dc0fa]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === ag.id + '-prompt' ? 'Copied!' : 'Copy Prompt'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
