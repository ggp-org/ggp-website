import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertBanner,
  MATCH_ABANDONED_IDLE_MS,
  PlayerStatusDot,
  SandboxedBoardFrame,
  SandboxedLogFrame,
  StatusBadge,
  cachedFetchJson,
  cachedFetchText,
  classifyMatchError,
  extractMatchKeyFromUrl,
  formatErrorSummaryShort,
  formatErrorSummaryVerbose,
  gdlStateToXml,
  getMatchLastActivityMs,
  getMatchLifecycleStatus,
  isRealPlayerName,
  isTiltyardHost,
  isTiltyardMatch,
  renderGameState,
  summarizeMatchErrors,
  usePlayerActivityMap
} from '@ggp/ui';
import { API_CONFIG, KNOWN_HOSTS, formatGameKey, parseGameRepoPath, resolveHostHash, resolveHostLabel } from '../config.js';
import { MatchErrorIcon } from '../components/MatchErrorIcon.js';
import { ViewerSubnav } from './MatchesPage.js';
import { usePageSeo } from '../seo/usePageSeo.js';

interface FullMatchJson {
  matchId?: string;
  gameMetaURL?: string;
  hashedMatchHostPK?: string;
  playerNamesFromHost?: string[];
  gameRoleNames?: string[];
  goalValues?: number[];
  isCompleted?: boolean;
  isAborted?: boolean;
  startTime?: number;
  stateTimes?: number[];
  states?: string[];
  moves?: string[][];
  errors?: string[][];
  matchHostPK?: string;
  matchHostSignature?: string;
}

interface SearchMatchesResponse {
  matches?: Array<{ matchId?: string; matchURL?: string }>;
}

interface MoveRow {
  stepIndex: number;
  moves: string[];
  errors: string[];
  timestampMs?: number;
}

