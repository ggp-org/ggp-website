export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_SYMBOLS: Partial<Record<StatusTone, string>> = {
  success: '✓',
  warning: '⚠',
  danger: '✕'
};

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
}

/**
 * Displays state with text label and icon symbol for success, warning, and danger tones.
 */
export function StatusBadge({ tone, label }: StatusBadgeProps) {
  const symbol = TONE_SYMBOLS[tone];
  return (
    <span className={`ggp-badge ggp-badge-${tone}`}>
      {symbol ? <span aria-hidden="true">{symbol}</span> : null}
      <span>{label}</span>
    </span>
  );
}
