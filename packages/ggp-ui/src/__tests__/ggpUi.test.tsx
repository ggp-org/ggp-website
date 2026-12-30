import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  AlertBanner,
  AppShell,
  DataTable,
  SandboxedBoardFrame,
  SandboxedLogFrame,
  StatusBadge,
  isFromExpectedSandbox,
  preprocessStylesheet,
  renderGameState,
  sanitizeBoardHtml
} from '../index.js';

const GAMES_DIR = resolve(__dirname, '../../../../../ggp-repository/war/root/games');

function loadRealXsl(game: string): string {
  return readFileSync(resolve(GAMES_DIR, game, `${game}.xsl`), 'utf8');
}

describe('XSLT 1.0 game state renderer (real ggp-repository stylesheets)', () => {
  const realCases = [
    {
      game: 'ticTacToe',
      xml: `<state>
        <fact><relation>cell</relation><argument>1</argument><argument>1</argument><argument>x</argument></fact>
        <fact><relation>cell</relation><argument>2</argument><argument>2</argument><argument>o</argument></fact>
      </state>`,
      expectedSubstring: 'X'
    },
    {
      game: 'connectFour',
      xml: `<state>
        <fact><relation>cell</relation><argument>1</argument><argument>1</argument><argument>red</argument></fact>
        <fact><relation>cell</relation><argument>2</argument><argument>1</argument><argument>black</argument></fact>
      </state>`,
      expectedSubstring: '<table'
    },
    {
      game: 'checkers',
      xml: `<state>
        <fact><relation>cell</relation><argument>a</argument><argument>1</argument><argument>wp</argument></fact>
      </state>`,
      expectedSubstring: '<table'
    },
    {
      game: 'chess',
      xml: `<state>
        <fact><relation>cell</relation><argument>a</argument><argument>1</argument><argument>wr</argument></fact>
      </state>`,
      expectedSubstring: '<table'
    },
    {
      game: 'amazons',
      xml: `<state>
        <fact><relation>location</relation><argument>4</argument><argument>1</argument><argument>white</argument></fact>
        <fact><relation>location</relation><argument>4</argument><argument>10</argument><argument>black</argument></fact>
      </state>`,
      expectedSubstring: 'https://games.ggp.org/base/resources/images/chess/White_Queen.png'
    }
  ];

  for (const tc of realCases) {
    it(`renders real ${tc.game}.xsl cleanly with zero mixed-content URLs`, async () => {
      const xsl = loadRealXsl(tc.game);
      const html = await renderGameState(tc.xml, xsl, {
        repoBaseUrl: 'https://games.ggp.org/base',
        width: 360,
        height: 360
      });
      expect(html.length).toBeGreaterThan(50);
      expect(html).toContain(tc.expectedSubstring);
      expect(html.toLowerCase()).not.toContain('http://games.ggp.org');
      expect(html).not.toContain('&ROOT;');
    });
  }

  it('expands DOCTYPE &ROOT; entity and upgrades http://games.ggp.org', () => {
    const legacyXsl = `<!DOCTYPE stylesheet [<!ENTITY ROOT "http://games.ggp.org/base">]>
      <xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
        <xsl:template match="/"><img src="&ROOT;/resources/images/p.png"/></xsl:template>
      </xsl:stylesheet>`;
    const out = preprocessStylesheet(legacyXsl, 'https://games.ggp.org/base/');
    expect(out).not.toContain('<!DOCTYPE');
    expect(out).not.toContain('&ROOT;');
    expect(out).toContain('https://games.ggp.org/base/resources/images/p.png');
  });

  it('strips XSS payloads via DOMPurify', () => {
    const malicious = `
      <div class="board">Safe</div>
      <script>window.__pwned = true;</script>
      <img src="x" onerror="alert(1)" />
      <a href="javascript:alert(2)">click</a>
      <iframe src="https://evil.example"></iframe>
    `;
    const clean = sanitizeBoardHtml(malicious);
    expect(clean).toContain('Safe');
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/onerror/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toMatch(/<iframe/i);
  });
});

