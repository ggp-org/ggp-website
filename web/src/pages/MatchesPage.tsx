import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertBanner,
  DataTable,
  PlayerStatusDot,
  StatusBadge,
  extractMatchKeyFromUrl,
  getMatchLifecycleStatus,
  isRealPlayerName,
  isTiltyardHost,
  isTiltyardMatch,
  peekCachedJson,
  usePlayerActivityMap,
  type PlayerActivityLookup
} from '@ggp/ui';
import { API_CONFIG, KNOWN_HOSTS, formatGameKey, resolveHostHash, resolveHostLabel } from '../config.js';
import {
  MatchErrorIcon,
  PlayerMatchErrorBadge,
  buildMatchErrorIconTitle,
  getPlayerListErrorDisplay,
  hasAnyPerPlayerErrors
} from '../components/MatchErrorIcon.js';
import { usePageSeo } from '../seo/usePageSeo.js';

export interface CondensedMatch {
  matchURL?: string;
  matchId?: string;
  hashedMatchHostPK?: string;
  startTime?: number;
  matchLength?: number;
  lastUpdated?: number;
  gameMetaURL?: string;
  playerNamesFromHost?: string[];
  goalValues?: number[];
  isCompleted?: boolean;
  isAborted?: boolean;
  moveCount?: number;
  hasErrors?: boolean;
  hasErrorsForPlayer?: boolean[];
  allErrorsForPlayer?: boolean[];
  timeoutCountsForPlayer?: number[];
  illegalCountsForPlayer?: number[];
  commErrorCountsForPlayer?: number[];
}

interface QueryResponse {
  queryMatches: CondensedMatch[];
  queryCursor: string;
}

const POLL_INTERVAL_MS = 10_000;
const MAX_SSE_RETAINED = 500;

export function ViewerSubnav({ host, active }: { host: string; active: string }) {
  return (
    <nav className="ggp-subnav" aria-label="Viewer sections">
      <Link className={active === 'matches' ? 'active' : ''} to={`/view/${host}/matches/`}>
        Matches
      </Link>
      <Link className={active === 'players' ? 'active' : ''} to={`/view/${host}/players/`}>
        Players
      </Link>
      <Link className={active === 'games' ? 'active' : ''} to={`/view/${host}/games/`}>
        Games
      </Link>
      <Link className={active === 'reports' ? 'active' : ''} to={`/view/${host}/reports/`}>
        Reports
      </Link>
    </nav>
  );
}

