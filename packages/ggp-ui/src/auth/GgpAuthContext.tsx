import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  emailPasswordSignIn,
  emailPasswordSignUp,
  getCurrentIdToken,
  loadIdentitySdk,
  popupGoogleSignIn,
  resendCurrentUserVerification,
  resetPasswordByEmail,
  signOutIdentity,
  subscribeAuthState,
  type IdentitySdkConfig,
  type IdentitySdkUser
} from './identitySdk.js';

export interface GgpAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoURL: string;
  isAdmin: boolean;
  providerId: string;
}

export interface GgpAuthContextValue {
  inProvider: boolean;
  authEnabled: boolean;
  loading: boolean;
  providers: string[];
  user: GgpAuthUser | null;
  signInModalOpen: boolean;
  apiBaseUrl: string;
  openInBrowserUrl: string | null;
  openSignInModal: () => void;
  closeSignInModal: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  refreshSession: () => Promise<void>;
}

const DEFAULT_AUTH_CONTEXT: GgpAuthContextValue = {
  inProvider: false,
  authEnabled: false,
  loading: false,
  providers: [],
  user: null,
  signInModalOpen: false,
  apiBaseUrl: 'https://tiltyard.ggp.org',
  openInBrowserUrl: null,
  openSignInModal: () => {},
  closeSignInModal: () => {},
  signInWithGoogle: async () => {
    throw new Error('Sign-in is not available in this view.');
  },
  signInWithEmail: async () => {
    throw new Error('Sign-in is not available in this view.');
  },
  signUpWithEmail: async () => {
    throw new Error('Sign-in is not available in this view.');
  },
  sendPasswordReset: async () => {
    throw new Error('Sign-in is not available in this view.');
  },
  resendVerificationEmail: async () => {
    throw new Error('Sign-in is not available in this view.');
  },
  signOut: async () => {},
  getIdToken: async () => null,
  refreshSession: async () => {}
};

const GgpAuthContext = createContext<GgpAuthContextValue>(DEFAULT_AUTH_CONTEXT);

export function useGgpAuth(): GgpAuthContextValue {
  return useContext(GgpAuthContext);
}

interface AuthConfigResponse {
  enabled?: boolean;
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  appId?: string;
  providers?: string[];
}

interface LoginStatusResponse {
  loggedIn?: boolean;
  sessionId?: string;
  userId?: string;
  emailAddress?: string;
  emailVerified?: boolean;
  isAdmin?: boolean;
  displayName?: string;
  photoURL?: string;
  providerId?: string;
}

const SSO_SYNC_STORAGE_KEY = 'ggp-sso-synced-uid';
const SSO_LOCAL_HINT_KEY = 'ggp-local-auth-hint';
const SSO_EVENT_STORAGE_KEY = 'ggp-sso-event';
const AUTH_CONFIG_CACHE_KEY = 'ggp-auth-cfg-v1';
const AUTH_USER_CACHE_KEY = 'ggp-auth-user-v1';
const AUTH_CONFIG_TTL_MS = 300_000;

type CookieSessionResult =
  | { status: 'authenticated'; user: GgpAuthUser }
  | { status: 'unauthenticated' }
  | { status: 'error' };

function isProductionGgpHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return h === 'ggp.org' || h.endsWith('.ggp.org');
}

