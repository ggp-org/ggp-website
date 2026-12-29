import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface InfoTooltipProps {
  /** Accessible name describing what this info button reveals (e.g. "About Skill Signal"). */
  label: string;
  children: ReactNode;
}

type ToggleEventLike = Event & { newState?: string };

/**
 * Accessible toggletip combining `interestfor` (hover/focus/long-press) with
 * `popover="hint"` + `popovertargetaction="show"` (click/tap/Enter), plus minimal
 * progressive-enhancement fallbacks where `hint` or `interestfor` are unsupported.
 */
export function InfoTooltip({ label, children }: InfoTooltipProps) {
  const reactId = useId();
  const popoverId = `ggp-info-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const trigger = triggerRef.current;
    const popover = popoverRef.current;
    if (!trigger || !popover) return;

    const onToggle = (ev: Event) => {
      const next = (ev as ToggleEventLike).newState;
      setOpen(next === 'open');
    };
    popover.addEventListener('toggle', onToggle);

    // Fallback: browsers without popover="hint" default it to "manual"; switch to
    // "auto" on beforetoggle so click-opened toggletips still light-dismiss.
    const probe = document.createElement('div');
    probe.popover = 'hint';
    const supportsHint = probe.popover === 'hint';
    const onBeforeToggle = (ev: Event) => {
      if ((ev as ToggleEventLike).newState === 'open' && popover.getAttribute('popover') === 'hint') {
        try {
          popover.setAttribute('popover', 'auto');
        } catch {
          // Ignore unsupported runtime mutation
        }
      }
    };
    if (!supportsHint) {
      popover.addEventListener('beforetoggle', onBeforeToggle);
    }

    // Fallback: browsers without native interestfor get hover + focus opening
    // with a brief close delay so users can move the pointer over the tooltip.
    const supportsInterest =
      typeof HTMLButtonElement !== 'undefined' && 'interestForElement' in HTMLButtonElement.prototype;
    let closeTimer: number | null = null;

    const clearCloseTimer = () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    };

    const showTip = () => {
      clearCloseTimer();
      try {
        if (typeof popover.showPopover === 'function' && !popover.matches(':popover-open')) {
          popover.showPopover();
        }
      } catch {
        // Ignore if popover API is unavailable in the environment
      }
    };

    const scheduleHideTip = () => {
      clearCloseTimer();
      closeTimer = window.setTimeout(() => {
        try {
          if (typeof popover.hidePopover === 'function' && popover.matches(':popover-open')) {
            popover.hidePopover();
          }
        } catch {
          // Ignore
        }
      }, 150);
    };

    const onTriggerBlur = () => scheduleHideTip();

    if (!supportsInterest) {
      trigger.addEventListener('pointerenter', showTip);
      trigger.addEventListener('pointerleave', scheduleHideTip);
      trigger.addEventListener('focus', showTip);
      trigger.addEventListener('blur', onTriggerBlur);
      popover.addEventListener('pointerenter', clearCloseTimer);
      popover.addEventListener('pointerleave', scheduleHideTip);
    }

    return () => {
      popover.removeEventListener('toggle', onToggle);
      if (!supportsHint) {
        popover.removeEventListener('beforetoggle', onBeforeToggle);
      }
      if (!supportsInterest) {
        clearCloseTimer();
        trigger.removeEventListener('pointerenter', showTip);
        trigger.removeEventListener('pointerleave', scheduleHideTip);
        trigger.removeEventListener('focus', showTip);
        trigger.removeEventListener('blur', onTriggerBlur);
        popover.removeEventListener('pointerenter', clearCloseTimer);
        popover.removeEventListener('pointerleave', scheduleHideTip);
      }
    };
  }, []);

  return (
    <span className="ggp-info-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="ggp-info-trigger"
        aria-label={label}
        aria-expanded={open}
        {...({
          interestfor: popoverId,
          popovertarget: popoverId,
          popovertargetaction: 'show'
        } as Record<string, string>)}
      >
        <span aria-hidden="true">i</span>
      </button>
      <div
        ref={popoverRef}
        id={popoverId}
        role="tooltip"
        className="ggp-info-popover"
        {...({ popover: 'hint' } as Record<string, string>)}
      >
        {children}
      </div>
    </span>
  );
}