export function HostSelector({ host, section }: { host: string; section: string }) {
  const navigate = useNavigate();
  return (
    <select
      className="ggp-select ggp-viewer-host-select"
      aria-label="Select match host"
      value={KNOWN_HOSTS.some((h) => h.slug === host) ? host : 'tiltyard'}
      onChange={(e) => navigate(`/view/${e.target.value}/${section}/`)}
    >
      {KNOWN_HOSTS.map((h) => (
        <option key={h.slug} value={h.slug}>
          {h.label}
        </option>
      ))}
    </select>
  );
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMatchTime(startTime?: number): { full: string; short: string; title: string } {
  if (!startTime) return { full: '—', short: '—', title: '' };
  const date = new Date(startTime);
  if (Number.isNaN(date.getTime())) return { full: '—', short: '—', title: '' };
  const now = new Date();
  const diffMs = now.getTime() - startTime;
  const mon = SHORT_MONTHS[date.getMonth()] ?? '';
  const day = date.getDate();
  const yr = date.getFullYear();
  const sameYear = yr === now.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');

  const full = sameYear ? `${mon} ${day}, ${hh}:${mm}` : `${mon} ${day}, ${yr}`;
  let short: string;
  if (diffMs >= 0 && diffMs < 60_000) {
    short = 'now';
  } else if (diffMs >= 0 && diffMs < 3_600_000) {
    short = `${Math.floor(diffMs / 60_000)}m`;
  } else if (diffMs >= 0 && diffMs < 86_400_000) {
    short = `${Math.floor(diffMs / 3_600_000)}h`;
  } else if (diffMs >= 0 && diffMs < 7 * 86_400_000) {
    short = `${Math.floor(diffMs / 86_400_000)}d`;
  } else if (sameYear) {
    short = `${mon} ${day}`;
  } else {
    short = `${mon} '${String(yr).slice(-2)}`;
  }

  return { full, short, title: date.toLocaleString() };
}

export function formatCompactScores(goalValues?: number[]): { full: string; short: string } {
  if (!goalValues?.length) return { full: '—', short: '—' };
  return {
    full: goalValues.join(' / '),
    short: goalValues.join('/')
  };
}

function getWinnerIndices(match: CondensedMatch): Set<number> {
  const winners = new Set<number>();
  if (!match.isCompleted || match.isAborted || !match.goalValues || match.goalValues.length < 2) {
    return winners;
  }
  const maxGoal = Math.max(...match.goalValues);
  const minGoal = Math.min(...match.goalValues);
  if (maxGoal <= minGoal) return winners; // draw
  match.goalValues.forEach((g, idx) => {
    if (g === maxGoal) winners.add(idx);
  });
  return winners;
}

export function renderPlayersList(
  match: CondensedMatch,
  playerActivity?: PlayerActivityLookup,
  hostHash?: string
) {
  const names = match.playerNamesFromHost ?? [];
  if (names.length === 0) return '—';
  const cleanNames = names.map((n) => (n ?? '').replace(/\uFFFD+/g, '').trim());
  if (cleanNames.every((n) => !n)) return '—';
  const allowDots = Boolean(
    playerActivity &&
      (!hostHash || isTiltyardHost(hostHash) || hostHash === 'all') &&
      (match.hashedMatchHostPK || hostHash === 'all' ? isTiltyardMatch(match) : true)
  );
  const winners = getWinnerIndices(match);
  return cleanNames.map((name, idx) => {
    const isWinner = winners.has(idx);
    const entry =
      allowDots && playerActivity && isRealPlayerName(name)
        ? hostHash === 'all'
          ? playerActivity.getTiltyardEntry(name)
          : playerActivity.getEntry(name)
        : null;
    const displayName = name || 'Anonymous';
    const errInfo = getPlayerListErrorDisplay(displayName, idx, match);
    const playerClasses = [
      isWinner ? 'ggp-match-winner' : '',
      errInfo ? `ggp-match-player-has-error is-${errInfo.kind}` : ''
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <span key={`${name || 'anon'}-${idx}`} className="ggp-match-player-segment">
        {idx > 0 ? <span className="ggp-match-vs"> vs </span> : null}
        <span className="ggp-match-player-unit">
          {entry ? <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} size="sm" /> : null}
          <span className={playerClasses || undefined} title={errInfo?.tooltip}>
            {displayName}
          </span>
          {errInfo ? <PlayerMatchErrorBadge info={errInfo} /> : null}
        </span>
      </span>
    );
  });
}

export function shortMatchId(matchKey: string): string {
  const clean = matchKey.trim();
  if (!clean) return '';
  return clean.length > 7 ? clean.slice(0, 7) : clean;
}

export function matchRowKey(m: CondensedMatch): string {
  return extractMatchKeyFromUrl(m.matchURL, m.matchId) || m.matchURL || m.matchId || '';
}

export function sortMatchesLiveFirst(list: CondensedMatch[]): CondensedMatch[] {
  const decorated = list.map((match, idx) => ({
    match,
    idx,
    isLive: getMatchLifecycleStatus(match) === 'in_progress' ? 1 : 0,
    startTime: match.startTime ?? 0
  }));
  decorated.sort((a, b) => {
    if (a.isLive !== b.isLive) return b.isLive - a.isLive;
    if (a.startTime !== b.startTime) return b.startTime - a.startTime;
    return a.idx - b.idx;
  });
  return decorated.map((d) => d.match);
}

