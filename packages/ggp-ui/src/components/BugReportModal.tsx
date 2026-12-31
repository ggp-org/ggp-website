import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent
} from 'react';
import {
  BUG_REPORT_API_ORIGIN,
  MAX_BUG_SCREENSHOTS,
  REPOSITORY_BUG_ISSUE_TYPES,
  TILTYARD_BUG_AREAS,
  WEBSITE_BUG_SECTIONS,
  buildBugReportUrl,
  formatBugReportEnvironment,
  inferBugReportRepo,
  type BugReportModalOverrides,
  type GgpBugReportRepo
} from '../bugReport.js';
import {
  BugScreenshotCancelledError,
  canCaptureTab,
  captureCurrentTabScreenshot,
  reencodeScreenshotFile,
  type AttachedBugScreenshot
} from '../bugScreenshot.js';

export interface BugReportModalContextValue {
  inProvider: boolean;
  openBugReportModal: (overrides?: BugReportModalOverrides) => void;
}

export const BugReportModalContext = createContext<BugReportModalContextValue>({
  inProvider: false,
  openBugReportModal: () => {}
});

export function useBugReportModal() {
  return useContext(BugReportModalContext);
}

export interface BugReportModalProps {
  open: boolean;
  onClose: () => void;
  defaultRepo?: GgpBugReportRepo;
  getDefaultFields?: () => Record<string, string | undefined>;
  overrides?: BugReportModalOverrides | null;
  apiBaseUrl?: string;
}

interface CreatedIssueResult {
  issueNumber: number;
  issueUrl: string;
  repo: string;
  screenshotCount: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveApiBaseUrl(explicit?: string): string {
  if (explicit && explicit.trim()) {
    return explicit.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'tiltyard.ggp.org') {
      return window.location.origin;
    }
  }
  return BUG_REPORT_API_ORIGIN;
}

function CameraIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

