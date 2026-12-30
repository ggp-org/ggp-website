import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertBanner,
  DataTable,
  MetricCard,
  PlayerActivityLegend,
  PlayerAvatar,
  PlayerStatusDot,
  cachedFetchJson,
  isRealPlayerName,
  isTiltyardHost,
  peekCachedJson,
  usePlayerActivityMap,
  type PlayerActivityStatus
} from '@ggp/ui';
import { RatingChart } from '../components/RatingChart.js';
import {
  API_CONFIG,
  KNOWN_HOSTS,
  formatGameKey,
  parseGameRepoPath,
  resolveHostHash,
  resolveHostLabel
} from '../config.js';
import { HostSelector, ViewerSubnav } from './MatchesPage.js';
import { usePageSeo } from '../seo/usePageSeo.js';

interface OverallStats {
  eloRank?: Record<string, number>;
  agonScaledSkill?: Record<string, number>;
  averageScore?: Record<string, [number, number]>;
  lastPlayed?: Record<string, number>;
  observedPlayers?: string[];
}

type StatTuple = [number, number] | number;

interface PlayerDetailStats {
  matches?: number;
  averageScore?: StatTuple;
  decayedAverageScore?: StatTuple;
  eloRank?: number;
  agonScaledSkill?: number;
  agonSkill?: number;
  netScore?: number;
  lastPlayed?: number;
  errorRateForPlayer?: StatTuple;
  averageScoreOn?: Record<string, [number, number]>;
  averageScoreVersus?: Record<string, [number, number]>;
}

interface RankedPlayerRow {
  rank: number;
  name: string;
  elo: number;
  agon: number | null;
  matches: number | null;
  avgScore: number | null;
}

interface PlayerGameRow {
  url: string;
  name: string;
  repo: string;
  gameKey: string;
  version: string;
  avgScore: number;
  matches: number;
}

interface PlayerOpponentRow {
  opponent: string;
  avgScore: number;
  matches: number;
}

function parseStatTuple(val?: StatTuple): { value: number | null; count: number | null } {
  if (Array.isArray(val)) {
    const v = typeof val[0] === 'number' && Number.isFinite(val[0]) ? val[0] : null;
    const c = typeof val[1] === 'number' && Number.isFinite(val[1]) ? Math.round(val[1]) : null;
    return { value: v, count: c };
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return { value: val, count: null };
  }
  return { value: null, count: null };
}

function formatElo(value: number): string {
  const rounded = Math.round(value);
  return (Object.is(rounded, -0) ? 0 : rounded).toLocaleString();
}

function activityTier(status: PlayerActivityStatus): number {
  return status === 'active' ? 0 : status === 'recent' ? 1 : 2;
}