describe('Sandboxed iframe components and UI primitives', () => {
  it('SandboxedBoardFrame enforces opaque sandbox without allow-same-origin', () => {
    const { container } = render(
      <SandboxedBoardFrame html="<div>Board</div>" title="Test board" />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe?.getAttribute('src')).toBe('/ggp-sandbox.html');
    expect(iframe?.getAttribute('srcdoc')).toBeNull();
  });

  it('isFromExpectedSandbox rejects spoofed message sources', () => {
    const fakeFrameWin = {} as Window;
    const attackerWin = {} as Window;
    const pinnedRef = { current: null as unknown };
    const spoofed = new MessageEvent('message', {
      source: attackerWin,
      origin: 'null',
      data: { type: 'ggp:selectMove', move: 'bad' }
    });
    const legitimate = new MessageEvent('message', {
      source: fakeFrameWin,
      origin: 'null',
      data: { type: 'ggp:selectMove', move: 'ok' }
    });
    expect(isFromExpectedSandbox(spoofed, fakeFrameWin, pinnedRef)).toBe(false);
    expect(isFromExpectedSandbox(legitimate, fakeFrameWin, pinnedRef)).toBe(true);
  });

  it('SandboxedLogFrame displays step viewer by default and rejects http:// external visualizer', () => {
    render(
      <SandboxedLogFrame
        logData={[{ step: 1, val: 50 }, { step: 2, val: 80 }]}
        exponentVizUrl="http://insecure.example/viz.html"
      />
    );
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();
    expect(screen.queryByText(/external visualizer/i)).not.toBeInTheDocument();
  });

  it('renders accessible DataTable and StatusBadge', () => {
    const rows = [{ id: '1', name: 'ticTacToe', status: 'Active' }];
    render(
      <>
        <StatusBadge tone="success" label="Healthy" />
        <DataTable
          caption="Repository games"
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            { key: 'name', header: 'Game', isRowHeader: true, render: (r) => r.name },
            { key: 'status', header: 'Status', render: (r) => r.status }
          ]}
        />
      </>
    );
    expect(screen.getByRole('region', { name: 'Repository games' })).toBeInTheDocument();
    expect(screen.getByText('Healthy')).toBeInTheDocument();
    expect(screen.getByText('✓')).toBeInTheDocument();
    void vi;
  });

  it('omits the info icon on blue StatusBadge and AlertBanner while keeping other tone symbols', () => {
    const { container } = render(
      <>
        <StatusBadge tone="info" label="In progress" />
        <StatusBadge tone="success" label="Done" />
        <StatusBadge tone="warning" label="Caution" />
        <StatusBadge tone="danger" label="Failed" />
        <AlertBanner tone="info">Loading…</AlertBanner>
        <AlertBanner tone="success">Saved</AlertBanner>
        <AlertBanner tone="warning">Heads up</AlertBanner>
        <AlertBanner tone="danger">Error</AlertBanner>
      </>
    );

    expect(container.textContent).not.toContain('ℹ');

    const infoBadge = container.querySelector('.ggp-badge-info');
    expect(infoBadge).not.toBeNull();
    expect(infoBadge?.textContent).toBe('In progress');
    expect(infoBadge?.querySelectorAll('span')).toHaveLength(1);
    expect(infoBadge?.querySelector('[aria-hidden="true"]')).toBeNull();

    const infoAlert = container.querySelector('.ggp-alert-info');
    expect(infoAlert).not.toBeNull();
    expect(infoAlert?.textContent).toBe('Loading…');
    expect(infoAlert?.querySelector('[aria-hidden="true"]')).toBeNull();

    expect(container.querySelector('.ggp-badge-success')?.textContent).toBe('✓Done');
    expect(container.querySelector('.ggp-badge-warning')?.textContent).toBe('⚠Caution');
    expect(container.querySelector('.ggp-badge-danger')?.textContent).toBe('✕Failed');
    expect(container.querySelector('.ggp-alert-success')?.textContent).toBe('✓Saved');
    expect(container.querySelector('.ggp-alert-warning')?.textContent).toBe('⚠Heads up');
    expect(container.querySelector('.ggp-alert-danger')?.textContent).toBe('✕Error');
  });

  it('renders unified AppShell header with knight badge, inline / search, dark-only theme, Docs dropdown, and timeless footer', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { AppShell, UNIFIED_NAV } = await import('../index.js');
    expect(UNIFIED_NAV.map((n) => n.label)).toEqual(['Home', 'Games', 'Matches', 'Players', 'Tiltyard', 'Docs']);
    const { container } = render(
      <AppShell activeSection="home" headerOverlay fullBleedMain>
        <p>Splash content</p>
      </AppShell>
    );
    expect(screen.getByRole('link', { name: 'GGP.org' })).toBeInTheDocument();
    expect(container.querySelector('img[src="/favicon.png"]')).not.toBeNull();
    expect(screen.getByRole('combobox', { name: /Search GGP\.org/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.queryByRole('button', { name: /Color theme/i })).not.toBeInTheDocument();

    const docsBtn = screen.getByRole('button', { name: 'Docs' });
    expect(docsBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(docsBtn);
    expect(docsBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: /for Developers/i })).toHaveAttribute('href', 'https://www.ggp.org/developers/');
    expect(screen.getByRole('link', { name: /for Researchers/i })).toHaveAttribute('href', 'https://www.ggp.org/researchers/');
    expect(screen.getByRole('link', { name: /Beginner's Guide/i })).toHaveAttribute('href', 'https://www.ggp.org/docs/BeginnersGuide.html');
    expect(screen.getByRole('link', { name: /Data Formats/i })).toHaveAttribute('href', 'https://www.ggp.org/formats/games.html');
    expect(screen.getByRole('link', { name: /Services API/i })).toHaveAttribute('href', 'https://www.ggp.org/services/games.html');
    expect(screen.getByRole('link', { name: /CS227B Course/i })).toHaveAttribute('href', 'https://www.ggp.org/cs227b/programs.html');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(docsBtn).toHaveAttribute('aria-expanded', 'false');

    expect(document.body.textContent).not.toMatch(/⌘K|Ctrl-K|Google Cloud|App Engine|Cloud Run|Apollo|Bellerophon/i);
  });

  it('gdlStateToXml unwraps ( true ... ) MachineState syntax and renders real ticTacToe.xsl', async () => {
    const { gdlStateToXml } = await import('../index.js');
    const xsl = loadRealXsl('ticTacToe');
    const machineStateStr = '[ ( true ( cell 1 1 x ) ), ( true ( cell 2 2 o ) ), ( true ( control xplayer ) ) ]';
    const archiveStateStr = '( ( cell 1 1 x ) ( cell 2 2 o ) ( control xplayer ) )';

    for (const raw of [machineStateStr, archiveStateStr]) {
      const html = await renderGameState(gdlStateToXml(raw), xsl, {
        repoBaseUrl: 'https://games.ggp.org/base',
        width: 300,
        height: 300
      });
      expect(html).toContain('X');
      expect(html).toContain('O');
    }
  });

  it('OmniSearchBar opens a full-screen dialog sheet in compact mode and closes cleanly', async () => {
    const { fireEvent, within } = await import('@testing-library/react');
    const { OmniSearchBar } = await import('../index.js');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ticTacToe: { gameName: 'Tic-Tac-Toe', numRoles: 2, stylesheet: 'ticTacToe.xsl' }
      })
    }));

    render(<OmniSearchBar variant="header" compact />);
    const trigger = screen.getByRole('button', { name: /Search GGP\.org/i });
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: /Search GGP\.org/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const input = within(dialog).getByRole('combobox', { name: /Search GGP\.org/i });
    fireEvent.change(input, { target: { value: 'ticTac' } });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Search GGP\.org/i })).not.toBeInTheDocument();
  });

  it('AppShell exposes accessible collapsed menu button that toggles navigation list', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { AppShell } = await import('../index.js');
    render(
      <AppShell activeSection="matches">
        <p>Body</p>
      </AppShell>
    );
    const menuBtn = screen.getByRole('button', { name: /Navigation menu/i });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(menuBtn);
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primaryNav).getByRole('link', { name: 'Matches' })).toHaveAttribute('aria-current', 'page');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('SandboxedBoardFrame uses dedicated /ggp-sandbox.html host with auto-scaling and legal-cell highlight', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { container } = render(
      <SandboxedBoardFrame
        html="<table><tr><td id='cell_11' class='cell'></td></tr></table>"
        legacyScript="({ attach: function(){} })"
        title="Scalable board"
      />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('src')).toBe('/ggp-sandbox.html');
    expect(iframe?.getAttribute('srcdoc')).toBeNull();

    const pubDir = path.resolve(process.cwd(), 'public');
    const htmlContent = fs.readFileSync(path.join(pubDir, 'ggp-sandbox.html'), 'utf8');
    const jsContent = fs.readFileSync(path.join(pubDir, 'ggp-sandbox.js'), 'utf8');
    expect(htmlContent).toContain('ggp-board-stage');
    expect(htmlContent).toContain('ggp-legal-cell');
    expect(htmlContent).toContain('width: max-content');
    expect(htmlContent).toContain('<script src="/ggp-sandbox.js"></script>');
    expect(jsContent).toContain('fitAndSendHeight');
    expect(jsContent).toContain('ggp-legal-cell');
    expect(jsContent).toContain('ggp:ready');
  });

  it('SandboxedBoardFrame fitMode="contain" posts contain mode, omits inline blockSize, and sandbox handles ggp-fit-contain', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { container } = render(
      <SandboxedBoardFrame
        html="<table><tr><td>X</td></tr></table>"
        fitMode="contain"
        className="custom-board"
        title="Theater board"
      />
    );
    const iframe = container.querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe).toHaveClass('ggp-sandbox-iframe', 'ggp-sandbox-iframe--contain', 'custom-board');
    expect(iframe?.style.blockSize).toBe('');

    const postMessageSpy = vi.fn();
    Object.defineProperty(iframe!, 'contentWindow', {
      configurable: true,
      value: { postMessage: postMessageSpy }
    });
    fireEvent.load(iframe!);
    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'ggp:render',
        fitMode: 'contain'
      }),
      '*'
    );

    const pubDir = path.resolve(process.cwd(), 'public');
    const htmlContent = fs.readFileSync(path.join(pubDir, 'ggp-sandbox.html'), 'utf8');
    const jsContent = fs.readFileSync(path.join(pubDir, 'ggp-sandbox.js'), 'utf8');
    expect(htmlContent).toContain('ggp-fit-contain');
    expect(jsContent).toContain("fitMode === 'contain'");
    expect(jsContent).toContain('ggp-fit-contain');
  });

  it('AppShell hideChrome hides header, footer, and skip link while keeping main landmark', () => {
    const { container } = render(
      <AppShell hideChrome activeSection="matches">
        <p>Live theater content</p>
      </AppShell>
    );
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelector('footer')).toBeNull();
    expect(container.querySelector('.ggp-skip-link')).toBeNull();
    const main = screen.getByRole('main');
    expect(main).toHaveClass('ggp-main--theater');
    expect(within(main).getByText('Live theater content')).toBeInTheDocument();
  });
});