export function mergeTopPageMatches(
  freshTop: CondensedMatch[],
  existing: CondensedMatch[],
  preserveExtra: boolean
): CondensedMatch[] {
  const seen = new Set<string>();
  const merged: CondensedMatch[] = [];
  let minFreshStartTime = Number.POSITIVE_INFINITY;

  for (const m of freshTop) {
    const key = matchRowKey(m);
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    merged.push(m);
    if (typeof m.startTime === 'number' && m.startTime < minFreshStartTime) {
      minFreshStartTime = m.startTime;
    }
  }

  if (preserveExtra && Number.isFinite(minFreshStartTime)) {
    for (const m of existing) {
      const key = matchRowKey(m);
      if (key && seen.has(key)) continue;
      if ((m.startTime ?? 0) < minFreshStartTime) {
        if (key) seen.add(key);
        merged.push(m);
      }
    }
  }

  return sortMatchesLiveFirst(merged);
}

export function upsertSingleMatch(prev: CondensedMatch[], updated: CondensedMatch): CondensedMatch[] {
  const key = matchRowKey(updated);
  if (!key) return prev;
  const maxLen = Math.min(Math.max(prev.length, 50), MAX_SSE_RETAINED);
  const filtered = prev.filter((m) => matchRowKey(m) !== key);
  return sortMatchesLiveFirst([updated, ...filtered]).slice(0, maxLen);
}

