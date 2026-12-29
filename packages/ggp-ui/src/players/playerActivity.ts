import { useEffect, useMemo, useState } from 'react';
import { cachedFetchJson, peekCachedJson } from '../cache/cachedFetch.js';

export type PlayerActivityStatus = 'active' | 'recent' | 'inactive';

export const PLAYER_RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export const TILTYARD_PLAYERS_URL = 'https://tiltyard.ggp.org/data/players/';
export const TILTYARD_OVERALL_STATS_URL =
  'https://database.ggp.org/statistics/90bd08a7df7b8113a45f1e537c1853c3974006b2/overall';
export const TILTYARD_RECENT_MATCHES_URL =
  'https://database.ggp.org/query/filter,recent,90bd08a7df7b8113a45f1e537c1853c3974006b2';

const NON_PLAYER_NAMES = new Set(['', 'human', 'anonymous', 'remotebot']);

export interface TiltyardPlayerActivityInput {
  name?: string;
  isEnabled?: boolean;
  isPingable?: boolean;
  infoStatus?: string;
  lastActiveAt?: number;
  activityState?: string;
}

interface OverallLastPlayedResponse {
  lastPlayed?: Record<string, number>;
}

interface RecentMatchesActivityResponse {
  queryMatches?: Array<{
    startTime?: number;
    playerNamesFromHost?: string[];
  }>;
}

export interface PlayerActivityEntry {
  status: PlayerActivityStatus;
  lastActiveAt: number | null;
}

export interface PlayerActivityLookup {
  getStatus: (playerName?: string | null) => PlayerActivityStatus;
  getLastActiveAt: (playerName?: string | null) => number | null;
  getEntry: (playerName?: string | null) => PlayerActivityEntry;
  loaded: boolean;
}

export function isRealPlayerName(name?: string | null): boolean {
  if (!name) return false;
  const cleaned = name.replace(/\uFFFD+/g, '').trim().toLowerCase();
  return !NON_PLAYER_NAMES.has(cleaned);
}

export function computePlayerActivityEntry(
  tiltyard?: TiltyardPlayerActivityInput | null,
  dbLastPlayedMs?: number | null,
  nowMs: number = Date.now()
): PlayerActivityEntry {
  const tyTs =
    typeof tiltyard?.lastActiveAt === 'number' && Number.isFinite(tiltyard.lastActiveAt) && tiltyard.lastActiveAt > 0
      ? tiltyard.lastActiveAt
      : 0;
  const dbTs =
    typeof dbLastPlayedMs === 'number' && Number.isFinite(dbLastPlayedMs) && dbLastPlayedMs > 0
      ? dbLastPlayedMs
      : 0;
  const bestTs = Math.max(tyTs, dbTs);

  const rawState = (tiltyard?.activityState ?? '').trim().toLowerCase();
  const normalizedInfo = (tiltyard?.infoStatus ?? '').trim().toLowerCase();
  const isCurrentlyActive = rawState
    ? rawState === 'active'
    : Boolean(tiltyard?.isEnabled) &&
      (tiltyard?.isPingable === false ||
        normalizedInfo === '' ||
        normalizedInfo === 'available' ||
        normalizedInfo === 'busy');

  if (isCurrentlyActive) {
    return { status: 'active', lastActiveAt: bestTs > 0 ? bestTs : nowMs };
  }

  if (
    rawState === 'recent' ||
    (bestTs > 0 && nowMs - bestTs <= PLAYER_RECENT_WINDOW_MS)
  ) {
    return { status: 'recent', lastActiveAt: bestTs > 0 ? bestTs : null };
  }

  return { status: 'inactive', lastActiveAt: bestTs > 0 ? bestTs : null };
}

export function computePlayerActivityStatus(
  tiltyard?: TiltyardPlayerActivityInput | null,
  dbLastPlayedMs?: number | null,
  nowMs: number = Date.now()
): PlayerActivityStatus {
  return computePlayerActivityEntry(tiltyard, dbLastPlayedMs, nowMs).status;
}

export function extractRecentMatchPlayerTimestamps(
  matches?: Array<{ startTime?: number; playerNamesFromHost?: string[] }>
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(matches)) return out;
  for (const m of matches) {
    const ts = typeof m?.startTime === 'number' && Number.isFinite(m.startTime) ? m.startTime : 0;
    if (ts <= 0 || !Array.isArray(m.playerNamesFromHost)) continue;
    for (const raw of m.playerNamesFromHost) {
      const name = (raw ?? '').replace(/\uFFFD+/g, '').trim();
      if (!name || !isRealPlayerName(name)) continue;
      if (ts > (out[name] ?? 0)) {
        out[name] = ts;
      }
    }
  }
  return out;
}

export interface UsePlayerActivityMapOptions {
  /** Pass local Tiltyard player list when already loaded (avoids an extra fetch). */
  tiltyardPlayers?: TiltyardPlayerActivityInput[];
  /** Pass overall stats `lastPlayed` map when already loaded. */
  overallLastPlayed?: Record<string, number>;
}

const DEFAULT_INACTIVE_ENTRY: PlayerActivityEntry = { status: 'inactive', lastActiveAt: null };

