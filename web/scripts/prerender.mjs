import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, '..');
const distDir = path.join(webDir, 'dist');
const srcDir = path.join(webDir, 'src');
const registryPath = path.join(srcDir, 'docs', 'docsRegistry.ts');
const contentDir = path.join(srcDir, 'docs', 'content');

const CANONICAL_ORIGIN = 'https://www.ggp.org';
const OG_IMAGE = 'https://www.ggp.org/images/og-card.jpg';
const OG_IMAGE_ALT = 'GGP.org — General Game Playing: Rulesets, Match Archives & Live AI Play';
const HOME_DESCRIPTION =
  'General Game Playing: open GDL game rulesets, historical match archives, Elo and Agon player rankings, developer documentation, and live AI play.';

const VIEWER_HUB_ROUTES = [
  { path: '/view/tiltyard/matches/', priority: '0.8' },
  { path: '/view/tiltyard/players/', priority: '0.8' },
  { path: '/view/tiltyard/games/', priority: '0.8' },
  { path: '/view/tiltyard/reports/', priority: '0.6' },
  { path: '/view/all/matches/', priority: '0.7' },
  { path: '/view/all/players/', priority: '0.7' },
  { path: '/view/all/games/', priority: '0.7' }
];

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXml(raw) {
  return escapeHtml(raw).replace(/'/g, '&apos;');
}

function serializeJsonLd(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

function parseDocPages() {
  const source = fs.readFileSync(registryPath, 'utf8');

  // Map raw HTML import variable names to filenames
  const importMap = new Map();
  for (const m of source.matchAll(/import\s+(\w+)\s+from\s+'\.\/content\/([^']+)\?raw';/g)) {
    importMap.set(m[1], m[2]);
  }

  const arrayMatch = source.match(/export const DOC_PAGES[^=]*=\s*\[([\s\S]*?)\n\];/);
  if (!arrayMatch) {
    throw new Error('Could not locate DOC_PAGES array in docsRegistry.ts');
  }

  const pages = [];
  const objRe = /\{([\s\S]*?)\n  \}/g;
  for (const m of arrayMatch[1].matchAll(objRe)) {
    const body = m[1];
    const readStr = (field) => {
      const re = new RegExp(`${field}:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")`);
      const match = body.match(re);
      if (!match) return '';
      const raw = match[1] ?? match[2] ?? '';
      return raw.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    };
    const htmlVarMatch = body.match(/html:\s*(\w+)/);
    const htmlFile = htmlVarMatch ? importMap.get(htmlVarMatch[1]) : undefined;
    const html = htmlFile ? fs.readFileSync(path.join(contentDir, htmlFile), 'utf8') : '';

    pages.push({
      id: readStr('id'),
      section: readStr('section'),
      title: readStr('title'),
      path: readStr('path'),
      summary: readStr('summary'),
      html
    });
  }

  if (pages.length === 0) {
    throw new Error('Parsed 0 pages from DOC_PAGES');
  }
  return pages;
}

function buildHeadTags({ title, description, canonicalUrl, ogType, jsonLdList }) {
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="index, follow" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="GGP.org" />`,
    `<meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(OG_IMAGE)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(OG_IMAGE)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />`
  ];
  for (const item of jsonLdList) {
    tags.push(`<script type="application/ld+json" data-ggp-seo="true">${serializeJsonLd(item)}</script>`);
  }
  return tags.join('\n    ');
}

function injectPage(templateHtml, { title, description, canonicalUrl, ogType, jsonLdList, bodyHtml }) {
  // Strip any existing default SEO tags so there are zero duplicates
  let html = templateHtml
    .replace(/\s*<title>[\s\S]*?<\/title>/gi, '')
    .replace(/\s*<meta\s+name="(?:description|robots|twitter:[^"]+)"[^>]*\/?>/gi, '')
    .replace(/\s*<meta\s+property="og:[^"]+"[^>]*\/?>/gi, '')
    .replace(/\s*<link\s+rel="canonical"[^>]*\/?>/gi, '')
    .replace(/\s*<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '');

  const headTags = buildHeadTags({ title, description, canonicalUrl, ogType, jsonLdList });
  html = html.replace('</head>', `    ${headTags}\n  </head>`);
  html = html.replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`);
  return html;
}

