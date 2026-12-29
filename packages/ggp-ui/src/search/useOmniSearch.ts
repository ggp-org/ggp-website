import { useEffect, useMemo, useState } from 'react';
import { cachedFetchJson, peekCachedJson } from '../cache/cachedFetch.js';
import {
  computePlayerActivityEntry,
  extractRecentMatchPlayerTimestamps,
  isTiltyardMatch,
  type PlayerActivityStatus,
  type TiltyardPlayerActivityInput
} from '../players/playerActivity.js';
import {
  MATCH_ABANDONED_IDLE_MS,
  getMatchLastActivityMs,
  getMatchLifecycleStatus
} from '../stats/matchStatus.js';
import { SITE_PAGES } from './siteIndex.js';

export type SearchCategory = 'rulesets' | 'matches' | 'players' | 'tournaments' | 'docs';

export interface OmniSearchItem {
  id: string;
  category: SearchCategory;
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
  activityStatus?: PlayerActivityStatus;
  lastActiveAt?: number | null;
}

export interface OmniSearchGroups {
  rulesets: OmniSearchItem[];
  matches: OmniSearchItem[];
  players: OmniSearchItem[];
  tournaments: OmniSearchItem[];
  docs: OmniSearchItem[];
}

interface RawGameMeta {
  gameName?: string;
  numRoles?: number;
  curator?: string;
  roleNames?: string[];
  stylesheet?: string;
  user_interface?: string;
}

interface CachedRuleset {
  repo: 'base' | 'dresden' | 'stanford';
  key: string;
  gameName: string;
  numRoles?: number;
  curator?: string;
  hasVisual: boolean;
  hasUi: boolean;
  recordedMatches: number;
  humanOnlineMatches: number;
  searchText: string;
}

interface CachedPlayer {
  name: string;
  elo?: number;
  agon?: number;
  matches?: number;
  isActive: boolean;
  isTiltyardPlayer: boolean;
  activityStatus: PlayerActivityStatus;
  lastActiveAt?: number | null;
  isRegisteredForTourney: boolean;
  searchText: string;
}

interface CachedTournament {
  id: string;
  name: string;
  playerCount: number;
  status: string;
  searchText: string;
}

interface CachedMatch {
  item: OmniSearchItem;
  startTime?: number;
  lastActivityMs?: number | null;
  isCompleted: boolean;
  isAborted: boolean;
  searchText: string;
}

interface RawMatchSummary {
  matchURL?: string;
  matchKey?: string;
  matchId?: string;
  gameMetaURL?: string;
  hashedMatchHostPK?: string;
  tournamentNameFromHost?: string;
  playerNamesFromHost?: string[];
  playerNames?: string[];
  isCompleted?: boolean;
  isAborted?: boolean;
  startTime?: number;
  matchLength?: number;
  lastUpdated?: number;
  lastMoveAt?: number;
  createdAt?: string;
}

interface RawTiltyardPlayer extends TiltyardPlayerActivityInput {
  isRegisteredForTourney?: boolean;
}

interface OverallStatsResponse {
  observedPlayers?: string[];
  eloRank?: Record<string, number>;
  agonScaledSkill?: Record<string, number>;
  averageMoves?: Record<string, [number, number]>;
  averageScore?: Record<string, [number, number]>;
  errorRateForPlayer?: Record<string, [number, number]>;
  lastPlayed?: Record<string, number>;
  // Legacy fallback fields for older payloads / mocks
  playerRatings?: Record<string, number>;
  eloRatings?: Record<string, number>;
  playerStats?: Record<string, { matches?: number; elo?: number; rating?: number }>;
}

const HOST_HASH_TO_SLUG: Record<string, string> = {
  '90bd08a7df7b8113a45f1e537c1853c3974006b2': 'tiltyard',
  'f69721b2f73839e513eed991e96824f1af218ac1': 'dresden',
  '5bc94f8e793772e8585a444f2fc95d2ac087fed0': 'artemis',
  '0ca7065b86d7646166d86233f9e23ac47d8320d4': 'sample',
  '52bd861857f677a2432837fcf2f7d73a4e6b30d7': 'cs227b'
};

interface LoadedGlobalIndex {
  rulesets: CachedRuleset[];
  players: CachedPlayer[];
  tournaments: CachedTournament[];
  recentMatches: CachedMatch[];
}

let cachedIndexPromise: Promise<LoadedGlobalIndex> | null = null;
let cachedIndexValue: LoadedGlobalIndex | null = null;

