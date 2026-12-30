import { cachedFetchJson } from '../cache/cachedFetch.js';
import { extractMatchKeyFromUrl } from '../search/useOmniSearch.js';

export interface GameStatisticsJson {
  averageMoves?: [number, number];
  agonDifficulty?: number[];
  agonScaledDifficulty?: number[];
  roleCorrelationWithSkill?: number[];
  rolePlayerAverageScore?: Array<Record<string, [number, number]>>;
}

export interface RoleStatRow {
  roleIndex: number;
  roleName: string;
  avgScore: number | null;
  matchSamples: number;
  agonDifficulty: number | null;
  agonScaledDifficulty: number | null;
  skillCorrelation: number | null;
}

export interface GamePlayerStatRow {
  playerName: string;
  avgScore: number;
  totalMatches: number;
  roleScores: Array<number | null>;
  roleMatches: number[];
  elo: number | null;
  agon: number | null;
}

export interface CondensedGameMatch {
  matchId?: string;
  matchURL?: string;
  gameMetaURL?: string;
  hashedMatchHostPK?: string;
  startTime?: number;
  isCompleted?: boolean;
  isAborted?: boolean;
  matchLength?: number;
  lastUpdated?: number;
  playerNamesFromHost?: string[];
  goalValues?: number[];
  hasErrors?: boolean;
  hasErrorsForPlayer?: boolean[];
  timeoutCountsForPlayer?: number[];
  illegalCountsForPlayer?: number[];
  commErrorCountsForPlayer?: number[];
  tournamentNameFromHost?: string;
}

export interface OverallRatingsMap {
  eloRank?: Record<string, number>;
  agonScaledSkill?: Record<string, number>;
}

export function buildCanonicalGameUrls(
  repo: string,
  gameKey: string,
  version: number | string = 0
): { httpUrl: string; httpsUrl: string } {
  const rawVersion = String(version).trim();
  const normalizedVersion = rawVersion.startsWith('v') ? rawVersion : `v${rawVersion || '0'}`;
  const path = `/games/${gameKey}/${normalizedVersion}/`;
  return {
    httpUrl: `http://games.ggp.org/${repo}${path}`,
    httpsUrl: `https://games.ggp.org/${repo}${path}`
  };
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function aggregateRoleStats(
  stats: GameStatisticsJson | null,
  roleNames?: string[]
): RoleStatRow[] {
  const roleCount = Math.max(
    roleNames?.length ?? 0,
    stats?.rolePlayerAverageScore?.length ?? 0,
    stats?.agonDifficulty?.length ?? 0,
    stats?.agonScaledDifficulty?.length ?? 0,
    stats?.roleCorrelationWithSkill?.length ?? 0
  );
  const rows: RoleStatRow[] = [];
  for (let i = 0; i < roleCount; i++) {
    const playerScores = stats?.rolePlayerAverageScore?.[i] ?? {};
    let weightedSum = 0;
    let totalSamples = 0;
    for (const pair of Object.values(playerScores)) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const score = pair[0];
      const count = pair[1];
      if (
        typeof score === 'number' &&
        Number.isFinite(score) &&
        typeof count === 'number' &&
        Number.isFinite(count) &&
        count > 0
      ) {
        weightedSum += score * count;
        totalSamples += count;
      }
    }
    rows.push({
      roleIndex: i,
      roleName: roleNames?.[i]?.trim() || `Role ${i + 1}`,
      avgScore: totalSamples > 0 ? weightedSum / totalSamples : null,
      matchSamples: Math.round(totalSamples),
      agonDifficulty: finiteOrNull(stats?.agonDifficulty?.[i]),
      agonScaledDifficulty: finiteOrNull(stats?.agonScaledDifficulty?.[i]),
      skillCorrelation: finiteOrNull(stats?.roleCorrelationWithSkill?.[i])
    });
  }
  return rows;
}

