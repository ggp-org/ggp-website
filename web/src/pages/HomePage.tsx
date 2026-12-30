import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cachedFetchJson, peekCachedJson } from '@ggp/ui';
import { API_CONFIG } from '../config.js';
import { CANONICAL_ORIGIN, DEFAULT_DESCRIPTION, usePageSeo } from '../seo/usePageSeo.js';

interface OverallStats {
  matches?: number;
  matchesFinished?: number;
  observedGames?: string[];
  observedPlayers?: string[];
}

interface CatalogSummary {
  games?: unknown[];
}

const OVERALL_STATS_URL = `${API_CONFIG.databaseUrl}/statistics/all/overall`;
const CATALOG_URL = `${API_CONFIG.repositoryUrl}/api/catalog`;
const HOME_JSON_LD = [
  {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'GGP.org',
    url: `${CANONICAL_ORIGIN}/`,
    logo: `${CANONICAL_ORIGIN}/favicon.png`,
    sameAs: ['https://github.com/ggp-org']
  },
  {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'GGP.org — General Game Playing',
    url: `${CANONICAL_ORIGIN}/`,
    description: DEFAULT_DESCRIPTION
  }
];

export function HomePage() {
  usePageSeo({
    title: 'GGP.org — General Game Playing',
    description: DEFAULT_DESCRIPTION,
    canonicalPath: '/',
    ogType: 'website',
    jsonLd: HOME_JSON_LD
  });

  const [stats, setStats] = useState<OverallStats | null>(() => peekCachedJson<OverallStats>(OVERALL_STATS_URL));
  const [catalogCount, setCatalogCount] = useState<number | null>(() => {
    const cached = peekCachedJson<CatalogSummary>(CATALOG_URL);
    return Array.isArray(cached?.games) && cached.games.length > 0 ? cached.games.length : null;
  });

  useEffect(() => {
    let cancelled = false;
    cachedFetchJson<OverallStats>(OVERALL_STATS_URL, {
      freshTtlMs: 120_000,
      staleTtlMs: 600_000,
      onUpdate: (fresh) => {
        if (!cancelled) setStats(fresh);
      }
    })
      .then((data) => {
        if (!cancelled && data) setStats(data);
      })
      .catch(() => {
        // Non-blocking landing summary
      });
    cachedFetchJson<CatalogSummary>(CATALOG_URL, {
      freshTtlMs: 300_000,
      staleTtlMs: 1_800_000,
      onUpdate: (fresh) => {
        if (!cancelled && Array.isArray(fresh?.games) && fresh.games.length > 0) {
          setCatalogCount(fresh.games.length);
        }
      }
    })
      .then((data) => {
        if (!cancelled && Array.isArray(data?.games) && data.games.length > 0) {
          setCatalogCount(data.games.length);
        }
      })
      .catch(() => {
        // Non-blocking catalog count fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rulesetCountLabel =
    catalogCount != null
      ? catalogCount.toLocaleString()
      : stats?.observedGames
        ? stats.observedGames.length.toLocaleString()
        : '665+';

  return (
    <div className="ggp-home">
      <section className="ggp-splash" aria-label="Welcome to GGP.org">
        <div className="ggp-splash-bg-wrap" aria-hidden="true">
          <picture className="ggp-splash-media">
            <source srcSet="/images/hero-go-board.webp" type="image/webp" />
            <img
              src="/images/hero-go-board.jpg"
              alt=""
              width={1344}
              height={756}
              fetchPriority="high"
              decoding="async"
              className="ggp-splash-bg"
            />
          </picture>
          <div className="ggp-splash-scrim" />
        </div>

        <div className="ggp-splash-inner">
          <div className="ggp-splash-copy">
            <span className="ggp-eyebrow">General Game Playing</span>
            <h1>AI That Plays Games It Has Never Seen Before</h1>
            <p className="ggp-splash-lead">
              Open game rulesets, match archives, player rankings, and live play for general
              game-playing agents and humans.
            </p>

            <div className="ggp-splash-ctas">
              <a className="ggp-cta ggp-cta-primary" href={`${API_CONFIG.tiltyardUrl}/#play`}>
                Play a Match
              </a>
              <a className="ggp-cta ggp-cta-secondary" href={`${API_CONFIG.repositoryUrl}/`}>
                Browse Game Rulesets
              </a>
            </div>
          </div>

          <div className="ggp-splash-stats" aria-label="Ecosystem statistics">
            <div className="ggp-glass-stat">
              <p className="ggp-glass-stat-label">Recorded Matches</p>
              <p className="ggp-glass-stat-value">
                {stats?.matches != null ? stats.matches.toLocaleString() : '440k+'}
              </p>
              <p className="ggp-glass-stat-detail">Across all GGP hosts</p>
            </div>
            <div className="ggp-glass-stat">
              <p className="ggp-glass-stat-label">Completed Matches</p>
              <p className="ggp-glass-stat-value">
                {stats?.matchesFinished != null ? stats.matchesFinished.toLocaleString() : '—'}
              </p>
              <p className="ggp-glass-stat-detail">Verified transcripts</p>
            </div>
            <div className="ggp-glass-stat">
              <p className="ggp-glass-stat-label">Game Rulesets</p>
              <p className="ggp-glass-stat-value">{rulesetCountLabel}</p>
              <p className="ggp-glass-stat-detail">Base, Dresden &amp; Stanford</p>
            </div>
            <div className="ggp-glass-stat">
              <p className="ggp-glass-stat-label">Players Observed</p>
              <p className="ggp-glass-stat-value">
                {stats?.observedPlayers ? stats.observedPlayers.length.toLocaleString() : '—'}
              </p>
              <p className="ggp-glass-stat-detail">Historical Elo &amp; Agon stats</p>
            </div>
          </div>
        </div>
      </section>

      <div className="ggp-below-fold">
        <section className="ggp-section-head">
          <h2>Explore the Ecosystem</h2>
          <p>Everything needed to study, build, host, and play general game-playing agents.</p>
        </section>

        <section className="ggp-grid" aria-label="Services">
          <Link className="ggp-card ggp-link-card" to="/view/tiltyard/matches/">
            <h3>Match Viewer</h3>
            <p>Browse live and historical matches, inspect moves step by step, and read player logs.</p>
          </Link>
          <Link className="ggp-card ggp-link-card" to="/view/tiltyard/players/">
            <h3>Player Rankings</h3>
            <p>Explore Elo and Agon skill ratings with interactive leaderboard charts.</p>
          </Link>
          <a className="ggp-card ggp-link-card" href={`${API_CONFIG.repositoryUrl}/`}>
            <h3>Game Repository</h3>
            <p>Search {catalogCount != null ? catalogCount.toLocaleString() : '665+'} GDL game rulesets across the Base, Dresden, and Stanford collections.</p>
          </a>
          <a className="ggp-card ggp-link-card" href={API_CONFIG.tiltyardUrl}>
            <h3>Tiltyard Arena</h3>
            <p>Round-robin server, tournaments, and hosted human-vs-AI play.</p>
          </a>
        </section>

        <section className="ggp-card">
          <h2 style={{ marginTop: 0 }}>Documentation &amp; Resources</h2>
          <div className="ggp-row ggp-docs-links">
            <Link to="/docs/">Documentation Hub</Link>
            <Link to="/docs/BeginnersGuide.html">Beginner&apos;s Guide</Link>
            <Link to="/developers/">Developers</Link>
            <Link to="/developers/gdl.html">GDL Spec</Link>
            <Link to="/researchers/">Researchers</Link>
            <Link to="/formats/games.html">Game Format</Link>
            <Link to="/formats/matches.html">Match Format</Link>
            <Link to="/services/games.html">Services API</Link>
            <Link to="/cs227b/programs.html">CS227B Course</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