export function usePlayerActivityMap(options?: UsePlayerActivityMapOptions): PlayerActivityLookup {
  const hasProvidedPlayers = options?.tiltyardPlayers !== undefined;
  const hasProvidedLastPlayed = options?.overallLastPlayed !== undefined;

  const [fetchedPlayers, setFetchedPlayers] = useState<Record<string, TiltyardPlayerActivityInput>>(
    () =>
      hasProvidedPlayers
        ? {}
        : (peekCachedJson<Record<string, TiltyardPlayerActivityInput>>(TILTYARD_PLAYERS_URL, 300_000) ?? {})
  );
  const [fetchedOverall, setFetchedOverall] = useState<Record<string, number>>(
    () =>
      hasProvidedLastPlayed
        ? {}
        : (peekCachedJson<OverallLastPlayedResponse>(TILTYARD_OVERALL_STATS_URL, 600_000)?.lastPlayed ?? {})
  );
  const [recentMatchTs, setRecentMatchTs] = useState<Record<string, number>>(() =>
    extractRecentMatchPlayerTimestamps(
      peekCachedJson<RecentMatchesActivityResponse>(TILTYARD_RECENT_MATCHES_URL, 300_000)?.queryMatches
    )
  );
  const [loaded, setLoaded] = useState<boolean>(
    () =>
      hasProvidedPlayers ||
      Boolean(peekCachedJson(TILTYARD_PLAYERS_URL, 300_000))
  );

  useEffect(() => {
    let cancelled = false;
    const tasks: Promise<void>[] = [];

    if (!hasProvidedPlayers) {
      tasks.push(
        cachedFetchJson<Record<string, TiltyardPlayerActivityInput>>(TILTYARD_PLAYERS_URL, {
          freshTtlMs: 60_000,
          staleTtlMs: 300_000,
          onUpdate: (fresh) => {
            if (!cancelled && fresh && typeof fresh === 'object') {
              setFetchedPlayers(fresh);
            }
          }
        })
          .then((data) => {
            if (!cancelled && data && typeof data === 'object') {
              setFetchedPlayers(data);
            }
          })
          .catch(() => {})
      );
    }

    if (!hasProvidedLastPlayed) {
      tasks.push(
        cachedFetchJson<OverallLastPlayedResponse>(TILTYARD_OVERALL_STATS_URL, {
          freshTtlMs: 120_000,
          staleTtlMs: 600_000,
          onUpdate: (fresh) => {
            if (!cancelled && fresh?.lastPlayed) {
              setFetchedOverall(fresh.lastPlayed);
            }
          }
        })
          .then((data) => {
            if (!cancelled && data?.lastPlayed) {
              setFetchedOverall(data.lastPlayed);
            }
          })
          .catch(() => {})
      );
    }

    tasks.push(
      cachedFetchJson<RecentMatchesActivityResponse>(TILTYARD_RECENT_MATCHES_URL, {
        freshTtlMs: 60_000,
        staleTtlMs: 300_000,
        onUpdate: (fresh) => {
          if (!cancelled && fresh?.queryMatches) {
            setRecentMatchTs(extractRecentMatchPlayerTimestamps(fresh.queryMatches));
          }
        }
      })
        .then((data) => {
          if (!cancelled && data?.queryMatches) {
            setRecentMatchTs(extractRecentMatchPlayerTimestamps(data.queryMatches));
          }
        })
        .catch(() => {})
    );

    void Promise.allSettled(tasks).then(() => {
      if (!cancelled) setLoaded(true);
    });

    return () => {
      cancelled = true;
    };
  }, [hasProvidedPlayers, hasProvidedLastPlayed]);

  const { exactMap, lowerMap } = useMemo(() => {
    const exact = new Map<string, PlayerActivityEntry>();
    const lower = new Map<string, PlayerActivityEntry>();
    const now = Date.now();

    const tiltyardByName = new Map<string, TiltyardPlayerActivityInput>();
    if (options?.tiltyardPlayers) {
      for (const p of options.tiltyardPlayers) {
        if (p?.name) tiltyardByName.set(p.name, p);
      }
    } else {
      for (const [key, p] of Object.entries(fetchedPlayers)) {
        const name = p?.name || key;
        if (name) tiltyardByName.set(name, { ...p, name });
      }
    }

    const overallLastPlayed = options?.overallLastPlayed ?? fetchedOverall;
    const allNames = new Set<string>([
      ...tiltyardByName.keys(),
      ...Object.keys(overallLastPlayed),
      ...Object.keys(recentMatchTs)
    ]);

    for (const name of allNames) {
      const ty = tiltyardByName.get(name) ?? null;
      const dbTs = Math.max(overallLastPlayed[name] ?? 0, recentMatchTs[name] ?? 0);
      const entry = computePlayerActivityEntry(ty, dbTs > 0 ? dbTs : null, now);
      exact.set(name, entry);
      lower.set(name.toLowerCase(), entry);
    }

    return { exactMap: exact, lowerMap: lower };
  }, [options?.tiltyardPlayers, options?.overallLastPlayed, fetchedPlayers, fetchedOverall, recentMatchTs]);

  return useMemo<PlayerActivityLookup>(() => {
    const getEntry = (playerName?: string | null): PlayerActivityEntry => {
      if (!playerName) return DEFAULT_INACTIVE_ENTRY;
      const trimmed = playerName.replace(/\uFFFD+/g, '').trim();
      if (!trimmed) return DEFAULT_INACTIVE_ENTRY;
      return exactMap.get(trimmed) ?? lowerMap.get(trimmed.toLowerCase()) ?? DEFAULT_INACTIVE_ENTRY;
    };
    return {
      getEntry,
      getStatus: (name?: string | null) => getEntry(name).status,
      getLastActiveAt: (name?: string | null) => getEntry(name).lastActiveAt,
      loaded
    };
  }, [exactMap, lowerMap, loaded]);
}
