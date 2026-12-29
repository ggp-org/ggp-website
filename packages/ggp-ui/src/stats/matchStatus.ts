export const MATCH_ABANDONED_IDLE_MS = 2 * 60 * 60 * 1000;

export type MatchLifecycleStatus = 'completed' | 'aborted' | 'in_progress' | 'abandoned';

export interface MatchStatusInput {
  isCompleted?: boolean;
  isAborted?: boolean;
  startTime?: number;
  matchLength?: number;
  lastUpdated?: number;
  lastMoveAt?: number;
  stateTimes?: number[];
  createdAt?: string;
}

export function getMatchLastActivityMs(match: MatchStatusInput): number | null {
  if (typeof match.lastMoveAt === 'number' && Number.isFinite(match.lastMoveAt) && match.lastMoveAt > 0) {
    return match.lastMoveAt;
  }

  if (Array.isArray(match.stateTimes) && match.stateTimes.length > 0) {
    for (let i = match.stateTimes.length - 1; i >= 0; i--) {
      const ts = match.stateTimes[i];
      if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
        return ts;
      }
    }
  }

  const startMs =
    typeof match.startTime === 'number' && Number.isFinite(match.startTime) && match.startTime > 0
      ? match.startTime
      : match.createdAt
        ? Date.parse(match.createdAt)
        : Number.NaN;

  if (Number.isFinite(startMs) && startMs > 0) {
    if (typeof match.matchLength === 'number' && Number.isFinite(match.matchLength) && match.matchLength > 0) {
      return startMs + match.matchLength;
    }
    if (typeof match.lastUpdated === 'number' && Number.isFinite(match.lastUpdated) && match.lastUpdated >= startMs) {
      return match.lastUpdated;
    }
    return startMs;
  }

  if (typeof match.lastUpdated === 'number' && Number.isFinite(match.lastUpdated) && match.lastUpdated > 0) {
    return match.lastUpdated;
  }

  return null;
}

export function getMatchLifecycleStatus(
  match: MatchStatusInput,
  nowMs: number = Date.now()
): MatchLifecycleStatus {
  if (match.isAborted) return 'aborted';
  if (match.isCompleted) return 'completed';
  const lastActivity = getMatchLastActivityMs(match);
  if (lastActivity !== null && nowMs - lastActivity >= MATCH_ABANDONED_IDLE_MS) {
    return 'abandoned';
  }
  return 'in_progress';
}

export function isMatchAbandoned(match: MatchStatusInput, nowMs: number = Date.now()): boolean {
  return getMatchLifecycleStatus(match, nowMs) === 'abandoned';
}

export function isMatchInProgress(match: MatchStatusInput, nowMs: number = Date.now()): boolean {
  return getMatchLifecycleStatus(match, nowMs) === 'in_progress';
}
