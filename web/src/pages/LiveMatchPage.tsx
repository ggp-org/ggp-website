import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  PlayerStatusDot,
  SandboxedBoardFrame,
  StatusBadge,
  cachedFetchJson,
  cachedFetchText,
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
import {
  API_CONFIG,
  KNOWN_HOSTS,
  formatGameKey,
  parseGameRepoPath,
  resolveHostHash,
  resolveHostLabel
} from '../config.js';
import { MatchErrorIcon } from '../components/MatchErrorIcon.js';
import { matchRowKey, type CondensedMatch } from './MatchesPage.js';
import { usePageSeo } from '../seo/usePageSeo.js';
import {
  ACTIVE_MATCH_POLL_INTERVAL_MS,
  CONTROLS_IDLE_MS,
  LIST_POLL_INTERVAL_MS,
  RESULT_MAX_WAIT_MS,
  RESULT_MIN_HOLD_MS,
  STALL_ROTATE_MS,
  cleanPlayerLabel,
  formatLastMoveTicker,
  formatOutcomeBanner,
  isLiveCandidate,
  isLiveMatchStalled,
  pickNextCandidate,
  pickPreviousCandidate,
  sortLiveCandidates,
  type LiveFullMatchJson
} from './liveMatchSelection.js';

type ViewerPhase = 'loading' | 'live' | 'finished' | 'waiting';

interface QueryResponse {
  queryMatches?: CondensedMatch[];
  queryCursor?: string;
}

interface GameMetaResponse {
  stylesheet?: string;
  roleNames?: string[];
}

interface WakeLockSentinelLike {
  release?: () => Promise<void>;
}

const MAX_RETAINED_CANDIDATES = 200;
const FINISHED_RETENTION_MS = 5 * 60 * 1000;

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitDocument;
  return doc.fullscreenEnabled !== false && doc.webkitFullscreenEnabled !== false;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, a[href], input, textarea, select, [contenteditable="true"]'));
}

function pruneCandidateMap(map: Map<string, CondensedMatch>, nowMs: number): Map<string, CondensedMatch> {
  if (map.size <= MAX_RETAINED_CANDIDATES) {
    let changed = false;
    for (const [k, m] of map) {
      const status = getMatchLifecycleStatus(m, nowMs);
      if (status !== 'in_progress') {
        const last = getMatchLastActivityMs(m) ?? m.startTime ?? 0;
        if (last > 0 && nowMs - last > FINISHED_RETENTION_MS) {
          map.delete(k);
          changed = true;
        }
      }
    }
    return changed ? new Map(map) : map;
  }

  const entries = Array.from(map.entries()).sort((a, b) => {
    const aLive = isLiveCandidate(a[1], nowMs) ? 1 : 0;
    const bLive = isLiveCandidate(b[1], nowMs) ? 1 : 0;
    if (aLive !== bLive) return bLive - aLive;
    return (b[1].startTime ?? 0) - (a[1].startTime ?? 0);
  });
  return new Map(entries.slice(0, MAX_RETAINED_CANDIDATES));
}

function computeMatchSignature(match: LiveFullMatchJson | null): string {
  if (!match) return '';
  return [
    match.states?.length ?? 0,
    match.moves?.length ?? 0,
    match.isCompleted ? 1 : 0,
    match.isAborted ? 1 : 0,
    match.goalValues?.join(',') ?? '',
    match.errors?.length ?? 0
  ].join(':');
}

function LiveHostButton({ host, onSelect }: { host: string; onSelect: (nextHost: string) => void }) {
  const lower = host.toLowerCase();
  const currentIdx = KNOWN_HOSTS.findIndex((h) => h.slug === lower);
  const currentLabel = resolveHostLabel(host);
  const nextHost =
    KNOWN_HOSTS[(currentIdx >= 0 ? currentIdx + 1 : 0) % KNOWN_HOSTS.length] ??
    KNOWN_HOSTS[0] ?? { slug: 'tiltyard', label: 'Tiltyard' };
  return (
    <button
      type="button"
      className="ggp-btn ggp-live-tv-btn"
      aria-label={`Match host: ${currentLabel}. Activate to switch to ${nextHost.label}`}
      title={`Switch host to ${nextHost.label}`}
      onClick={() => onSelect(nextHost.slug)}
    >
      <span>Host: {currentLabel}</span>
    </button>
  );
}

function SignalIcon() {
  return (
    <svg
      width="42"
      height="42"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
      <path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      <path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
    </svg>
  );
}

function FullscreenIcon({ active }: { active: boolean }) {
  if (active) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 3v3a2 2 0 0 1-2 2H3" />
        <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
        <path d="M3 16h3a2 2 0 0 1 2 2v3" />
        <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8V5a2 2 0 0 1 2-2h3" />
      <path d="M16 3h3a2 2 0 0 1 2 2v3" />
      <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
      <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
    </svg>
  );
}

