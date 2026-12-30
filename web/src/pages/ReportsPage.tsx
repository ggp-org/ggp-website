import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertBanner, MetricCard } from '@ggp/ui';
import { API_CONFIG, resolveHostLabel } from '../config.js';
import { HostSelector, ViewerSubnav } from './MatchesPage.js';
import { HourlyMatchesChart, type HourlyMatchBucket } from '../components/HourlyMatchesChart.js';
import { usePageSeo } from '../seo/usePageSeo.js';

interface HostReport {
  host: string;
  hashedMatchHostPK: string;
  generatedAt: number;
  windowDays: number;
  totalMatches: number;
  completedMatches?: number;
  inProgressMatches?: number;
  abortedMatches: number;
  abandonedMatches: number;
  scrambledMatches: number;
  latestStartTime: number;
  uniqueGames: number;
  uniquePlayers: number;
  playerHours: number;
  hourlyBuckets?: HourlyMatchBucket[];
}

export function ReportsPage() {
  const { host = 'tiltyard' } = useParams();
  const hostLabel = resolveHostLabel(host);
  usePageSeo({
    title: `${hostLabel} 7-Day Activity Report — GGP.org`,
    description: `Seven-day activity summary for ${hostLabel}: matches played, hourly activity breakdown, unique games, and active players.`,
    canonicalPath: `/view/${encodeURIComponent(host)}/reports/`
  });

  const [report, setReport] = useState<HostReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    fetch(`${API_CONFIG.databaseUrl}/reports/host/${encodeURIComponent(host)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<HostReport>;
      })
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed loading report');
      });
    return () => {
      cancelled = true;
    };
  }, [host]);

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-viewer-head">
        <div className="ggp-viewer-title-wrap">
          <h1>
            <span className="ggp-viewer-host-prefix">{resolveHostLabel(host)} </span>
            7-Day Report
          </h1>
          <p className="ggp-viewer-subtitle">
            On-demand 7-day summary of matches, active players, and game rulesets.
          </p>
        </div>
        <div className="ggp-viewer-controls">
          <HostSelector host={host} section="reports" />
        </div>
      </div>
      <ViewerSubnav host={host} active="reports" />
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
      {report ? (
        <>
          <section className="ggp-compact-metrics" aria-label="7-day metrics">
            <MetricCard label="Total Matches" value={report.totalMatches.toLocaleString()} />
            <MetricCard label="Aborted" value={report.abortedMatches.toLocaleString()} />
            <MetricCard label="Abandoned" value={report.abandonedMatches.toLocaleString()} />
            <MetricCard label="Scrambled" value={report.scrambledMatches.toLocaleString()} />
            <MetricCard label="Unique Games" value={report.uniqueGames.toLocaleString()} />
            <MetricCard label="Unique Players" value={report.uniquePlayers.toLocaleString()} />
            <MetricCard label="Player-Hours" value={report.playerHours} />
            <MetricCard
              label="Latest Match"
              value={report.latestStartTime ? new Date(report.latestStartTime).toLocaleDateString() : '—'}
            />
          </section>
          {report.hourlyBuckets && report.hourlyBuckets.length > 0 ? (
            <HourlyMatchesChart
              buckets={report.hourlyBuckets}
              totals={
                typeof report.completedMatches === 'number' && typeof report.inProgressMatches === 'number'
                  ? {
                      completed: report.completedMatches,
                      inProgress: report.inProgressMatches,
                      abandoned: report.abandonedMatches,
                      aborted: report.abortedMatches
                    }
                  : undefined
              }
            />
          ) : null}
          <p className="ggp-mono ggp-report-meta">
            Host PK hash: {report.hashedMatchHostPK} · Generated {new Date(report.generatedAt).toLocaleString()}
          </p>
        </>
      ) : (
        !error && <AlertBanner tone="info">Generating host activity summary…</AlertBanner>
      )}
    </div>
  );
}