describe('Short-lived SWR client cache (cachedFetchJson)', () => {
  it('serves fresh cache hits without issuing a second network request', async () => {
    const { cachedFetchJson, clearGgpCache, peekCachedJson } = await import('../index.js');
    clearGgpCache();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ticTacToe: { gameName: 'Tic-Tac-Toe' } })
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const url = 'https://games.ggp.org/base/games/metadata';
      const first = await cachedFetchJson<Record<string, { gameName: string }>>(url, { freshTtlMs: 60_000 });
      const second = await cachedFetchJson<Record<string, { gameName: string }>>(url, { freshTtlMs: 60_000 });
      expect(first.ticTacToe.gameName).toBe('Tic-Tac-Toe');
      expect(second.ticTacToe.gameName).toBe('Tic-Tac-Toe');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(peekCachedJson<Record<string, { gameName: string }>>(url)?.ticTacToe.gameName).toBe('Tic-Tac-Toe');
    } finally {
      clearGgpCache();
      vi.unstubAllGlobals();
    }
  });

  it('deduplicates concurrent in-flight requests for the same URL', async () => {
    const { cachedFetchJson, clearGgpCache } = await import('../index.js');
    clearGgpCache();
    let resolveFetch!: (val: { ok: boolean; status: number; json: () => Promise<{ count: number }> }) => void;
    const fetchMock = vi.fn().mockImplementation(
      () => new Promise((r) => { resolveFetch = r; })
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const url = 'https://database.ggp.org/statistics/all/overall';
      const p1 = cachedFetchJson<{ count: number }>(url);
      const p2 = cachedFetchJson<{ count: number }>(url);
      resolveFetch({ ok: true, status: 200, json: async () => ({ count: 42 }) });
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.count).toBe(42);
      expect(r2.count).toBe(42);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      clearGgpCache();
      vi.unstubAllGlobals();
    }
  });

  it('revalidates stale entries in background via onUpdate and falls back to stale data on HTTP 429', async () => {
    const { cachedFetchJson, clearGgpCache } = await import('../index.js');
    clearGgpCache();
    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return { ok: true, status: 200, json: async () => ({ version: 1 }) };
      }
      if (call === 2) {
        return { ok: true, status: 200, json: async () => ({ version: 2 }) };
      }
      return { ok: false, status: 429, json: async () => ({ error: 'Rate limit exceeded' }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const url = 'https://tiltyard.ggp.org/api/games';
      const initial = await cachedFetchJson<{ version: number }>(url, { freshTtlMs: 0, staleTtlMs: 60_000 });
      expect(initial.version).toBe(1);

      // Force age >= 1ms by writing an older timestamp or waiting a tick
      await new Promise((r) => setTimeout(r, 5));
      let updated: { version: number } | null = null;
      const staleImmediate = await cachedFetchJson<{ version: number }>(url, {
        freshTtlMs: 0,
        staleTtlMs: 60_000,
        onUpdate: (fresh) => { updated = fresh; }
      });
      expect(staleImmediate.version).toBe(1);
      await waitFor(() => expect(updated).toEqual({ version: 2 }));

      // Now expire both fresh & stale windows and simulate HTTP 429: should gracefully return cached v2
      await new Promise((r) => setTimeout(r, 5));
      const fallback = await cachedFetchJson<{ version: number }>(url, {
        freshTtlMs: 0,
        staleTtlMs: 0
      });
      expect(fallback.version).toBe(2);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      clearGgpCache();
      vi.unstubAllGlobals();
    }
  });

  it('evicts stale sessionStorage entries when the module script asset hash changes', async () => {
    const { cachedFetchJson, clearGgpCache, syncBuildCacheVersion } = await import('../index.js');
    clearGgpCache();
    const script = document.createElement('script');
    script.type = 'module';
    script.src = '/assets/index-oldhash.js';
    document.head.appendChild(script);

    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      call += 1;
      return { ok: true, status: 200, json: async () => ({ version: call }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const url = 'https://games.ggp.org/base/games/hex/v0/hex.xsl';
      const first = await cachedFetchJson<{ version: number }>(url, { freshTtlMs: 60_000 });
      expect(first.version).toBe(1);
      expect(syncBuildCacheVersion()).toBe('index-oldhash.js');
      expect(window.sessionStorage.getItem('ggp-cache:index-oldhash.js:json:' + url)).not.toBeNull();

      // Simulate a new deploy replacing the hashed entry script
      script.src = '/assets/index-newhash.js';
      const second = await cachedFetchJson<{ version: number }>(url, { freshTtlMs: 60_000 });
      expect(second.version).toBe(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(window.sessionStorage.getItem('ggp-cache:index-oldhash.js:json:' + url)).toBeNull();
      expect(window.sessionStorage.getItem('ggp-cache:build')).toBe('index-newhash.js');
    } finally {
      script.remove();
      clearGgpCache();
      vi.unstubAllGlobals();
    }
  });
});