export function MatchesPage() {
  const { host = 'tiltyard' } = useParams();
  const hostHash = resolveHostHash(host);
  const hostLabel = resolveHostLabel(host);
  usePageSeo({
    title: `${hostLabel} Matches — GGP.org`,
    description: `Browse live and completed General Game Playing matches hosted on ${hostLabel}, with move-by-move replays and outcome summaries.`,
    canonicalPath: `/view/${encodeURIComponent(host)}/matches/`
  });
  const initialUrl = `${API_CONFIG.databaseUrl}/query/filter,recent,${encodeURIComponent(hostHash)}`;
  const cachedInitial = peekCachedJson<QueryResponse>(initialUrl, 300_000);
  const playerActivity = usePlayerActivityMap({
    enabled: isTiltyardHost(hostHash) || hostHash === 'all'
  });

  const [matches, setMatches] = useState<CondensedMatch[]>(() =>
    sortMatchesLiveFirst(cachedInitial?.queryMatches ?? [])
  );
  const [cursor, setCursor] = useState<string>(() => cachedInitial?.queryCursor ?? '');
  const [loading, setLoading] = useState<boolean>(() => !cachedInitial);
  const [error, setError] = useState<string | null>(null);
  const activeHostRef = useRef(hostHash);
  const hasLoadedMoreRef = useRef(false);
  const refreshInFlightRef = useRef(false);
  activeHostRef.current = hostHash;

  const refreshTopPage = useCallback(async () => {
    const reqHost = activeHostRef.current;
    if (refreshInFlightRef.current) return;
    const url = `${API_CONFIG.databaseUrl}/query/filter,recent,${encodeURIComponent(reqHost)}`;
    refreshInFlightRef.current = true;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as QueryResponse;
      if (activeHostRef.current !== reqHost) return;
      setMatches((prev) => mergeTopPageMatches(data.queryMatches ?? [], prev, hasLoadedMoreRef.current));
      if (!hasLoadedMoreRef.current) {
        setCursor(data.queryCursor ?? '');
      }
      setError(null);
    } catch {
      // Preserve current list on transient background refresh failures
    } finally {
      refreshInFlightRef.current = false;
    }
  }, []);

  const fetchPage = async (pageCursor: string, append: boolean) => {
    const reqHost = hostHash;
    const suffix = pageCursor ? `,${encodeURIComponent(pageCursor)}` : '';
    const url = `${API_CONFIG.databaseUrl}/query/filter,recent,${encodeURIComponent(reqHost)}${suffix}`;

    if (!pageCursor && !append) {
      hasLoadedMoreRef.current = false;
      const cached = peekCachedJson<QueryResponse>(url, 300_000);
      if (cached) {
        setMatches(sortMatchesLiveFirst(cached.queryMatches ?? []));
        setCursor(cached.queryCursor ?? '');
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as QueryResponse;
        if (activeHostRef.current !== reqHost) return;
        setMatches(sortMatchesLiveFirst(data.queryMatches ?? []));
        setCursor(data.queryCursor ?? '');
      } catch (err) {
        if (activeHostRef.current !== reqHost) return;
        if (!cached) {
          setError(err instanceof Error ? err.message : 'Failed to load matches');
        }
      } finally {
        if (activeHostRef.current === reqHost) {
          setLoading(false);
        }
      }
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as QueryResponse;
      if (activeHostRef.current !== reqHost) return;
      if (append) {
        hasLoadedMoreRef.current = true;
        setMatches((prev) => {
          const seen = new Set(prev.map(matchRowKey).filter(Boolean));
          const additions = (data.queryMatches ?? []).filter((m) => {
            const k = matchRowKey(m);
            if (!k) return true;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          return sortMatchesLiveFirst([...prev, ...additions]);
        });
      } else {
        hasLoadedMoreRef.current = false;
        setMatches(sortMatchesLiveFirst(data.queryMatches ?? []));
      }
      setCursor(data.queryCursor ?? '');
    } catch (err) {
      if (activeHostRef.current !== reqHost) return;
      setError(err instanceof Error ? err.message : 'Failed to load matches');
    } finally {
      if (activeHostRef.current === reqHost) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void fetchPage('', false);
  }, [hostHash]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const topic = `filter,recent,${encodeURIComponent(hostHash)}`;
    const es = new EventSource(`${API_CONFIG.databaseUrl}/events/query/${topic}`);
    es.addEventListener('update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent<string>).data) as CondensedMatch;
        if (!matchRowKey(updated)) return;
        setMatches((prev) => upsertSingleMatch(prev, updated));
      } catch {
        // Ignore malformed SSE event
      }
    });
    return () => {
      es.close();
    };
  }, [hostHash]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void refreshTopPage();
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshTopPage();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hostHash, refreshTopPage]);

  const liveCount = matches.filter((m) => getMatchLifecycleStatus(m) === 'in_progress').length;

  return (
    <div className="ggp-stack ggp-viewer-page ggp-matches-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <h1>
            <span className="ggp-viewer-host-prefix">{resolveHostLabel(host)} </span>
            Matches
          </h1>
          <p className="ggp-viewer-subtitle">
            Live and recent matches — updates automatically.
          </p>
        </div>
        <div className="ggp-viewer-controls">
          <Link
            className={`ggp-btn ggp-watch-live-btn${liveCount > 0 ? ' is-live' : ''}`}
            to={`/view/${encodeURIComponent(host)}/matches/live`}
          >
            {liveCount > 0 ? <span className="ggp-watch-live-dot" aria-hidden="true" /> : null}
            <span>Watch Live</span>
          </Link>
          {liveCount > 0 ? (
            <StatusBadge tone="info" label={`${liveCount} live`} />
          ) : (
            <StatusBadge tone="neutral" label="Auto-updating" />
          )}
          <HostSelector host={host} section="matches" />
        </div>
      </div>

      <ViewerSubnav host={host} active="matches" />

      {error ? <AlertBanner tone="danger">Error loading matches: {error}</AlertBanner> : null}

      <div className="ggp-matches-table">
        <DataTable<CondensedMatch>
          caption={`Matches for ${resolveHostLabel(host)} (${matches.length} loaded)`}
          rows={matches}
          rowKey={(m) => matchRowKey(m) || String(Math.random())}
          loading={loading && matches.length === 0}
          emptyMessage="No matches found for this host."
          columns={[
            {
              key: 'game',
              header: 'Game',
              headerLabel: (
                <>
                  <span className="ggp-match-desktop-val">Game</span>
                  <span className="ggp-match-mobile-val" aria-hidden="true">Match</span>
                </>
              ),
              isRowHeader: true,
              render: (m) => {
                const matchKey = extractMatchKeyFromUrl(m.matchURL, m.matchId);
                const shortId = shortMatchId(matchKey);
                const lifecycle = getMatchLifecycleStatus(m);
                const statusTag =
                  lifecycle === 'aborted'
                    ? { cls: 'is-aborted', label: 'Aborted', ariaLabel: 'Aborted' }
                    : lifecycle === 'abandoned'
                      ? { cls: 'is-abandoned', label: 'Abandoned', ariaLabel: 'Abandoned' }
                      : lifecycle === 'in_progress'
                        ? { cls: 'is-progress', label: 'Live', ariaLabel: 'Live' }
                        : null;
                const moveLabel =
                  typeof m.moveCount === 'number' && m.moveCount > 0
                    ? `${m.moveCount} ${m.moveCount === 1 ? 'move' : 'moves'}`
                    : null;
                const hasFallbackMatchError = Boolean(m.hasErrors) && !hasAnyPerPlayerErrors(m);
                const errorTitle = hasFallbackMatchError
                  ? buildMatchErrorIconTitle(m.playerNamesFromHost, m.hasErrorsForPlayer)
                  : '';
                return (
                  <div className="ggp-match-primary">
                    <div className="ggp-match-game-line">
                      <Link
                        className="ggp-match-game-link"
                        to={`/view/${host}/matches/${encodeURIComponent(matchKey)}/`}
                      >
                        {formatGameKey(m.gameMetaURL)}
                      </Link>
                      {shortId ? (
                        <span className="ggp-match-id" title={`Match ID: ${matchKey}`}>
                          #{shortId}
                        </span>
                      ) : null}
                      {hasFallbackMatchError ? (
                        <MatchErrorIcon kind="warning" title={errorTitle} ariaLabel={errorTitle} />
                      ) : null}
                      {statusTag ? (
                        <span
                          className={`ggp-match-mobile-pill ${statusTag.cls}`}
                          aria-label={statusTag.ariaLabel}
                        >
                          {statusTag.label}
                        </span>
                      ) : null}
                    </div>
                    <div className="ggp-match-mobile-sub">
                      <span className="ggp-match-mobile-players">{renderPlayersList(m, playerActivity, hostHash)}</span>
                      {moveLabel ? <span className="ggp-match-mobile-moves">· {moveLabel}</span> : null}
                    </div>
                  </div>
                );
              }
            },
            {
              key: 'players',
              header: 'Players',
              render: (m) => (
                <span className="ggp-match-players-cell">{renderPlayersList(m, playerActivity, hostHash)}</span>
              )
            },
            {
              key: 'scores',
              header: 'Scores',
              align: 'end',
              headerLabel: (
                <>
                  <span className="ggp-match-desktop-val">Scores</span>
                  <span className="ggp-match-mobile-val" aria-hidden="true">Score / When</span>
                </>
              ),
              render: (m) => {
                const sc = formatCompactScores(m.goalValues);
                const t = formatMatchTime(m.startTime);
                const hasScore = Boolean(m.goalValues?.length);
                return (
                  <>
                    <span className="ggp-match-desktop-val">{sc.full}</span>
                    <span className="ggp-match-mobile-right">
                      <span className={`ggp-match-mobile-score${hasScore ? ' has-score' : ''}`}>
                        {sc.short}
                      </span>
                      <time
                        className="ggp-match-mobile-when"
                        dateTime={m.startTime ? new Date(m.startTime).toISOString() : undefined}
                        title={t.title}
                      >
                        {t.short}
                      </time>
                    </span>
                  </>
                );
              }
            },
            {
              key: 'moves',
              header: 'Moves',
              align: 'end',
              render: (m) => (typeof m.moveCount === 'number' ? String(m.moveCount) : '—')
            },
            {
              key: 'status',
              header: 'Status',
              render: (m) => {
                const lifecycle = getMatchLifecycleStatus(m);
                if (lifecycle === 'aborted') return <StatusBadge tone="warning" label="Aborted" />;
                if (lifecycle === 'completed') return <StatusBadge tone="success" label="Completed" />;
                if (lifecycle === 'abandoned') return <StatusBadge tone="neutral" label="Abandoned" />;
                return <StatusBadge tone="info" label="Live" />;
              }
            },
            {
              key: 'started',
              header: 'Started',
              align: 'end',
              render: (m) => {
                const t = formatMatchTime(m.startTime);
                return (
                  <time dateTime={m.startTime ? new Date(m.startTime).toISOString() : undefined} title={t.title}>
                    {t.full}
                  </time>
                );
              }
            }
          ]}
        />
      </div>

      {cursor ? (
        <div className="ggp-matches-more">
          <button
            type="button"
            className="ggp-btn"
            disabled={loading}
            onClick={() => void fetchPage(cursor, true)}
          >
            {loading ? 'Loading…' : 'Load more matches'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
