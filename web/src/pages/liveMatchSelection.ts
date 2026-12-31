import { classifyMatchError, getMatchLastActivityMs, getMatchLifecycleStatus } from '@ggp/ui';
import type { CondensedMatch } from './MatchesPage.js';
import { matchRowKey } from './MatchesPage.js';

export const RESULT_MIN_HOLD_MS = 7_000;
export const RESULT_MAX_WAIT_MS = 30_000;
export const STALL_ROTATE_MS = 8 * 60 * 1000;
export const LIST_POLL_INTERVAL_MS = 10_000;
export const ACTIVE_MATCH_POLL_INTERVAL_MS = 3_000;
export const CONTROLS_IDLE_MS = 4_000;

export interface LiveFullMatchJson {
  matchId?: string;
  gameMetaURL?: string;
  hashedMatchHostPK?: string;
  playerNamesFromHost?: string[];
  gameRoleNames?: string[];
  goalValues?: number[];
  isCompleted?: boolean;
  isAborted?: boolean;
  startTime?: number;
  stateTimes?: number[];
  states?: string[];
  moves?: string[][];
  errors?: string[][];
  matchHostPK?: string;
  matchHostSignature?: string;
}

export interface LastMoveTickerEntry {
  actor: string;
  move: string;
  errorLabel?: string;
}

export interface LastMoveTicker {
  stepNumber: number;
  entries: LastMoveTickerEntry[];
}

export interface MatchOutcomeBanner {
  tone: 'success' | 'neutral' | 'danger';
  title: string;
  detail?: string;
  winnerIndices: Set<number>;
}

export function cleanPlayerLabel(rawName: string | undefined, fallback: string): string {
  const cleaned = (rawName ?? '').replace(/\uFFFD+/g, '').trim();
  return cleaned || fallback;
}

export function isLiveCandidate(match: CondensedMatch, nowMs: number = Date.now()): boolean {
  return Boolean(matchRowKey(match)) && getMatchLifecycleStatus(match, nowMs) === 'in_progress';
}

export function getMatchActivityMs(match: CondensedMatch): number {
  const last = getMatchLastActivityMs(match);
  if (typeof last === 'number' && Number.isFinite(last) && last > 0) return last;
  return typeof match.startTime === 'number' && Number.isFinite(match.startTime) ? match.startTime : 0;
}

export function isLiveMatchStalled(
  match: CondensedMatch,
  nowMs: number = Date.now(),
  stallMs: number = STALL_ROTATE_MS
): boolean {
  const activity = getMatchActivityMs(match);
  return activity > 0 && nowMs - activity >= stallMs;
}

function stylesheetRank(url: string | undefined, stylesheetByGameUrl: ReadonlyMap<string, boolean>): number {
  if (!url) return 1;
  const known = stylesheetByGameUrl.get(url);
  if (known === true) return 2;
  if (known === false) return 0;
  return 1;
}

export function sortLiveCandidates(
  matches: Iterable<CondensedMatch>,
  stylesheetByGameUrl: ReadonlyMap<string, boolean>,
  nowMs: number = Date.now(),
  stallMs: number = STALL_ROTATE_MS
): CondensedMatch[] {
  const seen = new Set<string>();
  const live: CondensedMatch[] = [];
  for (const m of matches) {
    const key = matchRowKey(m);
    if (!key || seen.has(key)) continue;
    if (!isLiveCandidate(m, nowMs)) continue;
    seen.add(key);
    live.push(m);
  }

  live.sort((a, b) => {
    const aStalled = isLiveMatchStalled(a, nowMs, stallMs) ? 1 : 0;
    const bStalled = isLiveMatchStalled(b, nowMs, stallMs) ? 1 : 0;
    if (aStalled !== bStalled) return aStalled - bStalled;

    const aStyle = stylesheetRank(a.gameMetaURL, stylesheetByGameUrl);
    const bStyle = stylesheetRank(b.gameMetaURL, stylesheetByGameUrl);
    if (aStyle !== bStyle) return bStyle - aStyle;

    const aActivity = getMatchActivityMs(a);
    const bActivity = getMatchActivityMs(b);
    if (aActivity !== bActivity) return bActivity - aActivity;

    const aStart = a.startTime ?? 0;
    const bStart = b.startTime ?? 0;
    if (aStart !== bStart) return bStart - aStart;

    return matchRowKey(a).localeCompare(matchRowKey(b));
  });

  return live;
}

