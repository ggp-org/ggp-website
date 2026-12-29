import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import {
  PLAYER_RECENT_WINDOW_MS,
  PlayerActivityLegend,
  PlayerStatusDot,
  TILTYARD_HOST_HASH,
  clearGgpCache,
  computePlayerActivityEntry,
  isRealPlayerName,
  isTiltyardHost,
  isTiltyardMatch,
  usePlayerActivityMap
} from '../index.js';

describe('playerActivity', () => {
  const NOW = 1_800_000_000_000;

  afterEach(() => {
    clearGgpCache();
    vi.restoreAllMocks();
  });

  it('classifies active, past-week recent, and inactive players accurately', () => {
    expect(
      computePlayerActivityEntry(
        { name: 'Webplayer-0', isEnabled: true, isPingable: true, infoStatus: 'available' },
        null,
        NOW
      ).status
    ).toBe('active');

    expect(
      computePlayerActivityEntry(
        { name: 'BusyBot', isEnabled: true, isPingable: true, infoStatus: 'busy' },
        null,
        NOW
      ).status
    ).toBe('active');

    // Away now, active 2 days ago via Tiltyard ping -> gold (recent)
    expect(
      computePlayerActivityEntry(
        { name: 'AwayBot', isEnabled: false, lastActiveAt: NOW - 2 * 86_400_000 },
        null,
        NOW
      ).status
    ).toBe('recent');

    // Away now, played 4 days ago in database -> gold (recent)
    expect(
      computePlayerActivityEntry(null, NOW - 4 * 86_400_000, NOW).status
    ).toBe('recent');

    // Legacy broken infoStatus ("The") with no recent timestamp -> dark (inactive)
    expect(
      computePlayerActivityEntry(
        { name: 'GGP_Cpp', isEnabled: true, isPingable: true, infoStatus: 'The' },
        NOW - PLAYER_RECENT_WINDOW_MS - 10_000,
        NOW
      ).status
    ).toBe('inactive');

    // Never active -> dark (inactive)
    expect(computePlayerActivityEntry(null, null, NOW).status).toBe('inactive');
  });

  it('excludes non-bot placeholder names from status dots', () => {
    expect(isRealPlayerName('Human')).toBe(false);
    expect(isRealPlayerName('Anonymous')).toBe(false);
    expect(isRealPlayerName('')).toBe(false);
    expect(isRealPlayerName('Webplayer-0')).toBe(true);
    expect(isRealPlayerName('Random')).toBe(true);
  });

  it('renders accessible colored dots and legend', () => {
    render(
      <div>
        <PlayerStatusDot status="active" />
        <PlayerStatusDot status="recent" />
        <PlayerStatusDot status="inactive" />
        <PlayerActivityLegend />
      </div>
    );

    expect(screen.getByRole('img', { name: /^Active now/i })).toHaveClass('is-active');
    expect(screen.getByRole('img', { name: /^Active in the past week/i })).toHaveClass('is-recent');
    expect(screen.getByRole('img', { name: /^Inactive/i })).toHaveClass('is-inactive');
    expect(screen.getByLabelText('Player activity key')).toBeInTheDocument();
  });

  it('scopes activity lookup strictly to Tiltyard hosts and matches, and skips fetches when disabled', async () => {
    expect(isTiltyardHost('tiltyard')).toBe(true);
    expect(isTiltyardHost('Tiltyard')).toBe(true);
    expect(isTiltyardHost(TILTYARD_HOST_HASH)).toBe(true);
    expect(isTiltyardHost('dresden')).toBe(false);
    expect(isTiltyardHost('f69721b2f73839e513eed991e96824f1af218ac1')).toBe(false);
    expect(isTiltyardHost('all')).toBe(false);

    expect(isTiltyardMatch({ hashedMatchHostPK: TILTYARD_HOST_HASH })).toBe(true);
    expect(isTiltyardMatch({ hashedMatchHostPK: 'f69721b2f73839e513eed991e96824f1af218ac1', matchId: 'tiltyard.fake.1' })).toBe(false);
    expect(isTiltyardMatch({ matchId: 'tiltyard.hex.123' })).toBe(true);
    expect(isTiltyardMatch({ matchId: 'sheep_and_wolf.1380813836966' })).toBe(false);
    expect(isTiltyardMatch(null)).toBe(false);

    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchSpy);

    const disabled = renderHook(() => usePlayerActivityMap({ enabled: false }));
    expect(disabled.result.current.loaded).toBe(true);
    expect(disabled.result.current.getTiltyardEntry('Webplayer-0')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const enabled = renderHook(() =>
      usePlayerActivityMap({
        tiltyardPlayers: [{ name: 'Webplayer-0', isEnabled: true, activityState: 'active' }],
        overallLastPlayed: {}
      })
    );
    await waitFor(() => expect(enabled.result.current.loaded).toBe(true));
    expect(enabled.result.current.getTiltyardEntry('Webplayer-0')?.status).toBe('active');
    expect(enabled.result.current.getTiltyardEntry('DresdenOnlyBot')).toBeNull();
  });
});
