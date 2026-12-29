import { describe, expect, it } from 'vitest';
import {
  aggregatePlayerLeaderboard,
  aggregateRoleStats,
  buildCanonicalGameUrls,
  extractInitStateFromRulesheet,
  pickInterestingStep,
  scoreFeaturedMatchCandidate,
  selectFeaturedMatches,
  type CondensedGameMatch,
  type GameStatisticsJson
} from '../src/index.js';

describe('extractInitStateFromRulesheet', () => {
  it('extracts ground init facts while stripping comments and skipping variables', () => {
    const gdl = `
      ; Comment with (init (fake 1 2))
      (role xplayer)
      (init (cell 1 1 b))
      (init (cell 1 2 (mark red)))
      (init (control xplayer))
      (init (cell ?x ?y b))
      (<= (init (dynamic ?x)) (num ?x))
    `;
    expect(extractInitStateFromRulesheet(gdl)).toBe(
      '( ( cell 1 1 b ) ( cell 1 2 ( mark red ) ) ( control xplayer ) )'
    );
  });

  it('returns empty string when no ground init facts exist', () => {
    expect(extractInitStateFromRulesheet('(role white) (<= (init (foo ?x)) (bar ?x))')).toBe('');
    expect(extractInitStateFromRulesheet('')).toBe('');
  });
});

describe('buildCanonicalGameUrls', () => {
  it('normalizes version numbers and builds http/https canonical URLs', () => {
    expect(buildCanonicalGameUrls('base', 'ticTacToeLarge', 0)).toEqual({
      httpUrl: 'http://games.ggp.org/base/games/ticTacToeLarge/v0/',
      httpsUrl: 'https://games.ggp.org/base/games/ticTacToeLarge/v0/'
    });
    expect(buildCanonicalGameUrls('base', 'ticTacToeLarge', 'v2')).toEqual({
      httpUrl: 'http://games.ggp.org/base/games/ticTacToeLarge/v2/',
      httpsUrl: 'https://games.ggp.org/base/games/ticTacToeLarge/v2/'
    });
  });
});

describe('aggregateRoleStats', () => {
  it('computes weighted average scores and attaches Agon and skill metrics', () => {
    const stats: GameStatisticsJson = {
      averageMoves: [23.4, 1845],
      agonDifficulty: [28.01, 36.81],
      agonScaledDifficulty: [0.585, 0.597],
      roleCorrelationWithSkill: [0.13, 0.263],
      rolePlayerAverageScore: [
        { Alpha: [80, 10], Beta: [40, 10], Broken: [NaN, 5] },
        { Alpha: [50, 20], Gamma: [20, 10] }
      ]
    };
    const rows = aggregateRoleStats(stats, ['xplayer', 'oplayer']);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      roleIndex: 0,
      roleName: 'xplayer',
      avgScore: 60,
      matchSamples: 20,
      agonDifficulty: 28.01,
      agonScaledDifficulty: 0.585,
      skillCorrelation: 0.13
    });
    expect(rows[1]).toEqual({
      roleIndex: 1,
      roleName: 'oplayer',
      avgScore: 40,
      matchSamples: 30,
      agonDifficulty: 36.81,
      agonScaledDifficulty: 0.597,
      skillCorrelation: 0.263
    });
  });
});

describe('aggregatePlayerLeaderboard', () => {
  it('aggregates across roles, ignores blank names, and enriches with Elo/Agon', () => {
    const stats: GameStatisticsJson = {
      rolePlayerAverageScore: [
        { '  ': [100, 50], StrongBot: [80, 10], Random: [20, 10] },
        { StrongBot: [60, 10], MidBot: [90, 5] }
      ]
    };
    const rows = aggregatePlayerLeaderboard(stats, {
      eloRank: { StrongBot: 1750, Random: 900 },
      agonScaledSkill: { StrongBot: 0.91 }
    });
    expect(rows.map((r) => r.playerName)).toEqual(['MidBot', 'StrongBot', 'Random']);
    expect(rows[1]).toEqual({
      playerName: 'StrongBot',
      avgScore: 70,
      totalMatches: 20,
      roleScores: [80, 60],
      roleMatches: [10, 10],
      elo: 1750,
      agon: 0.91
    });
    expect(rows[2]?.elo).toBe(900);
    expect(rows[2]?.agon).toBeNull();
  });
});

describe('selectFeaturedMatches & pickInterestingStep', () => {
  it('prefers completed distinct named AI matches and penalizes aborted/zero-goal matches', () => {
    const matches: CondensedGameMatch[] = [
      {
        matchURL: 'http://matches.ggp.org/matches/key-random/',
        isCompleted: true,
        isAborted: false,
        playerNamesFromHost: ['Random', 'Random'],
        goalValues: [100, 0],
        startTime: 1_700_000_000_000
      },
      {
        matchURL: 'http://matches.ggp.org/matches/key-aborted/',
        isCompleted: false,
        isAborted: true,
        playerNamesFromHost: ['BotA', 'BotB'],
        startTime: 1_700_000_000_000
      },
      {
        matchURL: 'http://matches.ggp.org/matches/key-zero/',
        isCompleted: true,
        isAborted: false,
        playerNamesFromHost: ['BotA', 'BotB'],
        goalValues: [0, 0],
        startTime: 1_700_000_000_000
      },
      {
        matchURL: 'http://matches.ggp.org/matches/key-great/',
        isCompleted: true,
        isAborted: false,
        playerNamesFromHost: ['BotA', 'BotB'],
        goalValues: [50, 50],
        startTime: 1_700_000_000_000
      },
      {
        matchURL: 'https://matches.ggp.org/matches/key-great/',
        isCompleted: true,
        isAborted: false,
        playerNamesFromHost: ['BotA', 'BotB'],
        goalValues: [50, 50],
        startTime: 1_700_000_000_000
      },
      {
        matchURL: '',
        isCompleted: true,
        playerNamesFromHost: ['BotA', 'BotB']
      }
    ];
    const eloMap = { BotA: 1600, BotB: 1550 };
    expect(scoreFeaturedMatchCandidate(matches[3]!, eloMap)).toBeGreaterThan(
      scoreFeaturedMatchCandidate(matches[2]!, eloMap)
    );
    const ranked = selectFeaturedMatches(matches, eloMap, 10);
    expect(ranked.map((m) => m.matchURL)).toEqual([
      'http://matches.ggp.org/matches/key-great/',
      'http://matches.ggp.org/matches/key-zero/',
      'http://matches.ggp.org/matches/key-random/',
      'http://matches.ggp.org/matches/key-aborted/'
    ]);
  });

  it('picks a mid-game step strictly before terminal state for multi-state matches', () => {
    expect(pickInterestingStep(0)).toBe(0);
    expect(pickInterestingStep(1)).toBe(0);
    expect(pickInterestingStep(2)).toBe(1);
    expect(pickInterestingStep(3)).toBe(1);
    expect(pickInterestingStep(4)).toBe(2);
    expect(pickInterestingStep(11)).toBe(6);
    expect(pickInterestingStep(21)).toBe(12);
    expect(pickInterestingStep(100)).toBeLessThan(99);
    expect(pickInterestingStep(100)).toBeGreaterThan(0);
  });
});
