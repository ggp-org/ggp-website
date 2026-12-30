import { useEffect, useState } from 'react';
import {
  AlertBanner,
  SandboxedBoardFrame,
  cachedFetchJson,
  cachedFetchText,
  extractInitStateFromRulesheet,
  gdlStateToXml,
  peekCachedJson,
  renderGameState
} from '@ggp/ui';
import { API_CONFIG } from '../config.js';
import { usePageSeo } from '../seo/usePageSeo.js';

interface KioskGameMeta {
  gameName?: string;
  numRoles?: number;
  roleNames?: string[];
  rulesheet?: string;
  stylesheet?: string;
}

const BASE_META_URL = `${API_CONFIG.repositoryUrl}/base/games/metadata`;

export function KioskPage() {
  usePageSeo({
    title: 'Game Kiosk — GGP.org',
    description: 'Interactive GDL rulesheet and board visualizer preview for General Game Playing.',
    canonicalPath: '/kiosk/',
    noindex: true
  });

  const [catalog, setCatalog] = useState<Record<string, KioskGameMeta>>(
    () => peekCachedJson<Record<string, KioskGameMeta>>(BASE_META_URL) ?? {}
  );
  const [selectedKey, setSelectedKey] = useState('ticTacToe');
  const [rulesheet, setRulesheet] = useState('');
  const [boardHtml, setBoardHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    cachedFetchJson<Record<string, KioskGameMeta>>(BASE_META_URL, {
      freshTtlMs: 300_000,
      staleTtlMs: 900_000,
      onUpdate: (fresh) => {
        if (!cancelled) setCatalog(fresh);
      }
    })
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load games');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const meta = catalog[selectedKey];
    if (!meta) return;
    let cancelled = false;
    setRulesheet('');
    setBoardHtml(null);
    const base = `${API_CONFIG.repositoryUrl}/base/games/${encodeURIComponent(selectedKey)}`;
    const rulesPromise = meta.rulesheet
      ? cachedFetchText(`${base}/${meta.rulesheet}`, { freshTtlMs: 600_000, staleTtlMs: 1_800_000 }).catch(() => '')
      : Promise.resolve('');
    const xslPromise = meta.stylesheet
      ? cachedFetchText(`${base}/${meta.stylesheet}`, { freshTtlMs: 60_000, staleTtlMs: 300_000 }).catch(() => '')
      : Promise.resolve('');

    void Promise.all([rulesPromise, xslPromise]).then(async ([rules, xsl]) => {
      if (cancelled) return;
      if (rules) setRulesheet(rules);
      if (xsl) {
        const initState = rules ? extractInitStateFromRulesheet(rules) : '';
        const stateXml = initState ? gdlStateToXml(initState) : '<state></state>';
        try {
          const html = await renderGameState(stateXml, xsl, {
            repoBaseUrl: `${API_CONFIG.repositoryUrl}/base`,
            width: 380,
            height: 380
          });
          if (!cancelled) setBoardHtml(html);
        } catch {
          if (!cancelled) setBoardHtml(null);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [catalog, selectedKey]);

  const sortedKeys = Object.keys(catalog).sort((a, b) =>
    (catalog[a]?.gameName ?? a).localeCompare(catalog[b]?.gameName ?? b)
  );

  return (
    <div className="ggp-stack">
      <div>
        <h1 style={{ margin: 0 }}>Browser Kiosk</h1>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--ggp-text-muted)' }}>
          Preview any game board and its GDL ruleset directly in your browser.
        </p>
      </div>
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
      <div className="ggp-row" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
        <label htmlFor="kiosk-game-select">Game:</label>
        <select
          id="kiosk-game-select"
          className="ggp-select"
          value={selectedKey}
          onChange={(e) => setSelectedKey(e.target.value)}
        >
          {sortedKeys.map((key) => (
            <option key={key} value={key}>
              {catalog[key]?.gameName ?? key}
            </option>
          ))}
        </select>
        <a
          className="ggp-btn ggp-viewer-primary-btn"
          href={`${API_CONFIG.tiltyardUrl}/#play&game=${encodeURIComponent(selectedKey)}`}
        >
          Play on Tiltyard →
        </a>
      </div>
      {boardHtml ? (
        <section className="ggp-card">
          <SandboxedBoardFrame html={boardHtml} title={`${selectedKey} kiosk board`} />
        </section>
      ) : null}
      {rulesheet ? (
        <section className="ggp-card">
          <h2 style={{ marginTop: 0 }}>Rulesheet</h2>
          <pre className="ggp-log-pre">{rulesheet}</pre>
        </section>
      ) : null}
    </div>
  );
}