describe('DataTable sorting and accessibility', () => {
  interface Row {
    name: string;
    elo: number | null;
    agon: number | null;
    isEnabled: boolean;
    status: string;
    tourney: boolean;
  }

  const sampleRows: Row[] = [
    { name: 'BetaBot', elo: 120, agon: 0.72, isEnabled: false, status: 'inactive', tourney: true },
    { name: 'AlphaActive', elo: -14, agon: 0.517, isEnabled: true, status: 'active', tourney: false },
    { name: 'UnratedActive', elo: null, agon: null, isEnabled: true, status: 'active', tourney: false },
    { name: 'GammaBot', elo: 237, agon: 0.818, isEnabled: false, status: 'inactive', tourney: false },
    { name: 'DeltaUnrated', elo: null, agon: 0.41, isEnabled: false, status: 'inactive', tourney: false }
  ];

  function getRowNames(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll('tbody th[scope="row"]')).map((el) =>
      (el.textContent ?? '').trim()
    );
  }

  function renderSortable(activeFirst = true) {
    return render(
      <DataTable<Row>
        caption="Players"
        rows={sampleRows}
        rowKey={(r) => r.name}
        defaultSort={{ key: 'elo', direction: 'desc' }}
        priorityComparator={(a, b, sort) => {
          if (!activeFirst || sort?.key === 'status') return 0;
          return (a.isEnabled ? 0 : 1) - (b.isEnabled ? 0 : 1);
        }}
        tieBreakComparator={(a, b) => a.name.localeCompare(b.name)}
        columns={[
          {
            key: 'name',
            header: 'Player',
            isRowHeader: true,
            sortValue: (r) => r.name,
            sortType: 'text',
            defaultSortDirection: 'asc',
            render: (r) => r.name
          },
          {
            key: 'elo',
            header: 'Elo',
            align: 'end',
            sortValue: (r) => r.elo,
            sortType: 'number',
            defaultSortDirection: 'desc',
            render: (r) => (r.elo != null ? String(r.elo) : '—')
          },
          {
            key: 'agon',
            header: 'Agon',
            align: 'end',
            sortValue: (r) => r.agon,
            sortType: 'number',
            defaultSortDirection: 'desc',
            render: (r) => (r.agon != null ? r.agon.toFixed(3) : '—')
          },
          {
            key: 'status',
            header: 'Status',
            sortValue: (r) => (r.isEnabled ? `0:${r.status}` : `1:${r.status}`),
            sortType: 'text',
            defaultSortDirection: 'asc',
            render: (r) => r.status
          },
          {
            key: 'tourney',
            header: 'Tournament',
            sortValue: (r) => (r.tourney ? 1 : 0),
            sortType: 'number',
            defaultSortDirection: 'desc',
            render: (r) => (r.tourney ? 'Registered' : '—')
          }
        ]}
      />
    );
  }

  it('applies default sort with exclusive aria-sort and active-first priority', () => {
    const { container } = renderSortable(true);
    const headers = Array.from(container.querySelectorAll('thead th'));
    const sortedHeaders = headers.filter((th) => th.hasAttribute('aria-sort'));
    expect(sortedHeaders).toHaveLength(1);
    expect(sortedHeaders[0].textContent?.trim()).toBe('Elo');
    expect(sortedHeaders[0].getAttribute('aria-sort')).toBe('descending');

    expect(getRowNames(container)).toEqual([
      'AlphaActive',
      'UnratedActive',
      'GammaBot',
      'BetaBot',
      'DeltaUnrated'
    ]);
  });

  it('toggles sort direction and keeps null values last in both directions', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { container } = renderSortable(false);

    // Default: Elo desc (nulls last)
    expect(getRowNames(container)).toEqual([
      'GammaBot',
      'BetaBot',
      'AlphaActive',
      'DeltaUnrated',
      'UnratedActive'
    ]);

    const eloButton = screen.getByRole('button', { name: 'Elo' });
    fireEvent.click(eloButton);

    const eloTh = eloButton.closest('th');
    expect(eloTh?.getAttribute('aria-sort')).toBe('ascending');
    expect(getRowNames(container)).toEqual([
      'AlphaActive',
      'BetaBot',
      'GammaBot',
      'DeltaUnrated',
      'UnratedActive'
    ]);
    expect(screen.getByRole('status').textContent).toBe('Sorted by Elo, ascending, 5 rows');
  });

  it('moves aria-sort cleanly between columns and allows explicit Status sort to flip active vs inactive', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { container } = renderSortable(true);

    const statusBtn = screen.getByRole('button', { name: 'Status' });
    fireEvent.click(statusBtn);
    expect(statusBtn.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
    expect(screen.getByRole('button', { name: 'Elo' }).closest('th')?.getAttribute('aria-sort')).toBeNull();
    expect(getRowNames(container).slice(0, 2)).toEqual(['AlphaActive', 'UnratedActive']);

    // Toggle Status to descending: inactive rows move to top even with activeFirst=true
    fireEvent.click(statusBtn);
    expect(statusBtn.closest('th')?.getAttribute('aria-sort')).toBe('descending');
    expect(getRowNames(container).slice(0, 3)).toEqual(['BetaBot', 'DeltaUnrated', 'GammaBot']);
    expect(screen.getByRole('status').textContent).toBe('Sorted by Status, descending, 5 rows');
  });

  it('keeps mobile sort select and direction button synced with aria-sort', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { container } = renderSortable(false);

    const select = screen.getByLabelText('Sort by') as HTMLSelectElement;
    expect(select.value).toBe('elo');

    fireEvent.change(select, { target: { value: 'agon' } });
    expect(screen.getByRole('button', { name: 'Agon' }).closest('th')?.getAttribute('aria-sort')).toBe(
      'descending'
    );
    expect(getRowNames(container)).toEqual([
      'GammaBot',
      'BetaBot',
      'AlphaActive',
      'DeltaUnrated',
      'UnratedActive'
    ]);

    const dirBtn = container.querySelector('.ggp-table-mobile-dir') as HTMLButtonElement;
    fireEvent.click(dirBtn);
    expect(screen.getByRole('button', { name: 'Agon' }).closest('th')?.getAttribute('aria-sort')).toBe(
      'ascending'
    );
    expect(getRowNames(container)).toEqual([
      'DeltaUnrated',
      'AlphaActive',
      'BetaBot',
      'GammaBot',
      'UnratedActive'
    ]);
    expect(screen.getByRole('status').textContent).toBe('Sorted by Agon, ascending, 5 rows');
  });
});

