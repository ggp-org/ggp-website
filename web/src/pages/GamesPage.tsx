import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertBanner,
  DataTable,
  InfoTooltip,
  MetricCard,
  PlayerStatusDot,
  StatusBadge,
  aggregatePlayerLeaderboard,
  aggregateRoleStats,
  cachedFetchJson,
  extractMatchKeyFromUrl,
  fetchGameStatistics,
  fetchRecentGameMatches,
  getMatchLifecycleStatus,
  isRealPlayerName,
  isTiltyardHost,
  isTiltyardMatch,
  peekCachedJson,
  usePlayerActivityMap,
  type CondensedGameMatch,
  type DataTableColumn,
  type GamePlayerStatRow,
  type GameStatisticsJson,
  type OverallRatingsMap,
  type StatusTone
} from '@ggp/ui';
import {
  API_CONFIG,
  formatGameKey,
  parseGameRepoPath,
  resolveHostHash,
  resolveHostLabel
} from '../config.js';
import { HostSelector, ViewerSubnav, formatMatchTime, shortMatchId } from './MatchesPage.js';
import {
  MatchErrorIcon,
  PlayerMatchErrorBadge,
  buildMatchErrorIconTitle,
  getPlayerListErrorDisplay,
  hasAnyPerPlayerErrors
} from '../components/MatchErrorIcon.js';
import { usePageSeo } from '../seo/usePageSeo.js';

interface OverallGames extends OverallRatingsMap {
  observedGames?: string[];
  lastPlayed?: Record<string, number>;
}

function formatDate(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(timestamp));
  } catch {
    return '—';
  }
}

