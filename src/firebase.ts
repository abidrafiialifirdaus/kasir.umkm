import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage/Firestore)
let cachedWorkspaceAccessToken: string | null = null;
let cachedWorkspaceTokenEmail: string | null = null;
const workspaceTokenListeners = new Set<() => void>();

function notifyWorkspaceTokenListeners(): void {
  workspaceTokenListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener error
    }
  });
}

export function setWorkspaceAccessToken(
  token: string | null,
  email?: string | null
): void {
  cachedWorkspaceAccessToken = token && token.trim() ? token : null;
  cachedWorkspaceTokenEmail =
    cachedWorkspaceAccessToken && email ? email.trim().toLowerCase() : null;
  notifyWorkspaceTokenListeners();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function getWorkspaceTokenEmail(): string | null {
  return cachedWorkspaceTokenEmail;
}

export function clearWorkspaceAccessToken(): void {
  if (cachedWorkspaceAccessToken === null && cachedWorkspaceTokenEmail === null) return;
  cachedWorkspaceAccessToken = null;
  cachedWorkspaceTokenEmail = null;
  notifyWorkspaceTokenListeners();
}

export function subscribeWorkspaceTokenChange(listener: () => void): () => void {
  workspaceTokenListeners.add(listener);
  return () => {
    workspaceTokenListeners.delete(listener);
  };
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    clearWorkspaceAccessToken();
  }
});

export async function authorizeWorkspaceAccess(
  expectedEmail?: string
): Promise<string> {
  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  const cleanExpected = (expectedEmail || auth.currentUser?.email || '')
    .trim()
    .toLowerCase();
  provider.setCustomParameters(
    cleanExpected
      ? { prompt: 'consent', login_hint: cleanExpected }
      : { prompt: 'consent select_account' }
  );

  try {
    const result = auth.currentUser
      ? await reauthenticateWithPopup(auth.currentUser, provider)
      : await signInWithPopup(auth, provider);

    const signedEmail = (result.user?.email || '').trim().toLowerCase();
    if (cleanExpected && signedEmail && signedEmail !== cleanExpected) {
      throw new Error(
        `Gunakan akun Google Owner yang sedang aktif (${cleanExpected}).`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || '';
    if (!token) {
      throw new Error(
        'Izin akses Google Sheets & Drive belum diberikan. Silakan centang semua izin pada popup Google.'
      );
    }

    setWorkspaceAccessToken(token, signedEmail || cleanExpected);
    return token;
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: string }).code)
        : '';
    const rawMsg = error instanceof Error ? error.message.toLowerCase() : '';
    if (code === 'auth/user-mismatch') {
      throw new Error(
        `Akun Google berbeda. Pilih akun Owner yang aktif (${cleanExpected || 'akun Owner Anda'}).`
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(
        'Popup izin Google Sheets ditutup atau diblokir (Error 403 access_denied). Jika muncul pesan "aplikasi belum menyelesaikan proses verifikasi Google", email Owner ini belum terdaftar sebagai penguji (Test User) di Google Cloud Console atau status OAuth aplikasi masih mode Pengujian (Testing).'
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup Google diblokir browser. Izinkan popup untuk menghubungkan Google Sheets.');
    }
    if (rawMsg.includes('access_denied')) {
      throw new Error(
        'Izin Google Sheets ditolak (Error 403 access_denied) karena status verifikasi OAuth Google Cloud masih mode Pengujian (Testing). Tambahkan Gmail Owner ini ke Test Users atau publikasikan OAuth Consent Screen di Google Cloud Console.'
      );
    }
    throw error;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
