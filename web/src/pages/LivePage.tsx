import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertBanner,
  DataTable,
  StatusBadge,
  cachedFetchJson,
  extractMatchKeyFromUrl,
  isMatchInProgress,
  isTiltyardHost,
  usePlayerActivityMap
} from '@ggp/ui';
import { API_CONFIG, formatGameKey, resolveHostHash, resolveHostLabel } from '../config.js';
import {
  HostSelector,
  ViewerSubnav,
  formatMatchTime,
  renderPlayersList,
  shortMatchId,
  type CondensedMatch
} from './MatchesPage.js';

interface MatchQueryResponse {
  queryMatches?: CondensedMatch[];
}

interface ActiveSetResponse {
  queryMatches?: string[];
}

interface FullMatchTranscript {
  matchId?: string;
  gameMetaURL?: string;
  playerNamesFromHost?: string[];
  moves?: unknown[];
  startTime?: number;
  stateTimes?: number[];
  isCompleted?: boolean;
  isAborted?: boolean;
}

interface LiveRow {
  url: string;
  matchKey: string;
  meta?: CondensedMatch;
}

function rowFromCondensed(m: CondensedMatch): LiveRow {
  const url =
    m.matchURL ||
    (m.matchId ? `${API_CONFIG.matchesUrl}/matches/${encodeURIComponent(m.matchId)}/` : '');
  const matchKey =
    extractMatchKeyFromUrl(m.matchURL, m.matchId) || url.split('/').filter(Boolean).pop() || url;
  return { url: url || matchKey, matchKey, meta: m };
}

async function hydrateMissingMeta(rows: LiveRow[]): Promise<LiveRow[]> {
  const missing = rows.filter((r) => !r.meta?.gameMetaURL && r.matchKey);
  if (missing.length === 0) return rows;

  const hydratedByKey = new Map<string, CondensedMatch>();
  await Promise.all(
    missing.map(async (r) => {
      try {
        const resp = await fetch(
          `${API_CONFIG.matchesUrl}/matches/${encodeURIComponent(r.matchKey)}/`,
          { cache: 'no-store' }
        );
        if (!resp.ok) return;
        const full = (await resp.json()) as FullMatchTranscript;
        const stateTimes = full.stateTimes;
        const firstStateTime = Array.isArray(stateTimes) && stateTimes.length >= 2 ? stateTimes[0] : undefined;
        const lastStateTime =
          Array.isArray(stateTimes) && stateTimes.length >= 2 ? stateTimes[stateTimes.length - 1] : undefined;
        const computedLength =
          typeof firstStateTime === 'number' && typeof lastStateTime === 'number'
            ? lastStateTime - firstStateTime
            : undefined;
        hydratedByKey.set(r.matchKey, {
          ...r.meta,
          matchURL: r.url,
          matchId: full.matchId ?? r.meta?.matchId,
          gameMetaURL: full.gameMetaURL ?? r.meta?.gameMetaURL,
          playerNamesFromHost: full.playerNamesFromHost ?? r.meta?.playerNamesFromHost,
          moveCount: Array.isArray(full.moves) ? full.moves.length : r.meta?.moveCount,
          startTime: full.startTime ?? r.meta?.startTime,
          matchLength: computedLength ?? r.meta?.matchLength,
          isCompleted: full.isCompleted ?? r.meta?.isCompleted,
          isAborted: full.isAborted ?? r.meta?.isAborted
        });
      } catch {
        // Ignore single-match hydration failure; row keeps whatever metadata it already has.
      }
    })
  );

  if (hydratedByKey.size === 0) return rows;
  return rows.map((r) => {
    const meta = hydratedByKey.get(r.matchKey);
    return meta ? { ...r, meta } : r;
  });
}