describe('HeaderAuthMenu', () => {
  it('opens sign-in modal with Google and Email/Password options and switches modes', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { HeaderAuthMenu, GgpAuthProvider } = await import('../index.js');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        enabled: true,
        apiKey: 'mock-public-key',
        authDomain: 'example.firebaseapp.com',
        projectId: 'ggp-test',
        appId: '1:1:web:1',
        providers: ['google', 'password']
      })
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(
        <GgpAuthProvider apiBaseUrl="https://tiltyard.ggp.org">
          <HeaderAuthMenu />
        </GgpAuthProvider>
      );

      // Wait for auth config fetch to reveal compact Sign in button
      const signInBtn = await screen.findByRole('button', { name: 'Sign in' });
      fireEvent.click(signInBtn);

      expect(screen.getByText('Sign in to GGP.org')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeTruthy();
      expect(screen.getByLabelText('Email')).toBeTruthy();
      expect(screen.getByLabelText('Password')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
      expect(screen.getByText('Create a GGP.org account')).toBeTruthy();
      expect(screen.getByLabelText('Display name (optional)')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
      fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
      expect(screen.getByText('Reset your password')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hydrates signed-in user across subdomains via SSO cookie session and clears session on sign out', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { HeaderAuthMenu, GgpAuthProvider } = await import('../index.js');

    let cookieLoggedIn = true;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/auth/config')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            enabled: true,
            apiKey: 'mock-public-key',
            authDomain: 'example.firebaseapp.com',
            projectId: 'ggp-test',
            appId: '1:1:web:1',
            providers: ['google', 'password']
          })
        };
      }
      if (url.endsWith('/data/login')) {
        expect(init?.credentials).toBe('include');
        return {
          ok: true,
          status: 200,
          json: async () =>
            cookieLoggedIn
              ? {
                  loggedIn: true,
                  sessionId: 'sid-123',
                  userId: 'uid-sam',
                  emailAddress: 'sam@example.com',
                  emailVerified: true,
                  isAdmin: true,
                  displayName: 'Sam Schreiber',
                  photoURL: '',
                  providerId: 'google.com'
                }
              : { loggedIn: false, isAdmin: false }
        };
      }
      if (url.endsWith('/api/auth/logout')) {
        expect(init?.method).toBe('POST');
        expect(init?.credentials).toBe('include');
        cookieLoggedIn = false;
        return {
          ok: true,
          status: 200,
          json: async () => ({ loggedIn: false, isAdmin: false })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(
        <GgpAuthProvider apiBaseUrl="https://tiltyard.ggp.org">
          <HeaderAuthMenu />
        </GgpAuthProvider>
      );

      const accountBtn = await screen.findByRole('button', {
        name: /Account menu for Sam Schreiber/i
      });
      expect(accountBtn).toBeTruthy();

      fireEvent.click(accountBtn);
      const myPlayersLink = await screen.findByRole('link', { name: 'My Players' });
      expect(myPlayersLink.getAttribute('href')).toBe('https://tiltyard.ggp.org/#players&mine=1');
      const signOutBtn = await screen.findByRole('button', { name: 'Sign out' });
      fireEvent.click(signOutBtn);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
      });
      expect(cookieLoggedIn).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('preserves login on transient /data/login errors and signs out only on explicit loggedIn=false', async () => {
    const { HeaderAuthMenu, GgpAuthProvider } = await import('../index.js');

    let mode: 'ok' | 'error' | 'loggedOut' = 'ok';
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/auth/config')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            enabled: true,
            apiKey: 'mock-public-key',
            authDomain: 'example.firebaseapp.com',
            projectId: 'ggp-test',
            appId: '1:1:web:1',
            providers: ['google', 'password']
          })
        };
      }
      if (url.endsWith('/data/login')) {
        if (mode === 'error') {
          return { ok: false, status: 503, json: async () => ({ error: 'unavailable' }) };
        }
        if (mode === 'loggedOut') {
          return { ok: true, status: 200, json: async () => ({ loggedIn: false, isAdmin: false }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            loggedIn: true,
            sessionId: 'sid-456',
            userId: 'uid-sam',
            emailAddress: 'sam@example.com',
            emailVerified: true,
            isAdmin: true,
            displayName: 'Sam Schreiber',
            photoURL: '',
            providerId: 'google.com'
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(
        <GgpAuthProvider apiBaseUrl="https://tiltyard.ggp.org">
          <HeaderAuthMenu />
        </GgpAuthProvider>
      );

      expect(
        await screen.findByRole('button', { name: /Account menu for Sam Schreiber/i })
      ).toBeTruthy();

      // Simulate transient 503 when tab resumes — user must stay signed in
      mode = 'error';
      const callsBefore = fetchMock.mock.calls.length;
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore));
      await new Promise((r) => setTimeout(r, 10));
      expect(
        screen.getByRole('button', { name: /Account menu for Sam Schreiber/i })
      ).toBeTruthy();

      // Simulate explicit loggedIn: false (signed out on another subdomain) — user signs out
      mode = 'loggedOut';
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Site search ranking signals', () => {
  it('normalizes http/https game metadata URLs consistently', async () => {
    const { normalizeGameKey } = await import('../index.js');
    expect(normalizeGameKey('https://games.ggp.org/base/games/ticTacToe/v0/')).toBe('base:tictactoe');
    expect(normalizeGameKey('http://games.ggp.org/base/games/ticTacToe/v1/')).toBe('base:tictactoe');
    expect(normalizeGameKey('http://games.ggp.org/dresden/games/connect4/v0/')).toBe('dresden:connect4');
    expect(normalizeGameKey('https://example.com/other')).toBeNull();
  });

  it('boosts playable UI games, high recorded match volume, and human-chosen online games', async () => {
    const { computeRulesetBoost } = await import('../index.js');
    const baseUiPopular = computeRulesetBoost({
      repo: 'base',
      hasUi: true,
      hasVisual: true,
      recordedMatches: 25000,
      humanOnlineMatches: 12
    });
    const baseNoUiLow = computeRulesetBoost({
      repo: 'base',
      hasUi: false,
      hasVisual: false,
      recordedMatches: 2,
      humanOnlineMatches: 0
    });
    const dresdenUi = computeRulesetBoost({
      repo: 'dresden',
      hasUi: true,
      hasVisual: true,
      recordedMatches: 500,
      humanOnlineMatches: 0
    });
    const baseUiNoHuman = computeRulesetBoost({
      repo: 'base',
      hasUi: true,
      hasVisual: true,
      recordedMatches: 25000,
      humanOnlineMatches: 0
    });

    expect(baseUiPopular).toBeGreaterThan(baseUiNoHuman);
    expect(baseUiNoHuman).toBeGreaterThan(dresdenUi);
    expect(baseUiNoHuman).toBeGreaterThan(baseNoUiLow);
    expect(baseUiPopular).toBeLessThanOrEqual(14);
  });

  it('boosts active players, high Elo/Agon ratings, and high match counts', async () => {
    const { computePlayerBoost } = await import('../index.js');
    const activeSame = computePlayerBoost({ isActive: true, elo: 100, agon: 0.7, matches: 500 });
    const inactiveSame = computePlayerBoost({ isActive: false, elo: 100, agon: 0.7, matches: 500 });
    const highRated = computePlayerBoost({ isActive: false, elo: 237, agon: 0.85, matches: 5000 });
    const lowRated = computePlayerBoost({ isActive: false, elo: -200, agon: 0.1, matches: 10 });
    const negativeEloActive = computePlayerBoost({ isActive: true, elo: -14, agon: 0.517, matches: 40 });
    const unratedInactive = computePlayerBoost({ isActive: false });

    expect(activeSame).toBeGreaterThan(inactiveSame);
    expect(highRated).toBeGreaterThan(lowRated);
    expect(negativeEloActive).toBeGreaterThan(unratedInactive);
    expect(highRated).toBeLessThanOrEqual(14);
  });

  it('boosts recent and active matches over older or aborted ones', async () => {
    const { computeMatchBoost } = await import('../index.js');
    const now = 1_800_000_000_000;
    const recentActive = computeMatchBoost({ startTime: now - 3_600_000, isCompleted: false, isAborted: false }, now);
    const recentCompleted = computeMatchBoost({ startTime: now - 3_600_000, isCompleted: true, isAborted: false }, now);
    const oldCompleted = computeMatchBoost({ startTime: now - 365 * 86_400_000, isCompleted: true, isAborted: false }, now);
    const oldAborted = computeMatchBoost({ startTime: now - 365 * 86_400_000, isCompleted: false, isAborted: true }, now);

    expect(recentActive).toBeGreaterThan(recentCompleted);
    expect(recentCompleted).toBeGreaterThan(oldCompleted);
    expect(oldCompleted).toBeGreaterThan(oldAborted);
  });

  it('ranks playable UI games, active/high-Elo players, and exact text matches accurately in OmniSearchBar', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { OmniSearchBar, clearGgpCache, resetOmniSearchCacheForTests } = await import('../index.js');
    clearGgpCache();
    resetOmniSearchCacheForTests();

    const fetchMock = vi.fn().mockImplementation(async (rawUrl: string) => {
      const url = String(rawUrl);
      if (url.includes('/base/games/metadata')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            aaaObscure: { gameName: 'AAA Obscure', numRoles: 2 },
            ticTacToe: { gameName: 'Tic-Tac-Toe', numRoles: 2, user_interface: 'ticTacToe.js', stylesheet: 'ticTacToe.xsl' },
            ticTacToeVariant: { gameName: 'ticTacToeVariant', numRoles: 2 }
          })
        };
      }
      if (url.includes('/statistics/90bd08a7df7b8113a45f1e537c1853c3974006b2/overall')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            observedPlayers: ['LowBot', 'TopBot', 'ActiveBot'],
            eloRank: { LowBot: -180, TopBot: 237, ActiveBot: -14 },
            agonScaledSkill: { LowBot: 0.12, TopBot: 0.85, ActiveBot: 0.517 },
            averageScore: { LowBot: [20, 5], TopBot: [80, 12000], ActiveBot: [55, 250] },
            averageMoves: {
              'http://games.ggp.org/base/games/ticTacToe/v0/': [7.5, 25000],
              'https://games.ggp.org/base/games/ticTacToe/v0/': [7.5, 25000],
              'http://games.ggp.org/base/games/aaaObscure/v0/': [12, 3]
            }
          })
        };
      }
      if (url.includes('tiltyard.ggp.org/data/players/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ActiveBot: { name: 'ActiveBot', isEnabled: true, isRegisteredForTourney: true },
            TopBot: { name: 'TopBot', isEnabled: false },
            LowBot: { name: 'LowBot', isEnabled: false }
          })
        };
      }
      if (url.includes('filterTournament,recent')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryMatches: [
              {
                matchId: 'req.1',
                gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
                tournamentNameFromHost: 'tiltyard_requested',
                startTime: Date.now() - 10_000,
                isCompleted: true,
                playerNamesFromHost: ['ActiveBot', 'Random']
              }
            ]
          })
        };
      }
      if (url.includes('api/search/matches')) {
        return { ok: true, status: 200, json: async () => ({ matches: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    vi.stubGlobal('fetch', fetchMock);
    try {
      render(<OmniSearchBar variant="header" />);
      const input = screen.getByRole('combobox', { name: /Search GGP\.org/i });
      fireEvent.focus(input);

      // Default suggestions prioritize playable UI + popular Tic-Tac-Toe above alphabetical AAA Obscure
      const tttOption = await screen.findByText('Tic-Tac-Toe');
      const obscureOption = screen.queryByText('AAA Obscure');
      expect(tttOption).toBeInTheDocument();
      // ActiveBot and TopBot beat LowBot in default player suggestions
      expect(screen.getByText('ActiveBot')).toBeInTheDocument();
      expect(screen.getByText('TopBot')).toBeInTheDocument();
      expect(obscureOption).toBeInTheDocument();

      const optionsText = screen.getAllByRole('option').map((el) => el.textContent ?? '');
      expect(optionsText.findIndex((t) => t.includes('Tic-Tac-Toe'))).toBeLessThan(
        optionsText.findIndex((t) => t.includes('AAA Obscure'))
      );
      expect(optionsText.findIndex((t) => t.includes('ActiveBot'))).toBeLessThan(
        optionsText.findIndex((t) => t.includes('TopBot'))
      );

      // Exact text match still wins over popularity boosts
      fireEvent.change(input, { target: { value: 'ticTacToeVariant' } });
      const exactOptions = screen.getAllByRole('option').map((el) => el.textContent ?? '');
      expect(exactOptions[0]).toContain('ticTacToeVariant');
    } finally {
      clearGgpCache();
      resetOmniSearchCacheForTests();
      vi.unstubAllGlobals();
    }
  });

  it('adds skip link, footer links, h2 auth heading, Escape/blur dismissal, digit/synonym matching, and stale Unfinished badge', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { AppShell, OmniSearchBar, clearGgpCache, resetOmniSearchCacheForTests, HeaderAuthMenu, GgpAuthProvider } = await import('../index.js');
    clearGgpCache();
    resetOmniSearchCacheForTests();

    const oldStart = Date.now() - 365 * 86_400_000;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('games.ggp.org/base/games/metadata')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            connectFour: { gameName: 'Connect Four', numRoles: 2, stylesheet: 'connectFour.xsl', user_interface: 'connectFour.js' },
            englishDraughts: { gameName: 'English Draughts', numRoles: 2, stylesheet: 'englishDraughts.xsl', user_interface: 'englishDraughts.js' }
          })
        };
      }
      if (url.includes('games.ggp.org/dresden/games/metadata')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            connect4: { gameName: 'connect4', numRoles: 2 }
          })
        };
      }
      if (url.includes('query/filter,recent,all')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/old123/',
                matchId: 'tiltyard.connect4.old',
                gameMetaURL: 'https://games.ggp.org/base/games/connectFour/v0/',
                playerNamesFromHost: ['Alpha', 'Beta'],
                isCompleted: false,
                isAborted: false,
                startTime: oldStart
              }
            ]
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { container } = render(
        <GgpAuthProvider>
          <AppShell activeSection="home">
            <h1>Main Page</h1>
            <HeaderAuthMenu />
          </AppShell>
        </GgpAuthProvider>
      );
      expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-content');
      expect(container.querySelector('main#main-content')).not.toBeNull();
      expect(screen.getByRole('navigation', { name: 'Footer' })).toBeInTheDocument();
      // Only the page's visible main h1 exists (auth dialog title is h2)
      const h1s = container.querySelectorAll('h1');
      expect(h1s).toHaveLength(1);
      expect(h1s[0]?.textContent).toBe('Main Page');

      const search = screen.getByRole('combobox', { name: /Search GGP\.org/i });
      fireEvent.focus(search);
      fireEvent.change(search, { target: { value: 'connect 4' } });
      expect(await screen.findByText('Connect Four')).toBeInTheDocument();
      expect(await screen.findByText('Abandoned')).toBeInTheDocument();
      expect(screen.queryByText('Active')).not.toBeInTheDocument();

      // Escape closes dropdown even when fired on document
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(search).toHaveAttribute('aria-expanded', 'false');

      // Tabbing/blurring outside closes dropdown
      fireEvent.focus(search);
      expect(search).toHaveAttribute('aria-expanded', 'true');
      fireEvent.blur(search, { relatedTarget: screen.getByRole('link', { name: 'Skip to main content' }) });
      expect(search).toHaveAttribute('aria-expanded', 'false');

      // Checkers finds English Draughts
      fireEvent.focus(search);
      fireEvent.change(search, { target: { value: 'checkers' } });
      expect(await screen.findByText('English Draughts')).toBeInTheDocument();
      void OmniSearchBar;
    } finally {
      clearGgpCache();
      resetOmniSearchCacheForTests();
      vi.unstubAllGlobals();
    }
  });

  it('OmniSearchBar avoids flashing static docs on cold open and renders synchronously on warm reopen', async () => {
    const { fireEvent, act } = await import('@testing-library/react');
    const { OmniSearchBar, clearGgpCache, resetOmniSearchCacheForTests } = await import('../index.js');
    clearGgpCache();
    resetOmniSearchCacheForTests();

    const resolvers: Array<() => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: RequestInfo | URL) => {
        const url = String(input);
        return new Promise((resolve) => {
          resolvers.push(() => {
            if (url.includes('/base/games/metadata')) {
              resolve({
                ok: true,
                json: async () => ({
                  ticTacToe: { gameName: 'Tic-Tac-Toe', numRoles: 2, stylesheet: 'ticTacToe.xsl', user_interface: 'ticTacToe.js' }
                })
              });
            } else if (url.includes('/data/players/')) {
              resolve({
                ok: true,
                json: async () => ({
                  Webplayer0: { name: 'Webplayer0', isEnabled: true, activityState: 'active' }
                })
              });
            } else if (url.includes('/data/tournaments/')) {
              resolve({ ok: true, json: async () => [] });
            } else if (url.includes('/statistics/')) {
              resolve({ ok: true, json: async () => ({ eloRank: { Webplayer0: 1500 }, agonScaledSkill: { Webplayer0: 0.5 } }) });
            } else if (url.includes('/query/')) {
              resolve({ ok: true, json: async () => ({ queryMatches: [] }) });
            } else {
              resolve({ ok: true, json: async () => ({}) });
            }
          });
        });
      })
    );

    try {
      const first = render(<OmniSearchBar variant="header" />);
      const input = first.getByRole('combobox', { name: /Search GGP\.org/i });

      // Cold open: show skeleton, do NOT flash static docs suggestions
      fireEvent.focus(input);
      expect(first.getByRole('status', { name: 'Loading search suggestions' })).toBeInTheDocument();
      expect(first.queryByText("Beginner's Guide")).not.toBeInTheDocument();
      expect(first.queryByText('Browser Kiosk')).not.toBeInTheDocument();
      expect(first.queryByText('Game Repository')).not.toBeInTheDocument();

      // Resolve all deferred index fetches -> single transition to complete suggestions
      await act(async () => {
        while (resolvers.length > 0) {
          resolvers.shift()?.();
        }
      });

      expect(await first.findByText('Tic-Tac-Toe')).toBeInTheDocument();
      expect(first.getByText('Webplayer0')).toBeInTheDocument();
      expect(first.getByText("Beginner's Guide")).toBeInTheDocument();
      expect(first.queryByRole('status', { name: 'Loading search suggestions' })).not.toBeInTheDocument();

      first.unmount();

      // Warm reopen / remount: full suggestions appear synchronously on frame 0 with no skeleton
      const second = render(<OmniSearchBar variant="header" />);
      const secondInput = second.getByRole('combobox', { name: /Search GGP\.org/i });
      fireEvent.focus(secondInput);
      expect(second.queryByRole('status', { name: 'Loading search suggestions' })).not.toBeInTheDocument();
      expect(second.getByText('Tic-Tac-Toe')).toBeInTheDocument();
      expect(second.getByText('Webplayer0')).toBeInTheDocument();
      expect(second.getByText("Beginner's Guide")).toBeInTheDocument();
      second.unmount();
    } finally {
      clearGgpCache();
      resetOmniSearchCacheForTests();
      vi.unstubAllGlobals();
    }
  });

  it('classifies unfinished matches idle for >=2 hours as abandoned (neutral gray)', async () => {
    const {
      MATCH_ABANDONED_IDLE_MS,
      getMatchLastActivityMs,
      getMatchLifecycleStatus,
      isMatchAbandoned,
      isMatchInProgress
    } = await import('../index.js');

    const now = 1_800_000_000_000;
    const hour = 60 * 60 * 1000;

    // Started 3h ago, played for 2.5h -> last move 30m ago -> in_progress
    const longActive = { isCompleted: false, isAborted: false, startTime: now - 3 * hour, matchLength: 2.5 * hour };
    expect(getMatchLastActivityMs(longActive)).toBe(now - 0.5 * hour);
    expect(getMatchLifecycleStatus(longActive, now)).toBe('in_progress');
    expect(isMatchInProgress(longActive, now)).toBe(true);
    expect(isMatchAbandoned(longActive, now)).toBe(false);

    // Started 3h ago, played for 10m -> last move 2h50m ago -> abandoned
    const stalled = { isCompleted: false, isAborted: false, startTime: now - 3 * hour, matchLength: 10 * 60_000 };
    expect(getMatchLastActivityMs(stalled)).toBe(now - 170 * 60_000);
    expect(getMatchLifecycleStatus(stalled, now)).toBe('abandoned');
    expect(isMatchAbandoned(stalled, now)).toBe(true);
    expect(isMatchInProgress(stalled, now)).toBe(false);

    // stateTimes boundary check
    expect(getMatchLifecycleStatus({ stateTimes: [now - 4 * hour, now - MATCH_ABANDONED_IDLE_MS - 1000] }, now)).toBe(
      'abandoned'
    );
    expect(getMatchLifecycleStatus({ stateTimes: [now - 4 * hour, now - MATCH_ABANDONED_IDLE_MS + 60_000] }, now)).toBe(
      'in_progress'
    );

    // Completed and aborted never become abandoned
    expect(getMatchLifecycleStatus({ isCompleted: true, startTime: now - 10 * hour }, now)).toBe('completed');
    expect(getMatchLifecycleStatus({ isAborted: true, startTime: now - 10 * hour }, now)).toBe('aborted');

    // Neutral StatusBadge renders gray class with no leading icon span
    const { container } = render(<StatusBadge tone="neutral" label="Abandoned" />);
    const badge = container.querySelector('.ggp-badge-neutral');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('Abandoned');
    expect(badge?.querySelectorAll('span')).toHaveLength(1);
    expect(badge?.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('classifies and summarizes match timeout, illegal move, and connection errors', async () => {
    const {
      classifyMatchError,
      formatErrorSummaryShort,
      formatErrorSummaryVerbose,
      summarizeMatchErrors
    } = await import('../index.js');

    expect(classifyMatchError('')).toBeNull();
    expect(classifyMatchError('   ')).toBeNull();

    const to = classifyMatchError('TO');
    expect(to?.kind).toBe('timeout');
    expect(to?.label).toBe('Timed out');
    expect(to?.tooltip).toContain('Did not respond in time');

    const il = classifyMatchError('IL gnatcatcher');
    expect(il?.kind).toBe('illegal');
    expect(il?.label).toBe('Illegal');
    expect(il?.detail).toBe('gnatcatcher');
    expect(il?.tooltip).toContain('gnatcatcher');

    const ceHttp = classifyMatchError('CE HTTP 500');
    expect(ceHttp?.kind).toBe('comm');
    expect(ceHttp?.label).toBe('HTTP 500');

    const cePlain = classifyMatchError('CE');
    expect(cePlain?.kind).toBe('comm');
    expect(cePlain?.label).toBe('Conn error');

    const summary = summarizeMatchErrors(
      [
        ['', ''],
        ['TO', ''],
        ['IL gnatcatcher', ''],
        ['IL ( mark 1 1 )', 'CE HTTP 502']
      ],
      2
    );
    expect(summary.total).toBe(4);
    expect(summary.timeoutCount).toBe(1);
    expect(summary.illegalCount).toBe(2);
    expect(summary.commCount).toBe(1);
    expect(summary.byPlayer[0]).toEqual({ total: 3, timeoutCount: 1, illegalCount: 2, commCount: 0, otherCount: 0 });
    expect(summary.byPlayer[1]).toEqual({ total: 1, timeoutCount: 0, illegalCount: 0, commCount: 1, otherCount: 0 });
    expect(formatErrorSummaryShort(summary.byPlayer[0]!)).toBe('1 timeout · 2 illegal');
    expect(formatErrorSummaryVerbose(summary.byPlayer[0]!)).toBe(
      '1 timeout, 2 illegal moves (random legal moves substituted)'
    );
    expect(formatErrorSummaryShort(summary.byPlayer[1]!)).toBe('1 conn err');
  });

  it('builds GitHub bug report URLs with repo routing, compact environment, truncation, and custom fields', async () => {
    const { buildBugReportUrl, formatBugReportEnvironment, inferBugReportRepo } = await import('../index.js');

    expect(inferBugReportRepo('www.ggp.org')).toBe('ggp-org/ggp-website');
    expect(inferBugReportRepo('games.ggp.org')).toBe('ggp-org/ggp-repository');
    expect(inferBugReportRepo('ggp-repository-hrd.appspot.com')).toBe('ggp-org/ggp-repository');
    expect(inferBugReportRepo('tiltyard.ggp.org')).toBe('ggp-org/ggp-tiltyard');
    expect(inferBugReportRepo('localhost')).toBe('ggp-org/ggp-website');

    expect(
      formatBugReportEnvironment({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        width: 1440,
        height: 900
      })
    ).toBe('Chrome 131 on macOS · 1440×900');

    expect(
      formatBugReportEnvironment({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
        width: 1280,
        height: 720
      })
    ).toBe('Firefox 133 on Windows · 1280×720');

    const longWhat = 'x'.repeat(450);
    const longUrl = `https://www.ggp.org/${'a'.repeat(550)}`;
    const href = buildBugReportUrl({
      repo: 'ggp-org/ggp-repository',
      pageUrl: longUrl,
      environment: 'Safari 18 on iOS · 390×844',
      whatHappened: longWhat,
      fields: {
        game: 'base / ticTacToe',
        empty: '   ',
        'bad key!': 'ignored'
      }
    });
    const parsed = new URL(href);
    expect(parsed.origin + parsed.pathname).toBe('https://github.com/ggp-org/ggp-repository/issues/new');
    expect(parsed.searchParams.get('template')).toBe('bug_report.yml');
    expect(parsed.searchParams.get('page_url')?.length).toBeLessThanOrEqual(500);
    expect(parsed.searchParams.get('what_happened')?.length).toBeLessThanOrEqual(400);
    expect(parsed.searchParams.get('environment')).toBe('Safari 18 on iOS · 390×844');
    expect(parsed.searchParams.get('game')).toBe('base / ticTacToe');
    expect(parsed.searchParams.has('empty')).toBe(false);
    expect(parsed.searchParams.has('bad key!')).toBe(false);
  });

  it('AppShell renders header and footer File a bug buttons that open BugReportModal with prefilled context and dynamic GitHub fallback', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { AppShell } = await import('../index.js');

    let currentArea = 'Overview / Live Matches';
    window.history.replaceState(null, '', '/initial#overview');

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/bug-reports/challenge')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: 'tok.123', configured: false, maxScreenshots: 3, maxScreenshotBytes: 5242880 })
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const { container } = render(
        <AppShell
          activeSection="tiltyard"
          bugReportRepo="ggp-org/ggp-tiltyard"
          bugReportFields={() => ({ area: currentArea })}
          bugReportApiBaseUrl="https://bugapi.example"
        >
          <p>Tiltyard Content</p>
        </AppShell>
      );

      const headerBugBtn = container.querySelector('header button.ggp-bug-trigger') as HTMLButtonElement;
      const footerBugBtn = within(screen.getByRole('navigation', { name: 'Footer' })).getByRole('button', {
        name: 'File a bug'
      }) as HTMLButtonElement;

      expect(headerBugBtn).not.toBeNull();
      expect(footerBugBtn).not.toBeNull();

      // Simulate SPA route & context change before clicking
      window.history.replaceState(null, '', '/updated#play');
      currentArea = 'Play a Match';
      fireEvent.click(headerBugBtn);

      const dialog = container.querySelector('dialog.ggp-bug-dialog') as HTMLDialogElement;
      expect(dialog).not.toBeNull();
      await waitFor(() => expect(dialog.hasAttribute('open')).toBe(true));

      const areaSelect = within(dialog).getByLabelText('Area') as HTMLSelectElement;
      expect(areaSelect.value).toBe('Play a Match');

      // Fallback banner shown because configured === false
      expect(await within(dialog).findByText(/not enabled yet/i)).toBeInTheDocument();

      // Direct GitHub fallback reflects typed text and current URL
      const whatField = within(dialog).getByLabelText(/What happened/i);
      fireEvent.change(whatField, { target: { value: 'Move button stuck after step 4' } });

      const ghFallbackLink = within(dialog).getByRole('link', { name: 'Open directly on GitHub' }) as HTMLAnchorElement;
      const parsedGh = new URL(ghFallbackLink.href);
      expect(parsedGh.origin + parsedGh.pathname).toBe('https://github.com/ggp-org/ggp-tiltyard/issues/new');
      expect(parsedGh.searchParams.get('template')).toBe('bug_report.yml');
      expect(parsedGh.searchParams.get('area')).toBe('Play a Match');
      expect(parsedGh.searchParams.get('page_url')).toContain('/updated#play');
      expect(parsedGh.searchParams.get('what_happened')).toContain('Move button stuck');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('BugReportModal submits multipart FormData with screenshot attach/remove and displays created issue link', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { AppShell } = await import('../index.js');

    let capturedBody: FormData | null = null;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/bug-reports/challenge')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ token: 'signed-tok-1', configured: true })
        };
      }
      if (url.endsWith('/api/bug-reports') && init?.method === 'POST') {
        capturedBody = init.body as FormData;
        return {
          ok: true,
          status: 201,
          json: async () => ({
            issueNumber: 123,
            issueUrl: 'https://github.com/ggp-org/ggp-website/issues/123',
            repo: 'ggp-org/ggp-website',
            screenshotCount: 1
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 800, height: 600, close: vi.fn() })
    );

    try {
      const { container } = render(
        <AppShell
          activeSection="docs"
          bugReportRepo="ggp-org/ggp-website"
          bugReportFields={{ section: 'Docs' }}
          bugReportApiBaseUrl="https://bugapi.example"
        >
          <p>Docs Content</p>
        </AppShell>
      );

      fireEvent.click(container.querySelector('header button.ggp-bug-trigger') as HTMLButtonElement);
      const dialog = container.querySelector('dialog.ggp-bug-dialog') as HTMLDialogElement;
      await waitFor(() => expect(dialog.hasAttribute('open')).toBe(true));

      // Attach two valid PNG blobs, then remove the first one
      const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
      const file1 = new File([pngBytes], 'first.png', { type: 'image/png' });
      const file2 = new File([pngBytes], 'second.png', { type: 'image/png' });
      fireEvent.change(fileInput, { target: { files: [file1, file2] } });

      expect(await within(dialog).findByText('first.png')).toBeInTheDocument();
      expect(within(dialog).getByText('second.png')).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove first.png' }));
      expect(within(dialog).queryByText('first.png')).not.toBeInTheDocument();
      expect(within(dialog).getByText('second.png')).toBeInTheDocument();

      fireEvent.change(within(dialog).getByLabelText(/What happened/i), {
        target: { value: 'Broken link in the GDL documentation table.' }
      });
      fireEvent.change(within(dialog).getByLabelText(/Contact email/i), {
        target: { value: 'user@example.org' }
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Submit bug report' }));

      expect(await within(dialog).findByRole('link', { name: 'View issue #123 on GitHub' })).toHaveAttribute(
        'href',
        'https://github.com/ggp-org/ggp-website/issues/123'
      );

      expect(capturedBody).not.toBeNull();
      const rawPayload = JSON.parse(String(capturedBody!.get('payload'))) as {
        repo: string;
        contactEmail: string;
        challengeToken: string;
        fields: { section?: string };
      };
      expect(rawPayload.repo).toBe('ggp-org/ggp-website');
      expect(rawPayload.fields.section).toBe('Docs');
      expect(rawPayload.contactEmail).toBe('user@example.org');
      expect(rawPayload.challengeToken).toBe('signed-tok-1');
      expect(capturedBody!.getAll('screenshots')).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
