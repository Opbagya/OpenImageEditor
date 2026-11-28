import React from 'react';
import { KeyRound, Palette, X, Sparkles } from 'lucide-react';

interface WelcomeSetupModalProps {
  open: boolean;
  onClose: () => void;
  onOpenApiKeys: () => void;
}

export const WelcomeSetupModal: React.FC<WelcomeSetupModalProps> = ({
  open,
  onClose,
  onOpenApiKeys
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4">
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-3xl bg-[#1a1b1d] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-[#e3e3e3]">Welcome to OpenImageEditor</h2>
            <p className="text-xs text-white/60 mt-0.5">
              Precision editing with AI models or 100% offline tools.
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
          {/* Option 1: AI API Key */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenApiKeys();
            }}
            className="w-full text-left rounded-2xl bg-[#7baaf7]/10 hover:bg-[#7baaf7]/18 border border-[#7baaf7]/30 p-4 flex items-center justify-between gap-3 transition group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#7baaf7]/20 flex items-center justify-center text-[#9dc0fa]">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <span>Connect an AI Model</span>
                  <Sparkles className="w-3.5 h-3.5 text-[#9dc0fa]" />
                </div>
                <div className="text-xs text-white/60 mt-0.5">
                  Gemini, OpenAI, Claude, or your own custom API key
                </div>
              </div>
            </div>
            <span className="text-xs font-medium text-[#9dc0fa] shrink-0">Set up →</span>
          </button>

          {/* Option 2: Offline Manual Tools */}
          <button
            type="button"
            onClick={onClose}
            className="w-full text-left rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] p-4 flex items-center justify-between gap-3 transition"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center text-white/75">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-medium text-[#e3e3e3]">Offline Photo Tools</div>
                <div className="text-xs text-white/55 mt-0.5">
                  Background remover, privacy blur, crop, adjustments &amp; watermark removal
                </div>
              </div>
            </div>
            <span className="text-xs text-white/60 shrink-0">Open →</span>
          </button>
        </div>
      </div>
    </div>
  );
};