export function LivePage() {
  const { host = 'tiltyard' } = useParams();
  const hostHash = resolveHostHash(host);
  const recentUrl = `${API_CONFIG.databaseUrl}/query/filter,recent,${encodeURIComponent(hostHash)}`;
  const playerActivity = usePlayerActivityMap({
    enabled: isTiltyardHost(hostHash) || hostHash === 'all'
  });
  const [rows, setRows] = useState<LiveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    async function loadActive() {
      const encodedHost = encodeURIComponent(hostHash);
      const primaryResp = await fetch(
        `${API_CONFIG.databaseUrl}/query/filterActive,recent,${encodedHost}`,
        { cache: 'no-store' }
      );

      let initialRows: LiveRow[];
      if (primaryResp.ok) {
        const data = (await primaryResp.json()) as MatchQueryResponse;
        initialRows = (data.queryMatches ?? []).map(rowFromCondensed);
      } else if (primaryResp.status === 404) {
        // Graceful fallback for environments that only expose legacy filterActiveSet.
        const [activeResp, recentData] = await Promise.all([
          fetch(`${API_CONFIG.databaseUrl}/query/filterActiveSet,recent,${encodedHost}`, {
            cache: 'no-store'
          }).then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json() as Promise<ActiveSetResponse>;
          }),
          cachedFetchJson<MatchQueryResponse>(recentUrl, {
            freshTtlMs: 30_000,
            staleTtlMs: 300_000
          }).catch(() => null)
        ]);
        const byKey = new Map<string, CondensedMatch>();
        for (const m of recentData?.queryMatches ?? []) {
          const k = extractMatchKeyFromUrl(m.matchURL, m.matchId);
          if (k) byKey.set(k, m);
        }
        initialRows = (activeResp.queryMatches ?? []).map((url) => {
          const matchKey =
            extractMatchKeyFromUrl(url) || url.split('/').filter(Boolean).pop() || url;
          return { url, matchKey, meta: byKey.get(matchKey) };
        });
      } else {
        throw new Error(`HTTP ${primaryResp.status}`);
      }

      if (cancelled) return;
      setRows(initialRows);
      setLoading(false);

      const hydrated = await hydrateMissingMeta(initialRows);
      if (!cancelled && hydrated !== initialRows) {
        setRows(hydrated);
      }
    }

    loadActive().catch((err: unknown) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Failed loading active matches');
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hostHash, recentUrl]);

  const liveRows = rows.filter((r) => !r.meta || isMatchInProgress(r.meta));
  const activeCount = liveRows.length;
  const hostLabel = resolveHostLabel(host);
  const isTiltyard = isTiltyardHost(hostHash);

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <h1>
            <span className="ggp-viewer-host-prefix">{hostLabel} </span>
            Live
          </h1>
          <p className="ggp-viewer-subtitle">
            Ongoing matches with activity in the last 2 hours.
          </p>
        </div>
        <div className="ggp-viewer-controls">
          <StatusBadge
            tone={loading || activeCount > 0 ? 'info' : 'neutral'}
            label={loading ? 'Checking…' : `${activeCount} ongoing`}
          />
          <HostSelector host={host} section="live" />
        </div>
      </div>

      <ViewerSubnav host={host} active="live" />
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}

      {!loading && !error && liveRows.length === 0 ? (
        <section className="ggp-card ggp-live-empty" aria-live="polite" style={{ textAlign: 'center', padding: '2.25rem 1.25rem' }}>
          <h2 style={{ margin: '0 0 0.45rem', fontSize: '1.1rem' }}>No ongoing matches right now</h2>
          <p style={{ margin: '0 auto 1.1rem', maxWidth: '34rem', color: 'var(--ggp-text-muted)', fontSize: '0.92rem' }}>
            {isTiltyard
              ? 'New automated matches start on Tiltyard every few minutes, or you can jump into an interactive match anytime.'
              : `There are no matches currently in progress on ${hostLabel}.`}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            {isTiltyard ? (
              <a className="ggp-btn ggp-btn-primary" href="https://tiltyard.ggp.org/#play">
                Play a match
              </a>
            ) : null}
            <Link className="ggp-btn" to={`/view/${host}/matches/`}>
              Browse recent matches
            </Link>
          </div>
        </section>
      ) : (
        <div className="ggp-live-table">
          <DataTable<LiveRow>
            caption={`Ongoing matches for ${hostLabel} (${liveRows.length})`}
            rows={liveRows}
            rowKey={(r) => r.url}
            loading={loading && liveRows.length === 0}
            emptyMessage="No ongoing matches right now."
            columns={[
              {
                key: 'match',
                header: 'Match',
                isRowHeader: true,
                render: (r) => {
                  const gameTitle = r.meta?.gameMetaURL
                    ? formatGameKey(r.meta.gameMetaURL)
                    : 'Active Match';
                  const shortId = shortMatchId(r.matchKey);
                  const movesText =
                    typeof r.meta?.moveCount === 'number'
                      ? `${r.meta.moveCount} ${r.meta.moveCount === 1 ? 'move' : 'moves'}`
                      : null;
                  return (
                    <div className="ggp-match-primary">
                      <div className="ggp-match-game-line">
                        <Link
                          className="ggp-match-game-link"
                          to={`/view/${host}/matches/${encodeURIComponent(r.matchKey)}/`}
                        >
                          {gameTitle}
                        </Link>
                        {shortId ? (
                          <span className="ggp-match-id" title={`Match ID: ${r.matchKey}`}>
                            #{shortId}
                          </span>
                        ) : null}
                        <span className="ggp-match-mobile-pill is-progress">In progress</span>
                      </div>
                      <div className="ggp-match-mobile-sub">
                        <span className="ggp-match-mobile-players">
                          {r.meta ? renderPlayersList(r.meta, playerActivity, hostHash) : `Match ${r.matchKey.slice(0, 12)}`}
                        </span>
                        {movesText ? <span className="ggp-match-mobile-moves">· {movesText}</span> : null}
                      </div>
                    </div>
                  );
                }
              },
              {
                key: 'players',
                header: 'Players',
                render: (r) =>
                  r.meta ? (
                    <span className="ggp-match-players-cell">{renderPlayersList(r.meta, playerActivity, hostHash)}</span>
                  ) : (
                    <span className="ggp-mono">{r.matchKey.slice(0, 14)}…</span>
                  )
              },
              {
                key: 'moves',
                header: 'Moves',
                align: 'end',
                render: (r) => (typeof r.meta?.moveCount === 'number' ? String(r.meta.moveCount) : '—')
              },
              {
                key: 'status',
                header: 'Status',
                render: () => <StatusBadge tone="info" label="In progress" />
              },
              {
                key: 'started',
                header: 'Started',
                align: 'end',
                headerLabel: (
                  <>
                    <span className="ggp-match-desktop-val">Started</span>
                    <span className="ggp-match-mobile-val" aria-hidden="true">When</span>
                  </>
                ),
                render: (r) => {
                  const t = formatMatchTime(r.meta?.startTime);
                  return (
                    <time
                      dateTime={r.meta?.startTime ? new Date(r.meta.startTime).toISOString() : undefined}
                      title={t.title}
                    >
                      <span className="ggp-match-desktop-val">{t.full}</span>
                      <span className="ggp-match-mobile-val">{t.short}</span>
                    </time>
                  );
                }
              }
            ]}
          />
        </div>
      )}
    </div>
  );
}
