import { describe, expect, it } from 'vitest';
import type { CondensedMatch } from '../pages/MatchesPage.js';
import {
  STALL_ROTATE_MS,
  formatLastMoveTicker,
  formatOutcomeBanner,
  isLiveCandidate,
  isLiveMatchStalled,
  pickNextCandidate,
  sortLiveCandidates
} from '../pages/liveMatchSelection.js';

function makeMatch(overrides: Partial<CondensedMatch> & { key: string }): CondensedMatch {
  const { key, ...rest } = overrides;
  return {
    matchURL: `https://matches.ggp.org/matches/${key}/`,
    matchId: `tiltyard.game.${key}`,
    gameMetaURL: 'https://games.ggp.org/base/games/ticTacToe/v0/',
    playerNamesFromHost: ['Alice', 'Bob'],
    isCompleted: false,
    isAborted: false,
    startTime: 1_700_000_000_000,
    lastUpdated: 1_700_000_060_000,
    ...rest
  };
}

describe('liveMatchSelection helpers', () => {
  const now = 1_700_000_100_000;

  it('filters out completed, aborted, and abandoned matches', () => {
    expect(isLiveCandidate(makeMatch({ key: 'live1' }), now)).toBe(true);
    expect(isLiveCandidate(makeMatch({ key: 'done', isCompleted: true }), now)).toBe(false);
    expect(isLiveCandidate(makeMatch({ key: 'abort', isAborted: true }), now)).toBe(false);
    expect(
      isLiveCandidate(
        makeMatch({
          key: 'stale',
          startTime: now - 3 * 60 * 60 * 1000,
          lastUpdated: now - 3 * 60 * 60 * 1000
        }),
        now
      )
    ).toBe(false);
  });

  it('sorts live candidates by non-stalled, stylesheet availability, then recency', () => {
    const styleMap = new Map<string, boolean>([
      ['https://games.ggp.org/base/games/styledGame/v0/', true],
      ['https://games.ggp.org/base/games/noStyleGame/v0/', false]
    ]);

    const stalledStyled = makeMatch({
      key: 'stalled-styled',
      gameMetaURL: 'https://games.ggp.org/base/games/styledGame/v0/',
      startTime: now - STALL_ROTATE_MS - 10_000,
      lastUpdated: now - STALL_ROTATE_MS - 5_000
    });
    const freshNoStyle = makeMatch({
      key: 'fresh-nostyle',
      gameMetaURL: 'https://games.ggp.org/base/games/noStyleGame/v0/',
      startTime: now - 10_000,
      lastUpdated: now - 2_000
    });
    const freshUnknown = makeMatch({
      key: 'fresh-unknown',
      gameMetaURL: 'https://games.ggp.org/base/games/unknownGame/v0/',
      startTime: now - 15_000,
      lastUpdated: now - 3_000
    });
    const olderStyled = makeMatch({
      key: 'older-styled',
      gameMetaURL: 'https://games.ggp.org/base/games/styledGame/v0/',
      startTime: now - 90_000,
      lastUpdated: now - 40_000
    });
    const newerStyled = makeMatch({
      key: 'newer-styled',
      gameMetaURL: 'https://games.ggp.org/base/games/styledGame/v0/',
      startTime: now - 60_000,
      lastUpdated: now - 20_000
    });

    expect(isLiveMatchStalled(stalledStyled, now)).toBe(true);
    expect(isLiveMatchStalled(freshNoStyle, now)).toBe(false);

    const sorted = sortLiveCandidates(
      [stalledStyled, freshNoStyle, olderStyled, freshUnknown, newerStyled],
      styleMap,
      now
    );
    expect(sorted.map((m) => m.matchId)).toEqual([
      'tiltyard.game.newer-styled',
      'tiltyard.game.older-styled',
      'tiltyard.game.fresh-unknown',
      'tiltyard.game.fresh-nostyle',
      'tiltyard.game.stalled-styled'
    ]);
  });

  it('picks next candidate in auto and manual round-robin modes', () => {
    const a = makeMatch({ key: 'a', startTime: now - 1000, lastUpdated: now - 1000 });
    const b = makeMatch({ key: 'b', startTime: now - 2000, lastUpdated: now - 2000 });
    const c = makeMatch({ key: 'c', startTime: now - 3000, lastUpdated: now - 3000 });
    const list = [a, b, c];

    expect(pickNextCandidate(list, 'a', 'auto')?.matchId).toBe('tiltyard.game.b');
    expect(pickNextCandidate(list, 'b', 'auto')?.matchId).toBe('tiltyard.game.a');
    expect(pickNextCandidate([a], 'a', 'auto')).toBeNull();

    expect(pickNextCandidate(list, 'a', 'manual')?.matchId).toBe('tiltyard.game.b');
    expect(pickNextCandidate(list, 'b', 'manual')?.matchId).toBe('tiltyard.game.c');
    expect(pickNextCandidate(list, 'c', 'manual')?.matchId).toBe('tiltyard.game.a');
    expect(pickNextCandidate([a], 'a', 'manual')).toBeNull();
  });

  it('formats last-move ticker filtering out noop in turn-based games and surfacing errors', () => {
    const turnBased = formatLastMoveTicker(
      {
        playerNamesFromHost: ['Alice', 'Bob'],
        moves: [
          ['( mark 1 1 )', 'noop'],
          ['noop', '( mark 2 2 )']
        ],
        errors: [[], [], ['', 'TO']]
      },
      ['xplayer', 'oplayer']
    );
    expect(turnBased).toEqual({
      stepNumber: 2,
      entries: [{ actor: 'Bob', move: '( mark 2 2 )', errorLabel: 'Timed out' }]
    });

    const allNoop = formatLastMoveTicker(
      {
        playerNamesFromHost: ['Alice', 'Bob'],
        moves: [['noop', 'noop']]
      },
      ['xplayer', 'oplayer']
    );
    expect(allNoop?.entries).toHaveLength(2);
    expect(formatLastMoveTicker({ moves: [] }, [])).toBeNull();
  });

  it('formats outcome banners for wins, ties, draws, single-player, and aborts', () => {
    const win = formatOutcomeBanner(
      { isCompleted: true, playerNamesFromHost: ['Alice', 'Bob'], goalValues: [100, 0] },
      ['white', 'black']
    );
    expect(win.tone).toBe('success');
    expect(win.title).toBe('Alice wins!');
    expect(win.detail).toBe('100 / 0');
    expect(Array.from(win.winnerIndices)).toEqual([0]);

    const multiTie = formatOutcomeBanner(
      { isCompleted: true, playerNamesFromHost: ['A', 'B', 'C'], goalValues: [100, 100, 0] },
      []
    );
    expect(multiTie.title).toBe('A & B tie for the win!');
    expect(Array.from(multiTie.winnerIndices)).toEqual([0, 1]);

    const draw = formatOutcomeBanner(
      { isCompleted: true, playerNamesFromHost: ['Alice', 'Bob'], goalValues: [50, 50] },
      []
    );
    expect(draw.tone).toBe('neutral');
    expect(draw.title).toBe('Draw');
    expect(draw.winnerIndices.size).toBe(0);

    const solo = formatOutcomeBanner(
      { isCompleted: true, playerNamesFromHost: ['Solver'], goalValues: [80] },
      []
    );
    expect(solo.title).toBe('Match Complete');
    expect(solo.detail).toBe('Score: 80');

    const aborted = formatOutcomeBanner(
      { isAborted: true, playerNamesFromHost: ['Alice', 'Bob'], goalValues: [0, 0] },
      []
    );
    expect(aborted.tone).toBe('danger');
    expect(aborted.title).toBe('Match Aborted');
  });
});