export function PlayersPage() {
  const { host = 'tiltyard', playerName } = useParams();
  const navigate = useNavigate();
  const hostHash = resolveHostHash(host);
  const hostLabel = resolveHostLabel(host);
  const isTiltyard = isTiltyardHost(hostHash);
  const isAllHosts = hostHash === 'all';
  usePageSeo({
    title: playerName
      ? `${playerName} — ${hostLabel} Player Profile — GGP.org`
      : `${hostLabel} Player Rankings — GGP.org`,
    description: playerName
      ? `Elo and Agon ratings, match history, and game performance for ${playerName} on ${hostLabel}.`
      : `Explore Elo and Agon rankings and performance leaderboards for General Game Playing agents on ${hostLabel}.`,
    canonicalPath: playerName
      ? `/view/${encodeURIComponent(host)}/players/${encodeURIComponent(playerName)}/`
      : `/view/${encodeURIComponent(host)}/players/`
  });
  const overallUrl = `${API_CONFIG.databaseUrl}/statistics/${encodeURIComponent(hostHash)}/overall`;
  const detailUrl = playerName
    ? `${API_CONFIG.databaseUrl}/statistics/${encodeURIComponent(hostHash)}/players/${encodeURIComponent(playerName)}`
    : '';
  const [overall, setOverall] = useState<OverallStats | null>(() => peekCachedJson<OverallStats>(overallUrl));
  const [detail, setDetail] = useState<PlayerDetailStats | null>(() =>
    detailUrl ? peekCachedJson<PlayerDetailStats>(detailUrl) : null
  );
  const playerActivity = usePlayerActivityMap(
    isTiltyard
      ? overall?.lastPlayed
        ? { overallLastPlayed: overall.lastPlayed }
        : undefined
      : isAllHosts
        ? undefined
        : { enabled: false }
  );
  const getDotEntry = (name?: string | null) => {
    if (!isRealPlayerName(name)) return null;
    if (isTiltyard) return playerActivity.getEntry(name);
    if (isAllHosts) return playerActivity.getTiltyardEntry(name);
    return null;
  };
  const [loading, setLoading] = useState<boolean>(() =>
    !(playerName ? detailUrl && peekCachedJson(detailUrl) : peekCachedJson(overallUrl))
  );
  const [filter, setFilter] = useState('');
  const [activeFirst, setActiveFirst] = useState(true);
  const [showAllGames, setShowAllGames] = useState(false);
  const [showAllOpponents, setShowAllOpponents] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setShowAllGames(false);
    setShowAllOpponents(false);
    if (playerName && detailUrl) {
      const cached = peekCachedJson<PlayerDetailStats>(detailUrl);
      if (cached) {
        setDetail(cached);
        setLoading(false);
      } else {
        setDetail(null);
        setLoading(true);
      }
      cachedFetchJson<PlayerDetailStats>(detailUrl, {
        freshTtlMs: 120_000,
        onUpdate: (fresh) => {
          if (!cancelled) setDetail(fresh);
        }
      })
        .then((data) => {
          if (!cancelled) {
            setDetail(data);
            setLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Player stats unavailable');
            setLoading(false);
          }
        });
    } else {
      const cached = peekCachedJson<OverallStats>(overallUrl);
      if (cached) {
        setOverall(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      cachedFetchJson<OverallStats>(overallUrl, {
        freshTtlMs: 120_000,
        onUpdate: (fresh) => {
          if (!cancelled) setOverall(fresh);
        }
      })
        .then((data) => {
          if (!cancelled) {
            setOverall(data);
            setLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Overall stats unavailable');
            setLoading(false);
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [hostHash, playerName, overallUrl, detailUrl]);

  const ranked = useMemo<RankedPlayerRow[]>(() => {
    const elo = overall?.eloRank ?? {};
    const agon = overall?.agonScaledSkill ?? {};
    const avgScores = overall?.averageScore ?? {};
    const names = new Set([...Object.keys(elo), ...Object.keys(agon)]);
    return Array.from(names)
      .map((name) => {
        const pair = avgScores[name];
        const hasPair = Array.isArray(pair) && pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]);
        return {
          rank: 0,
          name,
          elo: typeof elo[name] === 'number' && Number.isFinite(elo[name]) ? elo[name] : 0,
          agon: typeof agon[name] === 'number' && Number.isFinite(agon[name]) ? agon[name] : null,
          matches: hasPair ? Math.round(pair[1]) : null,
          avgScore: hasPair && pair[1] > 0 ? pair[0] : null
        };
      })
      .sort((a, b) => {
        if (a.agon !== b.agon) {
          if (a.agon == null) return 1;
          if (b.agon == null) return -1;
          return b.agon - a.agon;
        }
        if (a.elo !== b.elo) return b.elo - a.elo;
        return a.name.localeCompare(b.name);
      })
      .map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [overall]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return ranked;
    return ranked.filter((r) => r.name.toLowerCase().includes(q));
  }, [ranked, filter]);

  const gameRows = useMemo<PlayerGameRow[]>(() => {
    const map = detail?.averageScoreOn;
    if (!map || typeof map !== 'object') return [];
    const merged = new Map<string, { url: string; repo: string; gameKey: string; version: string; weighted: number; matches: number }>();
    for (const [url, pair] of Object.entries(map)) {
      if (!Array.isArray(pair) || pair.length < 2 || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1]) || pair[1] <= 0) {
        continue;
      }
      const p = parseGameRepoPath(url);
      const repo = p?.repo ?? 'base';
      const gameKey = p?.gameKey ?? url;
      const version = p?.version ?? 'v0';
      const key = `${repo}/${gameKey}/${version}`;
      const existing = merged.get(key);
      if (existing) {
        existing.weighted += pair[0] * pair[1];
        existing.matches += Math.round(pair[1]);
      } else {
        merged.set(key, {
          url,
          repo,
          gameKey,
          version,
          weighted: pair[0] * pair[1],
          matches: Math.round(pair[1])
        });
      }
    }
    return Array.from(merged.values())
      .map((entry) => ({
        url: entry.url,
        name: formatGameKey(entry.url),
        repo: entry.repo,
        gameKey: entry.gameKey,
        version: entry.version,
        avgScore: entry.matches > 0 ? entry.weighted / entry.matches : 0,
        matches: entry.matches
      }))
      .sort((a, b) => b.matches - a.matches || b.avgScore - a.avgScore);
  }, [detail]);

  const opponentRows = useMemo<PlayerOpponentRow[]>(() => {
    const map = detail?.averageScoreVersus;
    if (!map || typeof map !== 'object') return [];
    return Object.entries(map)
      .filter(([, pair]) => Array.isArray(pair) && pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]) && pair[1] > 0)
      .map(([opponent, pair]) => ({
        opponent,
        avgScore: pair[0],
        matches: Math.round(pair[1])
      }))
      .sort((a, b) => b.matches - a.matches || b.avgScore - a.avgScore);
  }, [detail]);

  if (playerName) {
    const avgScore = parseStatTuple(detail?.averageScore);
    const errRate = parseStatTuple(detail?.errorRateForPlayer);
    const totalMatches = detail?.matches ?? avgScore.count ?? errRate.count;
    const visibleGames = showAllGames ? gameRows : gameRows.slice(0, 30);
    const visibleOpponents = showAllOpponents ? opponentRows : opponentRows.slice(0, 30);
    const lastPlayedDate =
      typeof detail?.lastPlayed === 'number' && Number.isFinite(detail.lastPlayed) && detail.lastPlayed > 0
        ? new Date(detail.lastPlayed).toLocaleDateString()
        : null;
    const detailActivity = getDotEntry(playerName);

    return (
      <div className="ggp-stack ggp-viewer-page">
        <div className="ggp-viewer-head">
          <div className="ggp-viewer-title-wrap">
            <h1>
              {detailActivity ? (
                <PlayerStatusDot status={detailActivity.status} lastActiveAt={detailActivity.lastActiveAt} />
              ) : null}
              {detailActivity && (detailActivity.avatarUrl || detailActivity.thumbUrl) ? (
                <PlayerAvatar
                  name={playerName}
                  src={detailActivity.avatarUrl ?? detailActivity.thumbUrl}
                  size="lg"
                />
              ) : null}
              {playerName}
              <span className="ggp-viewer-host-prefix"> — {resolveHostLabel(host)}</span>
            </h1>
          </div>
          <div className="ggp-viewer-controls">
            <select
              className="ggp-select ggp-viewer-host-select"
              aria-label="Select match host"
              value={KNOWN_HOSTS.some((h) => h.slug === host) ? host : 'tiltyard'}
              onChange={(e) => navigate(`/view/${e.target.value}/players/${encodeURIComponent(playerName)}/`)}
            >
              {KNOWN_HOSTS.map((h) => (
                <option key={h.slug} value={h.slug}>
                  {h.label}
                </option>
              ))}
            </select>
            <Link className="ggp-btn ggp-viewer-back-btn" to={`/view/${host}/players/`}>
              ← All players
            </Link>
          </div>
        </div>
        <ViewerSubnav host={host} active="players" />
        {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
        {detail ? (
          <>
            <section className="ggp-compact-metrics" aria-label="Player metrics">
              <MetricCard label="Matches" value={totalMatches != null ? totalMatches.toLocaleString() : '—'} />
              <MetricCard label="Avg Score" value={avgScore.value != null ? avgScore.value.toFixed(1) : '—'} />
              <MetricCard
                label="Elo Rating"
                value={typeof detail.eloRank === 'number' && Number.isFinite(detail.eloRank) ? formatElo(detail.eloRank) : '—'}
              />
              <MetricCard
                label="Agon Skill"
                value={typeof detail.agonScaledSkill === 'number' && Number.isFinite(detail.agonScaledSkill) ? detail.agonScaledSkill.toFixed(3) : '—'}
              />
              {errRate.value != null ? (
                <MetricCard label="Error Rate" value={`${(errRate.value * 100).toFixed(1)}%`} />
              ) : null}
              {lastPlayedDate ? <MetricCard label="Last Played" value={lastPlayedDate} /> : null}
            </section>

            {gameRows.length > 0 ? (
              <section className="ggp-stack" style={{ gap: '0.6rem' }}>
                <div className="ggp-viewer-head">
                  <h2 style={{ margin: 0, fontSize: '1.1rem' }}>
                    Performance by Game ({gameRows.length})
                  </h2>
                </div>
                <div className="ggp-game-players-table">
                  <DataTable<PlayerGameRow>
                    caption={`Performance by game for ${playerName}`}
                    rows={visibleGames}
                    rowKey={(r) => `${r.repo}/${r.gameKey}/${r.version}`}
                    defaultSort={{ key: 'matches', direction: 'desc' }}
                    columns={[
                      {
                        key: 'game',
                        header: 'Game',
                        isRowHeader: true,
                        sortValue: (r) => r.name,
                        render: (r) => (
                          <Link
                            className="ggp-match-game-link"
                            to={`/view/${host}/games/${encodeURIComponent(r.repo)}/${encodeURIComponent(r.gameKey)}/${encodeURIComponent(r.version)}/`}
                          >
                            {r.name}
                          </Link>
                        )
                      },
                      {
                        key: 'avgScore',
                        header: 'Avg Score',
                        sortType: 'number',
                        defaultSortDirection: 'desc',
                        align: 'end',
                        sortValue: (r) => r.avgScore,
                        render: (r) => r.avgScore.toFixed(1)
                      },
                      {
                        key: 'matches',
                        header: 'Matches',
                        sortType: 'number',
                        defaultSortDirection: 'desc',
                        align: 'end',
                        sortValue: (r) => r.matches,
                        render: (r) => r.matches.toLocaleString()
                      }
                    ]}
                  />
                </div>
                {gameRows.length > 30 ? (
                  <div>
                    <button
                      type="button"
                      className="ggp-btn"
                      onClick={() => setShowAllGames((v) => !v)}
                    >
                      {showAllGames ? 'Show top 30 games' : `Show all ${gameRows.length} games`}
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}

            {opponentRows.length > 0 ? (
              <section className="ggp-stack" style={{ gap: '0.6rem' }}>
                <div className="ggp-viewer-head">
                  <h2 style={{ margin: 0, fontSize: '1.1rem' }}>
                    Head-to-Head vs Opponents ({opponentRows.length})
                  </h2>
                </div>
                <div className="ggp-game-players-table">
                  <DataTable<PlayerOpponentRow>
                    caption={`Head-to-head results for ${playerName}`}
                    rows={visibleOpponents}
                    rowKey={(r) => r.opponent}
                    defaultSort={{ key: 'matches', direction: 'desc' }}
                    columns={[
                      {
                        key: 'opponent',
                        header: 'Opponent',
                        isRowHeader: true,
                        sortValue: (r) => r.opponent,
                        render: (r) => {
                          const entry = getDotEntry(r.opponent);
                          return (
                            <Link
                              className="ggp-match-game-link ggp-player-inline"
                              to={`/view/${host}/players/${encodeURIComponent(r.opponent)}/`}
                            >
                              {entry ? (
                                <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} size="sm" />
                              ) : null}
                              {entry?.thumbUrl ? (
                                <PlayerAvatar name={r.opponent} src={entry.thumbUrl} size="sm" />
                              ) : null}
                              <span>{r.opponent}</span>
                            </Link>
                          );
                        }
                      },
                      {
                        key: 'avgScore',
                        header: 'Avg Score',
                        sortType: 'number',
                        defaultSortDirection: 'desc',
                        align: 'end',
                        sortValue: (r) => r.avgScore,
                        render: (r) => r.avgScore.toFixed(1)
                      },
                      {
                        key: 'matches',
                        header: 'Matches',
                        sortType: 'number',
                        defaultSortDirection: 'desc',
                        align: 'end',
                        sortValue: (r) => r.matches,
                        render: (r) => r.matches.toLocaleString()
                      }
                    ]}
                  />
                </div>
                {opponentRows.length > 30 ? (
                  <div>
                    <button
                      type="button"
                      className="ggp-btn"
                      onClick={() => setShowAllOpponents((v) => !v)}
                    >
                      {showAllOpponents ? 'Show top 30 opponents' : `Show all ${opponentRows.length} opponents`}
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </>
        ) : (
          !error && loading && <AlertBanner tone="info">Loading stats for {playerName}…</AlertBanner>
        )}
      </div>
    );
  }

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <h1>
            <span className="ggp-viewer-host-prefix">{resolveHostLabel(host)} </span>
            Players
          </h1>
          <p className="ggp-viewer-subtitle">
            Historical Elo and Agon skill ratings across {ranked.length.toLocaleString()} observed players.
          </p>
        </div>
        <div className="ggp-viewer-controls">
          <HostSelector host={host} section="players" />
        </div>
      </div>

      <ViewerSubnav host={host} active="players" />

      <div className="ggp-viewer-toolbar">
        <input
          type="search"
          className="ggp-input ggp-viewer-filter"
          placeholder="Filter players…"
          aria-label="Filter players"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {isTiltyard || isAllHosts ? (
          <>
            <label className="ggp-toggle-label">
              <input
                type="checkbox"
                checked={activeFirst}
                onChange={(e) => setActiveFirst(e.target.checked)}
              />
              Active first
            </label>
            <PlayerActivityLegend />
          </>
        ) : null}
        <span className="ggp-viewer-count">
          {filtered.length.toLocaleString()} {filtered.length === 1 ? 'player' : 'players'}
        </span>
      </div>

      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}

      {ranked.length > 0 && !filter.trim() ? (
        <details className="ggp-chart-details">
          <summary className="ggp-chart-summary">Top 10 Players by Agon Chart</summary>
          <RatingChart
            title="Top Players by Agon Skill"
            items={ranked
              .filter((r) => r.agon !== null)
              .map((r) => ({ label: r.name, value: r.agon as number }))}
            maxBars={10}
            formatValue={(v) => v.toFixed(3)}
          />
        </details>
      ) : null}

      <div className="ggp-players-table">
        <DataTable<RankedPlayerRow>
          caption={`Player leaderboard (${filtered.length} players)`}
          rows={filtered}
          rowKey={(r) => r.name}
          loading={loading && ranked.length === 0}
          defaultSort={{ key: 'agon', direction: 'desc' }}
          priorityComparator={(a, b) => {
            if (!activeFirst || (!isTiltyard && !isAllHosts)) return 0;
            const sa = getDotEntry(a.name)?.status ?? 'inactive';
            const sb = getDotEntry(b.name)?.status ?? 'inactive';
            return activityTier(sa) - activityTier(sb);
          }}
          tieBreakComparator={(a, b) => {
            if (a.agon !== b.agon) {
              if (a.agon == null) return 1;
              if (b.agon == null) return -1;
              return b.agon - a.agon;
            }
            if (a.elo !== b.elo) return b.elo - a.elo;
            return a.name.localeCompare(b.name);
          }}
          emptyMessage={
            error
              ? 'Unable to load rankings.'
              : filter.trim()
                ? 'No players match that filter.'
                : 'No ranked players recorded for this host.'
          }
          columns={[
            {
              key: 'rank',
              header: '#',
              sortType: 'number',
              align: 'end',
              sortValue: (r) => r.rank,
              render: (r) => r.rank
            },
            {
              key: 'name',
              header: 'Player',
              isRowHeader: true,
              sortValue: (r) => r.name,
              render: (r) => {
                const metaParts: string[] = [];
                if (r.matches !== null) metaParts.push(`${r.matches.toLocaleString()} ${r.matches === 1 ? 'match' : 'matches'}`);
                if (r.avgScore !== null) metaParts.push(`${r.avgScore.toFixed(1)} avg`);
                const entry = getDotEntry(r.name);
                return (
                  <div className="ggp-match-primary">
                    <Link
                      className="ggp-match-game-link ggp-player-inline"
                      to={`/view/${host}/players/${encodeURIComponent(r.name)}/`}
                    >
                      {entry ? (
                        <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} />
                      ) : null}
                      {entry?.thumbUrl ? (
                        <PlayerAvatar name={r.name} src={entry.thumbUrl} size="md" />
                      ) : null}
                      <span>{r.name}</span>
                    </Link>
                    {metaParts.length > 0 ? (
                      <span className="ggp-player-mobile-sub">{metaParts.join(' · ')}</span>
                    ) : null}
                  </div>
                );
              }
            },
            {
              key: 'agon',
              header: 'Agon',
              sortType: 'number',
              defaultSortDirection: 'desc',
              align: 'end',
              sortValue: (r) => r.agon,
              render: (r) => (r.agon !== null ? r.agon.toFixed(3) : '—')
            },
            {
              key: 'elo',
              header: 'Elo',
              sortType: 'number',
              defaultSortDirection: 'desc',
              align: 'end',
              sortValue: (r) => r.elo,
              render: (r) => formatElo(r.elo)
            },
            {
              key: 'matches',
              header: 'Matches',
              sortType: 'number',
              defaultSortDirection: 'desc',
              align: 'end',
              sortValue: (r) => r.matches,
              render: (r) => (r.matches !== null ? r.matches.toLocaleString() : '—')
            },
            {
              key: 'avgScore',
              header: 'Avg Score',
              sortType: 'number',
              defaultSortDirection: 'desc',
              align: 'end',
              sortValue: (r) => r.avgScore,
              render: (r) => (r.avgScore !== null ? r.avgScore.toFixed(1) : '—')
            }
          ]}
        />
      </div>
    </div>
  );
}
