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

export type MatchErrorKind = 'timeout' | 'illegal' | 'comm' | 'other';

export interface ClassifiedMatchError {
  kind: MatchErrorKind;
  raw: string;
  detail: string;
  label: string;
  tooltip: string;
}

export interface PlayerErrorSummary {
  total: number;
  timeoutCount: number;
  illegalCount: number;
  commCount: number;
  otherCount: number;
}

export interface MatchErrorsSummary {
  total: number;
  timeoutCount: number;
  illegalCount: number;
  commCount: number;
  otherCount: number;
  byPlayer: PlayerErrorSummary[];
}

function emptyPlayerErrorSummary(): PlayerErrorSummary {
  return { total: 0, timeoutCount: 0, illegalCount: 0, commCount: 0, otherCount: 0 };
}

export function classifyMatchError(rawError?: string | null): ClassifiedMatchError | null {
  const raw = typeof rawError === 'string' ? rawError.trim() : '';
  if (!raw) return null;
  const upper = raw.toUpperCase();

  if (upper === 'TO' || upper.startsWith('TO ') || upper === 'TIMEOUT' || upper.startsWith('TIMEOUT ')) {
    const detail = raw.includes(' ') ? raw.slice(raw.indexOf(' ') + 1).trim() : '';
    return {
      kind: 'timeout',
      raw,
      detail,
      label: 'Timed out',
      tooltip: detail
        ? `Did not respond in time (${detail}); random legal move substituted.`
        : 'Did not respond in time; random legal move substituted.'
    };
  }

  if (upper === 'IL' || upper.startsWith('IL ') || upper === 'ILLEGAL' || upper.startsWith('ILLEGAL ')) {
    const detail = raw.includes(' ') ? raw.slice(raw.indexOf(' ') + 1).trim() : '';
    return {
      kind: 'illegal',
      raw,
      detail,
      label: 'Illegal',
      tooltip: detail
        ? `Illegal move "${detail}"; random legal move substituted.`
        : 'Illegal move; random legal move substituted.'
    };
  }

  if (upper === 'CE' || upper.startsWith('CE ')) {
    const detail = raw.includes(' ') ? raw.slice(raw.indexOf(' ') + 1).trim() : '';
    const httpMatch = /^HTTP\s+\d{3}$/i.exec(detail);
    return {
      kind: 'comm',
      raw,
      detail,
      label: httpMatch ? detail.toUpperCase() : 'Conn error',
      tooltip: detail
        ? `Connection error (${detail}); random legal move substituted.`
        : 'Connection error; random legal move substituted.'
    };
  }

  return {
    kind: 'other',
    raw,
    detail: raw,
    label: 'Error',
    tooltip: `Error: ${raw}`
  };
}

export function summarizeMatchErrors(
  errors?: ReadonlyArray<ReadonlyArray<string>> | null,
  playerCount?: number
): MatchErrorsSummary {
  const inferredPlayers = Math.max(
    playerCount ?? 0,
    ...(errors ?? []).map((row) => (Array.isArray(row) ? row.length : 0))
  );
  const byPlayer = Array.from({ length: Math.max(0, inferredPlayers) }, () => emptyPlayerErrorSummary());
  const overall = emptyPlayerErrorSummary();

  if (Array.isArray(errors)) {
    for (const row of errors) {
      if (!Array.isArray(row)) continue;
      for (let seat = 0; seat < row.length; seat++) {
        const classified = classifyMatchError(row[seat]);
        if (!classified) continue;
        const target = byPlayer[seat];
        if (target) {
          target.total++;
          if (classified.kind === 'timeout') target.timeoutCount++;
          else if (classified.kind === 'illegal') target.illegalCount++;
          else if (classified.kind === 'comm') target.commCount++;
          else target.otherCount++;
        }
        overall.total++;
        if (classified.kind === 'timeout') overall.timeoutCount++;
        else if (classified.kind === 'illegal') overall.illegalCount++;
        else if (classified.kind === 'comm') overall.commCount++;
        else overall.otherCount++;
      }
    }
  }

  return { ...overall, byPlayer };
}

export function formatErrorSummaryShort(summary: PlayerErrorSummary): string {
  const parts: string[] = [];
  if (summary.timeoutCount > 0) {
    parts.push(`${summary.timeoutCount} ${summary.timeoutCount === 1 ? 'timeout' : 'timeouts'}`);
  }
  if (summary.illegalCount > 0) {
    parts.push(`${summary.illegalCount} illegal`);
  }
  if (summary.commCount > 0) {
    parts.push(`${summary.commCount} conn err`);
  }
  if (summary.otherCount > 0) {
    parts.push(`${summary.otherCount} ${summary.otherCount === 1 ? 'err' : 'errs'}`);
  }
  return parts.join(' · ');
}

export function formatErrorSummaryVerbose(summary: PlayerErrorSummary): string {
  const parts: string[] = [];
  if (summary.timeoutCount > 0) {
    parts.push(`${summary.timeoutCount} ${summary.timeoutCount === 1 ? 'timeout' : 'timeouts'}`);
  }
  if (summary.illegalCount > 0) {
    parts.push(`${summary.illegalCount} illegal ${summary.illegalCount === 1 ? 'move' : 'moves'}`);
  }
  if (summary.commCount > 0) {
    parts.push(`${summary.commCount} connection ${summary.commCount === 1 ? 'error' : 'errors'}`);
  }
  if (summary.otherCount > 0) {
    parts.push(`${summary.otherCount} ${summary.otherCount === 1 ? 'error' : 'errors'}`);
  }
  return parts.length > 0 ? `${parts.join(', ')} (random legal moves substituted)` : '';
}