export function aggregatePlayerLeaderboard(
  stats: GameStatisticsJson | null,
  overallRatings?: OverallRatingsMap | null
): GamePlayerStatRow[] {
  const perRole = stats?.rolePlayerAverageScore ?? [];
  const roleCount = perRole.length;
  const byPlayer = new Map<
    string,
    {
      weightedSum: number;
      totalMatches: number;
      roleWeighted: number[];
      roleCounts: number[];
    }
  >();

  for (let roleIdx = 0; roleIdx < roleCount; roleIdx++) {
    const roleMap = perRole[roleIdx] ?? {};
    for (const [rawName, pair] of Object.entries(roleMap)) {
      const name = rawName.trim();
      if (!name || !Array.isArray(pair) || pair.length < 2) continue;
      const score = pair[0];
      const count = pair[1];
      if (
        typeof score !== 'number' ||
        !Number.isFinite(score) ||
        typeof count !== 'number' ||
        !Number.isFinite(count) ||
        count <= 0
      ) {
        continue;
      }
      let entry = byPlayer.get(name);
      if (!entry) {
        entry = {
          weightedSum: 0,
          totalMatches: 0,
          roleWeighted: Array<number>(roleCount).fill(0),
          roleCounts: Array<number>(roleCount).fill(0)
        };
        byPlayer.set(name, entry);
      }
      entry.weightedSum += score * count;
      entry.totalMatches += count;
      entry.roleWeighted[roleIdx] = (entry.roleWeighted[roleIdx] ?? 0) + score * count;
      entry.roleCounts[roleIdx] = (entry.roleCounts[roleIdx] ?? 0) + count;
    }
  }

  const eloMap = overallRatings?.eloRank ?? {};
  const agonMap = overallRatings?.agonScaledSkill ?? {};
  const rows: GamePlayerStatRow[] = [];
  for (const [playerName, entry] of byPlayer.entries()) {
    rows.push({
      playerName,
      avgScore: entry.totalMatches > 0 ? entry.weightedSum / entry.totalMatches : 0,
      totalMatches: Math.round(entry.totalMatches),
      roleScores: entry.roleCounts.map((cnt, idx) =>
        cnt > 0 ? (entry.roleWeighted[idx] ?? 0) / cnt : null
      ),
      roleMatches: entry.roleCounts.map((cnt) => Math.round(cnt)),
      elo: finiteOrNull(eloMap[playerName]),
      agon: finiteOrNull(agonMap[playerName])
    });
  }

  rows.sort((a, b) => {
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    if (b.totalMatches !== a.totalMatches) return b.totalMatches - a.totalMatches;
    return a.playerName.localeCompare(b.playerName);
  });
  return rows;
}

function isNamedAiPlayer(name: string | undefined): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return lower !== 'random' && lower !== 'human';
}

export function scoreFeaturedMatchCandidate(
  match: CondensedGameMatch,
  eloMap?: Record<string, number>
): number {
  if (!extractMatchKeyFromUrl(match.matchURL)) {
    return Number.NEGATIVE_INFINITY;
  }

  let score = 0;
  if (match.isCompleted && !match.isAborted) {
    score += 1000;
  } else if (match.isAborted) {
    score -= 500;
  }

  const players = match.playerNamesFromHost ?? [];
  const namedPlayers = players.filter((p) => isNamedAiPlayer(p));
  score += namedPlayers.length * 250;
  if (players.length >= 2 && namedPlayers.length === players.length) {
    score += 300;
  }
  const distinctNamed = new Set(namedPlayers.map((p) => p.trim().toLowerCase()));
  if (distinctNamed.size >= 2) {
    score += 150;
  }

  if (eloMap && namedPlayers.length > 0) {
    let eloSum = 0;
    let eloCount = 0;
    for (const name of namedPlayers) {
      const elo = eloMap[name];
      if (typeof elo === 'number' && Number.isFinite(elo)) {
        eloSum += elo;
        eloCount++;
      }
    }
    if (eloCount > 0) {
      const avgElo = eloSum / eloCount;
      const eloBonus = Math.max(-50, Math.min(200, (avgElo - 1000) / 10));
      score += eloBonus;
    }
  }

  const goals = match.goalValues;
  if (Array.isArray(goals) && goals.length > 0) {
    const validGoals = goals.filter((g) => typeof g === 'number' && Number.isFinite(g));
    if (validGoals.length > 0) {
      if (validGoals.every((g) => g === 0)) {
        score -= 200;
      } else if (validGoals.length >= 2) {
        const minGoal = Math.min(...validGoals);
        const maxGoal = Math.max(...validGoals);
        if (maxGoal - minGoal <= 30) {
          score += 70;
        } else if (minGoal > 0) {
          score += 40;
        }
      }
    }
  }

  const startTime = typeof match.startTime === 'number' && Number.isFinite(match.startTime)
    ? match.startTime
    : 0;
  score += Math.min(50, Math.max(0, (startTime / 1e12) * 20));
  return score;
}

