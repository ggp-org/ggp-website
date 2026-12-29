import { resolveTiltyardAvatarUrl, tiltyardFallbackAvatarUrl } from '../players/playerActivity.js';

export interface PlayerAvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_PX: Record<NonNullable<PlayerAvatarProps['size']>, number> = {
  sm: 18,
  md: 22,
  lg: 32
};

export function PlayerAvatar({
  name,
  src,
  size = 'md',
  className
}: PlayerAvatarProps) {
  const resolvedSrc = resolveTiltyardAvatarUrl(src, name, {
    upgradeThumbSize: size !== 'lg'
  });
  if (!resolvedSrc) return null;

  const px = SIZE_PX[size];
  const fallback = tiltyardFallbackAvatarUrl(name);

  return (
    <img
      className={`ggp-player-avatar is-${size}${className ? ` ${className}` : ''}`}
      src={resolvedSrc}
      alt=""
      width={px}
      height={px}
      loading="lazy"
      decoding="async"
      onError={(e) => {
        if (e.currentTarget.dataset.fallbackApplied === '1') return;
        e.currentTarget.dataset.fallbackApplied = '1';
        if (e.currentTarget.getAttribute('src') !== fallback) {
          e.currentTarget.src = fallback;
        }
      }}
    />
  );
}