export function LiveMatchPage() {
  const { host = 'tiltyard' } = useParams();
  const navigate = useNavigate();
  const hostHash = resolveHostHash(host);
  const hostLabel = resolveHostLabel(host);
  const isTiltyard = isTiltyardHost(hostHash);
  const isAllHosts = hostHash === 'all';
  usePageSeo({
    title: `${hostLabel} Live Match — GGP.org`,
    description: `Watch live General Game Playing matches on ${hostLabel} in real time with big-screen board visualization and move ticker.`,
    canonicalPath: `/view/${encodeURIComponent(host)}/matches/live`
  });
  const playerActivity = usePlayerActivityMap({ enabled: isTiltyard || isAllHosts });

  const [candidatesMap, setCandidatesMap] = useState<Map<string, CondensedMatch>>(() => new Map());
  const [listLoaded, setListLoaded] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [stylesheetMap, setStylesheetMap] = useState<Map<string, boolean>>(() => new Map());
  const [phase, setPhase] = useState<ViewerPhase>('loading');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [match, setMatch] = useState<LiveFullMatchJson | null>(null);
  const [matchLoading, setMatchLoading] = useState(false);
  const [xsl, setXsl] = useState<string | null>(null);
  const [xslRepoBase, setXslRepoBase] = useState<string>(`${API_CONFIG.repositoryUrl}/base`);
  const [metaRoleNames, setMetaRoleNames] = useState<string[]>([]);
  const [knownNoStylesheet, setKnownNoStylesheet] = useState(false);
  const [boardHtml, setBoardHtml] = useState<string | null>(null);
  const [finishedAtMs, setFinishedAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [controlsIdle, setControlsIdle] = useState(false);
  const [autoAdvancePaused, setAutoAdvancePaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(getFullscreenElement()));
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeHostRef = useRef(hostHash);
  activeHostRef.current = hostHash;
  const activeKeyRef = useRef<string | null>(activeKey);
  activeKeyRef.current = activeKey;
  const matchSignatureRef = useRef('');
  matchSignatureRef.current = computeMatchSignature(match);
  const lastProgressMsRef = useRef<number>(Date.now());
  const lastActivitySeenRef = useRef<number>(0);
  const stylesheetProbeInFlightRef = useRef<Set<string>>(new Set());
  const listPollInFlightRef = useRef(false);
  const idleTimerRef = useRef<number | null>(null);
  const lastAnnouncedKeyRef = useRef<string | null>(null);
  const lastAnnouncedPhaseRef = useRef<string>('');

  const canFullscreen = isFullscreenSupported();

  const sortedCandidates = useMemo(
    () => sortLiveCandidates(candidatesMap.values(), stylesheetMap, nowMs, STALL_ROTATE_MS),
    [candidatesMap, stylesheetMap, nowMs]
  );

  const activeCandidateMeta = useMemo(() => {
    if (!activeKey) return null;
    return candidatesMap.get(activeKey) ?? null;
  }, [activeKey, candidatesMap]);

  const nextAutoCandidate = useMemo(
    () => pickNextCandidate(sortedCandidates, activeKey, 'auto'),
    [sortedCandidates, activeKey]
  );

  const nextManualCandidate = useMemo(
    () => pickNextCandidate(sortedCandidates, activeKey, 'manual'),
    [sortedCandidates, activeKey]
  );

  const prevManualCandidate = useMemo(
    () => pickPreviousCandidate(sortedCandidates, activeKey),
    [sortedCandidates, activeKey]
  );

  const activateMatch = useCallback((key: string) => {
    if (key === activeKeyRef.current) return;
    activeKeyRef.current = key;
    setActiveKey(key);
    setMatch(null);
    setMatchLoading(true);
    setXsl(null);
    setMetaRoleNames([]);
    setKnownNoStylesheet(false);
    setBoardHtml(null);
    setFinishedAtMs(null);
    setPhase('live');
    lastProgressMsRef.current = Date.now();
    lastActivitySeenRef.current = 0;
  }, []);

  const enterWaiting = useCallback(() => {
    activeKeyRef.current = null;
    setActiveKey(null);
    setMatch(null);
    setMatchLoading(false);
    setXsl(null);
    setMetaRoleNames([]);
    setKnownNoStylesheet(false);
    setBoardHtml(null);
    setFinishedAtMs(null);
    setPhase('waiting');
  }, []);

  const handleHostSelect = useCallback(
    (nextHost: string) => {
      navigate(`/view/${encodeURIComponent(nextHost)}/matches/live`);
    },
    [navigate]
  );

  // Reset viewer state when switching hosts
  useEffect(() => {
    activeKeyRef.current = null;
    setCandidatesMap(new Map());
    setListLoaded(false);
    setSseConnected(false);
    setPhase('loading');
    setActiveKey(null);
    setMatch(null);
    setMatchLoading(false);
    setXsl(null);
    setMetaRoleNames([]);
    setKnownNoStylesheet(false);
    setBoardHtml(null);
    setFinishedAtMs(null);
    lastProgressMsRef.current = Date.now();
    lastActivitySeenRef.current = 0;
  }, [hostHash]);

  // Poll active matches list from database.ggp.org
  const fetchActiveMatches = useCallback(async () => {
    const reqHost = activeHostRef.current;
    if (listPollInFlightRef.current) return;
    listPollInFlightRef.current = true;
    try {
      const url = `${API_CONFIG.databaseUrl}/query/filterActive,recent,${encodeURIComponent(reqHost)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as QueryResponse;
      if (activeHostRef.current !== reqHost) return;
      const freshList = Array.isArray(data.queryMatches) ? data.queryMatches : [];
      const currentNow = Date.now();
      setCandidatesMap((prev) => {
        const next = new Map<string, CondensedMatch>();
        // Preserve active match entry if present in prev until its own stream decides outcome
        const currentKey = activeKeyRef.current;
        if (currentKey && prev.has(currentKey)) {
          next.set(currentKey, prev.get(currentKey)!);
        }
        // Keep recently seen live entries from SSE that might not be in the query yet
        for (const [k, m] of prev) {
          if (isLiveCandidate(m, currentNow)) {
            const seenAt = m.lastUpdated ?? m.startTime ?? 0;
            if (currentNow - seenAt < 60_000) {
              next.set(k, m);
            }
          }
        }
        for (const m of freshList) {
          const k = matchRowKey(m);
          if (!k) continue;
          next.set(k, m);
        }
        return pruneCandidateMap(next, currentNow);
      });
    } catch {
      // Keep existing state on transient poll failures
    } finally {
      listPollInFlightRef.current = false;
      if (activeHostRef.current === reqHost) {
        setListLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    void fetchActiveMatches();
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetchActiveMatches();
    }, LIST_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchActiveMatches();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hostHash, fetchActiveMatches]);

  // Real-time SSE stream for match list updates on the selected host
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const topic = `filter,recent,${encodeURIComponent(hostHash)}`;
    const es = new EventSource(`${API_CONFIG.databaseUrl}/events/query/${topic}`);
    es.addEventListener('open', () => {
      setSseConnected(true);
    });
    es.addEventListener('error', () => {
      setSseConnected(false);
    });
    es.addEventListener('update', (ev) => {
      setSseConnected(true);
      try {
        const updated = JSON.parse((ev as MessageEvent<string>).data) as CondensedMatch;
        const key = matchRowKey(updated);
        if (!key) return;
        const currentNow = Date.now();
        setCandidatesMap((prev) => {
          const next = new Map(prev);
          next.set(key, updated);
          return pruneCandidateMap(next, currentNow);
        });
      } catch {
        // Ignore malformed SSE payloads
      }
    });
    return () => {
      es.close();
    };
  }, [hostHash]);

  // Lazily probe stylesheet availability for live candidates' games
  useEffect(() => {
    const urls = new Set<string>();
    for (const c of candidatesMap.values()) {
      if (c.gameMetaURL && isLiveCandidate(c, nowMs)) {
        urls.add(c.gameMetaURL);
      }
    }
    for (const gameMetaURL of urls) {
      if (stylesheetMap.has(gameMetaURL) || stylesheetProbeInFlightRef.current.has(gameMetaURL)) {
        continue;
      }
      const repoPath = parseGameRepoPath(gameMetaURL);
      if (!repoPath) {
        setStylesheetMap((prev) => {
          const next = new Map(prev);
          next.set(gameMetaURL, false);
          return next;
        });
        continue;
      }
      stylesheetProbeInFlightRef.current.add(gameMetaURL);
      const metaUrl = `${API_CONFIG.repositoryUrl}/${repoPath.repo}/games/${repoPath.gameKey}/${repoPath.version}/`;
      void cachedFetchJson<GameMetaResponse>(metaUrl, {
        freshTtlMs: 300_000,
        staleTtlMs: 1_800_000
      })
        .then((meta) => {
          setStylesheetMap((prev) => {
            const next = new Map(prev);
            next.set(gameMetaURL, Boolean(meta?.stylesheet));
            return next;
          });
        })
        .catch(() => {
          // Leave unknown so transient repo failures don't permanently downgrade a game
        })
        .finally(() => {
          stylesheetProbeInFlightRef.current.delete(gameMetaURL);
        });
    }
  }, [candidatesMap, stylesheetMap, nowMs]);

  // 1-second clock tick for countdowns, stall checks, and result hold transitions
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Load full match transcript + stylesheet when activeKey changes
  const loadMatchByKey = useCallback(async (key: string): Promise<LiveFullMatchJson | null> => {
    const res = await fetch(`${API_CONFIG.matchesUrl}/matches/${encodeURIComponent(key)}/`, {
      cache: 'no-store'
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as LiveFullMatchJson;
  }, []);

  useEffect(() => {
    if (!activeKey) return;
    let cancelled = false;
    const reqKey = activeKey;

    (async () => {
      try {
        const data = await loadMatchByKey(reqKey);
        if (cancelled || activeKeyRef.current !== reqKey) return;

        if (!data || ((data.isCompleted || data.isAborted) && !data.states?.length)) {
          // Missing or empty finished transcript: remove from candidates and advance
          setCandidatesMap((prev) => {
            if (!prev.has(reqKey)) return prev;
            const next = new Map(prev);
            next.delete(reqKey);
            return next;
          });
          setMatchLoading(false);
          const fallback = pickNextCandidate(
            sortLiveCandidates(candidatesMap.values(), stylesheetMap, Date.now(), STALL_ROTATE_MS),
            reqKey,
            'auto'
          );
          if (fallback) {
            activateMatch(matchRowKey(fallback));
          } else {
            enterWaiting();
          }
          return;
        }

        const activity = getMatchLastActivityMs(data) ?? 0;
        lastActivitySeenRef.current = activity;
        lastProgressMsRef.current = Date.now();
        setMatch(data);
        setMatchLoading(false);

        if (data.isCompleted || data.isAborted) {
          setCandidatesMap((prev) => {
            const existing = prev.get(reqKey);
            if (existing && (existing.isCompleted === data.isCompleted && existing.isAborted === data.isAborted)) {
              return prev;
            }
            const next = new Map(prev);
            next.set(reqKey, {
              ...(existing ?? { matchId: data.matchId, gameMetaURL: data.gameMetaURL, startTime: data.startTime }),
              isCompleted: data.isCompleted,
              isAborted: data.isAborted,
              goalValues: data.goalValues ?? existing?.goalValues
            });
            return next;
          });
          setPhase('finished');
          setFinishedAtMs((prev) => prev ?? Date.now());
        } else {
          setPhase('live');
        }

        const repoPath = parseGameRepoPath(data.gameMetaURL);
        if (!repoPath) {
          setKnownNoStylesheet(true);
          return;
        }

        const repoBase = `${API_CONFIG.repositoryUrl}/${repoPath.repo}`;
        setXslRepoBase(repoBase);
        const metaUrl = `${repoBase}/games/${repoPath.gameKey}/${repoPath.version}/`;
        cachedFetchJson<GameMetaResponse>(metaUrl, {
          freshTtlMs: 300_000,
          staleTtlMs: 1_800_000
        })
          .then((meta) => {
            if (cancelled || activeKeyRef.current !== reqKey) return;
            if (Array.isArray(meta?.roleNames) && meta.roleNames.length > 0) {
              setMetaRoleNames(
                meta.roleNames.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
              );
            }
            const hasStyle = Boolean(meta?.stylesheet);
            if (data.gameMetaURL) {
              setStylesheetMap((prev) => {
                if (prev.get(data.gameMetaURL!) === hasStyle) return prev;
                const next = new Map(prev);
                next.set(data.gameMetaURL!, hasStyle);
                return next;
              });
            }
            if (!meta?.stylesheet) {
              setKnownNoStylesheet(true);
              return;
            }
            setKnownNoStylesheet(false);
            return cachedFetchText(`${metaUrl}${meta.stylesheet}`, {
              freshTtlMs: 600_000,
              staleTtlMs: 1_800_000
            }).then((text) => {
              if (!cancelled && activeKeyRef.current === reqKey && text) {
                setXsl(text);
              }
            });
          })
          .catch(() => {
            if (!cancelled && activeKeyRef.current === reqKey) {
              setKnownNoStylesheet(false);
            }
          });
      } catch {
        if (!cancelled && activeKeyRef.current === reqKey) {
          setMatchLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // Intentionally only re-run when activeKey changes; candidatesMap/stylesheetMap are read only for 404 fallback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, loadMatchByKey, activateMatch, enterWaiting]);

  // Subscribe to active match updates via SSE + 3s poll fallback
  useEffect(() => {
    if (phase !== 'live' || !activeKey) return;
    let cancelled = false;
    let inFlight = false;
    const reqKey = activeKey;

    const pullLatest = () => {
      if (cancelled || inFlight || activeKeyRef.current !== reqKey) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      inFlight = true;
      loadMatchByKey(reqKey)
        .then((fresh) => {
          if (cancelled || !fresh || activeKeyRef.current !== reqKey) return;
          const nextSig = computeMatchSignature(fresh);
          if (nextSig === matchSignatureRef.current) return;
          const nextActivity = getMatchLastActivityMs(fresh) ?? 0;
          if (nextActivity > lastActivitySeenRef.current) {
            lastActivitySeenRef.current = nextActivity;
          }
          lastProgressMsRef.current = Date.now();
          setMatch(fresh);
          setNowMs(Date.now());
          if (fresh.isCompleted || fresh.isAborted) {
            setCandidatesMap((prev) => {
              const existing = prev.get(reqKey);
              const next = new Map(prev);
              next.set(reqKey, {
                ...(existing ?? { matchId: fresh.matchId, gameMetaURL: fresh.gameMetaURL, startTime: fresh.startTime }),
                isCompleted: fresh.isCompleted,
                isAborted: fresh.isAborted,
                goalValues: fresh.goalValues ?? existing?.goalValues
              });
              return next;
            });
            setPhase('finished');
            setFinishedAtMs((prev) => prev ?? Date.now());
          }
        })
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    };

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${API_CONFIG.databaseUrl}/events/match/${encodeURIComponent(reqKey)}`);
      es.addEventListener('update', pullLatest);
    }

    const pollTimer = window.setInterval(pullLatest, ACTIVE_MATCH_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        pullLatest();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      es?.close();
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [phase, activeKey, loadMatchByKey]);

  // Render the latest state of the active match through XSLT
  const latestState = match?.states?.length ? match.states[match.states.length - 1] ?? '' : '';
  useEffect(() => {
    if (!xsl || !latestState) {
      if (!xsl) setBoardHtml(null);
      return;
    }
    let cancelled = false;
    renderGameState(gdlStateToXml(latestState), xsl, {
      repoBaseUrl: xslRepoBase,
      width: 640,
      height: 640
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
  }, [xsl, xslRepoBase, latestState]);

  // Phase scheduler: auto-pick, stall rotation, result linger, waiting transition
  useEffect(() => {
    if (phase === 'loading') {
      if (sortedCandidates.length > 0) {
        const firstKey = matchRowKey(sortedCandidates[0]!);
        if (firstKey) activateMatch(firstKey);
      } else if (listLoaded) {
        enterWaiting();
      }
      return;
    }

    if (phase === 'waiting') {
      if (sortedCandidates.length > 0) {
        const firstKey = matchRowKey(sortedCandidates[0]!);
        if (firstKey) activateMatch(firstKey);
      }
      return;
    }

    if (phase === 'live') {
      if (match && getMatchLifecycleStatus(match, nowMs) === 'abandoned') {
        if (nextAutoCandidate) {
          activateMatch(matchRowKey(nextAutoCandidate));
        } else {
          enterWaiting();
        }
        return;
      }

      if (
        activeKey &&
        nowMs - lastProgressMsRef.current >= STALL_ROTATE_MS &&
        sortedCandidates.some(
          (c) => matchRowKey(c) !== activeKey && !isLiveMatchStalled(c, nowMs, STALL_ROTATE_MS)
        )
      ) {
        const freshReplacement = sortedCandidates.find(
          (c) => matchRowKey(c) !== activeKey && !isLiveMatchStalled(c, nowMs, STALL_ROTATE_MS)
        );
        if (freshReplacement) {
          activateMatch(matchRowKey(freshReplacement));
        }
      }
      return;
    }

    if (phase === 'finished' && finishedAtMs !== null && !autoAdvancePaused) {
      const elapsed = nowMs - finishedAtMs;
      if (elapsed >= RESULT_MIN_HOLD_MS && nextAutoCandidate) {
        activateMatch(matchRowKey(nextAutoCandidate));
      } else if (elapsed >= RESULT_MAX_WAIT_MS && !nextAutoCandidate) {
        enterWaiting();
      }
    }
  }, [
    phase,
    listLoaded,
    sortedCandidates,
    activeKey,
    match,
    nowMs,
    finishedAtMs,
    autoAdvancePaused,
    nextAutoCandidate,
    activateMatch,
    enterWaiting
  ]);

  // Manual skip & pause handlers
  const handleSkipNext = useCallback(() => {
    const target = phase === 'finished' ? nextAutoCandidate : nextManualCandidate;
    if (target) {
      activateMatch(matchRowKey(target));
    }
  }, [phase, nextAutoCandidate, nextManualCandidate, activateMatch]);

  const handleSkipPrev = useCallback(() => {
    if (prevManualCandidate) {
      activateMatch(matchRowKey(prevManualCandidate));
    }
  }, [prevManualCandidate, activateMatch]);

  const toggleAutoAdvancePaused = useCallback(() => {
    setAutoAdvancePaused((prev) => {
      const next = !prev;
      if (!next && phase === 'finished') {
        setFinishedAtMs(Date.now());
      }
      setStatusAnnouncement(next ? 'Auto-advance paused.' : 'Auto-advance resumed.');
      return next;
    });
  }, [phase]);

  // Fullscreen management (with webkit fallback for older TV browsers)
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      const doc = document as WebkitDocument;
      if (getFullscreenElement()) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else {
          await doc.webkitExitFullscreen?.();
        }
      } else {
        const target = (rootRef.current ?? document.documentElement) as WebkitElement;
        if (typeof target.requestFullscreen === 'function') {
          await target.requestFullscreen();
        } else {
          await target.webkitRequestFullscreen?.();
        }
      }
    } catch {
      // Ignore fullscreen rejections (e.g. unsupported/gesture restrictions)
    }
  }, []);

  // Screen Wake Lock (best-effort) to keep big screens awake
  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let disposed = false;

    const acquire = async () => {
      if (disposed || typeof navigator === 'undefined') return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const wl = (navigator as Navigator & { wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
      if (!wl || typeof wl.request !== 'function') return;
      try {
        const acquired = await wl.request('screen');
        if (disposed) {
          void acquired.release?.();
        } else {
          sentinel = acquired;
        }
      } catch {
        // Ignore wake lock failures
      }
    };

    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release?.();
    };
  }, []);

  // Auto-fade controls after pointer/keyboard inactivity during live/finished playback
  const resetIdleTimer = useCallback(() => {
    setControlsIdle(false);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (phase === 'waiting' || phase === 'loading') return;
    idleTimerRef.current = window.setTimeout(() => {
      setControlsIdle(true);
    }, CONTROLS_IDLE_MS);
  }, [phase]);

  useEffect(() => {
    resetIdleTimer();
    const onActivity = () => resetIdleTimer();
    window.addEventListener('pointermove', onActivity, { passive: true });
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    window.addEventListener('focusin', onActivity);
    return () => {
      window.removeEventListener('pointermove', onActivity);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('focusin', onActivity);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [resetIdleTimer]);

  // TV remote & keyboard shortcuts:
  // - Inside the toolbar: ArrowLeft/ArrowRight move focus between controls cleanly
  // - Outside the toolbar: ArrowRight/N/ChannelUp/PageDown -> next, ArrowLeft/P/ChannelDown/PageUp -> previous
  // - Space (outside interactive controls) / MediaPlayPause -> pause/resume auto-advance
  // - F -> toggle fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const targetEl = e.target instanceof HTMLElement ? e.target : null;
      const toolbar = targetEl?.closest('[role="toolbar"]') as HTMLElement | null;
      if (toolbar && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const items = Array.from(toolbar.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]'));
        const idx = targetEl ? items.indexOf(targetEl) : -1;
        if (idx >= 0 && items.length > 1) {
          e.preventDefault();
          const delta = e.key === 'ArrowRight' ? 1 : -1;
          items[(idx + delta + items.length) % items.length]?.focus();
        }
        return;
      }

      if (
        e.key === 'n' ||
        e.key === 'N' ||
        e.key === 'ArrowRight' ||
        e.key === 'ChannelUp' ||
        e.key === 'PageDown'
      ) {
        if ((phase === 'finished' && nextAutoCandidate) || (phase === 'live' && nextManualCandidate)) {
          e.preventDefault();
          handleSkipNext();
        }
      } else if (
        e.key === 'p' ||
        e.key === 'P' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ChannelDown' ||
        e.key === 'PageUp'
      ) {
        if ((phase === 'live' || phase === 'finished') && prevManualCandidate) {
          e.preventDefault();
          handleSkipPrev();
        }
      } else if (e.key === 'MediaPlayPause' || (e.key === ' ' && !isInteractiveTarget(e.target))) {
        if (phase === 'live' || phase === 'finished') {
          e.preventDefault();
          toggleAutoAdvancePaused();
        }
      } else if (e.key === 'f' || e.key === 'F') {
        if (canFullscreen) {
          e.preventDefault();
          void toggleFullscreen();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    nextAutoCandidate,
    nextManualCandidate,
    prevManualCandidate,
    handleSkipNext,
    handleSkipPrev,
    toggleAutoAdvancePaused,
    canFullscreen,
    toggleFullscreen
  ]);

  // Derived display metadata
  const activeGameMetaUrl = match?.gameMetaURL ?? activeCandidateMeta?.gameMetaURL;
  const gameTitle = activeGameMetaUrl ? formatGameKey(activeGameMetaUrl) : 'Live Match';
  const resolvedRoles = match?.gameRoleNames?.length ? match.gameRoleNames : metaRoleNames;
  const displayPlayerNames = match?.playerNamesFromHost ?? activeCandidateMeta?.playerNamesFromHost ?? [];
  const moveCount = match?.moves?.length ?? activeCandidateMeta?.moveCount ?? 0;
  const errorSummary = summarizeMatchErrors(
    match?.errors,
    Math.max(displayPlayerNames.length, resolvedRoles.length)
  );
  const outcome = useMemo(
    () => (phase === 'finished' && match ? formatOutcomeBanner(match, resolvedRoles) : null),
    [phase, match, resolvedRoles]
  );
  const ticker = useMemo(
    () => (match ? formatLastMoveTicker(match, resolvedRoles) : null),
    [match, resolvedRoles]
  );
  const queuePosition = useMemo(() => {
    if (!activeKey || sortedCandidates.length === 0) return -1;
    return sortedCandidates.findIndex((c) => matchRowKey(c) === activeKey);
  }, [activeKey, sortedCandidates]);

  const finishedElapsedMs = finishedAtMs !== null ? Math.max(0, nowMs - finishedAtMs) : 0;
  const nextCountdownSec = Math.max(0, Math.ceil((RESULT_MIN_HOLD_MS - finishedElapsedMs) / 1000));
  const showPlayerDots =
    isTiltyard || (isAllHosts && isTiltyardMatch(match ?? activeCandidateMeta ?? {}));

  // Dynamic document title
  useEffect(() => {
    const prevTitle = document.title;
    if (phase === 'waiting') {
      document.title = `Waiting for live match · ${hostLabel} | GGP.org`;
    } else if (phase === 'finished' && match) {
      document.title = `${gameTitle} (Finished) · ${hostLabel} | GGP.org`;
    } else if (activeKey) {
      document.title = `LIVE: ${gameTitle} · ${hostLabel} | GGP.org`;
    } else {
      document.title = `Live · ${hostLabel} | GGP.org`;
    }
    return () => {
      document.title = prevTitle;
    };
  }, [phase, hostLabel, gameTitle, activeKey, match]);

  // Polite live-region announcements only on major transitions (never every countdown second)
  useEffect(() => {
    if (phase === 'waiting' && lastAnnouncedPhaseRef.current !== 'waiting') {
      lastAnnouncedPhaseRef.current = 'waiting';
      lastAnnouncedKeyRef.current = null;
      setStatusAnnouncement(`Waiting for the next live match on ${hostLabel}.`);
      return;
    }
    if (phase === 'live' && activeKey && activeKey !== lastAnnouncedKeyRef.current && match) {
      lastAnnouncedPhaseRef.current = 'live';
      lastAnnouncedKeyRef.current = activeKey;
      const players = displayPlayerNames.map((n, i) => cleanPlayerLabel(n, `Player ${i + 1}`)).join(' vs ');
      setStatusAnnouncement(
        players ? `Now showing live ${gameTitle}: ${players}.` : `Now showing live ${gameTitle}.`
      );
      return;
    }
    if (phase === 'finished' && outcome && lastAnnouncedPhaseRef.current !== `finished:${activeKey}`) {
      lastAnnouncedPhaseRef.current = `finished:${activeKey}`;
      setStatusAnnouncement(`${gameTitle} finished. ${outcome.title}`);
    }
  }, [phase, activeKey, match, gameTitle, displayPlayerNames, hostLabel, outcome]);

  const showSkipButton =
    (phase === 'live' && nextManualCandidate !== null) ||
    (phase === 'finished' && nextAutoCandidate !== null);

  const controlsClass = `ggp-live-tv-controls${controlsIdle && phase !== 'waiting' && phase !== 'loading' ? ' is-idle' : ''}`;

  return (
    <div ref={rootRef} className={`ggp-live-tv ggp-live-tv--${phase}`}>
      <div className="ggp-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusAnnouncement}
      </div>

      {phase === 'waiting' ? (
        <div className="ggp-live-tv-waiting">
          <div className="ggp-live-tv-waiting-top">
            <span className="ggp-live-tv-host-pill">{hostLabel}</span>
            <div className="ggp-live-tv-controls" role="toolbar" aria-label="Live viewer controls">
              <LiveHostButton host={host} onSelect={handleHostSelect} />
              {canFullscreen ? (
                <button
                  type="button"
                  className="ggp-btn ggp-live-tv-btn"
                  aria-pressed={isFullscreen}
                  onClick={() => void toggleFullscreen()}
                >
                  <FullscreenIcon active={isFullscreen} />
                  <span>{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="ggp-live-tv-waiting-center">
            <div className="ggp-live-tv-signal" aria-hidden="true">
              <SignalIcon />
            </div>
            <h1 className="ggp-live-tv-waiting-title">Waiting for the next live match</h1>
            <p className="ggp-live-tv-waiting-sub">
              Watching {hostLabel} — the next match will appear automatically as soon as it starts.
            </p>
            <div className={`ggp-live-tv-conn${sseConnected ? ' is-connected' : ''}`}>
              <span className="ggp-live-tv-conn-dot" aria-hidden="true" />
              <span>{sseConnected ? 'Live stream connected' : 'Listening for new matches'}</span>
            </div>
            <div className="ggp-live-tv-waiting-actions">
              <Link className="ggp-btn ggp-live-tv-btn" to={`/view/${encodeURIComponent(host)}/matches/`}>
                View recent matches
              </Link>
            </div>
          </div>
        </div>
      ) : phase === 'loading' ? (
        <div className="ggp-live-tv-waiting">
          <div className="ggp-live-tv-waiting-center">
            <div className="ggp-live-tv-signal" aria-hidden="true">
              <SignalIcon />
            </div>
            <h1 className="ggp-live-tv-waiting-title">Finding a live match…</h1>
            <p className="ggp-live-tv-waiting-sub">Checking {hostLabel} for active matches.</p>
          </div>
        </div>
      ) : (
        <>
          <header className="ggp-live-tv-hud">
            <div className="ggp-live-tv-hud-top">
              <div className="ggp-live-tv-title-group">
                <h1 className="ggp-live-tv-game-title">{gameTitle}</h1>
                <div className="ggp-live-tv-meta-pills">
                  <span className="ggp-live-tv-host-pill">{hostLabel}</span>
                  {phase === 'live' ? (
                    <span className="ggp-live-tv-live-badge">
                      <span className="ggp-live-tv-live-dot" aria-hidden="true" />
                      <span>LIVE</span>
                    </span>
                  ) : match?.isAborted ? (
                    <StatusBadge tone="danger" label="Aborted" />
                  ) : (
                    <StatusBadge tone="success" label="Completed" />
                  )}
                  {sortedCandidates.length > 0 && queuePosition >= 0 ? (
                    <span className="ggp-live-tv-queue-pill">
                      {queuePosition + 1} of {sortedCandidates.length} live
                    </span>
                  ) : sortedCandidates.length > 0 ? (
                    <span className="ggp-live-tv-queue-pill">{sortedCandidates.length} live</span>
                  ) : null}
                  <span className="ggp-live-tv-moves-pill">
                    {moveCount} {moveCount === 1 ? 'move' : 'moves'}
                  </span>
                </div>
              </div>

              <div className={controlsClass} role="toolbar" aria-label="Live viewer controls">
                {showSkipButton ? (
                  <button
                    type="button"
                    className="ggp-btn ggp-live-tv-btn ggp-live-tv-btn-accent"
                    onClick={handleSkipNext}
                    title="Next live match (N / →)"
                  >
                    {phase === 'finished' ? 'Next now →' : 'Next match →'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ggp-btn ggp-live-tv-btn"
                  aria-pressed={autoAdvancePaused}
                  title="Pause or resume auto-advance (Space)"
                  onClick={toggleAutoAdvancePaused}
                >
                  {autoAdvancePaused ? 'Resume' : 'Pause'}
                </button>
                {activeKey ? (
                  <Link
                    className="ggp-btn ggp-live-tv-btn"
                    to={`/view/${encodeURIComponent(host)}/matches/${encodeURIComponent(activeKey)}/`}
                  >
                    Details
                  </Link>
                ) : null}
                <LiveHostButton host={host} onSelect={handleHostSelect} />
                <Link className="ggp-btn ggp-live-tv-btn" to={`/view/${encodeURIComponent(host)}/matches/`}>
                  Matches
                </Link>
                {canFullscreen ? (
                  <button
                    type="button"
                    className="ggp-btn ggp-live-tv-btn"
                    aria-pressed={isFullscreen}
                    title="Toggle fullscreen (F)"
                    onClick={() => void toggleFullscreen()}
                  >
                    <FullscreenIcon active={isFullscreen} />
                    <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
                  </button>
                ) : null}
              </div>
            </div>

            {displayPlayerNames.length > 0 ? (
              <div className="ggp-live-tv-players" aria-label="Players and scores">
                {displayPlayerNames.map((rawName, idx) => {
                  const name = cleanPlayerLabel(rawName, `Player ${idx + 1}`);
                  const role = resolvedRoles[idx]?.trim();
                  const score = match?.goalValues?.[idx];
                  const isWinner = Boolean(outcome?.winnerIndices.has(idx));
                  const entry =
                    showPlayerDots && isRealPlayerName(name)
                      ? isAllHosts
                        ? playerActivity.getTiltyardEntry(name)
                        : playerActivity.getEntry(name)
                      : null;
                  const pErr = errorSummary.byPlayer[idx];
                  const pErrShort = pErr && pErr.total > 0 ? formatErrorSummaryShort(pErr) : '';
                  const pErrVerbose =
                    pErr && pErr.total > 0 ? `${name}: ${formatErrorSummaryVerbose(pErr)}` : '';
                  const pErrKind =
                    pErr && pErr.illegalCount === 0 && pErr.commCount === 0 && pErr.otherCount === 0
                      ? 'timeout'
                      : 'illegal';
                  return (
                    <span
                      key={`${name}-${idx}`}
                      className={`ggp-live-tv-player${isWinner ? ' is-winner' : ''}`}
                    >
                      {entry ? (
                        <PlayerStatusDot status={entry.status} lastActiveAt={entry.lastActiveAt} size="sm" />
                      ) : null}
                      <span className="ggp-live-tv-player-name">{name}</span>
                      {role && role.toLowerCase() !== name.toLowerCase() ? (
                        <span className="ggp-live-tv-player-role">{role}</span>
                      ) : null}
                      {typeof score === 'number' ? (
                        <span className="ggp-live-tv-player-score">{score}</span>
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
              </div>
            ) : null}
          </header>

          <div className="ggp-live-tv-stage">
            {boardHtml ? (
              <div className="ggp-live-tv-board-frame">
                <SandboxedBoardFrame
                  html={boardHtml}
                  fitMode="contain"
                  title={`${gameTitle} live board`}
                />
              </div>
            ) : match && knownNoStylesheet && latestState ? (
              <div className="ggp-live-tv-fallback-card">
                <div className="ggp-live-tv-fallback-head">
                  <strong>{gameTitle}</strong>
                  <span>No visual board stylesheet — showing latest state</span>
                </div>
                <pre className="ggp-live-tv-fallback-pre">{latestState}</pre>
              </div>
            ) : (
              <div className="ggp-live-tv-loading-card">
                <p>{matchLoading ? 'Loading match board…' : 'Preparing board visualization…'}</p>
              </div>
            )}

            {phase === 'finished' && outcome ? (
              <div className={`ggp-live-tv-outcome is-${outcome.tone}`}>
                <div className="ggp-live-tv-outcome-copy">
                  <strong className="ggp-live-tv-outcome-title">{outcome.title}</strong>
                  {outcome.detail ? (
                    <span className="ggp-live-tv-outcome-detail">{outcome.detail}</span>
                  ) : null}
                </div>
                <div className="ggp-live-tv-outcome-next">
                  {nextAutoCandidate ? (
                    <>
                      <span>
                        {autoAdvancePaused
                          ? 'Auto-advance paused'
                          : nextCountdownSec > 0
                            ? `Next match in ${nextCountdownSec}s`
                            : 'Switching to next match…'}
                      </span>
                      <button
                        type="button"
                        className="ggp-btn ggp-live-tv-btn"
                        aria-pressed={autoAdvancePaused}
                        onClick={toggleAutoAdvancePaused}
                      >
                        {autoAdvancePaused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        className="ggp-btn ggp-live-tv-btn ggp-live-tv-btn-accent"
                        onClick={handleSkipNext}
                      >
                        Next now →
                      </button>
                    </>
                  ) : (
                    <span>Waiting for next live match…</span>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          <footer className="ggp-live-tv-ticker">
            {ticker ? (
              <div className="ggp-live-tv-ticker-line">
                <span className="ggp-live-tv-ticker-step">Move {ticker.stepNumber}</span>
                <span className="ggp-live-tv-ticker-entries">
                  {ticker.entries.map((entry, idx) => (
                    <span key={`${entry.actor}-${idx}`} className="ggp-live-tv-ticker-item">
                      {idx > 0 ? <span className="ggp-live-tv-ticker-sep">·</span> : null}
                      <strong className="ggp-live-tv-ticker-actor">{entry.actor}:</strong>{' '}
                      <code className="ggp-live-tv-ticker-move">{entry.move}</code>
                      {entry.errorLabel ? (
                        <span className="ggp-live-tv-ticker-err">({entry.errorLabel})</span>
                      ) : null}
                    </span>
                  ))}
                </span>
              </div>
            ) : (
              <div className="ggp-live-tv-ticker-line ggp-live-tv-ticker-muted">
                Starting position — waiting for first move
              </div>
            )}
            <span
              className={`ggp-live-tv-hint${controlsIdle ? ' is-idle' : ''}`}
              aria-hidden="true"
            >
              ←/→ Switch · Space {autoAdvancePaused ? 'Resume' : 'Pause'} · F Fullscreen
            </span>
          </footer>
        </>
      )}
    </div>
  );
}
