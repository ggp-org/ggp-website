import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertBanner,
  DataTable,
  StatusBadge,
  cachedFetchJson,
  extractMatchKeyFromUrl,
  peekCachedJson,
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

interface RecentQueryResponse {
  queryMatches?: CondensedMatch[];
}

interface LiveRow {
  url: string;
  matchKey: string;
  meta?: CondensedMatch;
}

export function LivePage() {
  const { host = 'tiltyard' } = useParams();
  const hostHash = resolveHostHash(host);
  const recentUrl = `${API_CONFIG.databaseUrl}/query/filter,recent,${encodeURIComponent(hostHash)}`;
  const playerActivity = usePlayerActivityMap();
  const [matchUrls, setMatchUrls] = useState<string[]>([]);
  const [recentMatches, setRecentMatches] = useState<CondensedMatch[]>(
    () => peekCachedJson<RecentQueryResponse>(recentUrl, 300_000)?.queryMatches ?? []
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const activeReq = fetch(
      `${API_CONFIG.databaseUrl}/query/filterActiveSet,recent,${encodeURIComponent(hostHash)}`
    ).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ queryMatches?: string[] }>;
    });

    const recentReq = cachedFetchJson<RecentQueryResponse>(recentUrl, {
      freshTtlMs: 30_000,
      staleTtlMs: 300_000
    }).catch(() => null);

    Promise.all([activeReq, recentReq])
      .then(([activeData, recentData]) => {
        if (cancelled) return;
        setMatchUrls(activeData.queryMatches ?? []);
        if (recentData?.queryMatches) {
          setRecentMatches(recentData.queryMatches);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed loading active matches');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hostHash, recentUrl]);

  const rows = useMemo<LiveRow[]>(() => {
    const byKey = new Map<string, CondensedMatch>();
    for (const m of recentMatches) {
      const k = extractMatchKeyFromUrl(m.matchURL, m.matchId);
      if (k) byKey.set(k, m);
    }
    return matchUrls.map((url) => {
      const matchKey = extractMatchKeyFromUrl(url) || url.split('/').filter(Boolean).pop() || url;
      return { url, matchKey, meta: byKey.get(matchKey) };
    });
  }, [matchUrls, recentMatches]);

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <h1>
            <span className="ggp-viewer-host-prefix">{resolveHostLabel(host)} </span>
            Live
          </h1>
          <p className="ggp-viewer-subtitle">
            Matches currently active over the last 6 hours.
          </p>
        </div>
        <div className="ggp-viewer-controls">
          <StatusBadge
            tone="info"
            label={loading ? 'Checking…' : `${rows.length} active`}
          />
          <HostSelector host={host} section="live" />
        </div>
      </div>

      <ViewerSubnav host={host} active="live" />
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}

      <div className="ggp-live-table">
        <DataTable<LiveRow>
          caption={`Currently active matches for ${resolveHostLabel(host)} (${rows.length})`}
          rows={rows}
          rowKey={(r) => r.url}
          loading={loading && rows.length === 0}
          emptyMessage="No active matches right now."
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
                        {r.meta ? renderPlayersList(r.meta, playerActivity) : `Match ${r.matchKey.slice(0, 12)}`}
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
                  <span className="ggp-match-players-cell">{renderPlayersList(r.meta, playerActivity)}</span>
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
    </div>
  );
}