function buildHomeBodyHtml() {
  return `
<div class="ggp-home">
  <main>
    <section class="ggp-splash" aria-label="Welcome to GGP.org">
      <div class="ggp-splash-inner">
        <div class="ggp-splash-copy">
          <span class="ggp-eyebrow">General Game Playing</span>
          <h1>AI That Plays Games It Has Never Seen Before</h1>
          <p class="ggp-splash-lead">
            Open game rulesets, match archives, player rankings, and live play for general
            game-playing agents and humans.
          </p>
          <div class="ggp-splash-ctas">
            <a class="ggp-cta ggp-cta-primary" href="https://tiltyard.ggp.org/#play">Play a Match</a>
            <a class="ggp-cta ggp-cta-secondary" href="https://games.ggp.org/">Browse Game Rulesets</a>
          </div>
        </div>
      </div>
    </section>
    <div class="ggp-below-fold">
      <section class="ggp-section-head">
        <h2>Explore the Ecosystem</h2>
        <p>Everything needed to study, build, host, and play general game-playing agents.</p>
      </section>
      <section class="ggp-grid" aria-label="Services">
        <a class="ggp-card ggp-link-card" href="/view/tiltyard/matches/">
          <h3>Match Viewer</h3>
          <p>Browse live and historical matches, inspect moves step by step, and read player logs.</p>
        </a>
        <a class="ggp-card ggp-link-card" href="/view/tiltyard/players/">
          <h3>Player Rankings</h3>
          <p>Explore Elo and Agon skill ratings with interactive leaderboard charts.</p>
        </a>
        <a class="ggp-card ggp-link-card" href="https://games.ggp.org/">
          <h3>Game Repository</h3>
          <p>Search GDL game rulesets across the Base, Dresden, and Stanford collections.</p>
        </a>
        <a class="ggp-card ggp-link-card" href="https://tiltyard.ggp.org/">
          <h3>Tiltyard Arena</h3>
          <p>Play interactively against AI agents, register players, and follow automated matches.</p>
        </a>
        <a class="ggp-card ggp-link-card" href="/docs/">
          <h3>Documentation</h3>
          <p>Guides for developers, researchers, GDL formats, service APIs, and Stanford CS227B.</p>
        </a>
      </section>
    </div>
  </main>
</div>`.trim();
}

function buildDocsHubHtml(docPages) {
  const sections = new Map();
  for (const p of docPages) {
    if (p.path === '/docs/') continue;
    if (!sections.has(p.section)) sections.set(p.section, []);
    sections.get(p.section).push(p);
  }
  const chunks = [];
  for (const [section, pages] of sections.entries()) {
    const items = pages
      .map(
        (p) =>
          `<li><a href="${escapeHtml(p.path)}"><strong>${escapeHtml(p.title)}</strong></a> — ${escapeHtml(p.summary)}</li>`
      )
      .join('\n');
    chunks.push(`<section><h2>${escapeHtml(section)}</h2><ul>${items}</ul></section>`);
  }
  return chunks.join('\n');
}

function buildLlmsTxt(docPages) {
  const lines = [
    '# GGP.org — General Game Playing',
    '',
    '> Open repository of Game Description Language (GDL) rulesets, historical match archives, Elo/Agon player rankings, developer documentation, and live AI play.',
    '',
    '## Core Sites',
    '- [GGP.org Home](https://www.ggp.org/): Ecosystem hub, live match viewer, player rankings, and documentation.',
    '- [Game Rulesets Repository](https://games.ggp.org/): Browse and search Base, Dresden, and Stanford GDL game rulesets, visualizers, and statistics.',
    '- [Tiltyard Match Host](https://tiltyard.ggp.org/): Play games interactively against AI agents and register GGP players.',
    '- [Sitemap](https://www.ggp.org/sitemap.xml): XML sitemap of primary GGP.org pages.',
    '',
    '## Viewer Hubs',
    '- [Tiltyard Matches](https://www.ggp.org/view/tiltyard/matches/): Live and completed matches hosted on Tiltyard.',
    '- [Tiltyard Player Rankings](https://www.ggp.org/view/tiltyard/players/): Elo and Agon leaderboard for Tiltyard players.',
    '- [Tiltyard Observed Games](https://www.ggp.org/view/tiltyard/games/): Game statistics and role balance on Tiltyard.',
    '- [All Hosts Archive](https://www.ggp.org/view/all/matches/): Cross-host archive of recorded GGP matches.',
    '',
    '## Documentation'
  ];

  for (const p of docPages) {
    lines.push(`- [${p.title}](${CANONICAL_ORIGIN}${p.path}): ${p.summary}`);
  }
  lines.push('');
  return lines.join('\n');
}

