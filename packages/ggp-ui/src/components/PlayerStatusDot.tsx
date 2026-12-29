import type { PlayerActivityStatus } from '../players/playerActivity.js';

export interface PlayerStatusDotProps {
  status: PlayerActivityStatus;
  lastActiveAt?: number | null;
  size?: 'sm' | 'md';
  className?: string;
}

function formatRelativeAge(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function describePlayerActivity(status: PlayerActivityStatus, lastActiveAt?: number | null): string {
  if (status === 'active') {
    return 'Active now';
  }
  if (status === 'recent') {
    return lastActiveAt
      ? `Active ${formatRelativeAge(lastActiveAt)} (away now)`
      : 'Active in the past week (away now)';
  }
  return lastActiveAt
    ? `Inactive (last active ${formatRelativeAge(lastActiveAt)})`
    : 'Inactive (not active in the past week)';
}

export function PlayerStatusDot({
  status,
  lastActiveAt,
  size = 'md',
  className = ''
}: PlayerStatusDotProps) {
  const description = describePlayerActivity(status, lastActiveAt);
  return (
    <span
      className={`ggp-player-dot is-${status}${size === 'sm' ? ' is-sm' : ''}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={description}
      title={description}
    />
  );
}

export interface PlayerActivityLegendProps {
  className?: string;
}

export function PlayerActivityLegend({ className = '' }: PlayerActivityLegendProps) {
  return (
    <span
      className={`ggp-player-legend${className ? ` ${className}` : ''}`}
      aria-label="Player activity key"
    >
      <span className="ggp-player-legend-item">
        <span className="ggp-player-dot is-active is-sm" aria-hidden="true" />
        Active
      </span>
      <span className="ggp-player-legend-item">
        <span className="ggp-player-dot is-recent is-sm" aria-hidden="true" />
        Past week
      </span>
      <span className="ggp-player-legend-item">
        <span className="ggp-player-dot is-inactive is-sm" aria-hidden="true" />
        Inactive
      </span>
    </span>
  );
}