export function selectFeaturedMatches(
  matches: CondensedGameMatch[],
  eloMap?: Record<string, number>,
  maxCount = 12
): CondensedGameMatch[] {
  const seen = new Set<string>();
  const candidates: Array<{ match: CondensedGameMatch; score: number }> = [];
  for (const match of matches) {
    const key = extractMatchKeyFromUrl(match.matchURL);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push({ match, score: scoreFeaturedMatchCandidate(match, eloMap) });
  }
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.match.startTime ?? 0) - (a.match.startTime ?? 0);
  });
  return candidates.slice(0, Math.max(0, maxCount)).map((c) => c.match);
}

export function pickInterestingStep(statesLength: number): number {
  if (statesLength <= 1) return 0;
  if (statesLength <= 3) return 1;
  return Math.min(statesLength - 2, Math.max(1, Math.round((statesLength - 1) * 0.6)));
}

function hasStatsContent(stats: GameStatisticsJson | null | undefined): stats is GameStatisticsJson {
  if (!stats || typeof stats !== 'object') return false;
  return Boolean(
    (Array.isArray(stats.averageMoves) && stats.averageMoves[1] > 0) ||
      (Array.isArray(stats.rolePlayerAverageScore) &&
        stats.rolePlayerAverageScore.some((m) => m && Object.keys(m).length > 0)) ||
      (Array.isArray(stats.agonDifficulty) && stats.agonDifficulty.length > 0) ||
      (Array.isArray(stats.agonScaledDifficulty) && stats.agonScaledDifficulty.length > 0) ||
      (Array.isArray(stats.roleCorrelationWithSkill) && stats.roleCorrelationWithSkill.length > 0)
  );
}

export async function fetchGameStatistics(
  databaseUrl: string,
  hostHash: string,
  repo: string,
  gameKey: string,
  version: number | string = 0
): Promise<GameStatisticsJson | null> {
  const base = databaseUrl.replace(/\/+$/, '');
  const { httpUrl, httpsUrl } = buildCanonicalGameUrls(repo, gameKey, version);
  const candidates = [httpUrl, httpsUrl];
  let fallback: GameStatisticsJson | null = null;
  for (const gameUrl of candidates) {
    const endpoint = `${base}/statistics/${encodeURIComponent(hostHash)}/games/${encodeURIComponent(gameUrl)}`;
    try {
      const data = await cachedFetchJson<GameStatisticsJson>(endpoint, {
        freshTtlMs: 120_000,
        staleTtlMs: 600_000
      });
      if (hasStatsContent(data)) {
        return data;
      }
      if (data && !fallback) {
        fallback = data;
      }
    } catch {
      // Try alternate scheme or return null gracefully
    }
  }
  return fallback;
}

export async function fetchRecentGameMatches(
  databaseUrl: string,
  hostHash: string,
  repo: string,
  gameKey: string,
  version: number | string = 0
): Promise<CondensedGameMatch[]> {
  const base = databaseUrl.replace(/\/+$/, '');
  const { httpUrl, httpsUrl } = buildCanonicalGameUrls(repo, gameKey, version);
  const urls = [httpUrl, httpsUrl];

  const responses = await Promise.all(
    urls.map(async (gameUrl) => {
      const rpc = `filterGame,recent,${hostHash},${gameUrl}`;
      const endpoint = `${base}/query/${encodeURIComponent(rpc).replace(/%2C/g, ',')}`;
      try {
        const data = await cachedFetchJson<{ queryMatches?: CondensedGameMatch[] }>(endpoint, {
          freshTtlMs: 60_000,
          staleTtlMs: 300_000
        });
        return Array.isArray(data?.queryMatches) ? data.queryMatches : [];
      } catch {
        return [];
      }
    })
  );

  const byId = new Map<string, CondensedGameMatch>();
  for (const list of responses) {
    for (const match of list) {
      const key = match.matchURL || match.matchId || '';
      if (!key || byId.has(key)) continue;
      byId.set(key, match);
    }
  }
  return Array.from(byId.values()).sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0));
}