function formatSigned(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}`;
}

function matchStatusInfo(m: CondensedGameMatch): { label: string; tone: StatusTone } {
  const status = getMatchLifecycleStatus(m);
  if (status === 'aborted') return { label: 'aborted', tone: 'danger' };
  if (status === 'completed') return { label: 'completed', tone: 'success' };
  if (status === 'abandoned') return { label: 'abandoned', tone: 'neutral' };
  return { label: 'in progress', tone: 'info' };
}

function GameDetailStatsPage({
  host,
  repo,
  gameKey,
  version
}: {
  host: string;
  repo: string;
  gameKey: string;
  version: string;
}) {
  const hostHash = resolveHostHash(host);
  const hostLabel = resolveHostLabel(host);
  const normalizedVersion = version.startsWith('v') ? version : `v${version}`;
  const displayName = formatGameKey(
    `${API_CONFIG.repositoryUrl}/${repo}/games/${gameKey}/${normalizedVersion}/`
  );
  usePageSeo({
    title: `${displayName} on ${hostLabel} — GGP.org`,
    description: `Match statistics, role balance, top players, and recent matches for ${displayName} (${repo}/${gameKey} ${normalizedVersion}) on ${hostLabel}.`,
    canonicalPath: `/view/${encodeURIComponent(host)}/games/${encodeURIComponent(repo)}/${encodeURIComponent(gameKey)}/${encodeURIComponent(normalizedVersion)}/`
  });
  const overallUrl = `${API_CONFIG.databaseUrl}/statistics/${encodeURIComponent(hostHash)}/overall`;

  const [stats, setStats] = useState<GameStatisticsJson | null>(null);
  const [matches, setMatches] = useState<CondensedGameMatch[]>([]);
  const [ratings, setRatings] = useState<OverallGames | null>(() =>
    peekCachedJson<OverallGames>(overallUrl)
  );
  const isTiltyard = isTiltyardHost(hostHash);
  const isAllHosts = hostHash === 'all';
  const playerActivity = usePlayerActivityMap(
    isTiltyard
      ? ratings?.lastPlayed
        ? { overallLastPlayed: ratings.lastPlayed }
        : undefined
      : isAllHosts
        ? undefined
        : { enabled: false }
  );
  const [roleNames, setRoleNames] = useState<string[] | undefined>(undefined);
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [minMatches, setMinMatches] = useState<1 | 5 | 20>(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStats(null);
    setMatches([]);
    setError(null);
    setLoadingStats(true);
    setLoadingMatches(true);

    fetchGameStatistics(API_CONFIG.databaseUrl, hostHash, repo, gameKey, normalizedVersion)
      .then((data) => {
        if (!cancelled) {
          setStats(data);
          setLoadingStats(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load game statistics');
          setLoadingStats(false);
        }
      });

    fetchRecentGameMatches(API_CONFIG.databaseUrl, hostHash, repo, gameKey, normalizedVersion)
      .then((list) => {
        if (!cancelled) {
          setMatches(list);
          setLoadingMatches(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingMatches(false);
      });

    cachedFetchJson<OverallGames>(overallUrl, {
      freshTtlMs: 120_000,
      staleTtlMs: 600_000
    })
      .then((data) => {
        if (!cancelled) setRatings(data);
      })
      .catch(() => {});

    cachedFetchJson<{ roleNames?: string[] }>(
      `${API_CONFIG.repositoryUrl}/${repo}/games/${encodeURIComponent(gameKey)}/`,
      { freshTtlMs: 600_000, staleTtlMs: 1_800_000 }
    )
      .then((meta) => {
        if (!cancelled && Array.isArray(meta?.roleNames)) {
          setRoleNames(meta.roleNames);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hostHash, repo, gameKey, normalizedVersion, overallUrl]);

  const roleStats = useMemo(() => aggregateRoleStats(stats, roleNames), [stats, roleNames]);
  const leaderboard = useMemo(
    () => aggregatePlayerLeaderboard(stats, ratings),
    [stats, ratings]
  );

  useEffect(() => {
    if (leaderboard.length === 0) return;
    const withFive = leaderboard.filter((r) => r.totalMatches >= 5).length;
    setMinMatches(withFive >= 5 ? 5 : 1);
  }, [repo, gameKey, leaderboard.length]);

  const filteredLeaderboard = useMemo(
    () => leaderboard.filter((r) => r.totalMatches >= minMatches),
    [leaderboard, minMatches]
  );

  const recordedCount =
    Array.isArray(stats?.averageMoves) && Number.isFinite(stats.averageMoves[1])
      ? Math.round(stats.averageMoves[1])
      : null;
  const avgMoves =
    Array.isArray(stats?.averageMoves) &&
    Number.isFinite(stats.averageMoves[0]) &&
    (recordedCount ?? 0) > 0
      ? stats.averageMoves[0]
      : null;

  const playerColumns = useMemo<DataTableColumn<GamePlayerStatRow>[]>(() => {
    const cols: DataTableColumn<GamePlayerStatRow>[] = [
      {
        key: 'player',
        header: 'Player',
        isRowHeader: true,
        sortValue: (r) => r.playerName,
        render: (r) => {
          const entry = !isRealPlayerName(r.playerName)
            ? null
            : isTiltyard
              ? playerActivity.getEntry(r.playerName)
              : isAllHosts
                ? playerActivity.getTiltyardEntry(r.playerName)
                : null;
          return (
            <Link
              className="ggp-player-inline"
              to={`/view/${host}/players/${encodeURIComponent(r.playerName)}/`}
            >
              {entry ? (
                <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} size="sm" />
              ) : null}
              <span>{r.playerName}</span>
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
        sortValue: (r) => r.totalMatches,
        render: (r) => r.totalMatches.toLocaleString()
      }
    ];
    if (roleStats.length >= 2 && roleStats.length <= 4) {
      roleStats.forEach((rs, idx) => {
        cols.push({
          key: `role-${idx}`,
          header: rs.roleName,
          sortType: 'number',
          defaultSortDirection: 'desc',
          align: 'end',
          sortValue: (r) => r.roleScores[idx] ?? null,
          render: (r) => {
            const val = r.roleScores[idx];
            return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(1) : '—';
          }
        });
      });
    }
    cols.push({
      key: 'elo',
      header: 'Global Elo',
      sortType: 'number',
      defaultSortDirection: 'desc',
      align: 'end',
      sortValue: (r) => r.elo,
      render: (r) => (r.elo !== null ? Math.round(r.elo).toLocaleString() : '—')
    });
    return cols;
  }, [host, roleStats, playerActivity]);

  const gamePageUrl = `${API_CONFIG.repositoryUrl}/?repo=${encodeURIComponent(repo)}&game=${encodeURIComponent(gameKey)}`;

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <div className="ggp-row" style={{ gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <Link to={`/view/${host}/games/`} className="ggp-btn ggp-viewer-back-btn">
              ← Games
            </Link>
            <span className="ggp-mono" style={{ fontSize: '0.78rem', color: 'var(--ggp-text-muted)' }}>
              {hostLabel} · {repo} · {normalizedVersion}
            </span>
          </div>
          <h1 style={{ margin: '0.25rem 0 0' }}>{displayName}</h1>
        </div>
        <div className="ggp-viewer-controls">
          <a
            className="ggp-btn ggp-viewer-primary-btn"
            href={gamePageUrl}
          >
            Play &amp; Rules →
          </a>
        </div>
      </div>

      <ViewerSubnav host={host} active="games" />
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}

      <div className="ggp-compact-metrics">
        <MetricCard
          label="Recorded Matches"
          value={loadingStats ? '…' : recordedCount !== null ? recordedCount.toLocaleString() : '0'}
          detail={hostLabel}
        />
        <MetricCard
          label="Average Length"
          value={loadingStats ? '…' : avgMoves !== null ? avgMoves.toFixed(1) : '—'}
          detail={avgMoves !== null ? 'Moves per match' : 'No data yet'}
        />
        <MetricCard
          label="Roles"
          value={loadingStats ? '…' : roleStats.length > 0 ? roleStats.length : '—'}
          detail={roleStats.length > 0 ? roleStats.map((r) => r.roleName).join(', ') : '—'}
        />
        <MetricCard
          label="Ranked Players"
          value={loadingStats ? '…' : leaderboard.length.toLocaleString()}
          detail="With recorded scores"
        />
      </div>

      {roleStats.length > 0 ? (
        <section className="ggp-stack" style={{ gap: '0.45rem' }}>
          <div className="ggp-row" style={{ alignItems: 'center', gap: '0.45rem' }}>
            <h2 style={{ margin: 0 }}>Role Balance</h2>
            <InfoTooltip label="About Skill Corr. (r)">
              <p>
                <strong>Skill Corr. (r)</strong> measures how strongly higher-rated players
                outscore weaker players in each role (from &minus;1.00 to +1.00). Values closer
                to +1.00 mean the role reliably rewards playing skill.
              </p>
              <p>
                <strong>How it&apos;s calculated:</strong> Pearson correlation (r) across players
                between each player&apos;s weighted average score in that role and their overall
                Agon skill rating across all games.
              </p>
            </InfoTooltip>
          </div>
          <div className="ggp-game-roles-table">
            <DataTable
              caption={`Role statistics for ${displayName} (${hostLabel})`}
              rows={roleStats}
              rowKey={(r) => String(r.roleIndex)}
              columns={[
                {
                  key: 'role',
                  header: 'Role',
                  isRowHeader: true,
                  render: (r) => r.roleName
                },
                {
                  key: 'avgScore',
                  header: 'Avg Score',
                  align: 'end',
                  render: (r) => (r.avgScore !== null ? r.avgScore.toFixed(1) : '—')
                },
                {
                  key: 'diff',
                  header: 'Agon Difficulty',
                  align: 'end',
                  render: (r) =>
                    r.agonScaledDifficulty !== null
                      ? `${Math.round(Math.max(0, Math.min(1, r.agonScaledDifficulty)) * 100)}%`
                      : '—'
                },
                {
                  key: 'skill',
                  header: 'Skill (r)',
                  align: 'end',
                  render: (r) => formatSigned(r.skillCorrelation)
                },
                {
                  key: 'samples',
                  header: 'Samples',
                  align: 'end',
                  render: (r) => r.matchSamples.toLocaleString()
                }
              ]}
            />
          </div>
        </section>
      ) : null}

      <section className="ggp-stack" style={{ gap: '0.45rem' }}>
        <div className="ggp-row ggp-space-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 style={{ margin: 0 }}>Top Players ({filteredLeaderboard.length})</h2>
          {leaderboard.length > 0 ? (
            <div className="ggp-row" role="group" aria-label="Minimum matches filter" style={{ gap: '0.35rem' }}>
              {([1, 5, 20] as const).map((threshold) => (
                <button
                  key={threshold}
                  type="button"
                  className="ggp-btn ggp-viewer-chip-btn"
                  aria-pressed={minMatches === threshold}
                  onClick={() => setMinMatches(threshold)}
                >
                  {threshold === 1 ? 'All (≥1)' : `≥ ${threshold}`}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="ggp-game-players-table">
          <DataTable<GamePlayerStatRow>
            caption={`Top players in ${displayName} (${hostLabel})`}
            rows={filteredLeaderboard.slice(0, 50)}
            rowKey={(r) => r.playerName}
            loading={loadingStats && leaderboard.length === 0}
            defaultSort={{ key: 'avgScore', direction: 'desc' }}
            emptyMessage="No ranked player statistics recorded for this host and game."
            columns={playerColumns}
          />
        </div>
      </section>

      <section className="ggp-stack" style={{ gap: '0.45rem' }}>
        <h2 style={{ margin: 0 }}>Recent Matches</h2>
        <div className="ggp-game-matches-table">
          <DataTable<CondensedGameMatch>
            caption={`Recent matches of ${displayName} (${hostLabel})`}
            rows={matches.slice(0, 25)}
            rowKey={(m) =>
              extractMatchKeyFromUrl(m.matchURL) ||
              m.matchId ||
              `${m.startTime ?? 0}-${(m.playerNamesFromHost ?? []).join('-')}`
            }
            loading={loadingMatches && matches.length === 0}
            emptyMessage="No recent matches recorded for this host and game."
            columns={[
              {
                key: 'matchup',
                header: 'Match',
                isRowHeader: true,
                render: (m) => {
                  const key = extractMatchKeyFromUrl(m.matchURL);
                  const shortId = shortMatchId(key);
                  const players = m.playerNamesFromHost ?? [];
                  const goals = m.goalValues ?? [];
                  const matchup =
                    players.length === 0 ? (
                      'Unnamed players'
                    ) : (
                      <>
                        {players.map((p, idx) => {
                          const label = p?.trim() || 'Anonymous';
                          const g = m.isCompleted && typeof goals[idx] === 'number' ? ` (${goals[idx]})` : '';
                          const showDots = isTiltyard || (isAllHosts && isTiltyardMatch(m));
                          const entry =
                            showDots && isRealPlayerName(label)
                              ? isAllHosts
                                ? playerActivity.getTiltyardEntry(label)
                                : playerActivity.getEntry(label)
                              : null;
                              const errInfo = getPlayerListErrorDisplay(label, idx, m);
                              return (
                                <span key={`${idx}-${label}`} className="ggp-match-player-segment">
                                  {idx > 0 ? ' vs ' : null}
                                  <span className="ggp-match-player-unit">
                                    {entry ? (
                                      <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} size="sm" />
                                    ) : null}
                                    <span
                                      className={errInfo ? `ggp-match-player-has-error is-${errInfo.kind}` : undefined}
                                      title={errInfo?.tooltip}
                                    >
                                      {label}
                                    </span>
                                    {g}
                                    {errInfo ? <PlayerMatchErrorBadge info={errInfo} /> : null}
                                  </span>
                                </span>
                              );
                            })}
                          </>
                        );
                  const hasFallbackMatchError = Boolean(m.hasErrors) && !hasAnyPerPlayerErrors(m);
                  const errorTitle = hasFallbackMatchError
                    ? buildMatchErrorIconTitle(m.playerNamesFromHost, m.hasErrorsForPlayer)
                    : '';
                  const lifecycle = getMatchLifecycleStatus(m);
                  const statusTag =
                    lifecycle === 'aborted'
                      ? { cls: 'is-aborted', label: 'Aborted' }
                      : lifecycle === 'abandoned'
                        ? { cls: 'is-abandoned', label: 'Abandoned' }
                        : lifecycle === 'in_progress'
                          ? { cls: 'is-progress', label: 'In progress' }
                          : null;
                  return (
                    <div className="ggp-match-primary">
                      <div className="ggp-match-game-line">
                        {key ? (
                          <Link
                            className="ggp-match-game-link"
                            to={`/view/${host}/matches/${encodeURIComponent(key)}/`}
                          >
                            {matchup}
                          </Link>
                        ) : (
                          <span className="ggp-match-game-link">{matchup}</span>
                        )}
                        {shortId ? (
                          <span className="ggp-match-id" title={`Match ID: ${key}`}>
                            #{shortId}
                          </span>
                        ) : null}
                        {hasFallbackMatchError ? (
                          <MatchErrorIcon kind="warning" title={errorTitle} ariaLabel={errorTitle} />
                        ) : null}
                        {statusTag ? (
                          <span className={`ggp-match-mobile-pill ${statusTag.cls}`}>
                            {statusTag.label}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                }
              },
              {
                key: 'status',
                header: 'Status',
                render: (m) => {
                  const info = matchStatusInfo(m);
                  return <StatusBadge tone={info.tone} label={info.label} />;
                }
              },
              {
                key: 'date',
                header: 'Date',
                align: 'end',
                render: (m) => {
                  const t = formatMatchTime(m.startTime);
                  return (
                    <time
                      dateTime={m.startTime ? new Date(m.startTime).toISOString() : undefined}
                      title={t.title}
                    >
                      <span className="ggp-match-desktop-val">{formatDate(m.startTime)}</span>
                      <span className="ggp-match-mobile-val">{t.short}</span>
                    </time>
                  );
                }
              }
            ]}
          />
        </div>
      </section>
    </div>
  );
}

export function GamesPage() {
  const { host = 'tiltyard', repo, gameKey, version = 'v0' } = useParams();
  if (repo && gameKey) {
    return (
      <GameDetailStatsPage
        host={host}
        repo={repo}
        gameKey={gameKey}
        version={version}
      />
    );
  }
  return <ObservedGamesListPage host={host} />;
}

function ObservedGamesListPage({ host }: { host: string }) {
  const hostHash = resolveHostHash(host);
  const hostLabel = resolveHostLabel(host);
  usePageSeo({
    title: `${hostLabel} Games — GGP.org`,
    description: `Games played across General Game Playing matches on ${hostLabel}, with links to rulesets, role balance, and top players.`,
    canonicalPath: `/view/${encodeURIComponent(host)}/games/`
  });
  const statsUrl = `${API_CONFIG.databaseUrl}/statistics/${encodeURIComponent(hostHash)}/overall`;
  const [games, setGames] = useState<string[]>(() => {
    const cached = peekCachedJson<OverallGames>(statsUrl);
    return cached?.observedGames ? cached.observedGames.slice().sort() : [];
  });
  const [loading, setLoading] = useState<boolean>(() => !peekCachedJson<OverallGames>(statsUrl)?.observedGames);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cached = peekCachedJson<OverallGames>(statsUrl);
    if (cached?.observedGames) {
      setGames(cached.observedGames.slice().sort());
      setLoading(false);
    } else {
      setLoading(true);
    }
    cachedFetchJson<OverallGames>(statsUrl, {
      freshTtlMs: 120_000,
      onUpdate: (fresh) => {
        if (!cancelled) setGames((fresh.observedGames ?? []).slice().sort());
      }
    })
      .then((data) => {
        if (!cancelled) {
          setGames((data.observedGames ?? []).slice().sort());
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load observed games');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [statsUrl]);

  const gameVersionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const url of games) {
      const p = parseGameRepoPath(url);
      if (!p) continue;
      const k = `${p.repo}/${p.gameKey}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [games]);

  const filtered = games.filter((g) => g.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <h1>
            <span className="ggp-viewer-host-prefix">{resolveHostLabel(host)} </span>
            Games
          </h1>
          <p className="ggp-viewer-subtitle">
            Game rulesets observed in recorded matches on {resolveHostLabel(host)}.
          </p>
        </div>
        <div className="ggp-viewer-controls">
          <HostSelector host={host} section="games" />
        </div>
      </div>

      <ViewerSubnav host={host} active="games" />

      <div className="ggp-viewer-toolbar">
        <input
          type="search"
          className="ggp-input ggp-viewer-filter"
          placeholder="Filter games…"
          aria-label="Filter observed games"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="ggp-viewer-count">
          {filtered.length.toLocaleString()} {filtered.length === 1 ? 'game' : 'games'}
        </span>
      </div>

      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}

      <div className="ggp-observed-games-table">
        <DataTable<string>
          caption={`Observed games (${filtered.length})`}
          rows={filtered}
          rowKey={(u) => u}
          loading={loading && games.length === 0}
          emptyMessage={error ? 'Unable to load games.' : 'No observed games match that filter.'}
          columns={[
            {
              key: 'game',
              header: 'Game',
              isRowHeader: true,
              render: (url) => {
                const p = parseGameRepoPath(url);
                if (!p) return formatGameKey(url);
                const multiVersion = (gameVersionCounts.get(`${p.repo}/${p.gameKey}`) ?? 0) > 1;
                const tags: string[] = [];
                if (p.repo !== 'base') tags.push(p.repo);
                if (multiVersion || p.version !== 'v0') tags.push(p.version);
                return (
                  <span className="ggp-match-game-line">
                    <Link
                      className="ggp-match-game-link"
                      to={`/view/${host}/games/${encodeURIComponent(p.repo)}/${encodeURIComponent(p.gameKey)}/${encodeURIComponent(p.version)}/`}
                    >
                      {formatGameKey(url)}
                    </Link>
                    {tags.length > 0 ? (
                      <span className="ggp-match-id">{tags.join(' · ')}</span>
                    ) : null}
                  </span>
                );
              }
            },
            {
              key: 'url',
              header: 'Canonical URL',
              render: (url) => <span className="ggp-mono">{url}</span>
            },
            {
              key: 'ruleset',
              header: 'Ruleset',
              align: 'end',
              render: (url) => {
                const p = parseGameRepoPath(url);
                if (!p) return '—';
                return (
                  <a
                    href={`${API_CONFIG.repositoryUrl}/?repo=${encodeURIComponent(p.repo)}&game=${encodeURIComponent(p.gameKey)}`}
                  >
                    Ruleset →
                  </a>
                );
              }
            }
          ]}
        />
      </div>
    </div>
  );
}