function buildSitemapXml(docPages, lastmod) {
  const urls = [
    { loc: `${CANONICAL_ORIGIN}/`, priority: '1.0' },
    ...docPages.map((p) => ({
      loc: `${CANONICAL_ORIGIN}${p.path}`,
      priority: p.path === '/docs/' || p.path === '/developers/' || p.path === '/researchers/' ? '0.9' : '0.8'
    })),
    ...VIEWER_HUB_ROUTES.map((r) => ({
      loc: `${CANONICAL_ORIGIN}${r.path}`,
      priority: r.priority
    }))
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${lastmod}</lastmod>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function outputPathForRoute(routePath) {
  const clean = routePath.replace(/^\/+/, '');
  if (!clean || routePath.endsWith('/')) {
    return path.join(distDir, clean, 'index.html');
  }
  return path.join(distDir, clean);
}

function main() {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Missing built index.html at ${indexPath}`);
  }
  const templateHtml = fs.readFileSync(indexPath, 'utf8');
  const docPages = parseDocPages();
  const lastmod = new Date().toISOString().slice(0, 10);

  // 1. Prerender homepage
  const homeHtml = injectPage(templateHtml, {
    title: 'GGP.org — General Game Playing',
    description: HOME_DESCRIPTION,
    canonicalUrl: `${CANONICAL_ORIGIN}/`,
    ogType: 'website',
    jsonLdList: [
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
        description: HOME_DESCRIPTION
      }
    ],
    bodyHtml: buildHomeBodyHtml()
  });
  fs.writeFileSync(indexPath, homeHtml, 'utf8');

  // 2. Prerender all documentation pages
  for (const doc of docPages) {
    const canonicalUrl = `${CANONICAL_ORIGIN}${doc.path}`;
    const articleInner = doc.path === '/docs/' ? buildDocsHubHtml(docPages) : doc.html;
    const bodyHtml = `
<main class="ggp-docs-layout">
  <article class="ggp-docs-article">
    <header class="ggp-docs-header">
      <p class="ggp-docs-kicker">${escapeHtml(doc.section)}</p>
      <h1>${escapeHtml(doc.title)}</h1>
      <p class="ggp-docs-summary">${escapeHtml(doc.summary)}</p>
    </header>
    <div class="ggp-docs-prose">${articleInner}</div>
  </article>
</main>`.trim();

    const jsonLdList = [
      {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        headline: doc.title,
        description: doc.summary,
        url: canonicalUrl,
        mainEntityOfPage: canonicalUrl,
        isPartOf: { '@type': 'WebSite', name: 'GGP.org', url: `${CANONICAL_ORIGIN}/` },
        publisher: { '@type': 'Organization', name: 'GGP.org', url: `${CANONICAL_ORIGIN}/` }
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
    ];

    const outPath = outputPathForRoute(doc.path);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const rendered = injectPage(templateHtml, {
      title: `${doc.title} — GGP.org Docs`,
      description: doc.summary,
      canonicalUrl,
      ogType: 'article',
      jsonLdList,
      bodyHtml
    });
    fs.writeFileSync(outPath, rendered, 'utf8');
  }

  // 3. Emit sitemap.xml & llms.txt
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), buildSitemapXml(docPages, lastmod), 'utf8');
  fs.writeFileSync(path.join(distDir, 'llms.txt'), buildLlmsTxt(docPages), 'utf8');

  console.log(`Prerendered / + ${docPages.length} doc pages, sitemap.xml, and llms.txt`);
}

main();
