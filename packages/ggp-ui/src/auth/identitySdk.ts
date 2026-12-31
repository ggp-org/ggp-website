export interface IdentitySdkConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export interface IdentitySdkUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  providerData: Array<{ providerId: string }>;
  getIdToken(forceRefresh?: boolean): Promise<string>;
}

interface LoadedSdk {
  app: import('firebase/app').FirebaseApp;
  auth: import('firebase/auth').Auth;
  authMod: typeof import('firebase/auth');
}

let cachedPromise: Promise<LoadedSdk> | null = null;
let cachedConfigKey = '';

export function loadIdentitySdk(config: IdentitySdkConfig): Promise<LoadedSdk> {
  const configKey = `${config.projectId}:${config.appId}`;
  if (cachedPromise && cachedConfigKey === configKey) {
    return cachedPromise;
  }
  cachedConfigKey = configKey;
  cachedPromise = (async () => {
    const [appMod, authMod] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth')
    ]);
    const existing = appMod.getApps().find((a) => a.name === 'ggp-identity');
    const app = existing ?? appMod.initializeApp(config, 'ggp-identity');
    const auth = authMod.getAuth(app);
    return { app, auth, authMod };
  })().catch((err) => {
    cachedPromise = null;
    cachedConfigKey = '';
    throw err;
  });
  return cachedPromise;
}

export async function subscribeAuthState(
  config: IdentitySdkConfig,
  listener: (user: IdentitySdkUser | null) => void
): Promise<() => void> {
  const { auth, authMod } = await loadIdentitySdk(config);
  return authMod.onAuthStateChanged(auth, (u) => listener(u as IdentitySdkUser | null));
}

export async function popupGoogleSignIn(config: IdentitySdkConfig): Promise<IdentitySdkUser> {
  const { auth, authMod } = await loadIdentitySdk(config);
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await authMod.signInWithPopup(auth, provider);
  return cred.user as IdentitySdkUser;
}

export async function emailPasswordSignIn(
  config: IdentitySdkConfig,
  email: string,
  password: string
): Promise<IdentitySdkUser> {
  const { auth, authMod } = await loadIdentitySdk(config);
  const cred = await authMod.signInWithEmailAndPassword(auth, email, password);
  return cred.user as IdentitySdkUser;
}

export async function emailPasswordSignUp(
  config: IdentitySdkConfig,
  email: string,
  password: string,
  displayName?: string
): Promise<IdentitySdkUser> {
  const { auth, authMod } = await loadIdentitySdk(config);
  const cred = await authMod.createUserWithEmailAndPassword(auth, email, password);
  if (displayName && displayName.trim()) {
    await authMod.updateProfile(cred.user, { displayName: displayName.trim() });
  }
  await authMod.sendEmailVerification(cred.user).catch(() => {
    // Allow account creation to succeed even if verification email is rate-limited
  });
  return cred.user as IdentitySdkUser;
}

export async function resetPasswordByEmail(
  config: IdentitySdkConfig,
  email: string
): Promise<void> {
  const { auth, authMod } = await loadIdentitySdk(config);
  await authMod.sendPasswordResetEmail(auth, email);
}

export async function resendCurrentUserVerification(config: IdentitySdkConfig): Promise<void> {
  const { auth, authMod } = await loadIdentitySdk(config);
  if (!auth.currentUser) {
    throw new Error('No signed-in user.');
  }
  await authMod.sendEmailVerification(auth.currentUser);
}

export async function signOutIdentity(config: IdentitySdkConfig): Promise<void> {
  const { auth, authMod } = await loadIdentitySdk(config);
  await authMod.signOut(auth);
}

export async function getCurrentIdToken(
  config: IdentitySdkConfig,
  forceRefresh = false
): Promise<string | null> {
  const { auth } = await loadIdentitySdk(config);
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken(forceRefresh);
}
