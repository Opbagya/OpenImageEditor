import React, { useState } from 'react';
import { Check, Copy, KeyRound, Palette, Terminal, X } from 'lucide-react';
import type { AgentInfo } from '../types';

interface WelcomeSetupModalProps {
  open: boolean;
  serverAvailable: boolean;
  installedAgents: AgentInfo[];
  onClose: () => void;
  onUseAgent: (agentId: string) => void;
  onOpenApiKeys: () => void;
}

const LOCAL_START_CMD = 'npx -y github:Opbagya/OpenImageEditor open .';

export const WelcomeSetupModal: React.FC<WelcomeSetupModalProps> = ({
  open,
  serverAvailable,
  installedAgents,
  onClose,
  onUseAgent,
  onOpenApiKeys
}) => {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const primaryAgent = installedAgents[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(LOCAL_START_CMD);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4">
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-3xl bg-[#1a1b1d] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-[#e3e3e3]">Welcome to OpenImageEditor</h2>
            <p className="text-xs text-white/60 mt-0.5">
              Pick how you want to edit photos today — you can switch anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close welcome guide"
            className="p-2 rounded-full hover:bg-white/10 text-white/65"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {/* Option 1: Coding Agent (free, no API key needed) */}
          <div className="rounded-2xl bg-[#222428] border border-[#7baaf7]/35 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-[#7baaf7]/20 flex items-center justify-center text-[#9dc0fa]">
                  <Terminal className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">Use a Coding Agent (Recommended)</div>
                  <div className="text-[11px] text-white/55">
                    Antigravity, Claude Code, Codex, or OpenCode — no API key needed.
                  </div>
                </div>
              </div>
              {serverAvailable && primaryAgent && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                  Detected
                </span>
              )}
            </div>

            {serverAvailable && primaryAgent ? (
              <button
                type="button"
                onClick={() => {
                  onUseAgent(primaryAgent.id);
                  onClose();
                }}
                className="w-full py-2 px-3 rounded-xl bg-[#7baaf7] hover:bg-[#93baf9] text-[#0d1117] text-xs font-semibold transition"
              >
                Start with {primaryAgent.name} right here
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-white/65 leading-relaxed">
                  Run this once in Terminal inside any folder — it opens the local editor, installs the global skill, and lets you type edits right inside the web app:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-black/45 rounded-xl px-3 py-2 text-[11px] font-mono text-white/85 truncate">
                    {LOCAL_START_CMD}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-xs font-medium text-white shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Option 2: AI API Key */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenApiKeys();
            }}
            className="w-full text-left rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] p-3.5 flex items-center justify-between gap-3 transition"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-xl bg-white/[0.06] flex items-center justify-center text-white/80">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-medium text-[#e3e3e3]">Use your own AI API Key</div>
                <div className="text-[11px] text-white/55">Gemini, OpenAI, Claude, or custom server directly in browser</div>
              </div>
            </div>
            <span className="text-xs text-[#9dc0fa] shrink-0">Set up →</span>
          </button>

          {/* Option 3: Offline Manual Tools */}
          <button
            type="button"
            onClick={onClose}
            className="w-full text-left rounded-2xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.07] p-3.5 flex items-center justify-between gap-3 transition"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-xl bg-white/[0.05] flex items-center justify-center text-white/75">
                <Palette className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-medium text-[#e3e3e3]">Just draw, crop, add text &amp; export offline</div>
                <div className="text-[11px] text-white/55">100% private in your browser — no AI or Terminal needed</div>
              </div>
            </div>
            <span className="text-xs text-white/60 shrink-0">Start →</span>
          </button>
        </div>
      </div>
    </div>
  );
};