export function pickNextCandidate(
  sortedCandidates: CondensedMatch[],
  currentKey: string | null,
  mode: 'auto' | 'manual'
): CondensedMatch | null {
  if (sortedCandidates.length === 0) return null;
  if (!currentKey) return sortedCandidates[0] ?? null;

  if (mode === 'manual') {
    const idx = sortedCandidates.findIndex((m) => matchRowKey(m) === currentKey);
    if (idx >= 0 && sortedCandidates.length > 1) {
      return sortedCandidates[(idx + 1) % sortedCandidates.length] ?? null;
    }
  }

  for (const candidate of sortedCandidates) {
    if (matchRowKey(candidate) !== currentKey) {
      return candidate;
    }
  }
  return null;
}

export function pickPreviousCandidate(
  sortedCandidates: CondensedMatch[],
  currentKey: string | null
): CondensedMatch | null {
  if (sortedCandidates.length <= 1) return null;
  if (!currentKey) return sortedCandidates[sortedCandidates.length - 1] ?? null;
  const idx = sortedCandidates.findIndex((m) => matchRowKey(m) === currentKey);
  if (idx >= 0) {
    return sortedCandidates[(idx - 1 + sortedCandidates.length) % sortedCandidates.length] ?? null;
  }
  return sortedCandidates[sortedCandidates.length - 1] ?? null;
}

export function formatLastMoveTicker(
  match: LiveFullMatchJson,
  resolvedRoles: string[]
): LastMoveTicker | null {
  const moves = match.moves;
  if (!Array.isArray(moves) || moves.length === 0) return null;
  const stepNumber = moves.length;
  const lastRow = moves[stepNumber - 1];
  if (!Array.isArray(lastRow) || lastRow.length === 0) return null;
  const errorRow = Array.isArray(match.errors?.[stepNumber]) ? match.errors[stepNumber] : undefined;

  const allEntries: LastMoveTickerEntry[] = lastRow.map((rawMove, idx) => {
    const roleName = resolvedRoles[idx]?.trim();
    const actor = cleanPlayerLabel(match.playerNamesFromHost?.[idx], roleName || `Role ${idx + 1}`);
    const classified = classifyMatchError(errorRow?.[idx]);
    const move = typeof rawMove === 'string' && rawMove.trim() ? rawMove.trim() : '—';
    return {
      actor,
      move,
      errorLabel: classified?.label
    };
  });

  const interesting = allEntries.filter(
    (entry) => entry.move.toLowerCase() !== 'noop' || Boolean(entry.errorLabel)
  );
  return {
    stepNumber,
    entries: interesting.length > 0 ? interesting : allEntries
  };
}

export function formatOutcomeBanner(
  match: LiveFullMatchJson,
  resolvedRoles: string[]
): MatchOutcomeBanner {
  if (match.isAborted) {
    return {
      tone: 'danger',
      title: 'Match Aborted',
      winnerIndices: new Set<number>()
    };
  }

  const goals = Array.isArray(match.goalValues) ? match.goalValues : [];
  if (goals.length === 0) {
    return {
      tone: 'success',
      title: 'Match Completed',
      winnerIndices: new Set<number>()
    };
  }

  const scoreDetail = goals.join(' / ');
  if (goals.length === 1) {
    return {
      tone: 'success',
      title: 'Match Complete',
      detail: `Score: ${goals[0]}`,
      winnerIndices: new Set<number>()
    };
  }

  const maxGoal = Math.max(...goals);
  const minGoal = Math.min(...goals);
  if (maxGoal <= minGoal) {
    return {
      tone: 'neutral',
      title: 'Draw',
      detail: scoreDetail,
      winnerIndices: new Set<number>()
    };
  }

  const winnerIndices = new Set<number>();
  const winnerNames: string[] = [];
  goals.forEach((goal, idx) => {
    if (goal === maxGoal) {
      winnerIndices.add(idx);
      const roleName = resolvedRoles[idx]?.trim();
      winnerNames.push(cleanPlayerLabel(match.playerNamesFromHost?.[idx], roleName || `Player ${idx + 1}`));
    }
  });

  const title =
    winnerNames.length === 1
      ? `${winnerNames[0]} wins!`
      : `${winnerNames.join(' & ')} tie for the win!`;

  return {
    tone: 'success',
    title,
    detail: scoreDetail,
    winnerIndices
  };
}
