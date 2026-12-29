export type GgpBugReportRepo =
  | 'ggp-org/ggp-website'
  | 'ggp-org/ggp-repository'
  | 'ggp-org/ggp-tiltyard';

export interface BugReportContext {
  repo?: GgpBugReportRepo;
  pageUrl?: string;
  environment?: string;
  whatHappened?: string;
  fields?: Record<string, string | undefined>;
}

export interface BugReportModalOverrides {
  repo?: GgpBugReportRepo;
  title?: string;
  whatHappened?: string;
  fields?: Record<string, string | undefined>;
}

export const BUG_REPORT_API_ORIGIN = 'https://tiltyard.ggp.org';
export const MAX_BUG_SCREENSHOTS = 3;
export const MAX_BUG_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export const WEBSITE_BUG_SECTIONS = [
  'Home',
  'Matches / Match Detail',
  'Players',
  'Games / Kiosk',
  'Docs',
  'Search / Navigation',
  'Sign-in / Account',
  'Other'
] as const;

export const REPOSITORY_BUG_ISSUE_TYPES = [
  'Ruleset / GDL',
  'Board Visualization / Stylesheet',
  'Match Replay',
  'Catalog / Search',
  'Other'
] as const;

export const TILTYARD_BUG_AREAS = [
  'Play a Match',
  'Players / Registration',
  'Tournaments',
  'Overview / Live Matches',
  'Admin',
  'Sign-in / Account',
  'Other'
] as const;

const VALID_FIELD_KEY_RE = /^[a-z0-9_-]+$/i;

function truncate(value: string, maxLen: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen - 1).trimEnd() + '…';
}

export function inferBugReportRepo(hostname?: string): GgpBugReportRepo {
  const rawHost = hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const host = rawHost.trim().toLowerCase();
  if (host === 'games.ggp.org' || host.startsWith('games.') || host.includes('repository')) {
    return 'ggp-org/ggp-repository';
  }
  if (host === 'tiltyard.ggp.org' || host.startsWith('tiltyard.') || host.includes('tiltyard')) {
    return 'ggp-org/ggp-tiltyard';
  }
  return 'ggp-org/ggp-website';
}

export function formatBugReportEnvironment(opts?: {
  userAgent?: string;
  width?: number;
  height?: number;
}): string {
  const ua =
    opts?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const width =
    opts?.width ?? (typeof window !== 'undefined' ? window.innerWidth : undefined);
  const height =
    opts?.height ?? (typeof window !== 'undefined' ? window.innerHeight : undefined);

  let browser = '';
  const edgeMatch = ua.match(/Edg\/(\d+)/);
  const operaMatch = ua.match(/OPR\/(\d+)/);
  const chromeMatch = ua.match(/(?:Chrome|CriOS)\/(\d+)/);
  const firefoxMatch = ua.match(/(?:Firefox|FxiOS)\/(\d+)/);
  const safariMatch = ua.match(/Version\/(\d+).*Safari\//);

  if (edgeMatch) browser = `Edge ${edgeMatch[1]}`;
  else if (operaMatch) browser = `Opera ${operaMatch[1]}`;
  else if (chromeMatch) browser = `Chrome ${chromeMatch[1]}`;
  else if (firefoxMatch) browser = `Firefox ${firefoxMatch[1]}`;
  else if (safariMatch) browser = `Safari ${safariMatch[1]}`;

  let os = '';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const parts: string[] = [];
  if (browser && os) parts.push(`${browser} on ${os}`);
  else if (browser) parts.push(browser);
  else if (os) parts.push(os);

  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  ) {
    parts.push(`${Math.round(width)}×${Math.round(height)}`);
  }

  return parts.join(' · ');
}

export function buildBugReportUrl(context?: BugReportContext): string {
  const repo = context?.repo || inferBugReportRepo();
  const params = new URLSearchParams();
  params.set('template', 'bug_report.yml');

  const rawPageUrl =
    context?.pageUrl ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (rawPageUrl.trim()) {
    params.set('page_url', truncate(rawPageUrl, 500));
  }

  const rawEnv = context?.environment ?? formatBugReportEnvironment();
  if (rawEnv.trim()) {
    params.set('environment', truncate(rawEnv, 200));
  }

  if (context?.whatHappened?.trim()) {
    params.set('what_happened', truncate(context.whatHappened, 400));
  }

  if (context?.fields) {
    for (const [key, value] of Object.entries(context.fields)) {
      if (!VALID_FIELD_KEY_RE.test(key)) continue;
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (!trimmed) continue;
      params.set(key, truncate(trimmed, 200));
    }
  }

  return `https://github.com/${repo}/issues/new?${params.toString()}`;
}