function readSyncedUid(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(SSO_SYNC_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeSyncedUid(uid: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (uid) {
      window.localStorage.setItem(SSO_SYNC_STORAGE_KEY, uid);
    } else {
      window.localStorage.removeItem(SSO_SYNC_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

function readLocalAuthHint(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(SSO_LOCAL_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeLocalAuthHint(active: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (active) {
      window.localStorage.setItem(SSO_LOCAL_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SSO_LOCAL_HINT_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

function readCachedAuthConfig(base: string): AuthConfigResponse | null {
  if (!isProductionGgpHost()) return null;
  try {
    const raw = window.sessionStorage?.getItem(`${AUTH_CONFIG_CACHE_KEY}:${base}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: AuthConfigResponse };
    if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > AUTH_CONFIG_TTL_MS) {
      return null;
    }
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

function writeCachedAuthConfig(base: string, data: AuthConfigResponse): void {
  if (!isProductionGgpHost()) return;
  try {
    window.sessionStorage?.setItem(
      `${AUTH_CONFIG_CACHE_KEY}:${base}`,
      JSON.stringify({ savedAt: Date.now(), data })
    );
  } catch {
    // Ignore quota/storage errors
  }
}

function readCachedAuthUser(base: string): GgpAuthUser | null {
  if (!isProductionGgpHost()) return null;
  try {
    const raw = window.sessionStorage?.getItem(`${AUTH_USER_CACHE_KEY}:${base}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GgpAuthUser;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedAuthUser(base: string, user: GgpAuthUser | null): void {
  if (!isProductionGgpHost()) return;
  try {
    const key = `${AUTH_USER_CACHE_KEY}:${base}`;
    if (user) {
      window.sessionStorage?.setItem(key, JSON.stringify(user));
    } else {
      window.sessionStorage?.removeItem(key);
    }
  } catch {
    // Ignore quota/storage errors
  }
}

function broadcastAuthChange(kind: 'login' | 'logout'): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SSO_EVENT_STORAGE_KEY, `${kind}:${Date.now()}`);
  } catch {
    // Ignore restricted storage environments
  }
}

function userFromRawIdentity(raw: IdentitySdkUser): GgpAuthUser {
  const email = raw.email ?? '';
  const primaryProvider = raw.providerData?.[0]?.providerId ?? 'password';
  return {
    uid: raw.uid,
    email,
    emailVerified: raw.emailVerified,
    displayName: raw.displayName || email.split('@')[0] || 'User',
    photoURL: raw.photoURL || '',
    isAdmin: false,
    providerId: primaryProvider
  };
}

function userFromLoginStatus(data: LoginStatusResponse | null | undefined): GgpAuthUser | null {
  if (!data || data.loggedIn !== true || typeof data.userId !== 'string' || !data.userId.trim()) {
    return null;
  }
  const email = typeof data.emailAddress === 'string' ? data.emailAddress : '';
  const fallbackName = email ? email.split('@')[0] || 'User' : 'User';
  return {
    uid: data.userId.trim(),
    email,
    emailVerified: Boolean(data.emailVerified),
    displayName: (typeof data.displayName === 'string' && data.displayName.trim()) || fallbackName,
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
    isAdmin: Boolean(data.isAdmin),
    providerId:
      (typeof data.providerId === 'string' && data.providerId.trim()) || 'google.com'
  };
}

function defaultApiBaseUrl(): string {
  if (typeof window === 'undefined') return 'https://tiltyard.ggp.org';
  const host = window.location.hostname.toLowerCase();
  if (host === 'tiltyard.ggp.org') return '';
  return 'https://tiltyard.ggp.org';
}

function formatAuthError(err: unknown): { message: string; showOpenInBrowser: boolean } {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  switch (code) {
    case 'auth/popup-blocked':
      return {
        message: 'Sign-in popup was blocked by your browser. Allow popups or open in a new tab.',
        showOpenInBrowser: true
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        message: 'Sign-in window was closed before completing.',
        showOpenInBrowser: true
      };
    case 'auth/unauthorized-domain':
      return {
        message: 'This domain is not yet authorized for sign-in.',
        showOpenInBrowser: true
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'Incorrect email address or password.', showOpenInBrowser: false };
    case 'auth/email-already-in-use':
      return { message: 'An account with this email address already exists.', showOpenInBrowser: false };
    case 'auth/weak-password':
      return { message: 'Password must be at least 6 characters.', showOpenInBrowser: false };
    case 'auth/invalid-email':
      return { message: 'Please enter a valid email address.', showOpenInBrowser: false };
    case 'auth/too-many-requests':
      return { message: 'Too many attempts. Please wait a moment and try again.', showOpenInBrowser: false };
    default: {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      return { message: msg, showOpenInBrowser: false };
    }
  }
}

export interface GgpAuthProviderProps {
  apiBaseUrl?: string;
  children: ReactNode;
}

export function GgpAuthProvider({ apiBaseUrl, children }: GgpAuthProviderProps) {
  const resolvedBase = apiBaseUrl !== undefined ? apiBaseUrl : defaultApiBaseUrl();
  const [sdkConfig, setSdkConfig] = useState<IdentitySdkConfig | null>(null);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<GgpAuthUser | null>(() => readCachedAuthUser(resolvedBase));
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [openInBrowserUrl, setOpenInBrowserUrl] = useState<string | null>(null);

  const sdkConfigRef = useRef<IdentitySdkConfig | null>(null);
  const rawUserRef = useRef<IdentitySdkUser | null>(null);
  const cookieSessionRef = useRef<GgpAuthUser | null>(null);
  const cookieVerifiedRef = useRef(false);
  const signingInRef = useRef(false);
  const signingOutRef = useRef(false);
  sdkConfigRef.current = sdkConfig;

  const applyUser = useCallback(
    (next: GgpAuthUser | null) => {
      writeCachedAuthUser(resolvedBase, next);
      setUser(next);
    },
    [resolvedBase]
  );

  const fetchCookieSession = useCallback(async (): Promise<CookieSessionResult> => {
    try {
      const res = await fetch(`${resolvedBase}/data/login`, {
        credentials: 'include',
        cache: 'no-store'
      });
      if (!res.ok) return { status: 'error' };
      const data = (await res.json()) as LoginStatusResponse;
      if (data && data.loggedIn === true) {
        const parsed = userFromLoginStatus(data);
        return parsed ? { status: 'authenticated', user: parsed } : { status: 'error' };
      }
      if (data && data.loggedIn === false) {
        return { status: 'unauthenticated' };
      }
      return { status: 'error' };
    } catch {
      return { status: 'error' };
    }
  }, [resolvedBase]);

  const establishSsoSession = useCallback(
    async (raw: IdentitySdkUser): Promise<GgpAuthUser> => {
      rawUserRef.current = raw;
      writeLocalAuthHint(true);
      const primaryProvider = raw.providerData?.[0]?.providerId ?? 'password';
      let isAdmin = false;
      let emailVerified = raw.emailVerified;
      let email = raw.email ?? '';
      let displayName = raw.displayName || '';
      let photoURL = raw.photoURL || '';
      let cookieConfirmed = false;

      try {
        const token = await raw.getIdToken(false);
        const res = await fetch(`${resolvedBase}/api/auth/session`, {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            displayName,
            photoURL,
            providerId: primaryProvider
          })
        });
        if (res.ok) {
          const data = (await res.json()) as LoginStatusResponse;
          if (data.loggedIn) {
            isAdmin = Boolean(data.isAdmin);
            emailVerified = Boolean(data.emailVerified ?? raw.emailVerified);
            if (data.emailAddress) email = data.emailAddress;
            if (data.displayName) displayName = data.displayName;
            if (data.photoURL) photoURL = data.photoURL;

            // Confirm the session cookie actually round-trips before arming cross-subdomain
            // logout sync so cookie-restricted browsers keep same-domain login intact.
            const verified = await fetchCookieSession();
            if (verified.status === 'authenticated' && verified.user.uid === raw.uid) {
              cookieConfirmed = true;
              writeSyncedUid(raw.uid);
            } else {
              writeSyncedUid(null);
            }
          }
        }
      } catch {
        // Keep basic client profile if backend session endpoint temporarily fails
      }

      const nextUser: GgpAuthUser = {
        uid: raw.uid,
        email,
        emailVerified,
        displayName: displayName || email.split('@')[0] || 'User',
        photoURL,
        isAdmin,
        providerId: primaryProvider
      };
      cookieVerifiedRef.current = cookieConfirmed;
      cookieSessionRef.current = cookieConfirmed ? nextUser : null;
      applyUser(nextUser);
      broadcastAuthChange('login');
      return nextUser;
    },
    [resolvedBase, fetchCookieSession, applyUser]
  );

  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | null = null;

    if (typeof window !== 'undefined' && window.self !== window.top) {
      setOpenInBrowserUrl(window.location.href);
    }

    (async () => {
      try {
        const cachedCfg = readCachedAuthConfig(resolvedBase);
        const [cfg, initialCookieResult] = await Promise.all([
          cachedCfg
            ? Promise.resolve(cachedCfg)
            : fetch(`${resolvedBase}/api/auth/config`).then(async (r) => {
                if (!r.ok) return null;
                const parsed = (await r.json()) as AuthConfigResponse;
                writeCachedAuthConfig(resolvedBase, parsed);
                return parsed;
              }),
          fetchCookieSession()
        ]);
        if (
          !cfg ||
          !cfg.enabled ||
          !cfg.apiKey ||
          !cfg.authDomain ||
          !cfg.projectId ||
          !cfg.appId
        ) {
          if (!cancelled) {
            setAuthEnabled(false);
            setProviders([]);
            applyUser(null);
            setLoading(false);
          }
          return;
        }

        const nextConfig: IdentitySdkConfig = {
          apiKey: cfg.apiKey,
          authDomain: cfg.authDomain,
          projectId: cfg.projectId,
          appId: cfg.appId
        };
        if (cancelled) return;
        setSdkConfig(nextConfig);
        setAuthEnabled(true);
        setProviders(Array.isArray(cfg.providers) ? cfg.providers : ['google', 'password']);

        if (initialCookieResult.status === 'authenticated') {
          cookieVerifiedRef.current = true;
          cookieSessionRef.current = initialCookieResult.user;
          applyUser(initialCookieResult.user);
          setLoading(false);
          // Cross-subdomain __session cookie already authenticated the user; skip downloading
          // the heavy client identity SDK until sign-in/sign-out actually needs it.
          return;
        }

        // Only load the client identity SDK on mount when this origin has a hint of a prior
        // local login; anonymous visitors skip downloading the SDK completely until Sign In.
        const hasLocalSessionHint = readLocalAuthHint() || readSyncedUid() !== null;
        if (!hasLocalSessionHint) {
          if (initialCookieResult.status === 'unauthenticated') {
            applyUser(null);
          }
          setLoading(false);
          return;
        }

        unsub = await subscribeAuthState(nextConfig, (rawUser) => {
          if (cancelled || signingInRef.current || signingOutRef.current) return;

          const activeCookie = cookieSessionRef.current;
          if (activeCookie) {
            if (rawUser && rawUser.uid !== activeCookie.uid) {
              rawUserRef.current = null;
              void signOutIdentity(nextConfig).catch(() => {});
            } else if (rawUser && rawUser.uid === activeCookie.uid) {
              rawUserRef.current = rawUser;
              writeSyncedUid(rawUser.uid);
            } else {
              rawUserRef.current = null;
            }
            setLoading(false);
            return;
          }

          if (!rawUser) {
            writeLocalAuthHint(false);
            writeSyncedUid(null);
            rawUserRef.current = null;
            applyUser(null);
            setLoading(false);
            return;
          }

          // If the initial /data/login check failed due to a transient network/server error,
          // preserve the local identity session instead of logging the user out.
          if (initialCookieResult.status === 'error') {
            rawUserRef.current = rawUser;
            setUser((prev) => {
              const next = prev ?? userFromRawIdentity(rawUser);
              writeCachedAuthUser(resolvedBase, next);
              return next;
            });
            setLoading(false);
            return;
          }

          // Local identity user exists, and the server explicitly reported loggedIn=false:
          // only sign out locally if we previously confirmed the SSO cookie round-tripped
          // for this exact user (meaning they signed out on another GGP subdomain).
          if (initialCookieResult.status === 'unauthenticated' && readSyncedUid() === rawUser.uid) {
            writeSyncedUid(null);
            writeLocalAuthHint(false);
            cookieVerifiedRef.current = false;
            rawUserRef.current = null;
            applyUser(null);
            setLoading(false);
            void signOutIdentity(nextConfig).catch(() => {});
            return;
          }

          // Otherwise promote pre-existing local login into the cross-subdomain SSO cookie.
          void establishSsoSession(rawUser).finally(() => {
            if (!cancelled) setLoading(false);
          });
        });
      } catch {
        if (!cancelled) {
          setAuthEnabled(false);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [resolvedBase, fetchCookieSession, establishSsoSession, applyUser]);

  // Synchronize login / logout across open tabs on ggp.org, www.ggp.org, games.ggp.org, and tiltyard.ggp.org
  useEffect(() => {
    if (typeof document === 'undefined' || !authEnabled) return;
    const syncFromServer = () => {
      if (signingInRef.current || signingOutRef.current) {
        return;
      }
      void (async () => {
        const result = await fetchCookieSession();
        if (result.status === 'authenticated') {
          cookieVerifiedRef.current = true;
          cookieSessionRef.current = result.user;
          applyUser(result.user);
          if (rawUserRef.current && rawUserRef.current.uid === result.user.uid) {
            writeSyncedUid(result.user.uid);
          }
        } else if (result.status === 'unauthenticated') {
          const hadVerifiedCookie =
            cookieVerifiedRef.current ||
            Boolean(cookieSessionRef.current) ||
            (rawUserRef.current !== null && readSyncedUid() === rawUserRef.current.uid);
          if (hadVerifiedCookie) {
            const shouldClearLocalSdk =
              Boolean(rawUserRef.current) || readLocalAuthHint() || readSyncedUid() !== null;
            cookieVerifiedRef.current = false;
            cookieSessionRef.current = null;
            writeSyncedUid(null);
            writeLocalAuthHint(false);
            rawUserRef.current = null;
            applyUser(null);
            if (shouldClearLocalSdk && sdkConfigRef.current) {
              void signOutIdentity(sdkConfigRef.current).catch(() => {});
            }
          }
        }
        // On result.status === 'error' (network/5xx/429), keep existing session untouched.
      })();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncFromServer();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SSO_EVENT_STORAGE_KEY || event.key === SSO_SYNC_STORAGE_KEY) {
        syncFromServer();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [authEnabled, fetchCookieSession, applyUser]);

  const openSignInModal = useCallback(() => {
    setSignInModalOpen(true);
    if (sdkConfigRef.current) {
      void loadIdentitySdk(sdkConfigRef.current).catch(() => {});
    }
  }, []);

  const closeSignInModal = useCallback(() => {
    setSignInModalOpen(false);
  }, []);

  const ensureConfig = useCallback((): IdentitySdkConfig => {
    if (!sdkConfigRef.current) {
      throw new Error('Sign-in is not currently available.');
    }
    return sdkConfigRef.current;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
      const nextUrl = new URL(window.location.href);
      nextUrl.hostname = 'localhost';
      window.location.replace(nextUrl.toString());
      return;
    }
    const cfg = ensureConfig();
    signingInRef.current = true;
    try {
      const raw = await popupGoogleSignIn(cfg);
      await establishSsoSession(raw);
      setOpenInBrowserUrl(typeof window !== 'undefined' && window.self !== window.top ? window.location.href : null);
      setSignInModalOpen(false);
    } catch (err) {
      const formatted = formatAuthError(err);
      if (formatted.showOpenInBrowser && typeof window !== 'undefined') {
        setOpenInBrowserUrl(window.location.href);
      }
      throw new Error(formatted.message);
    } finally {
      signingInRef.current = false;
    }
  }, [ensureConfig, establishSsoSession]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cfg = ensureConfig();
      signingInRef.current = true;
      try {
        const raw = await emailPasswordSignIn(cfg, email.trim(), password);
        await establishSsoSession(raw);
        setSignInModalOpen(false);
      } catch (err) {
        throw new Error(formatAuthError(err).message);
      } finally {
        signingInRef.current = false;
      }
    },
    [ensureConfig, establishSsoSession]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const cfg = ensureConfig();
      signingInRef.current = true;
      try {
        const raw = await emailPasswordSignUp(cfg, email.trim(), password, displayName);
        await establishSsoSession(raw);
        setSignInModalOpen(false);
      } catch (err) {
        throw new Error(formatAuthError(err).message);
      } finally {
        signingInRef.current = false;
      }
    },
    [ensureConfig, establishSsoSession]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      const cfg = ensureConfig();
      try {
        await resetPasswordByEmail(cfg, email.trim());
      } catch (err) {
        throw new Error(formatAuthError(err).message);
      }
    },
    [ensureConfig]
  );

  const resendVerificationEmail = useCallback(async () => {
    const cfg = ensureConfig();
    if (!rawUserRef.current) {
      throw new Error(
        'Sign in with your email and password on this tab once to resend the verification email.'
      );
    }
    try {
      await resendCurrentUserVerification(cfg);
    } catch (err) {
      throw new Error(formatAuthError(err).message);
    }
  }, [ensureConfig]);

  const signOut = useCallback(async () => {
    signingOutRef.current = true;
    const shouldClearLocalSdk =
      Boolean(rawUserRef.current) || readLocalAuthHint() || readSyncedUid() !== null;
    cookieVerifiedRef.current = false;
    cookieSessionRef.current = null;
    writeSyncedUid(null);
    writeLocalAuthHint(false);
    rawUserRef.current = null;
    applyUser(null);
    broadcastAuthChange('logout');
    const cfg = sdkConfigRef.current;
    try {
      await Promise.allSettled([
        fetch(`${resolvedBase}/api/auth/logout`, {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store'
        }),
        shouldClearLocalSdk && cfg ? signOutIdentity(cfg) : Promise.resolve()
      ]);
    } finally {
      signingOutRef.current = false;
    }
  }, [resolvedBase, applyUser]);

  const getIdToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const cfg = sdkConfigRef.current;
    if (!cfg) return null;
    if (!rawUserRef.current && !readLocalAuthHint()) return null;
    return getCurrentIdToken(cfg, forceRefresh);
  }, []);

  const refreshSession = useCallback(async () => {
    if (rawUserRef.current) {
      await rawUserRef.current.getIdToken(true).catch(() => null);
      await establishSsoSession(rawUserRef.current);
      return;
    }
    const result = await fetchCookieSession();
    if (result.status === 'authenticated') {
      cookieVerifiedRef.current = true;
      cookieSessionRef.current = result.user;
      applyUser(result.user);
    } else if (result.status === 'unauthenticated') {
      cookieVerifiedRef.current = false;
      cookieSessionRef.current = null;
      writeSyncedUid(null);
      writeLocalAuthHint(false);
      applyUser(null);
    }
  }, [establishSsoSession, fetchCookieSession, applyUser]);

  const value = useMemo<GgpAuthContextValue>(
    () => ({
      inProvider: true,
      authEnabled,
      loading,
      providers,
      user,
      signInModalOpen,
      apiBaseUrl: resolvedBase,
      openInBrowserUrl,
      openSignInModal,
      closeSignInModal,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      signOut,
      getIdToken,
      refreshSession
    }),
    [
      authEnabled,
      loading,
      providers,
      user,
      signInModalOpen,
      resolvedBase,
      openInBrowserUrl,
      openSignInModal,
      closeSignInModal,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      signOut,
      getIdToken,
      refreshSession
    ]
  );

  return <GgpAuthContext.Provider value={value}>{children}</GgpAuthContext.Provider>;
}