export function normalizeGameKey(gameMetaUrl?: string): string | null {
  if (!gameMetaUrl) return null;
  const match = gameMetaUrl.match(/games\.ggp\.org\/(base|dresden|stanford)\/games\/([^/?#]+)(?:\/(v\d+))?/i);
  if (!match || !match[1] || !match[2]) return null;
  return `${match[1].toLowerCase()}:${match[2].toLowerCase()}`;
}

function normalizeGameVersionKey(gameMetaUrl: string): string | null {
  const match = gameMetaUrl.match(/games\.ggp\.org\/(base|dresden|stanford)\/games\/([^/?#]+)(?:\/(v\d+))?/i);
  if (!match || !match[1] || !match[2]) return null;
  const version = match[3] ? match[3].toLowerCase() : 'v0';
  return `${match[1].toLowerCase()}:${match[2].toLowerCase()}:${version}`;
}

export function computeRulesetBoost(r: {
  repo: string;
  hasUi: boolean;
  hasVisual: boolean;
  recordedMatches: number;
  humanOnlineMatches: number;
}): number {
  let boost = 0;
  if (r.repo === 'base') {
    boost += 3.0;
  }
  if (r.hasUi) {
    boost += 2.5;
  } else if (r.hasVisual) {
    boost += 1.0;
  }
  if (r.repo === 'base' && r.hasUi) {
    boost += 1.0;
  }
  if (r.recordedMatches > 0) {
    boost += Math.min(4.5, Math.log10(r.recordedMatches + 1) * 1.0);
  }
  if (r.humanOnlineMatches > 0) {
    boost += Math.min(3.0, Math.log2(r.humanOnlineMatches + 1) * 0.85);
  }
  return boost;
}

export function computePlayerBoost(p: {
  isActive: boolean;
  isRegisteredForTourney?: boolean;
  elo?: number;
  agon?: number;
  matches?: number;
}): number {
  let boost = 0;
  if (p.isActive) {
    boost += 4.0;
    if (p.isRegisteredForTourney) {
      boost += 0.5;
    }
  }
  if (typeof p.elo === 'number' && Number.isFinite(p.elo)) {
    const normalizedElo = Math.max(0, Math.min(1, (p.elo + 200) / 450));
    boost += normalizedElo * 3.5;
  }
  if (typeof p.agon === 'number' && Number.isFinite(p.agon)) {
    const normalizedAgon = Math.max(0, Math.min(1, p.agon));
    boost += normalizedAgon * 3.0;
  }
  if (typeof p.matches === 'number' && Number.isFinite(p.matches) && p.matches > 0) {
    boost += Math.min(3.0, Math.log10(p.matches + 1) * 0.65);
  }
  return boost;
}

const DIGIT_TO_WORD: Record<string, string> = {
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine'
};

const WORD_TO_DIGIT: Record<string, string> = Object.fromEntries(
  Object.entries(DIGIT_TO_WORD).map(([d, w]) => [w, d])
);

const GAME_SYNONYMS: Record<string, string[]> = {
  checkers: ['draughts'],
  draughts: ['checkers'],
  reversi: ['othello'],
  othello: ['reversi'],
  tictactoe: ['tic tac toe']
};

function normalizeSearchText(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandSearchVariants(raw: string): string[] {
  const norm = normalizeSearchText(raw);
  if (!norm) return [];
  const variants = new Set<string>([norm, norm.replace(/\s+/g, '')]);
  const tokens = norm.split(' ');
  const toWords = tokens.map((t) => DIGIT_TO_WORD[t] ?? t).join(' ');
  const toDigits = tokens.map((t) => WORD_TO_DIGIT[t] ?? t).join(' ');
  variants.add(toWords);
  variants.add(toWords.replace(/\s+/g, ''));
  variants.add(toDigits);
  variants.add(toDigits.replace(/\s+/g, ''));
  for (const t of tokens) {
    const syns = GAME_SYNONYMS[t];
    if (syns) {
      for (const syn of syns) variants.add(syn);
    }
  }
  const compact = norm.replace(/\s+/g, '');
  if (GAME_SYNONYMS[compact]) {
    for (const syn of GAME_SYNONYMS[compact]) variants.add(syn);
  }
  return Array.from(variants);
}

function formatSafeElo(value: number): number {
  const rounded = Math.round(value);
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function computeMatchBoost(
  m: { startTime?: number; lastActivityMs?: number | null; isCompleted?: boolean; isAborted?: boolean },
  nowMs = Date.now()
): number {
  let boost = 0;
  const activityTs =
    typeof m.lastActivityMs === 'number' && Number.isFinite(m.lastActivityMs) && m.lastActivityMs > 0
      ? m.lastActivityMs
      : m.startTime;
  const isStale =
    typeof activityTs === 'number' &&
    Number.isFinite(activityTs) &&
    activityTs > 0 &&
    nowMs - activityTs >= MATCH_ABANDONED_IDLE_MS;
  if (typeof m.startTime === 'number' && Number.isFinite(m.startTime) && m.startTime > 0) {
    const ageDays = Math.max(0, (nowMs - m.startTime) / 86_400_000);
    boost += 8 / (1 + Math.log10(ageDays + 1) * 1.35);
  }
  if (!m.isCompleted && !m.isAborted && !isStale) {
    boost += 1.5;
  } else if (m.isCompleted && !m.isAborted) {
    boost += 0.8;
  }
  return boost;
}

export function computeTournamentBoost(t: { status: string; playerCount: number }): number {
  let boost = 0;
  if (t.status === 'In Progress') boost += 4.0;
  else if (t.status === 'Scheduled') boost += 2.0;
  if (t.playerCount > 0) {
    boost += Math.min(2.0, Math.log10(t.playerCount + 1));
  }
  return boost;
}

function formatGameTitle(gameMetaUrl?: string): string {
  if (!gameMetaUrl) return 'Unknown game';
  const parts = gameMetaUrl.split('/').filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  const key = /^v\d+$/.test(last) ? (parts[parts.length - 2] ?? last) : last;
  return key.replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function extractMatchKeyFromUrl(matchUrl?: string, fallback?: string): string {
  if (matchUrl) {
    const m = matchUrl.match(/\/matches\/([^/?#]+)\/?/);
    if (m && m[1]) return m[1];
  }
  return fallback ?? '';
}

function mapMatchToCached(match: RawMatchSummary, nowMs = Date.now()): CachedMatch | null {
  const matchKey = extractMatchKeyFromUrl(match.matchURL, match.matchKey || match.matchId);
  if (!matchKey) return null;
  const hostSlug = (match.hashedMatchHostPK && HOST_HASH_TO_SLUG[match.hashedMatchHostPK]) || 'tiltyard';
  const gameTitle = formatGameTitle(match.gameMetaURL);
  const playerList = match.playerNamesFromHost?.length
    ? match.playerNamesFromHost
    : match.playerNames?.length
      ? match.playerNames
      : [];
  const players = playerList.length ? playerList.join(' vs ') : 'Unknown players';
  const isAborted = Boolean(match.isAborted);
  const isCompleted = Boolean(match.isCompleted);

  let startTime: number | undefined;
  if (typeof match.startTime === 'number' && Number.isFinite(match.startTime) && match.startTime > 0) {
    startTime = match.startTime;
  } else if (match.createdAt) {
    const parsed = Date.parse(match.createdAt);
    if (Number.isFinite(parsed) && parsed > 0) startTime = parsed;
  }

  const lastActivityMs = getMatchLastActivityMs(match);
  const lifecycle = getMatchLifecycleStatus(match, nowMs);
  const status =
    lifecycle === 'aborted'
      ? 'Aborted'
      : lifecycle === 'completed'
        ? 'Completed'
        : lifecycle === 'abandoned'
          ? 'Abandoned'
          : 'Active';

  const datePart = startTime ? ` · ${new Date(startTime).toLocaleDateString()}` : '';
  const item: OmniSearchItem = {
    id: `match:${matchKey}`,
    category: 'matches',
    title: `${gameTitle} — ${players}`,
    subtitle: `${match.matchId || matchKey}${datePart}`,
    badge: status,
    href: `https://www.ggp.org/view/${hostSlug}/matches/${encodeURIComponent(matchKey)}/`
  };

  return {
    item,
    startTime,
    lastActivityMs,
    isCompleted,
    isAborted,
    searchText: `${gameTitle} ${match.gameMetaURL ?? ''} ${players} ${match.matchId ?? ''} ${matchKey}`.toLowerCase()
  };
}

function scoreSingleVariant(q: string, pRaw: string, kRaw: string, sRaw: string): number {
  const p = normalizeSearchText(pRaw);
  const k = normalizeSearchText(kRaw);
  const pCompact = p.replace(/\s+/g, '');
  const kCompact = k.replace(/\s+/g, '');
  const qCompact = q.replace(/\s+/g, '');
  if (p === q || k === q || (qCompact && (pCompact === qCompact || kCompact === qCompact))) return 100;
  if (p.startsWith(q) || k.startsWith(q) || (qCompact && (pCompact.startsWith(qCompact) || kCompact.startsWith(qCompact)))) return 75;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRe = new RegExp(`(?:^|[\\s_-])${escaped}`);
  if (wordRe.test(p) || wordRe.test(k)) return 55;
  if (p.includes(q) || k.includes(q) || (qCompact.length >= 3 && (pCompact.includes(qCompact) || kCompact.includes(qCompact)))) return 40;
  const s = sRaw.toLowerCase();
  if (s.includes(q) || (qCompact.length >= 3 && s.includes(qCompact))) return 20;
  return 0;
}

function scoreMatch(q: string, primary: string, altKey: string, secondary: string): number {
  if (!q) return 10;
  const direct = scoreSingleVariant(q.toLowerCase(), primary, altKey, secondary);
  if (direct >= 100) return direct;
  let best = direct;
  const variants = expandSearchVariants(q);
  for (const variant of variants) {
    const score = scoreSingleVariant(variant, primary, altKey, secondary);
    if (score > best) best = score;
    if (best === 100) break;
  }
  return best;
}

function getTupleCount(map: Record<string, [number, number]> | undefined, key: string): number | undefined {
  const val = map?.[key];
  if (Array.isArray(val) && val.length >= 2 && typeof val[1] === 'number' && Number.isFinite(val[1])) {
    return val[1];
  }
  return undefined;
}

async function fetchJsonSafe<T>(url: string, freshTtlMs = 300_000): Promise<T | null> {
  try {
    return await cachedFetchJson<T>(url, { freshTtlMs, staleTtlMs: Math.max(freshTtlMs * 3, 600_000) });
  } catch {
    return null;
  }
}

const INDEX_URLS = {
  baseMeta: 'https://games.ggp.org/base/games/metadata',
  dresdenMeta: 'https://games.ggp.org/dresden/games/metadata',
  stanfordMeta: 'https://games.ggp.org/stanford/games/metadata',
  tiltyardStats: 'https://database.ggp.org/statistics/90bd08a7df7b8113a45f1e537c1853c3974006b2/overall',
  allStats: 'https://database.ggp.org/statistics/all/overall',
  tiltyardPlayers: 'https://tiltyard.ggp.org/data/players/',
  tournaments: 'https://tiltyard.ggp.org/data/tournaments/',
  recentMatches: 'https://database.ggp.org/query/filter,recent,all',
  tiltyardRequested:
    'https://database.ggp.org/query/filterTournament,recent,90bd08a7df7b8113a45f1e537c1853c3974006b2,tiltyard_requested',
  tiltyardLive: 'https://tiltyard.ggp.org/api/matches'
} as const;

type RawTournamentsResponse = Array<{
  id?: string;
  name?: string;
  hasBegun?: boolean;
  hasFinished?: boolean;
  players?: string[];
}>;

interface GlobalIndexPayloads {
  baseMeta: Record<string, RawGameMeta> | null;
  dresdenMeta: Record<string, RawGameMeta> | null;
  stanfordMeta: Record<string, RawGameMeta> | null;
  tiltyardStats: OverallStatsResponse | null;
  allStats: OverallStatsResponse | null;
  tiltyardPlayersRaw: Record<string, RawTiltyardPlayer> | null;
  tournamentsRaw: RawTournamentsResponse | null;
  recentRaw: { queryMatches?: RawMatchSummary[] } | null;
  tiltyardRequestedRaw: { queryMatches?: RawMatchSummary[] } | null;
  tiltyardLiveRaw: RawMatchSummary[] | null;
}

function buildGlobalIndex({
  baseMeta,
  dresdenMeta,
  stanfordMeta,
  tiltyardStats,
  allStats,
  tiltyardPlayersRaw,
  tournamentsRaw,
  recentRaw,
  tiltyardRequestedRaw,
  tiltyardLiveRaw
}: GlobalIndexPayloads): LoadedGlobalIndex {
  // Aggregate recorded matches per normalized "<repo>:<key>" without double-counting http/https for the same version
  const versionCounts = new Map<string, number>();
  const ingestGameCounts = (stats: OverallStatsResponse | null) => {
    const avgMoves = stats?.averageMoves;
    if (!avgMoves) return;
    for (const [rawUrl, tuple] of Object.entries(avgMoves)) {
      if (!Array.isArray(tuple) || tuple.length < 2 || typeof tuple[1] !== 'number' || !Number.isFinite(tuple[1])) {
        continue;
      }
      const vKey = normalizeGameVersionKey(rawUrl);
      if (!vKey) continue;
      const prev = versionCounts.get(vKey) ?? 0;
      if (tuple[1] > prev) {
        versionCounts.set(vKey, tuple[1]);
      }
    }
  };
  ingestGameCounts(allStats);
  ingestGameCounts(tiltyardStats);

  const recordedMatchesByGame = new Map<string, number>();
  for (const [vKey, count] of versionCounts.entries()) {
    const lastColon = vKey.lastIndexOf(':');
    const baseKey = lastColon > 0 ? vKey.slice(0, lastColon) : vKey;
    recordedMatchesByGame.set(baseKey, (recordedMatchesByGame.get(baseKey) ?? 0) + count);
  }

  // Aggregate human-chosen online games from tiltyard_requested, kiosk.*, and live hosted Tiltyard matches
  const humanOnlineByGame = new Map<string, number>();
  const seenHumanMatchIds = new Set<string>();
  const countHumanMatch = (m: RawMatchSummary, forceHuman: boolean) => {
    const id = extractMatchKeyFromUrl(m.matchURL, m.matchKey || m.matchId);
    if (id && seenHumanMatchIds.has(id)) return;
    const isHuman =
      forceHuman ||
      m.tournamentNameFromHost === 'tiltyard_requested' ||
      (m.matchId ?? '').startsWith('kiosk.');
    if (!isHuman) return;
    const gKey = normalizeGameKey(m.gameMetaURL);
    if (!gKey) return;
    if (id) seenHumanMatchIds.add(id);
    humanOnlineByGame.set(gKey, (humanOnlineByGame.get(gKey) ?? 0) + 1);
  };
  for (const m of tiltyardRequestedRaw?.queryMatches ?? []) countHumanMatch(m, true);
  for (const m of Array.isArray(tiltyardLiveRaw) ? tiltyardLiveRaw : []) countHumanMatch(m, true);
  for (const m of recentRaw?.queryMatches ?? []) countHumanMatch(m, false);

  const rulesets: CachedRuleset[] = [];
  const pushRepo = (repo: 'base' | 'dresden' | 'stanford', data: Record<string, RawGameMeta> | null) => {
    if (!data) return;
    for (const [key, meta] of Object.entries(data)) {
      const gameName = meta.gameName?.trim() || key;
      const normKey = `${repo}:${key.toLowerCase()}`;
      const aliases = [
        ...expandSearchVariants(gameName),
        ...expandSearchVariants(key)
      ];
      rulesets.push({
        repo,
        key,
        gameName,
        numRoles: meta.numRoles,
        curator: meta.curator,
        hasVisual: Boolean(meta.stylesheet),
        hasUi: Boolean(meta.user_interface),
        recordedMatches: recordedMatchesByGame.get(normKey) ?? 0,
        humanOnlineMatches: humanOnlineByGame.get(normKey) ?? 0,
        searchText: `${gameName} ${key} ${repo} ${meta.curator ?? ''} ${(meta.roleNames ?? []).join(' ')} ${aliases.join(' ')}`.toLowerCase()
      });
    }
  };
  pushRepo('base', baseMeta);
  pushRepo('dresden', dresdenMeta);
  pushRepo('stanford', stanfordMeta);
  rulesets.sort((a, b) => a.gameName.localeCompare(b.gameName));

  // Merge players from Tiltyard registry (active/inactive) + overall stats (Elo, Agon, match counts)
  const nowForPlayers = Date.now();
  const recentPlayerTs = extractRecentMatchPlayerTimestamps([
    ...(recentRaw?.queryMatches ?? []).filter(isTiltyardMatch),
    ...(tiltyardRequestedRaw?.queryMatches ?? [])
  ]);
  const tiltyardByName = new Map<string, RawTiltyardPlayer>();
  const playerMap = new Map<string, CachedPlayer>();
  const ensurePlayer = (name: string): CachedPlayer => {
    let existing = playerMap.get(name);
    if (!existing) {
      existing = {
        name,
        isActive: false,
        isTiltyardPlayer: false,
        activityStatus: 'inactive',
        lastActiveAt: null,
        isRegisteredForTourney: false,
        searchText: name.toLowerCase()
      };
      playerMap.set(name, existing);
    }
    return existing;
  };

  if (tiltyardPlayersRaw && typeof tiltyardPlayersRaw === 'object') {
    for (const [rawKey, p] of Object.entries(tiltyardPlayersRaw)) {
      const name = p?.name?.trim() || rawKey;
      if (!name) continue;
      tiltyardByName.set(name, { ...p, name });
      const entry = ensurePlayer(name);
      entry.isTiltyardPlayer = true;
      if (p?.isRegisteredForTourney) entry.isRegisteredForTourney = true;
    }
  }

  const ingestStats = (stats: OverallStatsResponse | null, isTiltyardSource: boolean) => {
    if (!stats) return;
    const names = new Set<string>([
      ...(stats.observedPlayers ?? []),
      ...Object.keys(stats.eloRank ?? {}),
      ...Object.keys(stats.agonScaledSkill ?? {}),
      ...Object.keys(stats.eloRatings ?? {}),
      ...Object.keys(stats.playerRatings ?? {})
    ]);
    for (const name of names) {
      if (!name) continue;
      const entry = ensurePlayer(name);
      if (isTiltyardSource) entry.isTiltyardPlayer = true;
      const rawElo =
        stats.eloRank?.[name] ??
        stats.eloRatings?.[name] ??
        stats.playerRatings?.[name] ??
        stats.playerStats?.[name]?.elo ??
        stats.playerStats?.[name]?.rating;
      if (entry.elo == null && typeof rawElo === 'number' && Number.isFinite(rawElo)) {
        entry.elo = rawElo;
      }
      const rawAgon = stats.agonScaledSkill?.[name];
      if (entry.agon == null && typeof rawAgon === 'number' && Number.isFinite(rawAgon)) {
        entry.agon = rawAgon;
      }
      const countCandidates = [
        getTupleCount(stats.averageScore, name),
        getTupleCount(stats.errorRateForPlayer, name),
        stats.playerStats?.[name]?.matches
      ].filter((c): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0);
      if (countCandidates.length > 0) {
        const bestCount = Math.max(...countCandidates);
        entry.matches = Math.max(entry.matches ?? 0, bestCount);
      }
      const rawLastPlayed = stats.lastPlayed?.[name];
      if (typeof rawLastPlayed === 'number' && Number.isFinite(rawLastPlayed) && rawLastPlayed > (entry.lastActiveAt ?? 0)) {
        entry.lastActiveAt = rawLastPlayed;
      }
    }
  };
  ingestStats(tiltyardStats, true);
  ingestStats(allStats, false);

  for (const name of Object.keys(recentPlayerTs)) {
    const existing = playerMap.get(name);
    if (existing) existing.isTiltyardPlayer = true;
  }

  for (const entry of playerMap.values()) {
    const ty = tiltyardByName.get(entry.name) ?? null;
    const dbTs = Math.max(entry.lastActiveAt ?? 0, recentPlayerTs[entry.name] ?? 0);
    const computed = computePlayerActivityEntry(ty, dbTs > 0 ? dbTs : null, nowForPlayers);
    entry.activityStatus = computed.status;
    entry.lastActiveAt = computed.lastActiveAt;
    entry.isActive = entry.isTiltyardPlayer && computed.status === 'active';
  }

  const players = Array.from(playerMap.values()).sort(
    (a, b) => computePlayerBoost(b) - computePlayerBoost(a) || a.name.localeCompare(b.name)
  );

  const tournaments: CachedTournament[] = Array.isArray(tournamentsRaw)
    ? tournamentsRaw.map((t, idx) => {
        const id = t.id || `tournament-${idx}`;
        const name = t.name || id;
        const status = t.hasFinished ? 'Completed' : t.hasBegun ? 'In Progress' : 'Scheduled';
        const playerList = Array.isArray(t.players) ? t.players : [];
        return {
          id,
          name,
          playerCount: playerList.length,
          status,
          searchText: `${name} ${id} ${playerList.join(' ')}`.toLowerCase()
        };
      })
    : [];

  // Deduplicate and merge recent matches from database, tiltyard_requested, and live hosted matches
  const recentMap = new Map<string, CachedMatch>();
  const addRecent = (raw: RawMatchSummary) => {
    const mapped = mapMatchToCached(raw);
    if (!mapped) return;
    const existing = recentMap.get(mapped.item.id);
    if (!existing || (mapped.startTime ?? 0) > (existing.startTime ?? 0)) {
      recentMap.set(mapped.item.id, mapped);
    }
  };
  for (const m of Array.isArray(tiltyardLiveRaw) ? tiltyardLiveRaw : []) addRecent(m);
  for (const m of recentRaw?.queryMatches ?? []) addRecent(m);
  for (const m of tiltyardRequestedRaw?.queryMatches ?? []) addRecent(m);

  const recentMatches = Array.from(recentMap.values())
    .sort(
      (a, b) =>
        computeMatchBoost(b) - computeMatchBoost(a) ||
        (b.startTime ?? 0) - (a.startTime ?? 0)
    )
    .slice(0, 40);

  return { rulesets, players, tournaments, recentMatches };
}

function peekGlobalIndex(): LoadedGlobalIndex | null {
  if (cachedIndexValue) return cachedIndexValue;

  const baseMeta = peekCachedJson<Record<string, RawGameMeta>>(INDEX_URLS.baseMeta, 900_000);
  const tiltyardStats = peekCachedJson<OverallStatsResponse>(INDEX_URLS.tiltyardStats, 600_000);
  const tiltyardPlayersRaw = peekCachedJson<Record<string, RawTiltyardPlayer>>(INDEX_URLS.tiltyardPlayers, 600_000);
  const tournamentsRaw = peekCachedJson<RawTournamentsResponse>(INDEX_URLS.tournaments, 600_000);
  const recentRaw = peekCachedJson<{ queryMatches?: RawMatchSummary[] }>(INDEX_URLS.recentMatches, 600_000);

  if (!baseMeta || !tiltyardStats || !tiltyardPlayersRaw || !tournamentsRaw || !recentRaw) {
    return null;
  }

  const built = buildGlobalIndex({
    baseMeta,
    dresdenMeta: peekCachedJson<Record<string, RawGameMeta>>(INDEX_URLS.dresdenMeta, 900_000),
    stanfordMeta: peekCachedJson<Record<string, RawGameMeta>>(INDEX_URLS.stanfordMeta, 900_000),
    tiltyardStats,
    allStats: peekCachedJson<OverallStatsResponse>(INDEX_URLS.allStats, 600_000),
    tiltyardPlayersRaw,
    tournamentsRaw,
    recentRaw,
    tiltyardRequestedRaw: peekCachedJson<{ queryMatches?: RawMatchSummary[] }>(INDEX_URLS.tiltyardRequested, 600_000),
    tiltyardLiveRaw: peekCachedJson<RawMatchSummary[]>(INDEX_URLS.tiltyardLive, 600_000)
  });
  cachedIndexValue = built;
  return built;
}

function loadGlobalIndex(): Promise<LoadedGlobalIndex> {
  if (cachedIndexPromise) return cachedIndexPromise;
  cachedIndexPromise = (async () => {
    const [
      baseMeta,
      dresdenMeta,
      stanfordMeta,
      tiltyardStats,
      allStats,
      tiltyardPlayersRaw,
      tournamentsRaw,
      recentRaw,
      tiltyardRequestedRaw,
      tiltyardLiveRaw
    ] = await Promise.all([
      fetchJsonSafe<Record<string, RawGameMeta>>(INDEX_URLS.baseMeta, 300_000),
      fetchJsonSafe<Record<string, RawGameMeta>>(INDEX_URLS.dresdenMeta, 300_000),
      fetchJsonSafe<Record<string, RawGameMeta>>(INDEX_URLS.stanfordMeta, 300_000),
      fetchJsonSafe<OverallStatsResponse>(INDEX_URLS.tiltyardStats, 120_000),
      fetchJsonSafe<OverallStatsResponse>(INDEX_URLS.allStats, 120_000),
      fetchJsonSafe<Record<string, RawTiltyardPlayer>>(INDEX_URLS.tiltyardPlayers, 120_000),
      fetchJsonSafe<RawTournamentsResponse>(INDEX_URLS.tournaments, 120_000),
      fetchJsonSafe<{ queryMatches?: RawMatchSummary[] }>(INDEX_URLS.recentMatches, 30_000),
      fetchJsonSafe<{ queryMatches?: RawMatchSummary[] }>(INDEX_URLS.tiltyardRequested, 120_000),
      fetchJsonSafe<RawMatchSummary[]>(INDEX_URLS.tiltyardLive, 30_000)
    ]);

    const built = buildGlobalIndex({
      baseMeta,
      dresdenMeta,
      stanfordMeta,
      tiltyardStats,
      allStats,
      tiltyardPlayersRaw,
      tournamentsRaw,
      recentRaw,
      tiltyardRequestedRaw,
      tiltyardLiveRaw
    });
    cachedIndexValue = built;
    return built;
  })();

  return cachedIndexPromise;
}

export function prefetchOmniSearchIndex(): void {
  if (cachedIndexValue !== null) return;
  void loadGlobalIndex();
}

export function resetOmniSearchCacheForTests() {
  cachedIndexPromise = null;
  cachedIndexValue = null;
}

export function useOmniSearch({ open, query }: { open: boolean; query: string }) {
  const [index, setIndex] = useState<LoadedGlobalIndex | null>(() => peekGlobalIndex());
  const [liveMatches, setLiveMatches] = useState<CachedMatch[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);

  const indexLoading = open && index === null;

  useEffect(() => {
    if (!open || index) return;
    let cancelled = false;
    void loadGlobalIndex().then((loaded) => {
      if (!cancelled) {
        setIndex(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, index]);

  const trimmed = query.trim();

  useEffect(() => {
    if (!open || trimmed.length < 2) {
      setLiveMatches([]);
      setMatchesLoading(false);
      return;
    }
    const controller = new AbortController();
    setMatchesLoading(true);
    const timer = window.setTimeout(() => {
      fetch(`https://database.ggp.org/api/search/matches?q=${encodeURIComponent(trimmed)}&limit=10`, {
        signal: controller.signal
      })
        .then((res) => (res.ok ? (res.json() as Promise<{ matches?: RawMatchSummary[] }>) : null))
        .then((data) => {
          if (controller.signal.aborted) return;
          const items = (data?.matches ?? [])
            .map(mapMatchToCached)
            .filter((item): item is CachedMatch => item !== null);
          setLiveMatches(items);
          setMatchesLoading(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setLiveMatches([]);
            setMatchesLoading(false);
          }
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, trimmed]);

  const { groups, topResults } = useMemo(() => {
    const q = trimmed.toLowerCase();
    const nowMs = Date.now();

    const scoredRulesets = (index?.rulesets ?? [])
      .map((r) => {
        const baseScore = scoreMatch(q, r.gameName, r.key, r.searchText);
        if (baseScore === 0) return null;
        const boost = computeRulesetBoost(r);
        const parts = [
          r.repo,
          r.numRoles != null ? `${r.numRoles}p` : 'game',
          r.hasUi ? 'Playable UI' : null,
          r.recordedMatches > 0 ? `${r.recordedMatches.toLocaleString()} matches` : null
        ].filter((part): part is string => Boolean(part));
        const item: OmniSearchItem = {
          id: `ruleset:${r.repo}:${r.key}`,
          category: 'rulesets',
          title: r.gameName,
          subtitle: parts.join(' · '),
          badge: 'Ruleset',
          href: `https://games.ggp.org/?repo=${r.repo}&game=${encodeURIComponent(r.key)}`
        };
        return { item, score: baseScore + boost };
      })
      .filter((x): x is { item: OmniSearchItem; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));

    const scoredPlayers = (index?.players ?? [])
      .map((p) => {
        const baseScore = scoreMatch(q, p.name, '', p.searchText);
        if (baseScore === 0) return null;
        const boost = computePlayerBoost(p);
        const parts = [
          p.isActive ? 'Active' : null,
          p.elo != null ? `Elo ${formatSafeElo(p.elo)}` : null,
          p.agon != null ? `Agon ${p.agon.toFixed(3)}` : null,
          p.matches != null && p.matches > 0 ? `${p.matches.toLocaleString()} matches` : null
        ].filter((part): part is string => Boolean(part));
        const item: OmniSearchItem = {
          id: `player:${p.name}`,
          category: 'players',
          title: p.name,
          subtitle: parts.length > 0 ? parts.join(' · ') : 'Registered player',
          badge: p.isActive ? 'Active' : 'Player',
          href: `https://www.ggp.org/view/tiltyard/players/${encodeURIComponent(p.name)}/`,
          ...(p.isTiltyardPlayer
            ? { activityStatus: p.activityStatus, lastActiveAt: p.lastActiveAt }
            : {})
        };
        return { item, score: baseScore + boost };
      })
      .filter((x): x is { item: OmniSearchItem; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));

    const scoredTournaments = (index?.tournaments ?? [])
      .map((t) => {
        const baseScore = scoreMatch(q, t.name, t.id, t.searchText);
        if (baseScore === 0) return null;
        const boost = computeTournamentBoost(t);
        const item: OmniSearchItem = {
          id: `tournament:${t.id}`,
          category: 'tournaments',
          title: t.name,
          subtitle: `${t.playerCount} players · ${t.status}`,
          badge: 'Tournament',
          href: 'https://tiltyard.ggp.org/#tournaments'
        };
        return { item, score: baseScore + 2 + boost };
      })
      .filter((x): x is { item: OmniSearchItem; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));

    const scoredDocs = SITE_PAGES.map((page): { item: OmniSearchItem; score: number } | null => {
      if (!q) {
        const featured = ['games-repo', 'tiltyard-play', 'kiosk', 'beginners-guide', 'gdl-spec'].includes(page.id);
        if (!featured) return null;
        return {
          item: {
            id: `doc:${page.id}`,
            category: 'docs',
            title: page.title,
            subtitle: page.description,
            badge: page.category,
            href: page.href
          },
          score: 12
        };
      }
      const baseScore = scoreMatch(q, page.title, page.id, `${page.description} ${page.keywords.join(' ')}`);
      if (baseScore === 0) return null;
      return {
        item: {
          id: `doc:${page.id}`,
          category: 'docs',
          title: page.title,
          subtitle: page.description,
          badge: page.category,
          href: page.href
        },
        score: baseScore
      };
    })
      .filter((x): x is { item: OmniSearchItem; score: number } => x !== null)
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));

    let matches: OmniSearchItem[];
    if (trimmed.length >= 2) {
      const merged = new Map<string, CachedMatch>();
      for (const m of liveMatches) merged.set(m.item.id, m);
      for (const m of index?.recentMatches ?? []) {
        if (!merged.has(m.item.id) && scoreMatch(q, m.item.title, m.item.subtitle ?? '', m.searchText) > 0) {
          merged.set(m.item.id, m);
        }
      }
      matches = Array.from(merged.values())
        .sort(
          (a, b) =>
            computeMatchBoost(b, nowMs) - computeMatchBoost(a, nowMs) ||
            (b.startTime ?? 0) - (a.startTime ?? 0)
        )
        .slice(0, 6)
        .map((m) => m.item);
    } else {
      matches = (index?.recentMatches ?? []).slice(0, 3).map((m) => m.item);
    }

    const unifiedRanked = q
      ? [...scoredRulesets, ...scoredPlayers, ...scoredTournaments, ...scoredDocs]
          .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
          .slice(0, 10)
          .map((x) => x.item)
      : index === null
        ? []
        : [
            ...scoredRulesets.slice(0, 3).map((x) => x.item),
            ...scoredPlayers.slice(0, 2).map((x) => x.item),
            ...scoredTournaments.slice(0, 1).map((x) => x.item),
            ...scoredDocs.slice(0, 3).map((x) => x.item)
          ];

    return {
      groups: {
        rulesets: scoredRulesets.slice(0, 10).map((x) => x.item),
        matches,
        players: scoredPlayers.slice(0, 10).map((x) => x.item),
        tournaments: scoredTournaments.slice(0, 6).map((x) => x.item),
        docs: scoredDocs.slice(0, 8).map((x) => x.item)
      } satisfies OmniSearchGroups,
      topResults: unifiedRanked
    };
  }, [index, liveMatches, trimmed]);

  return { groups, topResults, indexLoading, matchesLoading };
}
