import React, { useEffect, useRef, useState } from 'react';

interface TooltipState {
  text: string;
  x: number;
  y: number;
  placement: 'right' | 'top' | 'bottom';
}

export const FastTooltip: React.FC = () => {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideGraceRef = useRef<number>(0);
  const currentElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hideNow = () => {
      clearTimer();
      currentElRef.current = null;
      setTip((prev) => {
        if (prev) hideGraceRef.current = Date.now();
        return null;
      });
    };

    const computePosition = (el: HTMLElement, text: string): TooltipState => {
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const preferred = el.dataset.tooltipPos;

      const isLeftRail = preferred === 'right' || (rect.left < 96 && rect.top > 72 && rect.bottom < vh - 100);
      if (isLeftRail) {
        return {
          text,
          x: Math.min(vw - 16, rect.right + 10),
          y: Math.max(20, Math.min(vh - 20, rect.top + rect.height / 2)),
          placement: 'right'
        };
      }

      const centerX = Math.max(120, Math.min(vw - 120, rect.left + rect.width / 2));
      if (preferred === 'bottom' || rect.top < 96) {
        return {
          text,
          x: centerX,
          y: rect.bottom + 8,
          placement: 'bottom'
        };
      }

      return {
        text,
        x: centerX,
        y: rect.top - 8,
        placement: 'top'
      };
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rawTarget = e.target as HTMLElement | null;
      const el = rawTarget?.closest?.('[data-tooltip]') as HTMLElement | null;

      if (!el) {
        if (currentElRef.current) hideNow();
        return;
      }

      const text = el.dataset.tooltip?.trim();
      if (!text) return;
      if (currentElRef.current === el) return;

      clearTimer();
      currentElRef.current = el;

      // Instant (0ms) scrub when hopping between adjacent buttons, otherwise ~90ms (~1s faster than native OS tooltip)
      const isWarm = Date.now() - hideGraceRef.current < 350;
      const delay = isWarm ? 0 : 90;

      if (delay === 0) {
        setTip(computePosition(el, text));
      } else {
        showTimerRef.current = window.setTimeout(() => {
          if (currentElRef.current === el && document.contains(el)) {
            setTip(computePosition(el, text));
          }
        }, delay);
      }
    };

    const handlePointerOut = (e: PointerEvent) => {
      const related = e.relatedTarget as HTMLElement | null;
      const nextEl = related?.closest?.('[data-tooltip]') as HTMLElement | null;
      if (!nextEl || nextEl !== currentElRef.current) {
        hideNow();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideNow();
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('pointerdown', hideNow, true);
    document.addEventListener('scroll', hideNow, true);
    window.addEventListener('blur', hideNow);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimer();
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('pointerdown', hideNow, true);
      document.removeEventListener('scroll', hideNow, true);
      window.removeEventListener('blur', hideNow);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  if (!tip) return null;

  const transformClass =
    tip.placement === 'right'
      ? '-translate-y-1/2'
      : tip.placement === 'bottom'
        ? '-translate-x-1/2'
        : '-translate-x-1/2 -translate-y-full';

  return (
    <div
      role="tooltip"
      style={{ left: tip.x, top: tip.y }}
      className={`fixed z-[90] ${transformClass} pointer-events-none select-none w-max max-w-[260px] px-2.5 py-1.5 rounded-xl bg-[#1e1f20]/98 border border-white/15 text-[#e3e3e3] text-[12px] font-medium leading-snug shadow-2xl whitespace-normal backdrop-blur-md`}
    >
      {tip.text}
    </div>
  );
};
