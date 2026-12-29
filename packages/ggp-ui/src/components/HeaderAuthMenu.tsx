import type { FormEvent } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useGgpAuth } from '../auth/GgpAuthContext.js';

export interface HeaderAuthMenuProps {
  onNavigate?: (href: string) => boolean;
}

type AuthModalMode = 'signin' | 'signup' | 'reset';

function UserIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function getInitials(displayName: string, email: string): string {
  const source = (displayName || email || '?').trim();
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function HeaderAuthMenu({ onNavigate }: HeaderAuthMenuProps) {
  const auth = useGgpAuth();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const popoverId = useId();

  const [mode, setMode] = useState<AuthModalMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [fallbackPopoverOpen, setFallbackPopoverOpen] = useState(false);

  const supportsPopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  useEffect(() => {
    setAvatarFailed(false);
  }, [auth.user?.photoURL]);

  // Sync native modal <dialog> with context signInModalOpen
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (auth.signInModalOpen) {
      setErrorMsg('');
      setStatusMsg('');
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else if (!dialog.open) {
        dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [auth.signInModalOpen]);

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

  // Fallback outside-click close when Popover API is unavailable
  useEffect(() => {
    if (supportsPopover || !fallbackPopoverOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const pop = popoverRef.current;
      if (pop && !pop.contains(e.target as Node)) {
        setFallbackPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFallbackPopoverOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [supportsPopover, fallbackPopoverOpen]);

  if (!auth.inProvider || !auth.authEnabled) {
    return null;
  }

  const closePopover = () => {
    const pop = popoverRef.current;
    if (supportsPopover && pop) {
      try {
        if (pop.matches(':popover-open')) {
          (pop as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
        }
      } catch {
        // Ignore if detached
      }
    }
    setFallbackPopoverOpen(false);
  };

  const handleLinkNav = (href: string, e: React.MouseEvent<HTMLAnchorElement>) => {
    closePopover();
    if (onNavigate?.(href)) {
      e.preventDefault();
    }
  };

  const handleGoogleClick = async () => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await auth.signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (mode === 'signin') {
        await auth.signInWithEmail(email, password);
        setPassword('');
      } else if (mode === 'signup') {
        await auth.signUpWithEmail(email, password, displayName);
        setPassword('');
      } else {
        await auth.sendPasswordReset(email);
        setStatusMsg('Password reset email sent. Check your inbox.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerify = async () => {
    setVerifyFeedback('');
    try {
      await auth.resendVerificationEmail();
      setVerifyFeedback('Verification email sent.');
    } catch (err) {
      setVerifyFeedback(err instanceof Error ? err.message : 'Could not send email.');
    }
  };

  const handleSignOut = async () => {
    closePopover();
    await auth.signOut();
  };

  const dialogTitle =
    mode === 'signup'
      ? 'Create a GGP.org account'
      : mode === 'reset'
        ? 'Reset your password'
        : 'Sign in to GGP.org';

  return (
    <div className="ggp-auth-control">
      {auth.user ? (
        <>
          <button
            type="button"
            className="ggp-auth-avatar-btn"
            popoverTarget={supportsPopover ? popoverId : undefined}
            aria-label={`Account menu for ${auth.user.displayName || auth.user.email}`}
            title={auth.user.displayName || auth.user.email}
            onClick={
              supportsPopover
                ? undefined
                : (e) => {
                    e.stopPropagation();
                    setFallbackPopoverOpen((prev) => !prev);
                  }
            }
          >
            {auth.user.photoURL && !avatarFailed ? (
              <img
                src={auth.user.photoURL}
                alt=""
                className="ggp-auth-avatar-img"
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span className="ggp-auth-avatar-initials" aria-hidden="true">
                {getInitials(auth.user.displayName, auth.user.email)}
              </span>
            )}
            {auth.user.isAdmin && <span className="ggp-auth-admin-dot" aria-hidden="true" />}
          </button>

          <div
            ref={popoverRef}
            id={popoverId}
            className="ggp-auth-popover"
            {...(supportsPopover ? { popover: 'auto' as const } : {})}
            data-open={!supportsPopover && fallbackPopoverOpen ? 'true' : undefined}
            hidden={!supportsPopover && !fallbackPopoverOpen ? true : undefined}
          >
            <div className="ggp-auth-popover-header">
              <div className="ggp-auth-popover-name">
                <span>{auth.user.displayName}</span>
                {auth.user.isAdmin && <span className="ggp-auth-admin-pill">Admin</span>}
              </div>
              <div className="ggp-auth-popover-email">{auth.user.email}</div>
            </div>

            {!auth.user.emailVerified && !auth.user.isAdmin && (
              <div className="ggp-auth-verify-box">
                <p>Verify your email to register or edit players.</p>
                <button
                  type="button"
                  className="ggp-auth-popover-link ggp-auth-verify-btn"
                  onClick={() => void handleResendVerify()}
                >
                  Resend verification email
                </button>
                {verifyFeedback && <div className="ggp-auth-verify-note">{verifyFeedback}</div>}
              </div>
            )}

            <div className="ggp-auth-popover-actions">
              <a
                href="https://tiltyard.ggp.org/#players&mine=1"
                className="ggp-auth-popover-link"
                onClick={(e) => handleLinkNav('https://tiltyard.ggp.org/#players&mine=1', e)}
              >
                My Players
              </a>
              <a
                href="https://tiltyard.ggp.org/#tournaments"
                className="ggp-auth-popover-link"
                onClick={(e) => handleLinkNav('https://tiltyard.ggp.org/#tournaments', e)}
              >
                Tournaments
              </a>
              {auth.user.isAdmin && (
                <a
                  href="https://tiltyard.ggp.org/#admin"
                  className="ggp-auth-popover-link"
                  onClick={(e) => handleLinkNav('https://tiltyard.ggp.org/#admin', e)}
                >
                  Admin Console
                </a>
              )}
              <hr className="ggp-auth-popover-sep" />
              <button
                type="button"
                className="ggp-auth-popover-link ggp-auth-signout-btn"
                onClick={() => void handleSignOut()}
              >
                Sign out
              </button>
            </div>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="ggp-auth-trigger"
          onClick={auth.openSignInModal}
          aria-label="Sign in"
          title="Sign in"
        >
          <UserIcon />
          <span className="ggp-auth-label">Sign in</span>
        </button>
      )}

      <dialog
        ref={dialogRef}
        className="ggp-auth-dialog"
        aria-labelledby={titleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => {
          const dialog = dialogRef.current;
          if (dialog) dialog.returnValue = '';
          auth.closeSignInModal();
        }}
      >
        <div className="ggp-auth-dialog-inner">
          <div className="ggp-auth-dialog-head">
            <h2 id={titleId} className="ggp-auth-dialog-title">
              {dialogTitle}
            </h2>
            <button
              type="button"
              className="ggp-auth-dialog-close"
              aria-label="Close sign-in dialog"
              onClick={auth.closeSignInModal}
            >
              ×
            </button>
          </div>

          <p className="ggp-auth-dialog-note">
            Sign-in is optional for browsing and casual play. Sign in to register or manage Tiltyard players.
          </p>

          {errorMsg && (
            <div className="ggp-auth-alert ggp-auth-alert-error" role="alert">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="ggp-auth-alert ggp-auth-alert-ok" role="status">
              {statusMsg}
            </div>
          )}

          {auth.openInBrowserUrl && (
            <a
              href={auth.openInBrowserUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ggp-auth-open-browser"
            >
              Open in Browser to Sign In
            </a>
          )}

          {mode !== 'reset' && auth.providers.includes('google') && (
            <>
              <button
                type="button"
                className="ggp-auth-google-btn"
                disabled={busy}
                autoFocus
                onClick={() => void handleGoogleClick()}
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>
              <div className="ggp-auth-divider">
                <span>or</span>
              </div>
            </>
          )}

          {auth.providers.includes('password') && (
            <form className="ggp-auth-form" onSubmit={(e) => void handleFormSubmit(e)}>
              {mode === 'signup' && (
                <div className="ggp-auth-field">
                  <label htmlFor="ggp-auth-name">Display name (optional)</label>
                  <input
                    id="ggp-auth-name"
                    type="text"
                    value={displayName}
                    autoComplete="name"
                    maxLength={80}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
              )}

              <div className="ggp-auth-field">
                <label htmlFor="ggp-auth-email">Email</label>
                <input
                  id="ggp-auth-email"
                  type="email"
                  required
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {mode !== 'reset' && (
                <div className="ggp-auth-field">
                  <label htmlFor="ggp-auth-password">Password</label>
                  <input
                    id="ggp-auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              )}

              <button type="submit" className="ggp-auth-submit-btn" disabled={busy}>
                {busy
                  ? 'Please wait…'
                  : mode === 'signup'
                    ? 'Create account'
                    : mode === 'reset'
                      ? 'Send reset link'
                      : 'Sign in with email'}
              </button>

              <div className="ggp-auth-mode-links">
                {mode === 'signin' && (
                  <>
                    <button
                      type="button"
                      className="ggp-auth-text-btn"
                      onClick={() => {
                        setMode('signup');
                        setErrorMsg('');
                        setStatusMsg('');
                      }}
                    >
                      Create account
                    </button>
                    <button
                      type="button"
                      className="ggp-auth-text-btn"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg('');
                        setStatusMsg('');
                      }}
                    >
                      Forgot password?
                    </button>
                  </>
                )}
                {mode !== 'signin' && (
                  <button
                    type="button"
                    className="ggp-auth-text-btn"
                    onClick={() => {
                      setMode('signin');
                      setErrorMsg('');
                      setStatusMsg('');
                    }}
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </dialog>
    </div>
  );
}
