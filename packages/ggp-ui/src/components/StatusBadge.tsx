export type StatusTone = 'success' | 'warning' | 'danger' | 'info';

const TONE_SYMBOLS: Record<StatusTone, string> = {
  success: '✓',
  warning: '⚠',
  danger: '✕',
  info: 'ℹ'
};

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
}

/**
 * Displays state with both icon symbol and text label (never color alone).
 */
export function StatusBadge({ tone, label }: StatusBadgeProps) {
  return (
    <span className={`ggp-badge ggp-badge-${tone}`}>
      <span aria-hidden="true">{TONE_SYMBOLS[tone]}</span>
      <span>{label}</span>
    </span>
  );
}
