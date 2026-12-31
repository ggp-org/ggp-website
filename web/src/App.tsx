import { Component, Suspense, lazy, useCallback, type ErrorInfo, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AppShell, buildBugReportUrl, useBugReportModal, type BugReportModalOverrides, type GgpSection } from '@ggp/ui';
import { HomePage } from './pages/HomePage.js';
import { usePageSeo } from './seo/usePageSeo.js';

const MatchesPage = lazy(() => import('./pages/MatchesPage.js').then((m) => ({ default: m.MatchesPage })));
const LiveMatchPage = lazy(() => import('./pages/LiveMatchPage.js').then((m) => ({ default: m.LiveMatchPage })));
const MatchDetailPage = lazy(() => import('./pages/MatchDetailPage.js').then((m) => ({ default: m.MatchDetailPage })));
const PlayersPage = lazy(() => import('./pages/PlayersPage.js').then((m) => ({ default: m.PlayersPage })));
const GamesPage = lazy(() => import('./pages/GamesPage.js').then((m) => ({ default: m.GamesPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage.js').then((m) => ({ default: m.ReportsPage })));
const KioskPage = lazy(() => import('./pages/KioskPage.js').then((m) => ({ default: m.KioskPage })));
const DocsPage = lazy(() => import('./pages/DocsPage.js').then((m) => ({ default: m.DocsPage })));

const DOC_PREFIX_RE = /^\/(docs|developers|researchers|formats|services|cs227b)(\/|$)/i;

function sectionFromPath(pathname: string): GgpSection | undefined {
  if (pathname === '/') return 'home';
  if (/^\/view\/[^/]+\/players/i.test(pathname)) return 'players';
  if (/^\/view\/[^/]+\/games/i.test(pathname)) return 'games';
  if (/^\/view\//i.test(pathname)) return 'matches';
  if (/^\/kiosk/i.test(pathname)) return 'games';
  if (DOC_PREFIX_RE.test(pathname)) return 'docs';
  return undefined;
}

function bugSectionFromPath(pathname: string): string | undefined {
  if (pathname === '/') return 'Home';
  if (/^\/view\/[^/]+\/players/i.test(pathname)) return 'Players';
  if (/^\/view\/[^/]+\/games/i.test(pathname) || /^\/kiosk/i.test(pathname)) return 'Games / Kiosk';
  if (/^\/view\//i.test(pathname)) return 'Matches / Match Detail';
  if (DOC_PREFIX_RE.test(pathname)) return 'Docs';
  return undefined;
}

function FileBugActionButton({ overrides }: { overrides?: BugReportModalOverrides }) {
  const { inProvider, openBugReportModal } = useBugReportModal();
  if (inProvider) {
    return (
      <button type="button" className="ggp-btn" onClick={() => openBugReportModal(overrides)}>
        File a bug
      </button>
    );
  }
  const fallbackHref = buildBugReportUrl({
    repo: overrides?.repo ?? 'ggp-org/ggp-website',
    whatHappened: overrides?.whatHappened,
    fields: overrides?.fields
  });
  return (
    <a className="ggp-btn" href={fallbackHref} target="_blank" rel="noopener noreferrer">
      File a bug
    </a>
  );
}

function toSpaPath(href: string): string | null {
  try {
    const parsed = new URL(href, 'https://www.ggp.org');
    if (parsed.origin !== 'https://www.ggp.org') return null;
    if (
      parsed.pathname === '/' ||
      parsed.pathname.startsWith('/view/') ||
      parsed.pathname.startsWith('/kiosk/') ||
      DOC_PREFIX_RE.test(parsed.pathname)
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return null;
  } catch {
    return null;
  }
}

function RouteFallback() {
  return (
    <div className="ggp-route-loading" role="status" aria-live="polite" aria-label="Loading page">
      <div className="ggp-skeleton ggp-skeleton-title" />
      <div className="ggp-skeleton ggp-skeleton-line" />
      <div className="ggp-skeleton ggp-skeleton-card" />
    </div>
  );
}

function NotFoundPage() {
  usePageSeo({
    title: 'Page Not Found — GGP.org',
    description: 'The requested page could not be found on GGP.org.',
    noindex: true
  });
  return (
    <section className="ggp-card ggp-stack" style={{ maxWidth: '38rem', margin: '2rem auto', textAlign: 'center' }}>
      <h1 style={{ margin: 0 }}>Page Not Found</h1>
      <p style={{ margin: 0, color: 'var(--ggp-text-muted)' }}>
        The page you requested does not exist or may have moved.
      </p>
      <div className="ggp-row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <Link className="ggp-btn" to="/">Home</Link>
        <a className="ggp-btn" href="https://games.ggp.org/">Game Rulesets</a>
        <Link className="ggp-btn" to="/view/tiltyard/matches/">Matches</Link>
        <Link className="ggp-btn" to="/view/tiltyard/players/">Players</Link>
        <a className="ggp-btn" href="https://tiltyard.ggp.org/">Tiltyard</a>
        <Link className="ggp-btn" to="/docs/">Docs</Link>
        <FileBugActionButton overrides={{ repo: 'ggp-org/ggp-website' }} />
      </div>
    </section>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class RouteErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const name = error?.name || 'Error';
    const message = error?.message || 'Unexpected error';
    return { hasError: true, errorMessage: `${name}: ${message}` };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled route error:', error, info);
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      const overrides: BugReportModalOverrides = {
        repo: 'ggp-org/ggp-website',
        whatHappened: `Unexpected page error: ${this.state.errorMessage}`,
        fields: {
          section: bugSectionFromPath(this.props.resetKey)
        }
      };
      return (
        <section className="ggp-card ggp-stack" style={{ maxWidth: '38rem', margin: '2rem auto', textAlign: 'center' }}>
          <h1 style={{ margin: 0 }}>Something went wrong</h1>
          <p style={{ margin: 0, color: 'var(--ggp-text-muted)' }}>
            We hit an unexpected problem displaying this page.
          </p>
          <div className="ggp-row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              className="ggp-btn"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            >
              Try again
            </button>
            <Link className="ggp-btn" to="/">Go home</Link>
            <FileBugActionButton overrides={overrides} />
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

function LiveRedirect() {
  const { host = 'tiltyard' } = useParams();
  return <Navigate to={`/view/${encodeURIComponent(host)}/matches/live`} replace />;
}

export function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/';
  const isLiveViewer = /^\/view\/[^/]+\/matches\/live\/?$/i.test(location.pathname);
  const activeSection = sectionFromPath(location.pathname);

  const handleNavigate = useCallback(
    (href: string) => {
      const spaPath = toSpaPath(href);
      if (spaPath) {
        navigate(spaPath);
        return true;
      }
      return false;
    },
    [navigate]
  );

  const getBugReportFields = useCallback(
    () => ({
      section: bugSectionFromPath(location.pathname)
    }),
    [location.pathname]
  );

  return (
    <AppShell
      activeSection={activeSection}
      headerOverlay={isHome}
      fullBleedMain={isHome || isLiveViewer}
      hideChrome={isLiveViewer}
      onNavigate={handleNavigate}
      bugReportRepo="ggp-org/ggp-website"
      bugReportFields={getBugReportFields}
    >
      <RouteErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/view/:host/" element={<MatchesPage />} />
            <Route path="/view/:host/matches/" element={<MatchesPage />} />
            <Route path="/view/:host/matches/live" element={<LiveMatchPage />} />
            <Route path="/view/:host/matches/:matchId/" element={<MatchDetailPage />} />
            <Route path="/live" element={<LiveRedirect />} />
            <Route path="/live/" element={<LiveRedirect />} />
            <Route path="/view/:host/live/" element={<LiveRedirect />} />
            <Route path="/view/:host/players/" element={<PlayersPage />} />
            <Route path="/view/:host/players/:playerName/" element={<PlayersPage />} />
            <Route path="/view/:host/games/" element={<GamesPage />} />
            <Route path="/view/:host/games/:repo/:gameKey/:version/" element={<GamesPage />} />
            <Route path="/view/:host/reports/" element={<ReportsPage />} />
            <Route path="/kiosk/" element={<KioskPage />} />
            <Route path="/docs" element={<DocsPage />} />
            <Route path="/docs/*" element={<DocsPage />} />
            <Route path="/developers" element={<DocsPage />} />
            <Route path="/developers/*" element={<DocsPage />} />
            <Route path="/researchers" element={<DocsPage />} />
            <Route path="/researchers/*" element={<DocsPage />} />
            <Route path="/formats" element={<DocsPage />} />
            <Route path="/formats/*" element={<DocsPage />} />
            <Route path="/services" element={<DocsPage />} />
            <Route path="/services/*" element={<DocsPage />} />
            <Route path="/cs227b" element={<DocsPage />} />
            <Route path="/cs227b/*" element={<DocsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </AppShell>
  );
}
