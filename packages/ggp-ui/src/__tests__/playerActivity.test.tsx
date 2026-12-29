import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import {
  PLAYER_RECENT_WINDOW_MS,
  PlayerActivityLegend,
  PlayerAvatar,
  PlayerStatusDot,
  TILTYARD_HOST_HASH,
  TILTYARD_ORIGIN,
  clearGgpCache,
  computePlayerActivityEntry,
  isRealPlayerName,
  isTiltyardHost,
  isTiltyardMatch,
  resolveTiltyardAvatarUrl,
  tiltyardFallbackAvatarUrl,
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

  it('resolves Tiltyard avatar URLs over HTTPS and upgrades legacy s25 thumbs', () => {
    expect(resolveTiltyardAvatarUrl('/api/players/Bot/avatar.svg', 'Bot')).toBe(
      `${TILTYARD_ORIGIN}/api/players/Bot/avatar.svg`
    );
    expect(
      resolveTiltyardAvatarUrl('http://lh3.ggpht.com/abc123=s25', 'Bot', { upgradeThumbSize: true })
    ).toBe('https://lh3.ggpht.com/abc123=s64');
    expect(
      resolveTiltyardAvatarUrl('http://lh3.googleusercontent.com/xyz=s150', 'Bot', { upgradeThumbSize: true })
    ).toBe('https://lh3.googleusercontent.com/xyz=s150');
    expect(resolveTiltyardAvatarUrl('', 'My Bot')).toBe(tiltyardFallbackAvatarUrl('My Bot'));
    expect(tiltyardFallbackAvatarUrl('My Bot')).toBe(`${TILTYARD_ORIGIN}/api/players/My%20Bot/avatar.svg`);
    expect(resolveTiltyardAvatarUrl('', '')).toBeNull();
  });

  it('renders PlayerAvatar and falls back once to the identicon SVG on error', () => {
    const { container } = render(
      <PlayerAvatar name="SteadyEddie" src="http://lh3.googleusercontent.com/abc=s25" size="md" />
    );
    const img = container.querySelector('img.ggp-player-avatar') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img).toHaveClass('is-md');
    expect(img.getAttribute('src')).toBe('https://lh3.googleusercontent.com/abc=s64');

    fireEvent.error(img);
    expect(img.getAttribute('src')).toBe(`${TILTYARD_ORIGIN}/api/players/SteadyEddie/avatar.svg`);
    expect(img.dataset.fallbackApplied).toBe('1');

    // Second error must not loop
    fireEvent.error(img);
    expect(img.getAttribute('src')).toBe(`${TILTYARD_ORIGIN}/api/players/SteadyEddie/avatar.svg`);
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
        tiltyardPlayers: [
          {
            name: 'Webplayer-0',
            isEnabled: true,
            activityState: 'active',
            thumbURL: 'http://lh3.ggpht.com/wp0=s25',
            imageURL: 'http://lh3.ggpht.com/wp0=s150'
          }
        ],
        overallLastPlayed: { OldStatsOnly: NOW - 10_000 }
      })
    );
    await waitFor(() => expect(enabled.result.current.loaded).toBe(true));
    const wp0 = enabled.result.current.getTiltyardEntry('Webplayer-0');
    expect(wp0?.status).toBe('active');
    expect(wp0?.thumbUrl).toBe('https://lh3.ggpht.com/wp0=s64');
    expect(wp0?.avatarUrl).toBe('https://lh3.ggpht.com/wp0=s150');
    expect(enabled.result.current.getTiltyardEntry('OldStatsOnly')?.thumbUrl).toBeUndefined();
    expect(enabled.result.current.getTiltyardEntry('DresdenOnlyBot')).toBeNull();
  });
});