function formatRelativeMoveAge(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.round((nowMs - timestampMs) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  return m > 0 ? `${h}h ${m}m ago` : `${h}h ago`;
}

const MATCH_SHORTCUTS: Array<{ keys: string[]; description: string }> = [
  { keys: ['←'], description: 'Previous step' },
  { keys: ['→'], description: 'Next step' },
  { keys: ['Home', 'F', '0'], description: 'First step' },
  { keys: ['End', 'L'], description: 'Last step' },
  { keys: ['Space', 'P'], description: 'Play / Pause replay' },
  { keys: ['?'], description: 'Toggle keyboard shortcuts' },
  { keys: ['/'], description: 'Search GGP.org' },
  { keys: ['Esc'], description: 'Close popup' }
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function MatchDetailPage() {
  const { host = 'tiltyard', matchId = '' } = useParams();
  const hostHash = resolveHostHash(host);
  const isTiltyard = isTiltyardHost(hostHash);
  const isAllHosts = hostHash === 'all';
  const playerActivity = usePlayerActivityMap({ enabled: isTiltyard || isAllHosts });
  const [resolvedKey, setResolvedKey] = useState<string>(matchId);
  const [match, setMatch] = useState<FullMatchJson | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [xsl, setXsl] = useState<string | null>(null);
  const [metaRoleNames, setMetaRoleNames] = useState<string[]>([]);
  const [xslRepoBase, setXslRepoBase] = useState<string>(`${API_CONFIG.repositoryUrl}/base`);
  const [boardHtml, setBoardHtml] = useState<string | null>(null);
  const [logPlayers, setLogPlayers] = useState<string[]>([]);
  const [selectedLogPlayer, setSelectedLogPlayer] = useState<string>('');
  const [logData, setLogData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const shortcutsDialogRef = useRef<HTMLDialogElement | null>(null);
  const shortcutsTitleId = useId();

  const loadMatchByKey = useCallback(async (key: string, bypassCache = false): Promise<FullMatchJson | null> => {
    const r = await fetch(
      `${API_CONFIG.matchesUrl}/matches/${encodeURIComponent(key)}/`,
      bypassCache ? { cache: 'no-store' } : undefined
    );
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Match transcript unavailable (HTTP ${r.status})`);
    return (await r.json()) as FullMatchJson;
  }, []);

  const maxStepRef = useRef<number>(0);
  maxStepRef.current = Math.max(0, (match?.states?.length ?? 1) - 1);

  const matchSignatureRef = useRef<string>('');
  matchSignatureRef.current = match
    ? `${match.states?.length ?? 0}:${match.moves?.length ?? 0}:${match.isCompleted ? 1 : 0}:${match.isAborted ? 1 : 0}:${match.goalValues?.join(',') ?? ''}`
    : '';

  const applyFreshMatch = useCallback((fresh: FullMatchJson) => {
    const nextSig = `${fresh.states?.length ?? 0}:${fresh.moves?.length ?? 0}:${fresh.isCompleted ? 1 : 0}:${fresh.isAborted ? 1 : 0}:${fresh.goalValues?.join(',') ?? ''}`;
    if (nextSig === matchSignatureRef.current) {
      return;
    }
    const oldMax = maxStepRef.current;
    const nextMax = Math.max(0, (fresh.states?.length ?? 1) - 1);
    setMatch(fresh);
    setNowMs(Date.now());
    if (nextMax > oldMax) {
      setStep((prev) => (prev >= oldMax ? nextMax : prev));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setMatch(null);
    setLoading(true);
    setXsl(null);
    setMetaRoleNames([]);
    setBoardHtml(null);
    setResolvedKey(matchId);

    const loadLogsForKey = (key: string) => {
      const legacyMatchUrl = `http://matches.ggp.org/matches/${key}/`;
      fetch(`${API_CONFIG.databaseUrl}/query/filterLog,${encodeURIComponent(legacyMatchUrl)}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ playerLogs?: string[] }>) : null))
        .then((data) => {
          if (!cancelled && data?.playerLogs?.length) {
            setLogPlayers(data.playerLogs);
            setSelectedLogPlayer(data.playerLogs[0] ?? '');
          }
        })
        .catch(() => {});
    };

    (async () => {
      try {
        let activeKey = matchId;
        let data = await loadMatchByKey(activeKey, true);

        // Fallback: if URL contained a legacy/human matchId instead of the 40-char hash key, resolve it via search API
        if (!data) {
          const searchRes = await fetch(
            `${API_CONFIG.databaseUrl}/api/search/matches?q=${encodeURIComponent(matchId)}&limit=5`
          );
          if (searchRes.ok) {
            const searchJson = (await searchRes.json()) as SearchMatchesResponse;
            const exact =
              searchJson.matches?.find((m) => m.matchId === matchId) ?? searchJson.matches?.[0];
            const fallbackKey = exact ? extractMatchKeyFromUrl(exact.matchURL) : '';
            if (fallbackKey && fallbackKey !== activeKey) {
              activeKey = fallbackKey;
              data = await loadMatchByKey(activeKey, true);
            }
          }
        }

        if (!data) {
          throw new Error('Match transcript unavailable (HTTP 404)');
        }
        if (cancelled) return;

        setResolvedKey(activeKey);
        setMatch(data);
        setLoading(false);
        setStep(Math.max(0, (data.states?.length ?? 1) - 1));
        loadLogsForKey(activeKey);

        const repoPath = parseGameRepoPath(data.gameMetaURL);
        if (repoPath) {
          const repoBase = `${API_CONFIG.repositoryUrl}/${repoPath.repo}`;
          setXslRepoBase(repoBase);
          const metaUrl = `${repoBase}/games/${repoPath.gameKey}/${repoPath.version}/`;
          cachedFetchJson<{ stylesheet?: string; roleNames?: string[] }>(metaUrl, {
            freshTtlMs: 60_000,
            staleTtlMs: 300_000
          })
            .then((meta) => {
              if (cancelled) return;
              if (Array.isArray(meta?.roleNames) && meta.roleNames.length > 0) {
                setMetaRoleNames(
                  meta.roleNames.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
                );
              }
              if (!meta?.stylesheet) return;
              return cachedFetchText(`${metaUrl}${meta.stylesheet}`, {
                freshTtlMs: 60_000,
                staleTtlMs: 300_000,
                onUpdate: (text) => {
                  if (!cancelled && text) setXsl(text);
                }
              }).then((text) => {
                if (!cancelled && text) setXsl(text);
              });
            })
            .catch(() => {});
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed loading match');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [matchId, loadMatchByKey]);

  // Live updates for in-progress matches via database SSE stream + resilient 3s polling fallback
  const lifecycleStatus = match ? getMatchLifecycleStatus(match, nowMs) : null;
  const isOngoing = lifecycleStatus === 'in_progress';
  useEffect(() => {
    if (!isOngoing || !resolvedKey) return;
    let cancelled = false;
    let inFlight = false;

    const pullLatest = () => {
      if (cancelled || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      inFlight = true;
      loadMatchByKey(resolvedKey, true)
        .then((fresh) => {
          if (!cancelled && fresh) {
            applyFreshMatch(fresh);
          }
        })
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    };

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${API_CONFIG.databaseUrl}/events/match/${encodeURIComponent(resolvedKey)}`);
      es.addEventListener('update', pullLatest);
    }

    const pollTimer = window.setInterval(pullLatest, 3000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pullLatest();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      es?.close();
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isOngoing, resolvedKey, loadMatchByKey, applyFreshMatch]);

  useEffect(() => {
    if (!playing || !match?.states?.length) return;
    const timer = window.setInterval(() => {
      setStep((s) => {
        if (s >= (match.states?.length ?? 1) - 1) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, 900);
    return () => window.clearInterval(timer);
  }, [playing, match]);

  useEffect(() => {
    if (!xsl || !match?.states?.length) {
      setBoardHtml(null);
      return;
    }
    const rawState = match.states[step] ?? '';
    let cancelled = false;
    renderGameState(gdlStateToXml(rawState), xsl, {
      repoBaseUrl: xslRepoBase,
      width: 400,
      height: 400
    })
      .then((html) => {
        if (!cancelled) setBoardHtml(html);
      })
      .catch(() => {
        if (!cancelled) setBoardHtml(null);
      });
    return () => {
      cancelled = true;
    };
  }, [xsl, xslRepoBase, match, step]);

  useEffect(() => {
    if (!selectedLogPlayer) {
      setLogData(null);
      return;
    }
    let cancelled = false;
    fetch(`${API_CONFIG.databaseUrl}/logs/${encodeURIComponent(resolvedKey)}/${encodeURIComponent(selectedLogPlayer)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setLogData(data);
      })
      .catch(() => {
        if (!cancelled) setLogData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedKey, selectedLogPlayer]);

  const maxStep = Math.max(0, (match?.states?.length ?? 1) - 1);
  const hasStates = Boolean(match?.states?.length);
  const lastActivityMs = match ? getMatchLastActivityMs(match) : null;
  const moveRows: MoveRow[] = (match?.moves ?? []).map((moves, idx) => {
    const rawTs = match?.stateTimes?.[idx + 1];
    const timestampMs = typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 0 ? rawTs : undefined;
    const errors = Array.isArray(match?.errors?.[idx + 1]) ? (match.errors[idx + 1] ?? []) : [];
    return { stepIndex: idx + 1, moves, errors, timestampMs };
  });
  const hasMoveTimes = moveRows.some((r) => typeof r.timestampMs === 'number');
  const showMoveAge = Boolean(
    match && hasMoveTimes && (isOngoing || (lastActivityMs !== null && nowMs - lastActivityMs < MATCH_ABANDONED_IDLE_MS))
  );
  const resolvedRoles = match?.gameRoleNames?.length ? match.gameRoleNames : metaRoleNames;
  const errorSummary = summarizeMatchErrors(
    match?.errors,
    Math.max(match?.playerNamesFromHost?.length ?? 0, resolvedRoles.length, moveRows[0]?.moves?.length ?? 0)
  );
  const seoCanonicalHost = match
    ? KNOWN_HOSTS.find((h) => h.hash === match.hashedMatchHostPK)?.slug ??
      (isTiltyardMatch(match) ? 'tiltyard' : host)
    : host;
  const seoGameName = match ? formatGameKey(match.gameMetaURL) : '';
  const seoPlayers = (match?.playerNamesFromHost ?? [])
    .map((p) => (p ?? '').replace(/\uFFFD+/g, '').trim())
    .filter(Boolean)
    .join(' vs ');
  const seoStatus =
    lifecycleStatus === 'completed'
      ? 'completed'
      : lifecycleStatus === 'aborted'
        ? 'aborted'
        : lifecycleStatus === 'abandoned'
          ? 'abandoned'
          : 'in progress';
  usePageSeo({
    title: match
      ? `${seoGameName} Match${seoPlayers ? ` (${seoPlayers})` : ''} — GGP.org`
      : `Match ${matchId.slice(0, 12)} — GGP.org`,
    description: match
      ? `${seoGameName} match${seoPlayers ? ` between ${seoPlayers}` : ''} on ${resolveHostLabel(seoCanonicalHost)} (${seoStatus}, ${moveRows.length} ${moveRows.length === 1 ? 'move' : 'moves'}). Replay moves and inspect state step by step.`
      : `Replay moves and inspect game states for a General Game Playing match on ${resolveHostLabel(host)}.`,
    canonicalPath: `/view/${encodeURIComponent(seoCanonicalHost)}/matches/${encodeURIComponent(resolvedKey || matchId)}/`
  });

  useEffect(() => {
    if (!showMoveAge) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
    }, 5000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [showMoveAge]);

  const goFirst = useCallback(() => {
    setPlaying(false);
    setStep(0);
  }, []);

  const goPrev = useCallback(() => {
    setPlaying(false);
    setStep((s) => Math.max(0, s - 1));
  }, []);

  const goNext = useCallback(() => {
    setPlaying(false);
    setStep((s) => Math.min(maxStep, s + 1));
  }, [maxStep]);

  const goLast = useCallback(() => {
    setPlaying(false);
    setStep(maxStep);
  }, [maxStep]);

  const togglePlay = useCallback(() => {
    if (maxStep === 0) return;
    if (!playing && step >= maxStep) {
      setStep(0);
      setPlaying(true);
    } else {
      setPlaying((p) => !p);
    }
  }, [maxStep, playing, step]);

  const openShortcutsDialog = useCallback(() => {
    const dlg = shortcutsDialogRef.current;
    if (!dlg || dlg.open) return;
    if (typeof dlg.showModal === 'function') {
      dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  }, []);

  const closeShortcutsDialog = useCallback(() => {
    const dlg = shortcutsDialogRef.current;
    if (!dlg || !dlg.open) return;
    if (typeof dlg.close === 'function') {
      dlg.close();
    } else {
      dlg.removeAttribute('open');
    }
  }, []);

  const toggleShortcutsDialog = useCallback(() => {
    const dlg = shortcutsDialogRef.current;
    if (!dlg) return;
    if (dlg.open) {
      closeShortcutsDialog();
    } else {
      openShortcutsDialog();
    }
  }, [openShortcutsDialog, closeShortcutsDialog]);

  // Light-dismiss fallback for browsers without <dialog closedby="any"> (e.g. Safari)
  useEffect(() => {
    const dlg = shortcutsDialogRef.current;
    if (!dlg || typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = dlg.open && isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && dlg.open && isOutside(e)) {
        closeShortcutsDialog();
      }
      pressedOutside = false;
    };
    dlg.addEventListener('pointerdown', onPointerDown);
    dlg.addEventListener('pointerup', onPointerUp);
    return () => {
      dlg.removeEventListener('pointerdown', onPointerDown);
      dlg.removeEventListener('pointerup', onPointerUp);
    };
  }, [closeShortcutsDialog]);

  // Keep latest state/callbacks in a ref updated during render so the global keydown listener
  // never misses keypresses in the window between React commit and passive effect flush.
  const keyHandlerRef = useRef({
    hasStates,
    goFirst,
    goPrev,
    goNext,
    goLast,
    togglePlay,
    toggleShortcutsDialog
  });
  keyHandlerRef.current = {
    hasStates,
    goFirst,
    goPrev,
    goNext,
    goLast,
    togglePlay,
    toggleShortcutsDialog
  };

  // Global keyboard shortcuts for match replay and '?' popup
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const h = keyHandlerRef.current;

      if (e.key === '?') {
        e.preventDefault();
        h.toggleShortcutsDialog();
        return;
      }

      if (shortcutsDialogRef.current?.open) {
        return;
      }

      if (!h.hasStates) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        h.goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        h.goNext();
      } else if (e.key === 'Home' || e.key === 'f' || e.key === 'F' || e.key === '0') {
        e.preventDefault();
        h.goFirst();
      } else if (e.key === 'End' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        h.goLast();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        h.togglePlay();
      } else if (e.key === ' ' || e.code === 'Space') {
        if (e.target instanceof HTMLElement && e.target.closest('button, a, summary, input, select, textarea')) {
          return;
        }
        e.preventDefault();
        h.togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshNow = async () => {
    if (!resolvedKey) return;
    try {
      const fresh = await loadMatchByKey(resolvedKey, true);
      if (fresh) {
        setMatch(fresh);
        setStep(Math.max(0, (fresh.states?.length ?? 1) - 1));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed refreshing match');
    }
  };

  const gameRepoPath = parseGameRepoPath(match?.gameMetaURL);
  const rawMatchUrl = `${API_CONFIG.matchesUrl}/matches/${encodeURIComponent(resolvedKey)}/`;

  return (
    <div className="ggp-stack ggp-viewer-page">
      <div className="ggp-row ggp-space-between">
        <div>
          <h1 style={{ margin: 0 }}>
            {match && gameRepoPath ? (
              <a
                href={`${API_CONFIG.repositoryUrl}/?repo=${encodeURIComponent(gameRepoPath.repo)}&game=${encodeURIComponent(gameRepoPath.gameKey)}`}
                style={{ color: 'inherit', textDecoration: 'none' }}
              >
                {formatGameKey(match.gameMetaURL)}
              </a>
            ) : match ? (
              formatGameKey(match.gameMetaURL)
            ) : (
              `Match ${matchId.slice(0, 12)}`
            )}
          </h1>
          <p className="ggp-mono" style={{ margin: '0.25rem 0 0', color: 'var(--ggp-text-muted)' }}>
            {resolveHostLabel(host)} · {match?.matchId || matchId}
          </p>
        </div>
        <div className="ggp-row" style={{ flexWrap: 'wrap', gap: '0.45rem' }}>
          {match ? (
            lifecycleStatus === 'completed' ? (
              <StatusBadge tone="success" label="Completed" />
            ) : lifecycleStatus === 'aborted' ? (
              <StatusBadge tone="danger" label="Aborted" />
            ) : lifecycleStatus === 'abandoned' ? (
              <StatusBadge tone="neutral" label="Abandoned" />
            ) : (
              <StatusBadge tone="info" label="In Progress" />
            )
          ) : null}
          {match?.matchHostSignature ? (
            <StatusBadge tone="success" label="Signed match" />
          ) : match ? (
            <StatusBadge tone="warning" label="Unsigned" />
          ) : null}
          {match ? (
            <a
              className="ggp-btn"
              href={rawMatchUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Raw JSON ↗
            </a>
          ) : null}
          <Link className="ggp-btn" to={`/view/${host}/matches/`}>
            Back to matches
          </Link>
        </div>
      </div>

      <ViewerSubnav host={host} active="matches" />

      {error ? <AlertBanner tone="warning">{error}</AlertBanner> : null}

      {loading && !match ? (
        <section className="ggp-card">
          <p style={{ margin: 0, color: 'var(--ggp-text-muted)' }}>Loading match transcript…</p>
        </section>
      ) : null}

      {match ? (
        <section className="ggp-card ggp-row ggp-space-between" aria-label="Match summary">
          <div className="ggp-row" style={{ gap: '0.5rem 0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {(match.playerNamesFromHost ?? []).map((rawName, idx) => {
              const name = (rawName ?? '').replace(/\uFFFD+/g, '').trim() || `Player ${idx + 1}`;
              const role = resolvedRoles[idx]?.trim();
              const score = match.goalValues?.[idx];
              const canLink = Boolean(rawName && rawName.trim() && name.toLowerCase() !== 'human');
              const showPlayerDots = isTiltyard || (isAllHosts && isTiltyardMatch(match));
              const entry = showPlayerDots && isRealPlayerName(name)
                ? isAllHosts
                  ? playerActivity.getTiltyardEntry(name)
                  : playerActivity.getEntry(name)
                : null;
              const pErr = errorSummary.byPlayer[idx];
              const pErrShort = pErr && pErr.total > 0 ? formatErrorSummaryShort(pErr) : '';
              const pErrVerbose = pErr && pErr.total > 0 ? `${name}: ${formatErrorSummaryVerbose(pErr)}` : '';
              const pErrKind =
                pErr && pErr.illegalCount === 0 && pErr.commCount === 0 && pErr.otherCount === 0
                  ? 'timeout'
                  : 'illegal';
              return (
                <span key={`${name}-${idx}`} className="ggp-badge ggp-match-player-pill">
                  {entry ? (
                    <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} size="sm" />
                  ) : null}
                  {canLink ? (
                    <Link
                      to={`/view/${host}/players/${encodeURIComponent(name)}/`}
                      style={{ color: 'inherit', fontWeight: 700, textDecoration: 'none' }}
                    >
                      {name}
                    </Link>
                  ) : (
                    <strong>{name}</strong>
                  )}
                  {role && role.toLowerCase() !== name.toLowerCase() ? (
                    <span className="ggp-match-role" title={`Role: ${role}`}>
                      {role}
                    </span>
                  ) : null}
                  {typeof score === 'number' ? (
                    <span className="ggp-match-pill-score">· {score}</span>
                  ) : null}
                  {pErrShort ? (
                    <span
                      className={`ggp-match-player-err-tag is-${pErrKind}`}
                      title={pErrVerbose}
                      aria-label={pErrVerbose}
                    >
                      <MatchErrorIcon kind={pErrKind} />
                      <span>{pErrShort}</span>
                    </span>
                  ) : null}
                </span>
              );
            })}
            <span style={{ color: 'var(--ggp-text-muted)', fontSize: '0.9rem' }}>
              {moveRows.length} {moveRows.length === 1 ? 'move' : 'moves'}
              {match.startTime ? ` · Started ${new Date(match.startTime).toLocaleString()}` : ''}
            </span>
          </div>
          {isOngoing ? (
            <div className="ggp-row" style={{ gap: '0.4rem', alignItems: 'center' }}>
              {step < maxStep ? (
                <button type="button" className="ggp-btn" onClick={goLast}>
                  Jump to latest
                </button>
              ) : (
                <StatusBadge tone="success" label="Auto-updating" />
              )}
              <button type="button" className="ggp-btn" onClick={() => void refreshNow()}>
                Refresh
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {match?.states?.length ? (
        <section className="ggp-card ggp-stack">
          <div className="ggp-replay-toolbar">
            <div className="ggp-replay-buttons">
              <button type="button" className="ggp-btn" onClick={goFirst} disabled={step === 0} title="First (Home / F)">
                First
              </button>
              <button type="button" className="ggp-btn" onClick={goPrev} disabled={step === 0} title="Previous step (←)">
                Prev
              </button>
              <button
                type="button"
                className="ggp-btn"
                onClick={togglePlay}
                disabled={maxStep === 0}
                title={step >= maxStep ? 'Replay from start (Space / P)' : 'Play / Pause (Space / P)'}
              >
                {playing ? 'Pause' : 'Play'}
              </button>
              <button type="button" className="ggp-btn" onClick={goNext} disabled={step >= maxStep} title="Next step (→)">
                Next
              </button>
              <button type="button" className="ggp-btn" onClick={goLast} disabled={step >= maxStep} title="Last (End / L)">
                Last
              </button>
            </div>
            <div className="ggp-replay-scrubber">
              <input
                type="range"
                min={0}
                max={maxStep}
                value={step}
                aria-label="Match step"
                onChange={(e) => {
                  setPlaying(false);
                  setStep(Number(e.target.value));
                }}
              />
              <span className="ggp-replay-step">
                Step {step} / {maxStep}
              </span>
              <button
                type="button"
                className="ggp-shortcuts-btn"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                onClick={openShortcutsDialog}
              >
                <kbd className="ggp-kbd">?</kbd>
              </button>
            </div>
          </div>

          {boardHtml ? (
            <>
              <div className="ggp-match-board-wrap">
                <SandboxedBoardFrame html={boardHtml} title={`Board state step ${step}`} />
              </div>
              <details>
                <summary>Raw GDL state</summary>
                <pre className="ggp-log-pre">{match.states[step]}</pre>
              </details>
            </>
          ) : (
            <pre className="ggp-log-pre">{match.states[step]}</pre>
          )}
        </section>
      ) : null}

      {moveRows.length > 0 ? (() => {
        const colCount = Math.max(
          match?.playerNamesFromHost?.length ?? 0,
          resolvedRoles.length,
          moveRows[0]?.moves?.length ?? 0
        );
        const playerColumns = Array.from({ length: colCount }, (_, i) => {
          const playerName = (match?.playerNamesFromHost?.[i] ?? '').replace(/\uFFFD+/g, '').trim();
          const roleName = resolvedRoles[i]?.trim();
          const label = playerName || roleName || `Role ${i + 1}`;
          const role =
            playerName && roleName && roleName.toLowerCase() !== playerName.toLowerCase()
              ? roleName
              : null;
          return { label, role };
        });
        return (
          <section className="ggp-match-moves-section" aria-label="Move history">
            <div className="ggp-moves-head">
              <h2>Move History</h2>
              <span className="ggp-moves-meta">
                {moveRows.length} {moveRows.length === 1 ? 'move' : 'moves'}
                <span className="ggp-moves-hint"> · Click any row to jump</span>
              </span>
            </div>
            <div className="ggp-match-moves-table">
              <div className="ggp-table-wrapper">
                <table className="ggp-table">
                  <caption className="ggp-sr-only">
                    Move history (select a step to view that board state)
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      {playerColumns.map((col, i) => {
                        const colErr = errorSummary.byPlayer[i];
                        const colErrTitle =
                          colErr && colErr.total > 0 ? `${col.label}: ${formatErrorSummaryVerbose(colErr)}` : '';
                        const colErrKind =
                          colErr && colErr.illegalCount === 0 && colErr.commCount === 0 && colErr.otherCount === 0
                            ? 'timeout'
                            : 'illegal';
                        return (
                          <th key={i} scope="col">
                            <span className="ggp-move-col-head">
                              <span>{col.label}</span>
                              {col.role ? <span className="ggp-move-col-role">{col.role}</span> : null}
                              {colErr && colErr.total > 0 ? (
                                <MatchErrorIcon kind={colErrKind} title={colErrTitle} ariaLabel={colErrTitle} />
                              ) : null}
                            </span>
                          </th>
                        );
                      })}
                      {showMoveAge ? (
                        <th scope="col" className="ggp-move-age-col">
                          When
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {moveRows.map((row) => {
                      const isCurrent = step === row.stepIndex;
                      const jumpToRow = () => {
                        setPlaying(false);
                        setStep(Math.min(maxStep, row.stepIndex));
                      };
                      return (
                        <tr
                          key={row.stepIndex}
                          className={isCurrent ? 'is-current' : undefined}
                          onClick={jumpToRow}
                        >
                          <th scope="row">
                            <button
                              type="button"
                              className="ggp-move-step-btn"
                              aria-current={isCurrent ? 'step' : undefined}
                              aria-label={`Jump to step ${row.stepIndex}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                jumpToRow();
                              }}
                            >
                              {row.stepIndex}
                            </button>
                          </th>
                          {playerColumns.map((_, i) => {
                            const moveText = row.moves[i] ?? '—';
                            const isNoop = moveText.trim().toLowerCase() === 'noop';
                            const classifiedErr = classifyMatchError(row.errors[i]);
                            return (
                              <td
                                key={i}
                                className={
                                  classifiedErr ? `ggp-move-cell-err is-${classifiedErr.kind}` : undefined
                                }
                              >
                                <span className="ggp-move-cell-content">
                                  <span className={isNoop ? 'ggp-mono ggp-move-noop' : 'ggp-mono'}>
                                    {moveText}
                                  </span>
                                  {classifiedErr ? (
                                    <span
                                      className={`ggp-move-err-pill is-${classifiedErr.kind}`}
                                      title={classifiedErr.tooltip}
                                    >
                                      <MatchErrorIcon
                                        kind={classifiedErr.kind === 'timeout' ? 'timeout' : 'illegal'}
                                      />
                                      <span>{classifiedErr.label}</span>
                                    </span>
                                  ) : null}
                                </span>
                              </td>
                            );
                          })}
                          {showMoveAge ? (
                            <td className="ggp-move-age-col">
                              {row.timestampMs ? (
                                <time
                                  className="ggp-move-age"
                                  dateTime={new Date(row.timestampMs).toISOString()}
                                  title={new Date(row.timestampMs).toLocaleTimeString()}
                                >
                                  {formatRelativeMoveAge(row.timestampMs, nowMs)}
                                </time>
                              ) : (
                                '—'
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        );
      })() : match ? (
        <section className="ggp-card">
          <p style={{ margin: 0, color: 'var(--ggp-text-muted)' }}>
            No moves have been recorded for this match yet (only the initial step 0 state was published).
          </p>
        </section>
      ) : null}

      {logPlayers.length > 0 ? (
        <section className="ggp-card ggp-stack">
          <div className="ggp-row ggp-space-between">
            <h2 style={{ margin: 0 }}>Player Exponent Logs</h2>
            <select
              className="ggp-select"
              aria-label="Select player log"
              value={selectedLogPlayer}
              onChange={(e) => setSelectedLogPlayer(e.target.value)}
            >
              {logPlayers.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          {logData ? <SandboxedLogFrame logData={logData} title={`${selectedLogPlayer} log`} /> : null}
        </section>
      ) : null}

      <dialog
        ref={shortcutsDialogRef}
        className="ggp-shortcuts-dialog"
        aria-labelledby={shortcutsTitleId}
        {...({ closedby: 'any' } as Record<string, unknown>)}
      >
        <div className="ggp-shortcuts-dialog-header">
          <h2 id={shortcutsTitleId}>Keyboard Shortcuts</h2>
          <form method="dialog">
            <button
              type="submit"
              className="ggp-btn"
              autoFocus
              onClick={(e) => {
                const dlg = shortcutsDialogRef.current;
                if (dlg && typeof dlg.close !== 'function') {
                  e.preventDefault();
                  dlg.removeAttribute('open');
                }
              }}
            >
              Close
            </button>
          </form>
        </div>
        <dl className="ggp-shortcuts-list">
          {MATCH_SHORTCUTS.map((item) => (
            <div key={item.description} style={{ display: 'contents' }}>
              <dt className="ggp-shortcuts-keys">
                {item.keys.map((k, idx) => (
                  <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    {idx > 0 ? <span className="ggp-shortcuts-sep">/</span> : null}
                    <kbd className="ggp-kbd">{k}</kbd>
                  </span>
                ))}
              </dt>
              <dd>{item.description}</dd>
            </div>
          ))}
        </dl>
      </dialog>
    </div>
  );
}