export function BugReportModal({
  open,
  onClose,
  defaultRepo,
  getDefaultFields,
  overrides,
  apiBaseUrl
}: BugReportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const whatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const capturingRef = useRef(false);
  const wasOpenRef = useRef(false);

  const titleId = useId();
  const whatId = useId();
  const summaryId = useId();
  const sectionId = useId();
  const gameId = useId();
  const issueTypeId = useId();
  const areaId = useId();
  const subjectId = useId();
  const expectedId = useId();
  const stepsId = useId();
  const pageUrlId = useId();
  const envId = useId();
  const emailId = useId();
  const emailHelpId = useId();
  const shotHintId = useId();

  const [repo, setRepo] = useState<GgpBugReportRepo>(() => overrides?.repo ?? defaultRepo ?? inferBugReportRepo());
  const [title, setTitle] = useState('');
  const [whatHappened, setWhatHappened] = useState('');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [steps, setSteps] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [environment, setEnvironment] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [section, setSection] = useState('');
  const [game, setGame] = useState('');
  const [issueType, setIssueType] = useState('');
  const [area, setArea] = useState('');
  const [subject, setSubject] = useState('');

  const [screenshots, setScreenshots] = useState<AttachedBugScreenshot[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [attachError, setAttachError] = useState('');

  const [challengeToken, setChallengeToken] = useState('');
  const [serviceConfigured, setServiceConfigured] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [unconfiguredFallback, setUnconfiguredFallback] = useState(false);
  const [createdIssue, setCreatedIssue] = useState<CreatedIssueResult | null>(null);

  const apiBase = resolveApiBaseUrl(apiBaseUrl);
  const supportsTabCapture = canCaptureTab();

  const fetchChallenge = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/bug-reports/challenge`, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!res.ok) {
        setChallengeToken('');
        setServiceConfigured(null);
        return null;
      }
      const data = (await res.json()) as { token?: string; configured?: boolean };
      const token = typeof data.token === 'string' ? data.token : '';
      setChallengeToken(token);
      if (typeof data.configured === 'boolean') {
        setServiceConfigured(data.configured);
        setUnconfiguredFallback(!data.configured);
      }
      return token;
    } catch {
      setChallengeToken('');
      setServiceConfigured(null);
      return null;
    }
  }, [apiBase]);

  const initializeForm = useCallback(() => {
    const resolvedRepo = overrides?.repo ?? defaultRepo ?? inferBugReportRepo();
    const baseFields = getDefaultFields?.() ?? {};
    const mergedFields: Record<string, string | undefined> = {
      ...baseFields,
      ...(overrides?.fields ?? {})
    };

    setRepo(resolvedRepo);
    setTitle(overrides?.title ?? '');
    setWhatHappened(overrides?.whatHappened ?? '');
    setExpectedBehavior('');
    setSteps('');
    setPageUrl(typeof window !== 'undefined' ? window.location.href : '');
    setEnvironment(formatBugReportEnvironment());
    setContactEmail('');
    setHoneypot('');

    setSection(mergedFields.section ?? '');
    setGame(mergedFields.game ?? '');
    setIssueType(mergedFields.issue_type ?? '');
    setArea(mergedFields.area ?? '');
    setSubject(mergedFields.subject ?? '');

    setScreenshots([]);
    setDragActive(false);
    setAttachError('');
    setSubmitError('');
    setUnconfiguredFallback(false);
    setCreatedIssue(null);
    setChallengeToken('');
    setServiceConfigured(null);
  }, [defaultRepo, getDefaultFields, overrides]);

  // Open / close native modal <dialog>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      initializeForm();
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
      void fetchChallenge();
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
    }
  }, [open, initializeForm, fetchChallenge]);

  // Safari fallback for <dialog closedby="any"> light-dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const currentFields = useCallback((): Record<string, string | undefined> => {
    if (repo === 'ggp-org/ggp-repository') {
      return { game, issue_type: issueType };
    }
    if (repo === 'ggp-org/ggp-tiltyard') {
      return { area, subject };
    }
    return { section };
  }, [repo, section, game, issueType, area, subject]);

  const directGithubHref = buildBugReportUrl({
    repo,
    pageUrl: pageUrl || undefined,
    environment: environment || undefined,
    whatHappened: whatHappened || undefined,
    fields: currentFields()
  });

  const appendFiles = useCallback(async (files: File[] | Blob[]) => {
    if (files.length === 0) return;
    setAttachError('');
    setAttaching(true);
    try {
      const remaining = MAX_BUG_SCREENSHOTS - screenshots.length;
      if (remaining <= 0) {
        setAttachError(`You can attach up to ${MAX_BUG_SCREENSHOTS} screenshots.`);
        return;
      }
      const batch = files.slice(0, remaining);
      const added: AttachedBugScreenshot[] = [];
      const errors: string[] = [];
      for (const file of batch) {
        try {
          const processed = await reencodeScreenshotFile(file);
          added.push(processed);
        } catch (err) {
          errors.push(err instanceof Error ? err.message : 'Could not attach image.');
        }
      }
      if (added.length > 0) {
        setScreenshots((prev) => [...prev, ...added].slice(0, MAX_BUG_SCREENSHOTS));
      }
      if (files.length > remaining) {
        errors.push(`Only ${MAX_BUG_SCREENSHOTS} screenshots can be attached at a time.`);
      }
      if (errors.length > 0) {
        setAttachError(errors[0] ?? 'Could not attach image.');
      }
    } finally {
      setAttaching(false);
    }
  }, [screenshots.length]);

  const handleCapturePage = async () => {
    const dialog = dialogRef.current;
    if (!dialog || screenshots.length >= MAX_BUG_SCREENSHOTS) {
      setAttachError(`You can attach up to ${MAX_BUG_SCREENSHOTS} screenshots.`);
      return;
    }

    setAttachError('');
    setCapturing(true);
    capturingRef.current = true;

    try {
      if (dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.setTimeout(resolve, 180);
          });
        });
      });

      const shot = await captureCurrentTabScreenshot();
      setScreenshots((prev) => [...prev, shot].slice(0, MAX_BUG_SCREENSHOTS));
    } catch (err) {
      if (!(err instanceof BugScreenshotCancelledError)) {
        setAttachError(err instanceof Error ? err.message : 'Unable to capture the page.');
      }
    } finally {
      if (wasOpenRef.current && !dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
      capturingRef.current = false;
      setCapturing(false);
    }
  };

  const handleRemoveScreenshot = (id: string) => {
    setScreenshots((prev) => prev.filter((shot) => shot.id !== id));
    setAttachError('');
  };

  const handlePaste = (e: ClipboardEvent<HTMLDialogElement>) => {
    if (createdIssue) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void appendFiles(imageFiles);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      void appendFiles(files);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError('');

    const trimmedWhat = whatHappened.trim();
    if (trimmedWhat.length < 5) {
      setSubmitError('Please describe what happened (at least 5 characters).');
      whatInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      let token = challengeToken;
      if (!token) {
        token = (await fetchChallenge()) ?? '';
      }

      const payload = {
        repo,
        title: title.trim(),
        whatHappened: trimmedWhat,
        expectedBehavior: expectedBehavior.trim(),
        steps: steps.trim(),
        pageUrl: pageUrl.trim(),
        environment: environment.trim(),
        contactEmail: contactEmail.trim(),
        fields: currentFields(),
        challengeToken: token,
        website: honeypot
      };

      const formData = new FormData();
      formData.append('payload', JSON.stringify(payload));
      for (const shot of screenshots) {
        formData.append('screenshots', shot.blob, shot.name);
      }

      const res = await fetch(`${apiBase}/api/bug-reports`, {
        method: 'POST',
        body: formData,
        credentials: 'omit'
      });

      const data = (await res.json().catch(() => ({}))) as {
        issueNumber?: number;
        issueUrl?: string;
        repo?: string;
        screenshotCount?: number;
        errorCode?: string;
        error?: string;
      };

      if (res.ok && data.issueUrl) {
        setCreatedIssue({
          issueNumber: data.issueNumber ?? 0,
          issueUrl: data.issueUrl,
          repo: data.repo ?? repo,
          screenshotCount: data.screenshotCount ?? screenshots.length
        });
        return;
      }

      if (res.status === 503 && data.errorCode === 'github_not_configured') {
        setUnconfiguredFallback(true);
        setServiceConfigured(false);
        setSubmitError(
          data.error || 'Direct submission is not configured yet. Use the GitHub link below to file this report.'
        );
        return;
      }

      if (data.errorCode === 'challenge_expired' || data.errorCode === 'invalid_challenge') {
        void fetchChallenge();
      }

      setSubmitError(data.error || 'Could not submit your bug report. Please try again.');
    } catch {
      setSubmitError('Network error while submitting your bug report. You can also open it directly on GitHub.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseClick = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') {
      dialog.close();
    } else {
      onClose();
    }
  };

  const handleFileAnother = () => {
    initializeForm();
    void fetchChallenge();
  };

  const repoShort = repo.split('/')[1] || repo;

  return (
    <dialog
      ref={dialogRef}
      className="ggp-bug-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onPaste={handlePaste}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) dialog.returnValue = '';
        if (capturingRef.current) return;
        wasOpenRef.current = false;
        onClose();
      }}
    >
      <div className="ggp-bug-dialog-inner">
        <div className="ggp-auth-dialog-head">
          <h2 id={titleId} className="ggp-bug-dialog-title">
            File a bug
          </h2>
          <button
            type="button"
            className="ggp-auth-dialog-close"
            aria-label="Close bug report dialog"
            onClick={handleCloseClick}
          >
            ×
          </button>
        </div>

        {createdIssue ? (
          <div className="ggp-bug-success" role="status">
            <p className="ggp-bug-success-title">
              Thanks! Your bug report was submitted to <strong>{createdIssue.repo}</strong>.
            </p>
            <p className="ggp-bug-success-meta">
              {createdIssue.screenshotCount > 0
                ? `Attached ${createdIssue.screenshotCount} screenshot${createdIssue.screenshotCount === 1 ? '' : 's'}.`
                : 'No screenshots attached.'}
            </p>
            <div className="ggp-bug-actions">
              {createdIssue.issueUrl.startsWith('https://github.com/') && (
                <a
                  className="ggp-btn ggp-btn-primary"
                  href={createdIssue.issueUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View issue #{createdIssue.issueNumber} on GitHub
                </a>
              )}
              <button type="button" className="ggp-btn" onClick={handleFileAnother}>
                File another
              </button>
              <button type="button" className="ggp-btn" onClick={handleCloseClick}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="ggp-auth-dialog-note ggp-bug-subtitle">
              No GitHub account required — reports go straight to <code>{repoShort}</code>. Prefer GitHub?{' '}
              <a href={directGithubHref} target="_blank" rel="noopener noreferrer">
                Open directly on GitHub
              </a>
              .
            </p>

            {(unconfiguredFallback || serviceConfigured === false) && (
              <div className="ggp-auth-alert ggp-bug-fallback-banner" role="status">
                <span>
                  Direct in-app submission is not enabled yet. Your details are ready to submit via GitHub:
                </span>{' '}
                <a href={directGithubHref} target="_blank" rel="noopener noreferrer">
                  Open prefilled issue on GitHub
                </a>
              </div>
            )}

            {submitError && (
              <div className="ggp-auth-alert ggp-auth-alert-error" role="alert">
                {submitError}
              </div>
            )}

            <form className="ggp-bug-form" onSubmit={(e) => void handleSubmit(e)}>
              <input
                type="text"
                name="website"
                tabIndex={-1}
                aria-hidden="true"
                autoComplete="off"
                className="ggp-sr-only"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />

              <div className="ggp-bug-field">
                <label htmlFor={whatId}>
                  What happened? <span aria-hidden="true">*</span>
                </label>
                <textarea
                  ref={whatInputRef}
                  id={whatId}
                  name="what_happened"
                  rows={4}
                  required
                  minLength={5}
                  maxLength={4000}
                  autoFocus
                  placeholder="Describe what went wrong."
                  value={whatHappened}
                  onChange={(e) => setWhatHappened(e.target.value)}
                />
              </div>

              <div className="ggp-bug-field">
                <label htmlFor={summaryId}>Summary (optional)</label>
                <input
                  id={summaryId}
                  name="title"
                  type="text"
                  maxLength={140}
                  placeholder="Short title for the issue"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              {repo === 'ggp-org/ggp-website' && (
                <div className="ggp-bug-field">
                  <label htmlFor={sectionId}>Section</label>
                  <select
                    id={sectionId}
                    name="section"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                  >
                    <option value="">Select a section…</option>
                    {WEBSITE_BUG_SECTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {repo === 'ggp-org/ggp-repository' && (
                <div className="ggp-bug-row">
                  <div className="ggp-bug-field">
                    <label htmlFor={gameId}>Game / Collection</label>
                    <input
                      id={gameId}
                      name="game"
                      type="text"
                      maxLength={200}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="e.g., base / tictactoe"
                      value={game}
                      onChange={(e) => setGame(e.target.value)}
                    />
                  </div>
                  <div className="ggp-bug-field">
                    <label htmlFor={issueTypeId}>Issue type</label>
                    <select
                      id={issueTypeId}
                      name="issue_type"
                      value={issueType}
                      onChange={(e) => setIssueType(e.target.value)}
                    >
                      <option value="">Select type…</option>
                      {REPOSITORY_BUG_ISSUE_TYPES.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {repo === 'ggp-org/ggp-tiltyard' && (
                <div className="ggp-bug-row">
                  <div className="ggp-bug-field">
                    <label htmlFor={areaId}>Area</label>
                    <select
                      id={areaId}
                      name="area"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                    >
                      <option value="">Select area…</option>
                      {TILTYARD_BUG_AREAS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="ggp-bug-field">
                    <label htmlFor={subjectId}>Match ID / Player / Tournament</label>
                    <input
                      id={subjectId}
                      name="subject"
                      type="text"
                      maxLength={200}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="Optional identifier"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="ggp-bug-field">
                <span className="ggp-bug-label-text">
                  Screenshots (optional, up to {MAX_BUG_SCREENSHOTS})
                </span>
                <div
                  className={`ggp-bug-dropzone${dragActive ? ' is-drag-active' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                >
                  <div className="ggp-bug-shot-controls">
                    {supportsTabCapture && (
                      <button
                        type="button"
                        className="ggp-btn ggp-bug-shot-btn"
                        disabled={capturing || attaching || screenshots.length >= MAX_BUG_SCREENSHOTS}
                        onClick={() => void handleCapturePage()}
                      >
                        <CameraIcon />
                        <span>{capturing ? 'Capturing…' : 'Capture page'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="ggp-btn ggp-bug-shot-btn"
                      disabled={attaching || capturing || screenshots.length >= MAX_BUG_SCREENSHOTS}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <UploadIcon />
                      <span>{attaching ? 'Processing…' : 'Upload image'}</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="ggp-sr-only"
                      aria-describedby={shotHintId}
                      onChange={(e) => {
                        const list = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        if (list.length > 0) {
                          void appendFiles(list);
                        }
                      }}
                    />
                  </div>
                  <p id={shotHintId} className="ggp-bug-hint">
                    PNG, JPEG, or WebP up to 5 MB each. Drag &amp; drop or paste an image anytime.
                  </p>

                  {screenshots.length > 0 && (
                    <ul className="ggp-bug-thumbs" aria-label="Attached screenshots">
                      {screenshots.map((shot) => (
                        <li key={shot.id} className="ggp-bug-thumb">
                          <img src={shot.previewDataUrl} alt={shot.name} className="ggp-bug-thumb-img" />
                          <div className="ggp-bug-thumb-meta">
                            <span className="ggp-bug-thumb-name" title={shot.name}>
                              {shot.name}
                            </span>
                            <span className="ggp-bug-thumb-size">{formatBytes(shot.sizeBytes)}</span>
                          </div>
                          <button
                            type="button"
                            className="ggp-bug-thumb-remove"
                            aria-label={`Remove ${shot.name}`}
                            onClick={() => handleRemoveScreenshot(shot.id)}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {attachError && (
                  <p className="ggp-bug-field-error" role="alert">
                    {attachError}
                  </p>
                )}
              </div>

              <details className="ggp-bug-details">
                <summary>More details (expected behavior, steps, page URL)</summary>
                <div className="ggp-bug-details-body">
                  <div className="ggp-bug-field">
                    <label htmlFor={expectedId}>Expected behavior</label>
                    <textarea
                      id={expectedId}
                      name="expected_behavior"
                      rows={2}
                      maxLength={2000}
                      placeholder="What did you expect to happen?"
                      value={expectedBehavior}
                      onChange={(e) => setExpectedBehavior(e.target.value)}
                    />
                  </div>
                  <div className="ggp-bug-field">
                    <label htmlFor={stepsId}>Steps to reproduce</label>
                    <textarea
                      id={stepsId}
                      name="steps"
                      rows={3}
                      maxLength={2000}
                      placeholder={'1. Go to …\n2. Click on …\n3. See error'}
                      value={steps}
                      onChange={(e) => setSteps(e.target.value)}
                    />
                  </div>
                  <div className="ggp-bug-field">
                    <label htmlFor={pageUrlId}>Page URL</label>
                    <input
                      id={pageUrlId}
                      name="page_url"
                      type="url"
                      maxLength={500}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={pageUrl}
                      onChange={(e) => setPageUrl(e.target.value)}
                    />
                  </div>
                  <div className="ggp-bug-field">
                    <label htmlFor={envId}>Browser / Device</label>
                    <input
                      id={envId}
                      name="environment"
                      type="text"
                      maxLength={200}
                      value={environment}
                      onChange={(e) => setEnvironment(e.target.value)}
                    />
                  </div>
                </div>
              </details>

              <div className="ggp-bug-field">
                <label htmlFor={emailId}>Contact email (optional)</label>
                <input
                  id={emailId}
                  name="contact_email"
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby={emailHelpId}
                  placeholder="you@example.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
                <span id={emailHelpId} className="ggp-bug-hint">
                  Stored privately for follow-up only — never posted publicly on GitHub.
                </span>
              </div>

              <div className="ggp-bug-actions">
                <button
                  type="submit"
                  className="ggp-btn ggp-btn-primary ggp-bug-submit-btn"
                  disabled={submitting || capturing || attaching}
                >
                  {submitting ? 'Submitting…' : 'Submit bug report'}
                </button>
                <button type="button" className="ggp-btn" onClick={handleCloseClick}>
                  Cancel
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}
