import type { ReactNode } from 'react';
import type { StatusTone } from './StatusBadge.js';

const ALERT_SYMBOLS: Record<StatusTone, string> = {
  success: '✓',
  warning: '⚠',
  danger: '✕',
  info: 'ℹ'
};

export interface AlertBannerProps {
  tone: StatusTone;
  children: ReactNode;
}

export function AlertBanner({ tone, children }: AlertBannerProps) {
  const role = tone === 'danger' || tone === 'warning' ? 'alert' : 'status';
  return (
    <div role={role} className={`ggp-alert ggp-alert-${tone}`}>
      <span aria-hidden="true">{ALERT_SYMBOLS[tone]}</span>
      <div>{children}</div>
    </div>
  );
}
