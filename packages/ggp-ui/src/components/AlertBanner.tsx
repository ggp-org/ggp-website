import type { ReactNode } from 'react';
import type { StatusTone } from './StatusBadge.js';

const ALERT_SYMBOLS: Partial<Record<StatusTone, string>> = {
  success: '✓',
  warning: '⚠',
  danger: '✕'
};

export interface AlertBannerProps {
  tone: StatusTone;
  children: ReactNode;
}

export function AlertBanner({ tone, children }: AlertBannerProps) {
  const role = tone === 'danger' || tone === 'warning' ? 'alert' : 'status';
  const symbol = ALERT_SYMBOLS[tone];
  return (
    <div role={role} className={`ggp-alert ggp-alert-${tone}`}>
      {symbol ? <span aria-hidden="true">{symbol}</span> : null}
      <div>{children}</div>
    </div>
  );
}
