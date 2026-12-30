import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cachedFetchJson } from '@ggp/ui';
import { API_CONFIG } from '../config.js';
import { DOCS_SECTIONS, DOC_PAGES, findDocByPathname } from '../docs/docsRegistry.js';
import { CANONICAL_ORIGIN, usePageSeo } from '../seo/usePageSeo.js';

interface OverallStats {
  matches?: number;
  observedGames?: string[];
  observedPlayers?: string[];
}

export function DocsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const doc = findDocByPathname(location.pathname);
  const docIndex = DOC_PAGES.findIndex((p) => p.id === doc.id);
  const prevDoc = docIndex > 0 ? DOC_PAGES[docIndex - 1] : undefined;
  const nextDoc = docIndex >= 0 && docIndex < DOC_PAGES.length - 1 ? DOC_PAGES[docIndex + 1] : undefined;

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const sidebarId = useId();
  const proseRef = useRef<HTMLDivElement | null>(null);

  const canonicalUrl = `${CANONICAL_ORIGIN}${doc.path}`;
  usePageSeo({
    title: `${doc.title} — GGP.org Docs`,
    description: doc.summary,
    canonicalPath: doc.path,
    ogType: 'article',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        headline: doc.title,
        description: doc.summary,
        url: canonicalUrl,
        mainEntityOfPage: canonicalUrl,
        isPartOf: {
          '@type': 'WebSite',
          name: 'GGP.org',
          url: `${CANONICAL_ORIGIN}/`
        },
        publisher: {
          '@type': 'Organization',
          name: 'GGP.org',
          url: `${CANONICAL_ORIGIN}/`
        }
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'GGP.org', item: `${CANONICAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Docs', item: `${CANONICAL_ORIGIN}/docs/` },
          ...(doc.path !== '/docs/'
            ? [{ '@type': 'ListItem', position: 3, name: doc.title, item: canonicalUrl }]
            : [])
        ]
      }
    ]
  });

  // Close mobile nav & scroll to top when switching doc pages
  useEffect(() => {
    setMobileNavOpen(false);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0 });
    }
  }, [doc.id]);

  // Populate live stats counts on /researchers/
  useEffect(() => {
    if (!doc.liveStats || !proseRef.current) return;
    let cancelled = false;
    cachedFetchJson<OverallStats>(`${API_CONFIG.databaseUrl}/statistics/all/overall`, {
      freshTtlMs: 300_000,
      staleTtlMs: 900_000
    })
      .then((stats) => {
        if (cancelled || !proseRef.current) return;
        const matchEl = proseRef.current.querySelector('#match_count');
        const gameEl = proseRef.current.querySelector('#game_count');
        const playerEl = proseRef.current.querySelector('#player_count');
        if (matchEl && typeof stats.matches === 'number') {
          matchEl.textContent = stats.matches.toLocaleString();
        }
        if (gameEl && Array.isArray(stats.observedGames)) {
          gameEl.textContent = stats.observedGames.length.toLocaleString();
        }
        if (playerEl && Array.isArray(stats.observedPlayers)) {
          playerEl.textContent = stats.observedPlayers.length.toLocaleString();
        }
      })
      .catch(() => {
        // Keep static fallback counts
      });
    return () => {
      cancelled = true;
    };
  }, [doc.liveStats, doc.id]);

  // Intercept same-origin internal links inside migrated HTML prose for instant SPA transitions
  const handleProseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const anchor = (e.target as HTMLElement | null)?.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href) return;
    if (/^\/(docs|developers|researchers|formats|services|cs227b|view|kiosk)(\/|$|\?|#)/i.test(href) || href === '/') {
      e.preventDefault();
      navigate(href);
    }
  };

  return (
    <div className="ggp-docs-layout">
      <aside className="ggp-docs-sidebar-wrap" aria-label="Documentation navigation">
        <button
          type="button"
          className="ggp-docs-mobile-toggle"
          aria-expanded={mobileNavOpen}
          aria-controls={sidebarId}
          onClick={() => setMobileNavOpen((prev) => !prev)}
        >
          <span>Docs menu</span>
          <span className="ggp-docs-mobile-current">{doc.title}</span>
        </button>

        <nav
          id={sidebarId}
          className={`ggp-docs-sidebar${mobileNavOpen ? ' is-open' : ''}`}
          aria-label="Documentation sections"
        >
          {DOCS_SECTIONS.map((section) => (
            <div key={section.id} className="ggp-docs-nav-group">
              <div className="ggp-docs-nav-heading">{section.label}</div>
              <ul className="ggp-docs-nav-list">
                {section.pages.map((page) => {
                  const active = page.id === doc.id;
                  return (
                    <li key={page.id}>
                      <Link
                        to={page.path}
                        className="ggp-docs-nav-link"
                        aria-current={active ? 'page' : undefined}
                      >
                        {page.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <article className="ggp-docs-article">
        <header className="ggp-docs-header">
          <div className="ggp-docs-breadcrumb">
            <Link to="/docs/">Docs</Link>
            <span aria-hidden="true">/</span>
            <span>{doc.section}</span>
          </div>
          <h1>{doc.title}</h1>
          {doc.id === 'docs-overview' && <p className="ggp-docs-lead">{doc.summary}</p>}
        </header>

        {doc.id === 'docs-overview' ? (
          <div className="ggp-docs-hub-grid">
            {DOCS_SECTIONS.map((section) => (
              <section key={section.id} className="ggp-card ggp-docs-hub-card">
                <h2>
                  <Link to={section.href}>{section.label}</Link>
                </h2>
                <p>{section.summary}</p>
                <ul className="ggp-docs-hub-links">
                  {section.pages
                    .filter((p) => p.id !== 'docs-overview')
                    .map((page) => (
                      <li key={page.id}>
                        <Link to={page.path}>{page.title}</Link>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div
            ref={proseRef}
            className="ggp-doc-prose"
            onClick={handleProseClick}
            // Content is trusted, pre-cleaned static repository HTML with zero scripts.
            dangerouslySetInnerHTML={{ __html: doc.html ?? '' }}
          />
        )}

        {(prevDoc || nextDoc) && (
          <nav className="ggp-docs-pager" aria-label="Previous and next documentation pages">
            {prevDoc ? (
              <Link className="ggp-card ggp-docs-pager-link" to={prevDoc.path}>
                <span className="ggp-docs-pager-label">← Previous</span>
                <span className="ggp-docs-pager-title">{prevDoc.title}</span>
              </Link>
            ) : (
              <div />
            )}
            {nextDoc ? (
              <Link className="ggp-card ggp-docs-pager-link ggp-docs-pager-next" to={nextDoc.path}>
                <span className="ggp-docs-pager-label">Next →</span>
                <span className="ggp-docs-pager-title">{nextDoc.title}</span>
              </Link>
            ) : null}
          </nav>
        )}
      </article>
    </div>
  );
}
