import type { ReactNode } from 'react';
import { InfoTooltip } from './InfoTooltip.js';

export interface MetricCardProps {
  label: string;
  value: string | number;
  detail?: string;
  info?: ReactNode;
  infoLabel?: string;
}

export function MetricCard({ label, value, detail, info, infoLabel }: MetricCardProps) {
  return (
    <div className="ggp-card">
      <p className={info ? 'ggp-metric-label ggp-metric-label-row' : 'ggp-metric-label'}>
        <span>{label}</span>
        {info ? <InfoTooltip label={infoLabel ?? `About ${label}`}>{info}</InfoTooltip> : null}
      </p>
      <p className="ggp-metric-value">{value}</p>
      {detail ? <p className="ggp-metric-detail">{detail}</p> : null}
    </div>
  );
}
