export const API_CONFIG = {
  databaseUrl: (import.meta.env.VITE_DATABASE_URL as string | undefined)?.replace(/\/+$/, '')
    || 'https://database.ggp.org',
  repositoryUrl: (import.meta.env.VITE_REPOSITORY_URL as string | undefined)?.replace(/\/+$/, '')
    || 'https://games.ggp.org',
  matchesUrl: (import.meta.env.VITE_MATCHES_URL as string | undefined)?.replace(/\/+$/, '')
    || 'https://matches.ggp.org',
  tiltyardUrl: (import.meta.env.VITE_TILTYARD_URL as string | undefined)?.replace(/\/+$/, '')
    || 'https://tiltyard.ggp.org'
};

export interface HostInfo {
  slug: string;
  label: string;
  hash: string;
}

export const KNOWN_HOSTS: HostInfo[] = [
  { slug: 'tiltyard', label: 'Tiltyard', hash: '90bd08a7df7b8113a45f1e537c1853c3974006b2' },
  { slug: 'all', label: 'All Hosts', hash: 'all' },
  { slug: 'dresden', label: 'Dresden', hash: 'f69721b2f73839e513eed991e96824f1af218ac1' },
  { slug: 'artemis', label: 'Artemis', hash: '5bc94f8e793772e8585a444f2fc95d2ac087fed0' },
  { slug: 'sample', label: 'Sample Host', hash: '0ca7065b86d7646166d86233f9e23ac47d8320d4' },
  { slug: 'cs227b', label: 'CS227B', hash: '52bd861857f677a2432837fcf2f7d73a4e6b30d7' },
  { slug: 'unsigned', label: 'Unsigned', hash: 'unsigned' }
];

export function resolveHostHash(hostSlugOrHash: string | undefined): string {
  if (!hostSlugOrHash) return '90bd08a7df7b8113a45f1e537c1853c3974006b2';
  const match = KNOWN_HOSTS.find(
    (h) => h.slug === hostSlugOrHash.toLowerCase() || h.hash === hostSlugOrHash
  );
  return match ? match.hash : hostSlugOrHash;
}

export function resolveHostLabel(hostSlugOrHash: string | undefined): string {
  if (!hostSlugOrHash) return 'Tiltyard';
  const match = KNOWN_HOSTS.find(
    (h) => h.slug === hostSlugOrHash.toLowerCase() || h.hash === hostSlugOrHash
  );
  if (match) return match.label;
  if (/^[0-9a-f]{24,}$/i.test(hostSlugOrHash)) return hostSlugOrHash.slice(0, 12);
  return hostSlugOrHash.charAt(0).toUpperCase() + hostSlugOrHash.slice(1);
}

export function formatGameKey(gameMetaUrl: string | undefined): string {
  if (!gameMetaUrl) return 'Unknown game';
  const parts = gameMetaUrl.split('/').filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  const candidate = /^v\d+$/.test(last) ? (parts[parts.length - 2] ?? last) : last;
  const spaced = candidate.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : 'Unknown game';
}

export function parseGameRepoPath(gameMetaUrl: string | undefined): {
  repo: string;
  gameKey: string;
  version: string;
} | null {
  if (!gameMetaUrl) return null;
  try {
    const parsed = new URL(gameMetaUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    // Expected: /<repo>/games/<gameKey>[/v<N>]
    if (segments.length >= 3 && segments[1] === 'games') {
      return {
        repo: segments[0] ?? 'base',
        gameKey: segments[2] ?? '',
        version: segments[3] ?? 'v0'
      };
    }
  } catch {
    return null;
  }
  return null;
}
