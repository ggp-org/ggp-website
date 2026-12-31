import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearGgpCache } from '@ggp/ui';
import { App } from '../App.js';
import { resolveHostHash } from '../config.js';

describe('ggp-website SPA', () => {
  afterEach(() => {
    clearGgpCache();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('resolves known host slugs to SHA-1 hashes', () => {
    expect(resolveHostHash('tiltyard')).toBe('90bd08a7df7b8113a45f1e537c1853c3974006b2');
    expect(resolveHostHash('dresden')).toBe('f69721b2f73839e513eed991e96824f1af218ac1');
    expect(resolveHostHash('all')).toBe('all');
  });

  it('renders HomePage splash cover with Game Rulesets, unified header, search bar, and zero infra jargon', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ matches: 520000, matchesFinished: 490000, observedGames: ['a', 'b'], observedPlayers: ['p1'] })
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByText('General Game Playing')).toBeInTheDocument();
    expect(screen.getByText('Game Rulesets')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: /Search GGP\.org/i })).toHaveLength(1);
    expect(container.querySelectorAll('input[type="search"]')).toHaveLength(1);
    expect(container.querySelector('img[src="/favicon.png"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Play a Match' })).toHaveAttribute('href', 'https://tiltyard.ggp.org/#play');
    expect(screen.getByRole('link', { name: 'Browse Game Rulesets' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Browser Kiosk/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Host Activity Reports/i })).not.toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: "Beginner's Guide" })).toHaveAttribute('href', '/docs/BeginnersGuide.html');
    await waitFor(() => expect(screen.getByText('520,000')).toBeInTheDocument());

    const html = container.innerHTML;
    expect(html).not.toMatch(/ga\.js|plusone\.js|placekitten\.com|google\.com\/jsapi/i);
    expect(container.textContent).not.toMatch(/⌘K|Ctrl-K|Google Cloud|App Engine|Cloud Run|Cloud Datastore|Firebase|Apollo|Bellerophon|Games Observed/i);
  });

  it('renders MatchesPage linking to matchURL hash key instead of human matchId', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        queryCursor: 'abc',
        queryMatches: [
          {
            matchURL: 'https://matches.ggp.org/matches/deadbeef1234/',
            matchId: 'tiltyard.ticTacToe.123',
            gameMetaURL: 'http://games.ggp.org/base/games/ticTacToe/v0/',
            playerNamesFromHost: ['Sancho', 'Random'],
            goalValues: [100, 0],
            isCompleted: true,
            startTime: 1700000000000
          }
        ]
      })
    }));

    render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Tic Tac Toe')).toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Tic Tac Toe' })).toHaveAttribute(
      'href',
      '/view/tiltyard/matches/deadbeef1234/'
    );
    expect(
      screen.getAllByText((_, el) => el?.classList.contains('ggp-match-players-cell') === true && el.textContent === 'Sancho vs Random').length
    ).toBeGreaterThan(0);
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });

  it('renders ReportsPage with clean copy, host summary, and interactive 168-hour bar chart', async () => {
    const oneHour = 3_600_000;
    const baseHour = 1_700_000_000_000 - (1_700_000_000_000 % oneHour);
    const hourlyBuckets = Array.from({ length: 168 }, (_, i) => ({
      hourStartMs: baseHour - (167 - i) * oneHour,
      completed: i === 0 ? 3 : i === 167 ? 5 : 0,
      inProgress: i === 167 ? 2 : 0,
      abandoned: i === 50 ? 1 : 0,
      aborted: i === 167 ? 1 : 0
    }));

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        host: 'tiltyard',
        hashedMatchHostPK: '90bd08a7df7b8113a45f1e537c1853c3974006b2',
        generatedAt: baseHour + 1800_000,
        windowDays: 7,
        totalMatches: 12,
        completedMatches: 8,
        inProgressMatches: 2,
        abortedMatches: 1,
        abandonedMatches: 1,
        scrambledMatches: 5,
        latestStartTime: baseHour,
        uniqueGames: 12,
        uniquePlayers: 6,
        playerHours: 3.5,
        hourlyBuckets
      })
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/view/tiltyard/reports/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('90bd08a7df7b8113a45f1e537c1853c3974006b2', { exact: false })).toBeInTheDocument());
    expect(container.textContent).not.toMatch(/App Engine|retired.*email/i);

    // Chart card and legend pills with 7-day totals
    expect(screen.getByRole('heading', { name: /Matches by Hour/i })).toBeInTheDocument();
    const completedBtn = screen.getByRole('button', { name: /Completed\s*8/i });
    const inProgressBtn = screen.getByRole('button', { name: /In progress\s*2/i });
    const abandonedBtn = screen.getByRole('button', { name: /Abandoned\s*1/i });
    const abortedBtn = screen.getByRole('button', { name: /Aborted\s*1/i });
    expect(completedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(inProgressBtn).toHaveAttribute('aria-pressed', 'true');
    expect(abandonedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(abortedBtn).toHaveAttribute('aria-pressed', 'true');

    // Toggle series and verify reset button
    fireEvent.click(completedBtn);
    expect(completedBtn).toHaveAttribute('aria-pressed', 'false');
    const resetBtn = screen.getByRole('button', { name: /Show all/i });
    fireEvent.click(resetBtn);
    expect(completedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /Show all/i })).toBeNull();

    // Keyboard inspection: ArrowRight selects first hour (3 completed), End selects last hour (8 total)
    const chartSvg = screen.getByRole('img', { name: /Stacked bar chart of 168 hourly match counts/i });
    fireEvent.keyDown(chartSvg, { key: 'ArrowRight' });
    expect(screen.getByText('3 matches')).toBeInTheDocument();
    fireEvent.keyDown(chartSvg, { key: 'End' });
    expect(screen.getByText('8 matches')).toBeInTheDocument();
    expect(screen.getByText(/Completed:/)).toBeInTheDocument();
    expect(screen.getByText(/In progress:/)).toBeInTheDocument();
  });

  it('renders Docs hub, Developers, GDL diagrams, and Researchers pages with unified sidebar and live stats', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ matches: 444343, observedGames: ['a', 'b', 'c'], observedPlayers: ['p1', 'p2'] })
    }));

    const { unmount } = render(
      <MemoryRouter initialEntries={['/docs/']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Documentation Hub' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Documentation sections' })).toBeInTheDocument();
    unmount();

    const dev = render(
      <MemoryRouter initialEntries={['/developers/']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'GGP.org for Developers' })).toBeInTheDocument();
    dev.unmount();

    const gdl = render(
      <MemoryRouter initialEntries={['/developers/gdl.html']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'The GDL Class Hierarchy' })).toBeInTheDocument();
    expect(gdl.container.querySelector('img[src="/developers/GdlClasses1.png"]')).not.toBeNull();
    expect(gdl.container.querySelector('img[src="/developers/GdlClasses2.png"]')).not.toBeNull();
    gdl.unmount();

    const res = render(
      <MemoryRouter initialEntries={['/researchers/']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'GGP.org for Researchers' })).toBeInTheDocument();
    await waitFor(() => expect(res.container.querySelector('#match_count')?.textContent).toBe('444,343'));
    expect(res.container.textContent).not.toMatch(/bellerophon|apollo|google cloud|app engine/i);
  });

  it('supports keyboard navigation (Left/Right/Home/F/End/L/P/Space) and ? shortcuts dialog on MatchDetailPage', async () => {
    const { fireEvent } = await import('@testing-library/react');
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/matches/abc123/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.ticTacToe.999',
            gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
            playerNamesFromHost: ['Human', 'Random'],
            isCompleted: true,
            isAborted: false,
            states: [
              '( ( control xplayer ) )',
              '( ( cell 1 1 x ) ( control oplayer ) )',
              '( ( cell 1 1 x ) ( cell 2 2 o ) ( control xplayer ) )',
              '( ( cell 1 1 x ) ( cell 2 2 o ) ( cell 1 2 x ) )'
            ],
            moves: [
              ['( mark 1 1 )', 'noop'],
              ['noop', '( mark 2 2 )'],
              ['( mark 1 2 )', 'noop']
            ]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/abc123/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Step 3 / 3')).toBeInTheDocument());

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('Step 2 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('Step 3 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Home' });
    expect(screen.getByText('Step 0 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'End' });
    expect(screen.getByText('Step 3 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'f' });
    expect(screen.getByText('Step 0 / 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'l' });
    expect(screen.getByText('Step 3 / 3')).toBeInTheDocument();

    // Pressing 'p' at the final step restarts playback from step 0
    fireEvent.keyDown(window, { key: 'p' });
    expect(screen.getByText('Step 0 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'p' });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();

    // Space toggles playback cleanly outside buttons/inputs
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();

    // ArrowLeft inside search input must NOT change match step
    fireEvent.keyDown(window, { key: 'End' });
    expect(screen.getByText('Step 3 / 3')).toBeInTheDocument();
    const searchInput = screen.getByRole('combobox', { name: /Search GGP\.org/i });
    fireEvent.keyDown(searchInput, { key: 'ArrowLeft' });
    expect(screen.getByText('Step 3 / 3')).toBeInTheDocument();

    // '?' opens and closes the native <dialog> shortcuts popup
    const dialog = container.querySelector('dialog.ggp-shortcuts-dialog') as HTMLDialogElement;
    expect(dialog).not.toBeNull();
    expect(dialog.open).toBe(false);

    fireEvent.keyDown(window, { key: '?' });
    expect(dialog.open).toBe(true);
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Keyboard Shortcuts' })).toBeInTheDocument();
    expect(within(dialog).getByText('Previous step')).toBeInTheDocument();
    expect(within(dialog).getByText('Next step')).toBeInTheDocument();
    expect(within(dialog).getByText('First step')).toBeInTheDocument();
    expect(within(dialog).getByText('Last step')).toBeInTheDocument();
    expect(within(dialog).getByText('Play / Pause replay')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '?' });
    expect(dialog.open).toBe(false);

    // Compact move history row click jumps to step, marks active row, and mutes noop cells
    const step1Btn = screen.getByRole('button', { name: 'Jump to step 1' });
    fireEvent.click(step1Btn);
    expect(screen.getByText('Step 1 / 3')).toBeInTheDocument();
    expect(step1Btn).toHaveAttribute('aria-current', 'step');
    expect(step1Btn.closest('tr')).toHaveClass('is-current');
    const noopCells = container.querySelectorAll('.ggp-match-moves-table .ggp-move-noop');
    expect(noopCells.length).toBeGreaterThanOrEqual(3);
  });

  it('renders PlayersPage detail with tuple-shaped statistics without crashing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/players/Sancho_DEV_SD')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            averageScore: [73.702, 8123],
            decayedAverageScore: [74.41, 8123],
            errorRateForPlayer: [0.0317, 8988],
            eloRank: 237.39,
            agonScaledSkill: 0.818,
            lastPlayed: 1443542072033,
            averageScoreOn: {
              'http://games.ggp.org/base/games/ticTacToe/v0/': [85.2, 420]
            },
            averageScoreVersus: {
              Random: [96.5, 110]
            }
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    render(
      <MemoryRouter initialEntries={['/view/tiltyard/players/Sancho_DEV_SD/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('73.7')).toBeInTheDocument());
    expect(screen.getByText('8,123')).toBeInTheDocument();
    expect(screen.getByText('237')).toBeInTheDocument();
    expect(screen.getByText('0.818')).toBeInTheDocument();
    expect(screen.getByText('3.2%')).toBeInTheDocument();
    expect(screen.getByText(/Performance by Game/)).toBeInTheDocument();
    expect(screen.getByText('Tic Tac Toe')).toBeInTheDocument();
    expect(screen.getByText(/Head-to-Head vs Opponents/)).toBeInTheDocument();
    expect(screen.getByText('Random')).toBeInTheDocument();
  });

  it('renders NotFoundPage on unknown routes instead of HomePage', () => {
    render(
      <MemoryRouter initialEntries={['/does-not-exist']}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Page Not Found' })).toBeInTheDocument();
    expect(screen.queryByText('General Game Playing')).not.toBeInTheDocument();
  });

  it('highlights Games nav link on observed game detail routes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        theURL: 'http://games.ggp.org/base/games/ticTacToe/v0/',
        matches: 100
      })
    }));

    render(
      <MemoryRouter initialEntries={['/view/tiltyard/games/base/ticTacToe/v0/']}>
        <App />
      </MemoryRouter>
    );

    const primaryNav = await screen.findByRole('navigation', { name: 'Primary' });
    expect(within(primaryNav).getByRole('link', { name: 'Games' })).toHaveAttribute('aria-current', 'page');
    expect(within(primaryNav).getByRole('link', { name: 'Matches' })).not.toHaveAttribute('aria-current');
    const subnav = await screen.findByRole('navigation', { name: 'Viewer sections' });
    expect(within(subnav).getByRole('link', { name: 'Games' })).toHaveClass('active');
  });

  it('automatically updates ongoing MatchDetailPage to the latest state when new moves arrive', async () => {
    const sseListeners: Record<string, Array<() => void>> = {};
    const mockEventSourceUrls: string[] = [];
    class MockEventSource {
      url: string;
      constructor(url: string) {
        this.url = url;
        mockEventSourceUrls.push(url);
      }
      addEventListener(type: string, cb: () => void) {
        (sseListeners[type] ??= []).push(cb);
      }
      close() {}
    }
    vi.stubGlobal('EventSource', MockEventSource);

    let fetchCount = 0;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('matches.ggp.org/matches/livekey123/')) {
        fetchCount++;
        const updated = fetchCount >= 2;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.hex.live123',
            gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
            playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
            gameRoleNames: ['red', 'black'],
            isCompleted: false,
            isAborted: false,
            states: updated
              ? ['( ( cell 1 1 b ) )', '( ( cell 1 1 r ) )', '( ( cell 1 1 r ) ( cell 2 2 b ) )']
              : ['( ( cell 1 1 b ) )', '( ( cell 1 1 r ) )'],
            moves: updated
              ? [['( place 1 1 )', 'noop'], ['noop', '( place 2 2 )']]
              : [['( place 1 1 )', 'noop']]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    try {
      render(
        <MemoryRouter initialEntries={['/view/tiltyard/matches/livekey123/']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByText('Step 1 / 1')).toBeInTheDocument());
      await waitFor(() => {
        expect(screen.getByText('Auto-updating')).toBeInTheDocument();
        expect(mockEventSourceUrls.some((u) => u.endsWith('/events/match/livekey123'))).toBe(true);
        expect((sseListeners.update ?? []).length).toBeGreaterThan(0);
      });

      // Simulate an SSE update arriving with a new move -> page auto-advances to Step 2 / 2
      const { act } = await import('@testing-library/react');
      act(() => {
        for (const cb of sseListeners.update ?? []) {
          cb();
        }
      });

      await waitFor(() => expect(screen.getByText('Step 2 / 2')).toBeInTheDocument());
      expect(screen.getByText('( place 2 2 )')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('removes Live tab from ViewerSubnav, links Watch Live from MatchesPage, and redirects /view/:host/live/ to /view/:host/matches/live', async () => {
    const now = Date.now();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/query/filter,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryCursor: '',
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/cd8d3bab9672d11eb3396401abdd3e2dc68e8b4e/',
                matchId: 'tiltyard.hexPie.1',
                gameMetaURL: 'https://games.ggp.org/base/games/hexPie/v0/',
                playerNamesFromHost: ['Webplayer-2', 'Webplayer-1'],
                isCompleted: false,
                isAborted: false,
                moveCount: 12,
                startTime: now - 60_000
              }
            ]
          })
        };
      }
      if (url.includes('/query/filterActive,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ queryCursor: '', queryMatches: [] })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    try {
      const matchesRender = render(
        <MemoryRouter initialEntries={['/view/tiltyard/matches/']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByText('Hex Pie')).toBeInTheDocument());
      const subnavLinks = Array.from(matchesRender.container.querySelectorAll('.ggp-subnav a')).map((a) => a.textContent?.trim());
      expect(subnavLinks).toEqual(['Matches', 'Players', 'Games', 'Reports']);
      expect(screen.queryByRole('link', { name: 'Live' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Watch Live/i })).toHaveAttribute('href', '/view/tiltyard/matches/live');
      expect(screen.getByText('1 live')).toBeInTheDocument();
      expect(matchesRender.container.querySelector('tbody .ggp-badge-info')?.textContent).toBe('Live');
      matchesRender.unmount();

      const redirectRender = render(
        <MemoryRouter initialEntries={['/view/tiltyard/live/']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() =>
        expect(screen.getByRole('heading', { name: /Waiting for the next live match/i })).toBeInTheDocument()
      );
      expect(redirectRender.container.querySelector('header')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('pins live matches above newer completed matches and transitions live -> completed via SSE', async () => {
    const now = Date.now();
    const listeners: Record<string, Array<(ev: MessageEvent<string>) => void>> = {};
    class MockEventSource {
      constructor(public url: string) {}
      addEventListener(type: string, cb: (ev: MessageEvent<string>) => void) {
        (listeners[type] ??= []).push(cb);
      }
      close() {}
    }

    vi.stubGlobal('EventSource', MockEventSource);
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/query/filter,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryCursor: '',
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/newer-done/',
                matchId: 'tiltyard.connectFour.done',
                gameMetaURL: 'https://games.ggp.org/base/games/connectFour/v0/',
                playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
                isCompleted: true,
                isAborted: false,
                goalValues: [100, 0],
                moveCount: 18,
                startTime: now - 30_000
              },
              {
                matchURL: 'https://matches.ggp.org/matches/older-live/',
                matchId: 'tiltyard.reversi.live',
                gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
                playerNamesFromHost: ['Webplayer-2', 'Webplayer-3'],
                isCompleted: false,
                isAborted: false,
                moveCount: 4,
                startTime: now - 180_000
              }
            ]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    try {
      const { act } = await import('@testing-library/react');
      const { container } = render(
        <MemoryRouter initialEntries={['/view/tiltyard/matches/']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByText('Reversi')).toBeInTheDocument());
      const rowsInitial = Array.from(container.querySelectorAll('tbody tr'));
      expect(rowsInitial[0]?.textContent).toContain('Reversi');
      expect(rowsInitial[0]?.querySelector('.ggp-badge-info')?.textContent).toBe('Live');
      expect(rowsInitial[0]?.querySelector('.ggp-match-mobile-pill.is-progress')?.textContent).toBe('Live');
      expect(rowsInitial[1]?.textContent).toContain('Connect Four');

      // Move arrives via SSE
      await waitFor(() => expect((listeners.update ?? []).length).toBeGreaterThan(0));
      act(() => {
        for (const cb of listeners.update ?? []) {
          cb({
            data: JSON.stringify({
              matchURL: 'https://matches.ggp.org/matches/older-live/',
              matchId: 'tiltyard.reversi.live',
              gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
              playerNamesFromHost: ['Webplayer-2', 'Webplayer-3'],
              isCompleted: false,
              isAborted: false,
              moveCount: 14,
              startTime: now - 180_000
            })
          } as MessageEvent<string>);
        }
      });

      await waitFor(() => expect(container.querySelector('tbody tr')?.textContent).toContain('14'));

      // Match finishes via SSE and settles below newer completed match
      act(() => {
        for (const cb of listeners.update ?? []) {
          cb({
            data: JSON.stringify({
              matchURL: 'https://matches.ggp.org/matches/older-live/',
              matchId: 'tiltyard.reversi.live',
              gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
              playerNamesFromHost: ['Webplayer-2', 'Webplayer-3'],
              isCompleted: true,
              isAborted: false,
              goalValues: [0, 100],
              moveCount: 60,
              startTime: now - 180_000
            })
          } as MessageEvent<string>);
        }
      });

      await waitFor(() => expect(screen.getByText('Auto-updating')).toBeInTheDocument());
      const rowsAfter = Array.from(container.querySelectorAll('tbody tr'));
      expect(rowsAfter[0]?.textContent).toContain('Connect Four');
      expect(rowsAfter[1]?.textContent).toContain('Reversi');
      expect(rowsAfter[1]?.querySelector('.ggp-badge-success')?.textContent).toContain('Completed');
      expect(rowsAfter[1]?.textContent).toContain('0 / 100');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('polls database with cache no-store to update live matches and transition them to completed', async () => {
    const now = Date.now();
    let isDone = false;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/query/filter,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryCursor: '',
            queryMatches: [
              !isDone
                ? {
                    matchURL: 'https://matches.ggp.org/matches/poll-live/',
                    matchId: 'tiltyard.hex.poll',
                    gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
                    playerNamesFromHost: ['Webplayer-0', 'Webplayer-3'],
                    isCompleted: false,
                    isAborted: false,
                    moveCount: 7,
                    startTime: now - 60_000
                  }
                : {
                    matchURL: 'https://matches.ggp.org/matches/poll-live/',
                    matchId: 'tiltyard.hex.poll',
                    gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
                    playerNamesFromHost: ['Webplayer-0', 'Webplayer-3'],
                    isCompleted: true,
                    isAborted: false,
                    goalValues: [100, 0],
                    moveCount: 25,
                    startTime: now - 60_000
                  }
            ]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { act } = await import('@testing-library/react');
      const { container } = render(
        <MemoryRouter initialEntries={['/view/tiltyard/matches/']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() => expect(container.querySelector('tbody .ggp-badge-info')?.textContent).toBe('Live'));
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/query/filter,recent,'),
        expect.objectContaining({ cache: 'no-store' })
      );

      isDone = true;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_500);
      });

      await waitFor(() => expect(container.querySelector('tbody .ggp-badge-success')?.textContent).toContain('Completed'));
      expect(container.querySelector('tbody tr')?.textContent).toContain('100 / 0');
      expect(container.querySelector('tbody tr')?.textContent).toContain('25');
      expect(screen.getByText('Auto-updating')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('sorts PlayersPage active -> away -> inactive by Agon desc, puts Agon before Elo, keeps all-time Agon rank, and toggles Active first', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const now = Date.now();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/statistics/') && url.endsWith('/overall')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            eloRank: {
              ActiveLow: 100,
              ActiveHigh: 120,
              AwayLow: 200,
              AwayHigh: 250,
              HistMid: 400,
              HistTop: 500
            },
            agonScaledSkill: {
              ActiveLow: 0.25,
              ActiveHigh: 0.45,
              AwayLow: 0.30,
              AwayHigh: 0.60,
              HistMid: 0.70,
              HistTop: 0.98
            },
            averageScore: {
              ActiveLow: [40, 10],
              ActiveHigh: [50, 12],
              AwayLow: [45, 8],
              AwayHigh: [60, 15],
              HistMid: [70, 20],
              HistTop: [85, 30]
            },
            lastPlayed: {
              ActiveLow: now - 60_000,
              ActiveHigh: now - 120_000,
              AwayLow: now - 2 * 86_400_000,
              AwayHigh: now - 3 * 86_400_000,
              HistMid: now - 30 * 86_400_000,
              HistTop: now - 60 * 86_400_000
            }
          })
        };
      }
      if (url.includes('tiltyard.ggp.org/data/players/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ActiveLow: { name: 'ActiveLow', isEnabled: true, activityState: 'active', lastActiveAt: now - 60_000 },
            ActiveHigh: { name: 'ActiveHigh', isEnabled: true, activityState: 'active', lastActiveAt: now - 120_000 },
            AwayLow: { name: 'AwayLow', isEnabled: false, activityState: 'recent', lastActiveAt: now - 2 * 86_400_000 },
            AwayHigh: { name: 'AwayHigh', isEnabled: false, activityState: 'recent', lastActiveAt: now - 3 * 86_400_000 },
            HistMid: { name: 'HistMid', isEnabled: false, activityState: 'inactive', lastActiveAt: now - 30 * 86_400_000 },
            HistTop: { name: 'HistTop', isEnabled: false, activityState: 'inactive', lastActiveAt: now - 60 * 86_400_000 }
          })
        };
      }
      if (url.includes('/query/filter,recent,')) {
        return { ok: true, status: 200, json: async () => ({ queryMatches: [] }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    render(
      <MemoryRouter initialEntries={['/view/tiltyard/players/']}>
        <App />
      </MemoryRouter>
    );

    const getRowSummary = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => {
          const cells = within(row).getAllByRole('cell');
          const rowHeader = within(row).getByRole('rowheader');
          const name = rowHeader.querySelector('a span:last-child')?.textContent?.trim() ?? rowHeader.textContent?.trim();
          return { rank: cells[0]?.textContent?.trim(), name };
        });

    await waitFor(() => {
      expect(getRowSummary().map((r) => r.name)).toEqual([
        'ActiveHigh',
        'ActiveLow',
        'AwayHigh',
        'AwayLow',
        'HistTop',
        'HistMid'
      ]);
    });

    // All-time Agon rank is preserved in # column
    expect(getRowSummary()).toEqual([
      { rank: '4', name: 'ActiveHigh' },
      { rank: '6', name: 'ActiveLow' },
      { rank: '3', name: 'AwayHigh' },
      { rank: '5', name: 'AwayLow' },
      { rank: '1', name: 'HistTop' },
      { rank: '2', name: 'HistMid' }
    ]);

    // Agon column header precedes Elo
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim());
    expect(headers.indexOf('Agon')).toBeGreaterThan(-1);
    expect(headers.indexOf('Elo')).toBeGreaterThan(headers.indexOf('Agon'));

    // Top 10 Agon chart formats fractional values to 3 decimals
    const chartSummary = screen.getByText('Top 10 Players by Agon Chart');
    fireEvent.click(chartSummary);
    const chartRegion = screen.getByRole('region', { name: 'Top Players by Agon Skill' });
    expect(within(chartRegion).getByText('0.980')).toBeInTheDocument();

    // Unchecking "Active first" switches to pure all-time Agon descending
    const toggle = screen.getByRole('checkbox', { name: /Active first/i });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(getRowSummary().map((r) => r.name)).toEqual([
        'HistTop',
        'HistMid',
        'AwayHigh',
        'ActiveHigh',
        'AwayLow',
        'ActiveLow'
      ]);
    });
  });

  it('shows gray Abandoned badge for unfinished matches idle >=2h on MatchesPage and MatchDetailPage', async () => {
    const now = Date.now();
    const hour = 60 * 60 * 1000;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/query/filter,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryCursor: '',
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/stalled111/',
                matchId: 'tiltyard.reversi.stalled',
                gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
                playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
                isCompleted: false,
                isAborted: false,
                moveCount: 20,
                startTime: now - 3 * hour,
                matchLength: 10 * 60_000
              },
              {
                matchURL: 'https://matches.ggp.org/matches/active222/',
                matchId: 'tiltyard.hex.active',
                gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
                playerNamesFromHost: ['Webplayer-2', 'Webplayer-3'],
                isCompleted: false,
                isAborted: false,
                moveCount: 15,
                startTime: now - 30 * 60_000,
                matchLength: 20 * 60_000
              }
            ]
          })
        };
      }
      if (url.includes('matches.ggp.org/matches/stalled111/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.reversi.stalled',
            gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
            playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
            isCompleted: false,
            isAborted: false,
            startTime: now - 3 * hour,
            stateTimes: [now - 3 * hour, now - 170 * 60_000],
            states: ['( ( control black ) )', '( ( control white ) )'],
            moves: [['( move 1 1 )', 'noop']]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    const listView = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Reversi')).toBeInTheDocument());
    const abandonedBadge = listView.container.querySelector('tbody .ggp-badge-neutral');
    const inProgressBadge = listView.container.querySelector('tbody .ggp-badge-info');
    expect(abandonedBadge?.textContent).toBe('Abandoned');
    expect(inProgressBadge?.textContent).toBe('Live');
    listView.unmount();

    const detailView = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/stalled111/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(detailView.container.querySelector('.ggp-badge-neutral')?.textContent).toBe('Abandoned'));
    expect(screen.queryByText('Auto-updating')).not.toBeInTheDocument();
  });

  it('shows subtle role labels from game metadata in MatchDetailPage player pills and move history headers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('matches.ggp.org/matches/roles123/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.knightThrough.roles123',
            gameMetaURL: 'https://games.ggp.org/base/games/knightThrough/v0/',
            playerNamesFromHost: ['Webplayer-0', 'Webplayer-2'],
            goalValues: [100, 0],
            isCompleted: true,
            isAborted: false,
            states: ['( ( control white ) )', '( ( control black ) )'],
            moves: [['( move 1 1 2 3 )', 'noop']]
          })
        };
      }
      if (url.includes('games.ggp.org/base/games/knightThrough/v0/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ roleNames: ['white', 'black'] })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/roles123/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      const pillRoles = Array.from(container.querySelectorAll('.ggp-match-role')).map((el) => el.textContent);
      expect(pillRoles).toEqual(['white', 'black']);
    });

    const pills = Array.from(container.querySelectorAll('.ggp-match-player-pill'));
    expect(pills[0]?.textContent).toContain('Webplayer-0');
    expect(pills[0]?.textContent).toContain('white');
    expect(pills[1]?.textContent).toContain('Webplayer-2');
    expect(pills[1]?.textContent).toContain('black');

    const headerRoles = Array.from(container.querySelectorAll('.ggp-move-col-role')).map((el) => el.textContent);
    expect(headerRoles).toEqual(['white', 'black']);
  });

  it('shows relative move age When column only for ongoing or recent (<2h) matches with stateTimes', async () => {
    const now = Date.now();
    const hour = 60 * 60 * 1000;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('matches.ggp.org/matches/recentmoves1/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.hex.recentmoves1',
            gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
            playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
            isCompleted: true,
            isAborted: false,
            startTime: now - 60_000,
            stateTimes: [now - 60_000, now - 45_000, now - 12_000],
            states: ['( ( control red ) )', '( ( control black ) )', '( ( control red ) )'],
            moves: [
              ['( place 1 1 )', 'noop'],
              ['noop', '( place 2 2 )']
            ]
          })
        };
      }
      if (url.includes('matches.ggp.org/matches/oldmoves2/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.hex.oldmoves2',
            gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
            playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
            isCompleted: true,
            isAborted: false,
            startTime: now - 4 * hour,
            stateTimes: [now - 4 * hour, now - 3.5 * hour],
            states: ['( ( control red ) )', '( ( control black ) )'],
            moves: [['( place 1 1 )', 'noop']]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    const recentView = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/recentmoves1/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(recentView.getByRole('columnheader', { name: 'When' })).toBeInTheDocument());
    const times = Array.from(recentView.container.querySelectorAll('time.ggp-move-age'));
    expect(times).toHaveLength(2);
    expect(times[0]?.textContent).toMatch(/s ago$/);
    expect(times[1]?.textContent).toMatch(/s ago$/);
    expect(times[0]?.getAttribute('dateTime')).toBeTruthy();
    recentView.unmount();

    const oldView = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/oldmoves2/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(oldView.getByText('( place 1 1 )')).toBeInTheDocument());
    expect(oldView.queryByRole('columnheader', { name: 'When' })).not.toBeInTheDocument();
  });

  it('hides player activity dots, legend, and Active first on Dresden while keeping them on Tiltyard', async () => {
    const now = Date.now();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/statistics/f69721b2f73839e513eed991e96824f1af218ac1/overall')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            eloRank: { Denis: 210, JBaumV1: 180 },
            agonScaledSkill: { Denis: 0.72, JBaumV1: 0.65 },
            averageScore: { Denis: [60, 40], JBaumV1: [50, 35] }
          })
        };
      }
      if (url.includes('/query/filter,recent,f69721b2f73839e513eed991e96824f1af218ac1')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryCursor: '',
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/dresden111/',
                matchId: 'sheep_and_wolf.1380813836966',
                hashedMatchHostPK: 'f69721b2f73839e513eed991e96824f1af218ac1',
                gameMetaURL: 'https://games.ggp.org/dresden/games/sheep_and_wolf/v0/',
                playerNamesFromHost: ['Denis', 'JBaumV1'],
                isCompleted: true,
                startTime: 1380813836966
              }
            ]
          })
        };
      }
      if (url.includes('/statistics/90bd08a7df7b8113a45f1e537c1853c3974006b2/overall')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            eloRank: { 'Webplayer-0': 100 },
            agonScaledSkill: { 'Webplayer-0': 0.4 },
            averageScore: { 'Webplayer-0': [50, 12] },
            lastPlayed: { 'Webplayer-0': now - 60_000 }
          })
        };
      }
      if (url.includes('tiltyard.ggp.org/data/players/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            'Webplayer-0': {
              name: 'Webplayer-0',
              isEnabled: true,
              activityState: 'active',
              lastActiveAt: now - 60_000,
              thumbURL: 'http://lh3.ggpht.com/wp0=s25',
              imageURL: 'http://lh3.ggpht.com/wp0=s150'
            }
          })
        };
      }
      if (url.includes('/query/filter,recent,90bd08a7df7b8113a45f1e537c1853c3974006b2')) {
        return { ok: true, status: 200, json: async () => ({ queryMatches: [] }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    const dresdenPlayers = render(
      <MemoryRouter initialEntries={['/view/dresden/players/']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getAllByText('Denis').length).toBeGreaterThan(0));
    expect(dresdenPlayers.container.querySelectorAll('.ggp-player-dot')).toHaveLength(0);
    expect(dresdenPlayers.container.querySelectorAll('.ggp-player-avatar')).toHaveLength(0);
    expect(screen.queryByRole('checkbox', { name: /Active first/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Player activity key')).not.toBeInTheDocument();
    dresdenPlayers.unmount();

    const dresdenMatches = render(
      <MemoryRouter initialEntries={['/view/dresden/matches/']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText(/Sheep and wolf/i)).toBeInTheDocument());
    expect(dresdenMatches.container.querySelectorAll('.ggp-player-dot')).toHaveLength(0);
    dresdenMatches.unmount();

    const tiltyardPlayers = render(
      <MemoryRouter initialEntries={['/view/tiltyard/players/']}>
        <App />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getAllByText('Webplayer-0').length).toBeGreaterThan(0));
    expect(tiltyardPlayers.container.querySelectorAll('.ggp-player-dot').length).toBeGreaterThan(0);
    await waitFor(() => {
      const avatars = tiltyardPlayers.container.querySelectorAll<HTMLImageElement>('.ggp-player-avatar');
      expect(avatars.length).toBeGreaterThan(0);
      expect(avatars[0]?.getAttribute('src')).toBe('https://lh3.ggpht.com/wp0=s64');
    });
    expect(screen.getByRole('checkbox', { name: /Active first/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Player activity key')).toBeInTheDocument();
    tiltyardPlayers.unmount();
  });

  it('opens BugReportModal from header and footer on ggp-website with section context', async () => {
    const { fireEvent } = await import('@testing-library/react');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'web-tok', configured: true })
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/docs/']}>
        <App />
      </MemoryRouter>
    );

    const headerBugBtn = container.querySelector('header button.ggp-bug-trigger') as HTMLButtonElement;
    expect(headerBugBtn).not.toBeNull();
    fireEvent.click(headerBugBtn);

    const dialog = container.querySelector('dialog.ggp-bug-dialog') as HTMLDialogElement;
    await waitFor(() => expect(dialog.hasAttribute('open')).toBe(true));
    expect((within(dialog).getByLabelText('Section') as HTMLSelectElement).value).toBe('Docs');

    const ghLink = within(dialog).getByRole('link', { name: 'Open directly on GitHub' }) as HTMLAnchorElement;
    const headerUrl = new URL(ghLink.href);
    expect(headerUrl.origin + headerUrl.pathname).toBe('https://github.com/ggp-org/ggp-website/issues/new');
    expect(headerUrl.searchParams.get('template')).toBe('bug_report.yml');
    expect(headerUrl.searchParams.get('section')).toBe('Docs');

    const footerBugBtn = within(screen.getByRole('navigation', { name: 'Footer' })).getByRole('button', {
      name: 'File a bug'
    });
    expect(footerBugBtn).toBeInTheDocument();
  });

  it('opens BugReportModal from NotFoundPage and prefills error summary on RouteErrorBoundary crashes', async () => {
    const { fireEvent } = await import('@testing-library/react');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'web-tok-2', configured: true })
    }));

    const notFound = render(
      <MemoryRouter initialEntries={['/does-not-exist-bug-test']}>
        <App />
      </MemoryRouter>
    );
    fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'File a bug' }));
    const nfDialog = notFound.container.querySelector('dialog.ggp-bug-dialog') as HTMLDialogElement;
    await waitFor(() => expect(nfDialog.hasAttribute('open')).toBe(true));
    notFound.unmount();

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const origModule = await import('../pages/HomePage.js');
    vi.spyOn(origModule, 'HomePage').mockImplementation(() => {
      throw new TypeError('Simulated crash boom');
    });

    try {
      const crashView = render(
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      );

      expect(await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })).toBeInTheDocument();
      fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'File a bug' }));

      const crashDialog = crashView.container.querySelector('dialog.ggp-bug-dialog') as HTMLDialogElement;
      await waitFor(() => expect(crashDialog.hasAttribute('open')).toBe(true));
      expect((within(crashDialog).getByLabelText(/What happened/i) as HTMLTextAreaElement).value).toContain(
        'TypeError: Simulated crash boom'
      );
      const crashUrl = new URL(
        (within(crashDialog).getByRole('link', { name: 'Open directly on GitHub' }) as HTMLAnchorElement).href
      );
      expect(crashUrl.origin + crashUrl.pathname).toBe('https://github.com/ggp-org/ggp-website/issues/new');
      expect(crashUrl.searchParams.get('what_happened')).toContain('TypeError: Simulated crash boom');
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('shows per-player error badges beside offending players in MatchesPage', async () => {
    const now = Date.now();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/query/filter,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/detailedkey1/',
                matchId: 'tiltyard.madBishops.1',
                gameMetaURL: 'https://games.ggp.org/base/games/madBishops/v0/',
                playerNamesFromHost: ['Webplayer-3', 'Webplayer-1'],
                goalValues: [0, 100],
                moveCount: 60,
                startTime: now - 30_000,
                isCompleted: true,
                hasErrors: true,
                hasErrorsForPlayer: [true, false],
                timeoutCountsForPlayer: [1, 0],
                illegalCountsForPlayer: [30, 0],
                commErrorCountsForPlayer: [0, 0]
              },
              {
                matchURL: 'https://matches.ggp.org/matches/timeoutkey2/',
                matchId: 'tiltyard.connectFour.2',
                gameMetaURL: 'https://games.ggp.org/base/games/connectFour/v0/',
                playerNamesFromHost: ['Webplayer-1', 'Webplayer-2'],
                goalValues: [100, 0],
                moveCount: 15,
                startTime: now - 60_000,
                isCompleted: true,
                hasErrors: true,
                hasErrorsForPlayer: [false, true],
                timeoutCountsForPlayer: [0, 2],
                illegalCountsForPlayer: [0, 0],
                commErrorCountsForPlayer: [0, 0]
              },
              {
                matchURL: 'https://matches.ggp.org/matches/legacykey3/',
                matchId: 'tiltyard.checkers.3',
                gameMetaURL: 'https://games.ggp.org/base/games/checkers/v0/',
                playerNamesFromHost: ['Webplayer-0', 'Webplayer-3'],
                goalValues: [100, 0],
                moveCount: 22,
                startTime: now - 90_000,
                isCompleted: true,
                hasErrors: true,
                hasErrorsForPlayer: [false, true]
              },
              {
                matchURL: 'https://matches.ggp.org/matches/fallbackkey4/',
                matchId: 'tiltyard.nim1.4',
                gameMetaURL: 'https://games.ggp.org/base/games/nim1/v0/',
                playerNamesFromHost: ['Webplayer-0', 'Webplayer-1'],
                goalValues: [50, 50],
                moveCount: 8,
                startTime: now - 110_000,
                isCompleted: true,
                hasErrors: true
              },
              {
                matchURL: 'https://matches.ggp.org/matches/cleankey789/',
                matchId: 'tiltyard.ticTacToe.5',
                gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
                playerNamesFromHost: ['Webplayer-1', 'Webplayer-2'],
                goalValues: [50, 50],
                moveCount: 9,
                startTime: now - 120_000,
                isCompleted: true,
                hasErrors: false,
                hasErrorsForPlayer: [false, false]
              }
            ],
            queryCursor: ''
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }));

    render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/']}>
        <App />
      </MemoryRouter>
    );

    const detailedRow = (await screen.findByRole('link', { name: /mad ?bishops/i })).closest('tr')!;
    const detailedPlayersCell = detailedRow.querySelector('.ggp-match-players-cell')!;
    const detailedSegments = detailedPlayersCell.querySelectorAll('.ggp-match-player-segment');
    expect(detailedSegments[0].textContent).toContain('Webplayer-3');
    const detailedBadge = detailedSegments[0].querySelector('.ggp-match-player-list-err.is-illegal');
    expect(detailedBadge).not.toBeNull();
    expect(detailedBadge?.textContent).toBe('');
    expect(detailedBadge?.getAttribute('role')).toBe('img');
    expect(detailedBadge?.getAttribute('title')).toBe('Webplayer-3: 1 timeout, 30 invalid moves');
    expect(detailedBadge?.getAttribute('aria-label')).toBe('Webplayer-3: 1 timeout, 30 invalid moves');
    expect(detailedBadge?.querySelector('.ggp-match-err-icon.is-illegal svg')).not.toBeNull();
    expect(detailedSegments[1].querySelector('.ggp-match-player-list-err')).toBeNull();
    expect(detailedRow.querySelector('.ggp-match-game-line .ggp-match-err-icon')).toBeNull();

    const timeoutRow = screen.getByRole('link', { name: /connect ?four/i }).closest('tr')!;
    const timeoutSegments = timeoutRow.querySelectorAll('.ggp-match-players-cell .ggp-match-player-segment');
    expect(timeoutSegments[0].querySelector('.ggp-match-player-list-err')).toBeNull();
    const timeoutBadge = timeoutSegments[1].querySelector('.ggp-match-player-list-err.is-timeout');
    expect(timeoutBadge).not.toBeNull();
    expect(timeoutBadge?.textContent).toBe('');
    expect(timeoutBadge?.getAttribute('role')).toBe('img');
    expect(timeoutBadge?.getAttribute('title')).toBe('Webplayer-2: 2 timeouts');
    expect(timeoutBadge?.getAttribute('aria-label')).toBe('Webplayer-2: 2 timeouts');
    expect(timeoutBadge?.querySelector('.ggp-match-err-icon.is-timeout svg')).not.toBeNull();

    const legacyRow = screen.getByRole('link', { name: /checkers/i }).closest('tr')!;
    const legacySegments = legacyRow.querySelectorAll('.ggp-match-players-cell .ggp-match-player-segment');
    expect(legacySegments[0].querySelector('.ggp-match-player-list-err')).toBeNull();
    const legacyBadge = legacySegments[1].querySelector('.ggp-match-player-list-err.is-warning');
    expect(legacyBadge).not.toBeNull();
    expect(legacyBadge?.textContent).toBe('');
    expect(legacyBadge?.getAttribute('role')).toBe('img');
    expect(legacyBadge?.getAttribute('title')).toBe(
      'Webplayer-3: timed out, played an invalid move, or failed to respond'
    );
    expect(legacyBadge?.getAttribute('aria-label')).toBe(
      'Webplayer-3: timed out, played an invalid move, or failed to respond'
    );
    expect(legacyBadge?.querySelector('.ggp-match-err-icon.is-warning svg')).not.toBeNull();
    expect(legacyRow.querySelector('.ggp-match-game-line .ggp-match-err-icon')).toBeNull();

    const fallbackRow = screen.getByRole('link', { name: /nim1/i }).closest('tr')!;
    expect(fallbackRow.querySelector('.ggp-match-game-line .ggp-match-err-icon')).not.toBeNull();

    const cleanRow = screen.getByRole('link', { name: /tic ?tac ?toe/i }).closest('tr')!;
    expect(cleanRow.querySelector('.ggp-match-err-icon')).toBeNull();
    expect(cleanRow.querySelector('.ggp-match-player-list-err')).toBeNull();
    expect(cleanRow.querySelector('.ggp-match-player-has-error')).toBeNull();
  });

  it('shows timeout, illegal move, and connection error indicators on MatchDetailPage', async () => {
    const now = Date.now();
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/matches/errmatchkey/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.madBishops.err',
            gameMetaURL: 'https://games.ggp.org/base/games/madBishops/v0/',
            playerNamesFromHost: ['Webplayer-3', 'Webplayer-1'],
            gameRoleNames: ['white', 'black'],
            goalValues: [0, 100],
            isCompleted: true,
            isAborted: false,
            startTime: now - 120_000,
            stateTimes: [now - 120_000, now - 110_000, now - 100_000, now - 90_000],
            states: ['()', '(s 1)', '(s 2)', '(s 3)'],
            moves: [
              ['(move 1)', 'noop'],
              ['(move 2)', 'noop'],
              ['noop', '(move 3)']
            ],
            errors: [
              ['', ''],
              ['TO', ''],
              ['IL gnatcatcher', ''],
              ['', 'CE HTTP 500']
            ]
          })
        };
      }
      if (url.includes('/query/filterLog,')) {
        return { ok: true, status: 200, json: async () => ({ playerLogs: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }));

    render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/errmatchkey/']}>
        <App />
      </MemoryRouter>
    );

    const summary = await screen.findByLabelText('Match summary');
    expect(within(summary).getByText('1 timeout · 1 illegal')).toBeInTheDocument();
    expect(within(summary).getByText('1 conn err')).toBeInTheDocument();

    const movesSection = screen.getByLabelText('Move history');
    expect(within(movesSection).getByText('Timed out')).toBeInTheDocument();
    expect(within(movesSection).getByText('Illegal')).toBeInTheDocument();
    expect(within(movesSection).getByText('HTTP 500')).toBeInTheDocument();
    expect(within(movesSection).getByTitle(/gnatcatcher/)).toBeInTheDocument();
  });

  it('renders /view/tiltyard/matches/live in big-screen mode with contain board, live HUD, ticker, and manual skip', async () => {
    const now = Date.now();
    const queriedUrls: string[] = [];
    const xsl = `<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><div class="board">Board step</div></xsl:template></xsl:stylesheet>`;

    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      queriedUrls.push(url);
      if (url.includes('/query/filterActive,recent,')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            queryCursor: '',
            queryMatches: [
              {
                matchURL: 'https://matches.ggp.org/matches/liveA/',
                matchId: 'tiltyard.ticTacToe.A',
                gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
                playerNamesFromHost: ['Alpha', 'Beta'],
                isCompleted: false,
                isAborted: false,
                moveCount: 2,
                startTime: now - 30_000,
                lastUpdated: now - 5_000
              },
              {
                matchURL: 'https://matches.ggp.org/matches/liveB/',
                matchId: 'tiltyard.connectFour.B',
                gameMetaURL: 'https://games.ggp.org/base/games/connectFour/v0/',
                playerNamesFromHost: ['Gamma', 'Delta'],
                isCompleted: false,
                isAborted: false,
                moveCount: 4,
                startTime: now - 50_000,
                lastUpdated: now - 10_000
              }
            ]
          })
        };
      }
      if (url.includes('matches.ggp.org/matches/liveA/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.ticTacToe.A',
            gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
            playerNamesFromHost: ['Alpha', 'Beta'],
            gameRoleNames: ['xplayer', 'oplayer'],
            isCompleted: false,
            isAborted: false,
            startTime: now - 30_000,
            stateTimes: [now - 30_000, now - 15_000, now - 5_000],
            states: ['()', '( ( cell 1 1 x ) )', '( ( cell 1 1 x ) ( cell 2 2 o ) )'],
            moves: [
              ['( mark 1 1 )', 'noop'],
              ['noop', '( mark 2 2 )']
            ]
          })
        };
      }
      if (url.includes('matches.ggp.org/matches/liveB/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.connectFour.B',
            gameMetaURL: 'https://games.ggp.org/base/games/connectFour/v0/',
            playerNamesFromHost: ['Gamma', 'Delta'],
            gameRoleNames: ['red', 'black'],
            isCompleted: false,
            isAborted: false,
            startTime: now - 50_000,
            stateTimes: [now - 50_000, now - 10_000],
            states: ['()', '( ( cell 1 1 red ) )'],
            moves: [['( drop 1 )', 'noop']]
          })
        };
      }
      if (url.includes('/games/ticTacToe/v0/')) {
        return {
          ok: true,
          status: 200,
          text: async () => xsl,
          json: async () => ({ stylesheet: 'ticTacToe.xsl', roleNames: ['xplayer', 'oplayer'] })
        };
      }
      if (url.includes('/games/connectFour/v0/')) {
        return {
          ok: true,
          status: 200,
          text: async () => xsl,
          json: async () => ({ stylesheet: 'connectFour.xsl', roleNames: ['red', 'black'] })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    const { container } = render(
      <MemoryRouter initialEntries={['/view/tiltyard/matches/live']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tic Tac Toe' })).toBeInTheDocument());
    expect(queriedUrls.some((u) => u.includes('/query/filterActive,recent,90bd08a7df7b8113a45f1e537c1853c3974006b2'))).toBe(true);
    // Site chrome is hidden in theater mode
    expect(container.querySelector('header.ggp-header')).toBeNull();
    expect(container.querySelector('footer.ggp-footer')).toBeNull();
    expect(screen.getByText('LIVE')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 live')).toBeInTheDocument();
    expect(screen.getByText('2 moves')).toBeInTheDocument();
    expect(await screen.findByText('xplayer')).toBeInTheDocument();
    expect(screen.getByText('( mark 2 2 )')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('iframe.ggp-sandbox-iframe--contain')).not.toBeNull());

    // Zero forbidden infra/codename copy
    expect(container.textContent).not.toMatch(/Google Cloud|App Engine|Cloud Run|Firebase|Apollo|Bellerophon/i);

    // Manual skip cycles to the second live match
    fireEvent.click(screen.getByRole('button', { name: /Next match/i }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Connect Four' })).toBeInTheDocument());
    expect(screen.getByText('2 of 2 live')).toBeInTheDocument();
    expect(await screen.findByText('( drop 1 )')).toBeInTheDocument();

    // ArrowLeft outside toolbar switches back to the first live match
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tic Tac Toe' })).toBeInTheDocument());

    // ArrowRight inside toolbar moves focus between controls instead of skipping the match
    const pauseBtn = screen.getByRole('button', { name: 'Pause' });
    pauseBtn.focus();
    fireEvent.keyDown(pauseBtn, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { level: 1, name: 'Tic Tac Toe' })).toBeInTheDocument();
    expect(document.activeElement).not.toBe(pauseBtn);

    // Pause toggles cleanly to Resume
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true');

    // Host cycle button navigates to the next host without a native select popup
    const hostBtn = screen.getByRole('button', { name: /Match host: Tiltyard/i });
    fireEvent.click(hostBtn);
    await waitFor(() => expect(screen.getByRole('button', { name: /Match host: /i })).not.toHaveTextContent('Tiltyard'));
  });

  it('holds finished match for 7s before advancing to next live match via SSE updates', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const now = Date.now();
      const streams = new Map<string, Record<string, Array<(ev: MessageEvent<string>) => void>>>();
      class MockEventSource {
        constructor(public url: string) {
          if (!streams.has(url)) streams.set(url, {});
        }
        addEventListener(type: string, cb: (ev: MessageEvent<string>) => void) {
          const map = streams.get(this.url)!;
          (map[type] ??= []).push(cb);
        }
        close() {}
      }
      vi.stubGlobal('EventSource', MockEventSource);

      let matchACompleted = false;
      vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/query/filterActive,recent,')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              queryCursor: '',
              queryMatches: [
                {
                  matchURL: 'https://matches.ggp.org/matches/mA/',
                  matchId: 'tiltyard.ticTacToe.A',
                  gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
                  playerNamesFromHost: ['Alice', 'Bob'],
                  isCompleted: matchACompleted,
                  isAborted: false,
                  startTime: now - 20_000,
                  lastUpdated: now - 2_000
                },
                {
                  matchURL: 'https://matches.ggp.org/matches/mB/',
                  matchId: 'tiltyard.hex.B',
                  gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
                  playerNamesFromHost: ['Cara', 'Dan'],
                  isCompleted: false,
                  isAborted: false,
                  startTime: now - 40_000,
                  lastUpdated: now - 8_000
                }
              ]
            })
          };
        }
        if (url.includes('matches.ggp.org/matches/mA/')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              matchId: 'tiltyard.ticTacToe.A',
              gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
              playerNamesFromHost: ['Alice', 'Bob'],
              goalValues: matchACompleted ? [100, 0] : undefined,
              isCompleted: matchACompleted,
              isAborted: false,
              startTime: now - 20_000,
              stateTimes: matchACompleted ? [now - 20_000, now - 1_000] : [now - 20_000],
              states: matchACompleted ? ['()', '( win )'] : ['()'],
              moves: matchACompleted ? [['( mark 3 3 )', 'noop']] : []
            })
          };
        }
        if (url.includes('matches.ggp.org/matches/mB/')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              matchId: 'tiltyard.hex.B',
              gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
              playerNamesFromHost: ['Cara', 'Dan'],
              isCompleted: false,
              isAborted: false,
              startTime: now - 40_000,
              stateTimes: [now - 40_000],
              states: ['()'],
              moves: []
            })
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      }));

      render(
        <MemoryRouter initialEntries={['/view/tiltyard/matches/live']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tic Tac Toe' })).toBeInTheDocument());

      // Complete match A and trigger SSE update on /events/match/mA
      matchACompleted = true;
      await waitFor(() => {
        const url = Array.from(streams.keys()).find((u) => u.endsWith('/events/match/mA'));
        expect(url && (streams.get(url)?.update ?? []).length > 0).toBe(true);
      });
      const { act } = await import('@testing-library/react');
      const matchStreamUrl = Array.from(streams.keys()).find((u) => u.endsWith('/events/match/mA'))!;
      act(() => {
        for (const cb of streams.get(matchStreamUrl)?.update ?? []) {
          cb(new MessageEvent('update', { data: '{}' }));
        }
      });

      await waitFor(() => expect(screen.getByText('Alice wins!')).toBeInTheDocument());
      expect(screen.getByRole('heading', { level: 1, name: 'Tic Tac Toe' })).toBeInTheDocument();

      // After 4s, still holding the finished match
      await vi.advanceTimersByTimeAsync(4_000);
      expect(screen.getByRole('heading', { level: 1, name: 'Tic Tac Toe' })).toBeInTheDocument();

      // After 7s total, automatically advances to Hex
      await vi.advanceTimersByTimeAsync(4_000);
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Hex' })).toBeInTheDocument());
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows waiting screen when no matches are live, jumps in on SSE start, and falls back after 30s with no replacement', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const now = Date.now();
      const streams = new Map<string, Record<string, Array<(ev: MessageEvent<string>) => void>>>();
      class MockEventSource {
        constructor(public url: string) {
          if (!streams.has(url)) streams.set(url, {});
        }
        addEventListener(type: string, cb: (ev: MessageEvent<string>) => void) {
          const map = streams.get(this.url)!;
          (map[type] ??= []).push(cb);
        }
        close() {}
      }
      vi.stubGlobal('EventSource', MockEventSource);

      let soloCompleted = false;
      vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/query/filterActive,recent,')) {
          return { ok: true, status: 200, json: async () => ({ queryCursor: '', queryMatches: [] }) };
        }
        if (url.includes('matches.ggp.org/matches/solo1/')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              matchId: 'tiltyard.reversi.1',
              gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
              playerNamesFromHost: ['SoloA', 'SoloB'],
              goalValues: soloCompleted ? [50, 50] : undefined,
              isCompleted: soloCompleted,
              isAborted: false,
              startTime: now,
              stateTimes: [now],
              states: ['()'],
              moves: []
            })
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      }));

      render(
        <MemoryRouter initialEntries={['/view/tiltyard/matches/live']}>
          <App />
        </MemoryRouter>
      );

      await waitFor(() =>
        expect(screen.getByRole('heading', { name: /Waiting for the next live match/i })).toBeInTheDocument()
      );

      // Push a newly started match via query SSE
      const { act } = await import('@testing-library/react');
      await waitFor(() => {
        const url = Array.from(streams.keys()).find((u) => u.includes('/events/query/filter,recent,'));
        expect(url && (streams.get(url)?.update ?? []).length > 0).toBe(true);
      });
      const queryStreamUrl = Array.from(streams.keys()).find((u) => u.includes('/events/query/filter,recent,'))!;
      act(() => {
        for (const cb of streams.get(queryStreamUrl)?.update ?? []) {
          cb(
            new MessageEvent('update', {
              data: JSON.stringify({
                matchURL: 'https://matches.ggp.org/matches/solo1/',
                matchId: 'tiltyard.reversi.1',
                gameMetaURL: 'https://games.ggp.org/base/games/reversi/v0/',
                playerNamesFromHost: ['SoloA', 'SoloB'],
                isCompleted: false,
                isAborted: false,
                startTime: Date.now(),
                lastUpdated: Date.now()
              })
            })
          );
        }
      });

      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Reversi' })).toBeInTheDocument());

      // Finish solo1 with no replacement match
      soloCompleted = true;
      await waitFor(() => {
        const url = Array.from(streams.keys()).find((u) => u.endsWith('/events/match/solo1'));
        expect(url && (streams.get(url)?.update ?? []).length > 0).toBe(true);
      });
      const matchStreamUrl = Array.from(streams.keys()).find((u) => u.endsWith('/events/match/solo1'))!;
      act(() => {
        for (const cb of streams.get(matchStreamUrl)?.update ?? []) {
          cb(new MessageEvent('update', { data: '{}' }));
        }
      });

      await waitFor(() => expect(screen.getByText('Draw')).toBeInTheDocument());
      await vi.advanceTimersByTimeAsync(10_000);
      // Still holding final board past 7s because no replacement exists
      expect(screen.getByRole('heading', { level: 1, name: 'Reversi' })).toBeInTheDocument();

      // After 30s total, transitions back to waiting screen
      await vi.advanceTimersByTimeAsync(21_000);
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: /Waiting for the next live match/i })).toBeInTheDocument()
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('supports non-Tiltyard hosts on /view/:host/matches/live and Watch Live links', async () => {
    const queriedUrls: string[] = [];
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      queriedUrls.push(url);
      return { ok: true, status: 200, json: async () => ({ queryCursor: '', queryMatches: [] }) };
    }));

    const matchesView = render(
      <MemoryRouter initialEntries={['/view/dresden/matches/']}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByRole('link', { name: /Watch Live/i })).toHaveAttribute(
      'href',
      '/view/dresden/matches/live'
    );
    matchesView.unmount();

    render(
      <MemoryRouter initialEntries={['/view/dresden/matches/live']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Waiting for the next live match/i })).toBeInTheDocument()
    );
    expect(screen.getByText(/Watching Dresden/i)).toBeInTheDocument();
    expect(
      queriedUrls.some((u) => u.includes('/query/filterActive,recent,f69721b2f73839e513eed991e96824f1af218ac1'))
    ).toBe(true);
  });

  it('updates SEO title, description, canonical, robots, and host canonicalization per route', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('matches.ggp.org/matches/canonmatchkey/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            matchId: 'tiltyard.hex.canon1',
            gameMetaURL: 'https://games.ggp.org/base/games/hex/v0/',
            hashedMatchHostPK: '90bd08a7df7b8113a45f1e537c1853c3974006b2',
            playerNamesFromHost: ['Alpha', 'Beta'],
            gameRoleNames: ['red', 'blue'],
            goalValues: [100, 0],
            isCompleted: true,
            isAborted: false,
            states: ['()', '(done)'],
            moves: [['(place a 1)', 'noop']]
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));

    try {
      const { unmount: u1 } = render(
        <MemoryRouter initialEntries={['/view/all/matches/canonmatchkey/']}>
          <App />
        </MemoryRouter>
      );
      await waitFor(() =>
        expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
          'https://www.ggp.org/view/tiltyard/matches/canonmatchkey/'
        )
      );
      expect(document.title).toContain('Hex Match (Alpha vs Beta)');
      expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toContain('Hex Match');
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
      u1();

      const { unmount: u2 } = render(
        <MemoryRouter initialEntries={['/kiosk/']}>
          <App />
        </MemoryRouter>
      );
      await waitFor(() =>
        expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
      );
      u2();

      render(
        <MemoryRouter initialEntries={['/this-page-does-not-exist']}>
          <App />
        </MemoryRouter>
      );
      await waitFor(() =>
        expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
      );
      expect(document.title).toBe('Page Not Found — GGP.org');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
