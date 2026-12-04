import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  DocumentData,
  QueryDocumentSnapshot,
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { buildCsvTransactions } from '../data/csvTransactions';
import {
  DEWI_AVATAR_URL,
  INITIAL_PRODUCTS,
  INITIAL_SETTINGS,
  INITIAL_TRANSACTIONS,
  NEUTRAL_STORE_SETTINGS,
} from '../data/seedData';
import {
  OperationType,
  auth,
  authorizeWorkspaceAccess,
  clearWorkspaceAccessToken,
  db,
  getWorkspaceAccessToken,
  googleProvider,
  handleFirestoreError,
  setWorkspaceAccessToken,
  subscribeWorkspaceTokenChange,
} from '../firebase';
import {
  AccountRole,
  AccountStatus,
  AppUserRecord,
  CartItem,
  EmployeeInviteRecord,
  OwnerInviteRecord,
  PaymentMethod,
  Product,
  RegisterBusinessInput,
  ScreenId,
  StoreSettings,
  Transaction,
  UserProfile,
} from '../types/pos';
import {
  GoogleSheetsApiError,
  SpreadsheetInfo,
  appendTransactionsToSheet,
  createOwnerSalesSpreadsheet,
  extractSpreadsheetId,
  isLegacyAppSheetFormat,
  rebuildAllTransactionsInSheet,
  syncProductsTabToSheet,
  verifyAndEnsureSheetStructure,
} from '../utils/googleSheetsSync';
import { formatIndoDate, formatIndoTime } from '../utils/whatsappShare';

export const LEGACY_CIRENG_OWNER_EMAIL = 'abidrafiialifirdaus@gmail.com';
export const LEGACY_CIRENG_BUSINESS_ID = 'cireng_primadona';

export function isLegacyCirengOwnerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === LEGACY_CIRENG_OWNER_EMAIL;
}

interface ToastState {
  message: string;
  type: 'success' | 'info' | 'error';
  visible: boolean;
}

export interface NewCashierInput {
  name: string;
  email?: string;
  shiftName: string;
  shiftHours: string;
  avatarUrl?: string;
}

export interface AddEmployeeInviteInput {
  nama: string;
  email: string;
  shiftName?: string;
  shiftHours?: string;
}

interface SheetsIntegrationState {
  sheetsSpreadsheetId?: string;
  sheetsSpreadsheetUrl?: string;
  sheetsSpreadsheetName?: string;
  sheetsAutoSync: boolean;
  sheetsOwnerEmail?: string;
  sheetsLastSyncAt?: string;
  sheetsFormatVersion?: number;
}

interface PosContextValue {
  authReady: boolean;
  authLoading: boolean;
  accountReady: boolean;
  accountActionLoading: boolean;
  firebaseUser: User | null;
  accountUser: AppUserRecord | null;
  activeBusinessId: string;
  isLegacyCirengStore: boolean;
  employees: EmployeeInviteRecord[];
  owners: OwnerInviteRecord[];
  employeesLoading: boolean;
  employeeSyncError: string | null;
  addEmployeeError: string | null;
  registerBusinessError: string | null;
  outletLoginError: string | null;
  pendingOutletEmail: string;
  isOwnerAccount: boolean;
  isActiveAccount: boolean;
  revokedNotice: string | null;
  activeScreen: ScreenId;
  setActiveScreen: (screen: ScreenId) => void;
  user: UserProfile | null;
  cashiers: UserProfile[];
  addCashier: (input: NewCashierInput) => void;
  switchCashier: (cashierId: string) => void;
  deleteCashier: (cashierId: string) => void;
  loginWithGoogle: (outletEmail?: string) => Promise<void>;
  verifyOutletLogin: (outletEmail: string) => Promise<boolean>;
  clearPendingOutletEmail: () => void;
  registerBusiness: (input: RegisterBusinessInput) => Promise<boolean>;
  addEmployeeInvite: (input: AddEmployeeInviteInput) => Promise<boolean>;
  addOwnerInvite: (input: AddEmployeeInviteInput) => Promise<boolean>;
  updateEmployeeStatus: (emailKey: string, nextStatus: AccountStatus) => Promise<void>;
  updateEmployeeShift: (
    emailKey: string,
    shiftName: string,
    shiftHours: string
  ) => Promise<boolean>;
  deleteEmployeeInvite: (emailKey: string) => Promise<boolean>;
  updateOwnerStatus: (emailKey: string, nextStatus: AccountStatus) => Promise<void>;
  refreshEmployees: () => Promise<void>;
  updateUserProfile: (next: Partial<UserProfile>) => void;
  logout: () => Promise<void>;
  products: Product[];
  addProduct: (product: Omit<Product, 'id'>) => void;
  updateProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (id: string, newStock: number) => void;
  cart: CartItem[];
  addToCart: (product: Product) => void;
  updateCartQty: (productId: string, delta: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  resetCartAfterSale: () => void;
  transactions: Transaction[];
  completeCheckout: (
    method: PaymentMethod,
    cashTendered?: number
  ) => Transaction | null;
  settings: StoreSettings;
  updateSettings: (next: Partial<StoreSettings>) => void;
  resetAllDemoData: () => void;
  importCsvTransactions: () => Promise<void>;
  workspaceTokenReady: boolean;
  sheetsSyncing: boolean;
  sheetsSyncError: string | null;
  unsyncedSheetsCount: number;
  authorizeGoogleSheets: () => Promise<boolean>;
  createAndConnectGoogleSheets: (syncExistingTransactions?: boolean) => Promise<boolean>;
  previewExistingGoogleSheet: (urlOrId: string) => Promise<SpreadsheetInfo | null>;
  linkExistingGoogleSheet: (
    urlOrId: string,
    syncExistingTransactions?: boolean
  ) => Promise<boolean>;
  toggleGoogleSheetsAutoSync: (enabled: boolean) => Promise<void>;
  syncPendingTransactionsToSheets: (promptAuthIfNeeded?: boolean) => Promise<void>;
  syncProductsToGoogleSheets: () => Promise<boolean>;
  resyncAllToGoogleSheets: () => Promise<boolean>;
  disconnectGoogleSheets: () => Promise<void>;
  toast: ToastState;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  lowStockProducts: Product[];
}

const STORAGE_KEYS = {
  CART_PREFIX: 'umkm_pos_cart_v4_',
  ACTIVE_CASHIER_PREFIX: 'umkm_pos_active_cashier_v2_',
  CSV_SEEDED_PREFIX: 'cp_csv_22873468_shared_v1_',
  PENDING_OUTLET_EMAIL: 'umkm_pos_pending_outlet_email_v1',
};

const INITIAL_CART: CartItem[] = [];

const PosContext = createContext<PosContextValue | undefined>(undefined);

function loadStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function clampStr(value: string | undefined, maxLen: number, fallback = ''): string {
  const clean = (value ?? fallback).trim();
  return clean.slice(0, maxLen);
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) {
      out[k] = v;
    }
  });
  return out;
}

function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

function parseValidRole(val: unknown): AccountRole | null {
  if (val === 'OWNER' || val === 'EMPLOYEE') return val;
  return null;
}

function parseValidStatus(val: unknown): AccountStatus | null {
  if (val === 'ACTIVE' || val === 'INACTIVE') {
    return val;
  }
  return null;
}

function isValidEmailAddress(email: string): boolean {
  return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(email.trim());
}

async function sha256EmailHash(email: string): Promise<string> {
  const clean = email.trim().toLowerCase();
  const data = new TextEncoder().encode(clean);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function generateBusinessId(storeName: string): string {
  const slug =
    storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'umkm';
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const candidate = `umkm_${slug}_${suffix}`.slice(0, 60);
  if (candidate === LEGACY_CIRENG_BUSINESS_ID) {
    return `umkm_${suffix}`;
  }
  return candidate;
}

function parseAppUserRecord(docId: string, d: DocumentData): AppUserRecord | null {
  const role = parseValidRole(d.role);
  const status = parseValidStatus(d.status);
  const email = String(d.email || '').toLowerCase();
  const businessId = d.businessId
    ? String(d.businessId).trim()
    : isLegacyCirengOwnerEmail(email)
      ? LEGACY_CIRENG_BUSINESS_ID
      : '';
  if (!role || !status || !businessId) {
    return null;
  }
  return {
    uid: String(d.uid || docId),
    businessId,
    nama: String(d.nama || d.displayName || 'Pengguna'),
    email,
    phone: d.phone ? String(d.phone) : undefined,
    photoUrl: d.photoUrl ? String(d.photoUrl) : undefined,
    role,
    status,
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

function parseEmployeeInviteRecord(
  docId: string,
  d: DocumentData
): EmployeeInviteRecord | null {
  const status = parseValidStatus(d.status);
  const businessId = d.businessId ? String(d.businessId).trim() : '';
  if (d.role !== 'EMPLOYEE' || !status || !businessId) {
    return null;
  }
  const email = String(d.email || d.emailKey || docId).trim().toLowerCase();
  return {
    emailKey: String(d.emailKey || docId).trim().toLowerCase(),
    businessId,
    ownerId: String(d.ownerId || ''),
    nama: String(d.nama || 'Karyawan'),
    email,
    role: 'EMPLOYEE',
    status,
    shiftName: d.shiftName ? String(d.shiftName) : undefined,
    shiftHours: d.shiftHours ? String(d.shiftHours) : undefined,
    linkedUid: d.linkedUid ? String(d.linkedUid) : undefined,
    photoUrl: d.photoUrl ? String(d.photoUrl) : undefined,
    lastLoginAt: timestampToIso(d.lastLoginAt),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

function sortEmployeeInvites(list: EmployeeInviteRecord[]): EmployeeInviteRecord[] {
  const rank: Record<AccountStatus, number> = {
    ACTIVE: 0,
    INACTIVE: 1,
  };
  return [...list].sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) {
      return rank[a.status] - rank[b.status];
    }
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

function mapEmployeeInviteDocs(
  docs: QueryDocumentSnapshot<DocumentData>[]
): EmployeeInviteRecord[] {
  const records = docs
    .map((docSnap) => parseEmployeeInviteRecord(docSnap.id, docSnap.data()))
    .filter((u): u is EmployeeInviteRecord => u !== null);
  return sortEmployeeInvites(records);
}

function parseOwnerInviteRecord(
  docId: string,
  d: DocumentData
): OwnerInviteRecord | null {
  const status = parseValidStatus(d.status);
  const businessId = d.businessId ? String(d.businessId).trim() : '';
  if (d.role !== 'OWNER' || !status || !businessId) {
    return null;
  }
  const email = String(d.email || d.emailKey || docId).trim().toLowerCase();
  return {
    emailKey: String(d.emailKey || docId).trim().toLowerCase(),
    businessId,
    ownerId: String(d.ownerId || ''),
    nama: String(d.nama || 'Owner'),
    email,
    role: 'OWNER',
    status,
    isPrimary: Boolean(d.isPrimary),
    linkedUid: d.linkedUid ? String(d.linkedUid) : undefined,
    photoUrl: d.photoUrl ? String(d.photoUrl) : undefined,
    lastLoginAt: timestampToIso(d.lastLoginAt),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

function mapOwnerInviteDocs(
  docs: QueryDocumentSnapshot<DocumentData>[]
): OwnerInviteRecord[] {
  const rank: Record<AccountStatus, number> = { ACTIVE: 0, INACTIVE: 1 };
  return docs
    .map((docSnap) => parseOwnerInviteRecord(docSnap.id, docSnap.data()))
    .filter((u): u is OwnerInviteRecord => u !== null)
    .sort((a, b) => {
      if (Boolean(a.isPrimary) !== Boolean(b.isPrimary)) {
        return a.isPrimary ? -1 : 1;
      }
      if (rank[a.status] !== rank[b.status]) {
        return rank[a.status] - rank[b.status];
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
}

function formatFirestoreErrorMessage(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (code === 'permission-denied') {
    return `Izin Firestore ditolak (${code}). Pastikan akun Google terverifikasi dan aturan keamanan Firestore aktif.`;
  }
  if (code === 'already-exists') {
    return 'Data tersebut sudah terdaftar sebelumnya.';
  }
  if (code === 'unavailable') {
    return `Koneksi ke server Firestore terputus (${code}). Periksa jaringan lalu coba lagi.`;
  }
  return code ? `${fallback} (${code}: ${msg})` : msg || fallback;
}

export const PosProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [accountReady, setAccountReady] = useState<boolean>(false);
  const [accountActionLoading, setAccountActionLoading] = useState<boolean>(false);
  const [accountUser, setAccountUser] = useState<AppUserRecord | null>(null);
  const [employees, setEmployees] = useState<EmployeeInviteRecord[]>([]);
  const [owners, setOwners] = useState<OwnerInviteRecord[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState<boolean>(false);
  const [employeeSyncError, setEmployeeSyncError] = useState<string | null>(null);
  const [addEmployeeError, setAddEmployeeError] = useState<string | null>(null);
  const [registerBusinessError, setRegisterBusinessError] = useState<string | null>(null);
  const [outletLoginError, setOutletLoginError] = useState<string | null>(null);
  const [pendingOutletEmail, setPendingOutletEmail] = useState<string>(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.PENDING_OUTLET_EMAIL) || '';
    } catch {
      return '';
    }
  });
  const [verifyNonce, setVerifyNonce] = useState<number>(0);
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);
  const [storeOwnerId, setStoreOwnerId] = useState<string>('');

  const [activeScreenState, setActiveScreenState] = useState<ScreenId>('dashboard');
  const [cashiers, setCashiers] = useState<UserProfile[]>([]);
  const [activeCashierId, setActiveCashierId] = useState<string>('');

  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [transactions, setTransactions] = useState<Transaction[]>(INITIAL_TRANSACTIONS);
  const [productsLoaded, setProductsLoaded] = useState<boolean>(false);
  const [transactionsLoaded, setTransactionsLoaded] = useState<boolean>(false);
  const [settings, setSettings] = useState<StoreSettings>(NEUTRAL_STORE_SETTINGS);
  const [sheetsIntegration, setSheetsIntegration] = useState<SheetsIntegrationState>({
    sheetsAutoSync: false,
  });
  const [sheetsTargetHash, setSheetsTargetHash] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>(INITIAL_CART);

  const [toast, setToast] = useState<ToastState>({
    message: '',
    type: 'success',
    visible: false,
  });

  const [workspaceTokenReady, setWorkspaceTokenReady] = useState<boolean>(() =>
    Boolean(getWorkspaceAccessToken())
  );
  const [sheetsSyncing, setSheetsSyncing] = useState<boolean>(false);
  const [sheetsSyncError, setSheetsSyncError] = useState<string | null>(null);

  const wasActiveRef = useRef<boolean>(false);
  const sheetsSyncLockRef = useRef<boolean>(false);
  const sheetsAttemptedIdsRef = useRef<Set<string>>(new Set());
  const sheetsUpgradeAttemptedRef = useRef<Set<string>>(new Set());
  const lastSyncedProductsSigRef = useRef<string | null>(null);

  if (firestoreError) {
    throw firestoreError;
  }

  const activeBusinessId = accountUser?.businessId || '';
  const isLegacyCirengStore = activeBusinessId === LEGACY_CIRENG_BUSINESS_ID;
  const isActiveAccount = Boolean(
    firebaseUser && accountUser?.status === 'ACTIVE' && activeBusinessId
  );
  const isOwnerAccount = Boolean(isActiveAccount && accountUser?.role === 'OWNER');

  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'error' = 'success') => {
      setToast({ message, type, visible: true });
    },
    []
  );

  const setActiveScreen = useCallback(
    (screen: ScreenId) => {
      if (!isOwnerAccount && (screen === 'karyawan' || screen === 'pengaturan')) {
        showToast('Menu ini hanya dapat diakses oleh Owner.', 'error');
        setActiveScreenState('dashboard');
        return;
      }
      setActiveScreenState(screen);
    },
    [isOwnerAccount, showToast]
  );

  useEffect(() => {
    if (!isOwnerAccount && (activeScreenState === 'karyawan' || activeScreenState === 'pengaturan')) {
      setActiveScreenState('dashboard');
    }
  }, [isOwnerAccount, activeScreenState]);

  useEffect(() => {
    if (!toast.visible) return;
    const t = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3200);
    return () => clearTimeout(t);
  }, [toast.visible, toast.message]);

  // Tenant-scoped cart & cashier persistence in localStorage
  useEffect(() => {
    if (!activeBusinessId) {
      setCart([]);
      setActiveCashierId('');
      return;
    }
    setCart(loadStorage<CartItem[]>(`${STORAGE_KEYS.CART_PREFIX}${activeBusinessId}`, []));
    setActiveCashierId(
      loadStorage<string>(`${STORAGE_KEYS.ACTIVE_CASHIER_PREFIX}${activeBusinessId}`, '')
    );
  }, [activeBusinessId]);

  useEffect(() => {
    if (!activeBusinessId) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEYS.CART_PREFIX}${activeBusinessId}`,
        JSON.stringify(cart)
      );
    } catch {
      // ignore storage quota errors
    }
  }, [activeBusinessId, cart]);

  useEffect(() => {
    if (!activeBusinessId) return;
    try {
      localStorage.setItem(
        `${STORAGE_KEYS.ACTIVE_CASHIER_PREFIX}${activeBusinessId}`,
        JSON.stringify(activeCashierId)
      );
    } catch {
      // ignore
    }
  }, [activeBusinessId, activeCashierId]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
      setAddEmployeeError(null);
      setRegisterBusinessError(null);
      setOutletLoginError(null);
      if (!nextUser) {
        wasActiveRef.current = false;
        setAccountUser(null);
        setAccountReady(true);
        setEmployees([]);
        setOwners([]);
        setEmployeeSyncError(null);
        setCashiers([]);
        setActiveCashierId('');
        setCart([]);
        setStoreOwnerId('');
        setProducts(INITIAL_PRODUCTS);
        setTransactions(INITIAL_TRANSACTIONS);
        setProductsLoaded(false);
        setTransactionsLoaded(false);
        setSettings(NEUTRAL_STORE_SETTINGS);
        setSheetsIntegration({ sheetsAutoSync: false });
        setSheetsTargetHash('');
        sheetsUpgradeAttemptedRef.current.clear();
        lastSyncedProductsSigRef.current = null;
        clearWorkspaceAccessToken();
      } else {
        setAccountReady(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Verify Google identity, UMKM membership (OWNER or invited EMPLOYEE), and active status
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const uid = firebaseUser.uid;
    const rawEmail = clampStr(firebaseUser.email || '', 160).toLowerCase();
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    let cancelled = false;
    let unsubUser: (() => void) | undefined;
    let unsubInvite: (() => void) | undefined;
    let unsubOwnerInvite: (() => void) | undefined;

    const clearPendingOutletStorage = () => {
      try {
        sessionStorage.removeItem(STORAGE_KEYS.PENDING_OUTLET_EMAIL);
      } catch {
        // ignore
      }
    };

    const revokeActiveSession = (msg: string) => {
      clearWorkspaceAccessToken();
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
      setProductsLoaded(false);
      setTransactionsLoaded(false);
      lastSyncedProductsSigRef.current = null;
      setProducts([]);
      setTransactions([]);
      setCashiers([]);
      setEmployees([]);
      setOwners([]);
      setCart([]);
      setActiveScreenState('login');
      setRevokedNotice(msg);
      showToast(msg, 'error');
    };

    const watchOwnerUserDoc = (targetBusinessId: string) => {
      clearPendingOutletStorage();
      setOutletLoginError(null);
      unsubUser = onSnapshot(
        userRef,
        (docSnap) => {
          if (docSnap.metadata.hasPendingWrites) return;
          if (!docSnap.exists()) {
            wasActiveRef.current = false;
            setAccountUser(null);
            setAccountReady(true);
            return;
          }
          const record = parseAppUserRecord(docSnap.id, docSnap.data());
          if (!record || record.role !== 'OWNER' || record.businessId !== targetBusinessId) {
            wasActiveRef.current = false;
            setAccountUser(record);
            setAccountReady(true);
            return;
          }
          if (record.status !== 'ACTIVE') {
            const msg = 'Akses akun Owner Anda telah dinonaktifkan. Silakan hubungi Owner utama.';
            if (wasActiveRef.current) {
              revokeActiveSession(msg);
            } else {
              setRevokedNotice(msg);
            }
            wasActiveRef.current = false;
            setAccountUser(record);
            setAccountReady(true);
            return;
          }
          wasActiveRef.current = true;
          setRevokedNotice(null);
          setAccountUser(record);
          setAccountReady(true);
          setActiveScreenState((prev) => (prev === 'login' ? 'dashboard' : prev));
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, userPath);
          } catch (err) {
            setFirestoreError(err as Error);
          }
        }
      );

      if (rawEmail) {
        const ownerDirRef = doc(db, 'stores', targetBusinessId, 'owners', rawEmail);
        unsubOwnerInvite = onSnapshot(
          ownerDirRef,
          (snap) => {
            if (snap.metadata.hasPendingWrites || !snap.exists()) return;
            const ownerRec = parseOwnerInviteRecord(snap.id, snap.data());
            if (!ownerRec || ownerRec.businessId !== targetBusinessId || ownerRec.status !== 'ACTIVE') {
              const msg = 'Akses akun Owner Anda di outlet ini telah dinonaktifkan.';
              if (wasActiveRef.current) {
                revokeActiveSession(msg);
              } else {
                setRevokedNotice(msg);
              }
              wasActiveRef.current = false;
              setAccountUser((prev) =>
                prev
                  ? { ...prev, status: 'INACTIVE' }
                  : {
                      uid,
                      businessId: targetBusinessId,
                      nama: ownerRec?.nama || 'Owner',
                      email: rawEmail,
                      role: 'OWNER',
                      status: 'INACTIVE',
                    }
              );
              setAccountReady(true);
            }
          },
          () => {
            // Non-fatal if owner directory entry is not created yet during first bootstrap
          }
        );
      }
    };

    const attachEmployeeRealtimeWatchers = (
      businessId: string,
      inviteName: string,
      invitePhoto?: string
    ) => {
      clearPendingOutletStorage();
      clearWorkspaceAccessToken();
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
      setOutletLoginError(null);
      const inviteRef = doc(db, 'stores', businessId, 'employees', rawEmail);

      unsubInvite = onSnapshot(
        inviteRef,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return;
          if (!snap.exists()) {
            if (wasActiveRef.current) {
              revokeActiveSession(
                'Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.'
              );
            }
            wasActiveRef.current = false;
            setAccountUser(null);
            setAccountReady(true);
            return;
          }
          const nextInvite = parseEmployeeInviteRecord(snap.id, snap.data());
          if (
            !nextInvite ||
            nextInvite.businessId !== businessId ||
            nextInvite.status !== 'ACTIVE'
          ) {
            const msg = 'Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.';
            if (wasActiveRef.current) {
              revokeActiveSession(msg);
            } else {
              setRevokedNotice(msg);
            }
            wasActiveRef.current = false;
            setAccountUser({
              uid,
              businessId: nextInvite?.businessId || businessId,
              nama: nextInvite?.nama || inviteName,
              email: rawEmail,
              photoUrl: firebaseUser.photoURL || nextInvite?.photoUrl || invitePhoto,
              role: 'EMPLOYEE',
              status: 'INACTIVE',
              shiftName: nextInvite?.shiftName,
              shiftHours: nextInvite?.shiftHours,
              createdAt: nextInvite?.createdAt,
              updatedAt: nextInvite?.updatedAt,
            });
            setAccountReady(true);
            return;
          }

          wasActiveRef.current = true;
          setRevokedNotice(null);
          setAccountUser((prev) => ({
            uid,
            businessId: nextInvite.businessId,
            nama: nextInvite.nama,
            email: rawEmail,
            photoUrl: firebaseUser.photoURL || nextInvite.photoUrl || prev?.photoUrl,
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            shiftName: nextInvite.shiftName,
            shiftHours: nextInvite.shiftHours,
            createdAt: nextInvite.createdAt || prev?.createdAt,
            updatedAt: nextInvite.updatedAt || prev?.updatedAt,
          }));
          setAccountReady(true);
          setActiveScreenState((prev) => (prev === 'login' ? 'dashboard' : prev));
        },
        (error) => {
          try {
            handleFirestoreError(
              error,
              OperationType.GET,
              `stores/${businessId}/employees/${rawEmail}`
            );
          } catch (err) {
            setFirestoreError(err as Error);
          }
        }
      );

      unsubUser = onSnapshot(
        userRef,
        (docSnap) => {
          if (docSnap.metadata.hasPendingWrites || !docSnap.exists()) return;
          const record = parseAppUserRecord(docSnap.id, docSnap.data());
          if (!record || record.status !== 'ACTIVE' || record.businessId !== businessId) {
            const msg = 'Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.';
            if (wasActiveRef.current) {
              revokeActiveSession(msg);
            } else {
              setRevokedNotice(msg);
            }
            wasActiveRef.current = false;
            setAccountUser(
              record || {
                uid,
                businessId,
                nama: inviteName,
                email: rawEmail,
                role: 'EMPLOYEE',
                status: 'INACTIVE',
              }
            );
            setAccountReady(true);
          }
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, userPath);
          } catch (err) {
            setFirestoreError(err as Error);
          }
        }
      );
    };

    const resolveBusinessIdByOutletEmail = async (outletEmail: string): Promise<string> => {
      const cleanOutlet = outletEmail.trim().toLowerCase();
      if (!isValidEmailAddress(cleanOutlet)) return '';
      const emailHash = await sha256EmailHash(cleanOutlet);
      const lookupRef = doc(db, 'outlet_lookup', emailHash);
      try {
        const snap = await getDocFromServer(lookupRef);
        if (snap.exists()) {
          const data = snap.data();
          if (data?.businessId && data?.status !== 'INACTIVE') {
            return String(data.businessId);
          }
          if (data?.status === 'INACTIVE') {
            return '';
          }
        }
      } catch {
        const cached = await getDoc(lookupRef).catch(() => null);
        if (cached?.exists()) {
          const data = cached.data();
          if (data?.businessId && data?.status !== 'INACTIVE') {
            return String(data.businessId);
          }
        }
      }
      if (isLegacyCirengOwnerEmail(cleanOutlet)) {
        return LEGACY_CIRENG_BUSINESS_ID;
      }
      return '';
    };

    const verifyAndWatchAccount = async () => {
      try {
        const legacyOwnerMatch = isLegacyCirengOwnerEmail(rawEmail);
        const fallbackName = clampStr(
          firebaseUser.displayName || rawEmail.split('@')[0] || 'Pemilik Usaha',
          100,
          'Pemilik Usaha'
        );
        const photoUrl = clampStr(firebaseUser.photoURL || '', 200000);
        const targetOutletEmail = pendingOutletEmail.trim().toLowerCase();

        let userSnap;
        try {
          userSnap = await getDocFromServer(userRef);
        } catch {
          userSnap = await getDoc(userRef);
        }

        if (cancelled) return;

        // 0. If user explicitly provided an Outlet Gmail, resolve that outlet and verify OWNER or EMPLOYEE membership
        if (targetOutletEmail) {
          if (!rawEmail || !firebaseUser.emailVerified) {
            wasActiveRef.current = false;
            setAccountUser(null);
            setOutletLoginError('Email Google Anda harus terverifikasi untuk masuk ke outlet.');
            setAccountReady(true);
            return;
          }

          const targetBusinessId = await resolveBusinessIdByOutletEmail(targetOutletEmail);
          if (cancelled) return;

          if (!targetBusinessId) {
            wasActiveRef.current = false;
            setAccountUser(null);
            setRevokedNotice(null);
            setOutletLoginError(
              `Gmail Outlet "${targetOutletEmail}" belum terdaftar sebagai Owner outlet mana pun. Periksa kembali Gmail Owner outlet tujuan.`
            );
            setAccountReady(true);
            return;
          }

          // Check if the signed-in user is the legacy Cireng owner entering Cireng outlet
          if (legacyOwnerMatch && targetBusinessId === LEGACY_CIRENG_BUSINESS_ID) {
            if (!userSnap.exists()) {
              await setDoc(
                userRef,
                stripUndefined({
                  uid,
                  businessId: LEGACY_CIRENG_BUSINESS_ID,
                  nama: fallbackName,
                  email: rawEmail,
                  photoUrl: photoUrl || undefined,
                  role: 'OWNER',
                  status: 'ACTIVE',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );
            }
            if (cancelled) return;
            watchOwnerUserDoc(LEGACY_CIRENG_BUSINESS_ID);
            return;
          }

          // Check if signed-in user is an invited/co-owner in /stores/{targetBusinessId}/owners/{rawEmail}
          const ownerInviteRef = doc(db, 'stores', targetBusinessId, 'owners', rawEmail);
          const ownerInviteSnap = await getDocFromServer(ownerInviteRef).catch(() =>
            getDoc(ownerInviteRef).catch(() => null)
          );
          if (cancelled) return;

          if (ownerInviteSnap?.exists()) {
            const ownerInvite = parseOwnerInviteRecord(
              ownerInviteSnap.id,
              ownerInviteSnap.data()
            );
            if (ownerInvite && ownerInvite.businessId === targetBusinessId) {
              if (ownerInvite.status === 'INACTIVE') {
                wasActiveRef.current = false;
                setAccountUser({
                  uid,
                  businessId: ownerInvite.businessId,
                  nama: ownerInvite.nama,
                  email: rawEmail,
                  photoUrl: photoUrl || ownerInvite.photoUrl,
                  role: 'OWNER',
                  status: 'INACTIVE',
                  createdAt: ownerInvite.createdAt,
                  updatedAt: ownerInvite.updatedAt,
                });
                setOutletLoginError(null);
                setRevokedNotice(
                  'Akses Owner Anda di outlet ini telah dinonaktifkan. Silakan hubungi Owner utama.'
                );
                setAccountReady(true);
                return;
              }

              const existingCreatedAt =
                userSnap.exists() && userSnap.data().createdAt instanceof Timestamp
                  ? userSnap.data().createdAt
                  : serverTimestamp();
              await setDoc(
                userRef,
                stripUndefined({
                  uid,
                  businessId: targetBusinessId,
                  nama: clampStr(ownerInvite.nama || fallbackName, 100, fallbackName),
                  email: rawEmail,
                  photoUrl: photoUrl || ownerInvite.photoUrl || undefined,
                  role: 'OWNER',
                  status: 'ACTIVE',
                  createdAt: existingCreatedAt,
                  updatedAt: serverTimestamp(),
                })
              );
              await updateDoc(
                ownerInviteRef,
                stripUndefined({
                  linkedUid: uid,
                  photoUrl: photoUrl || ownerInvite.photoUrl || undefined,
                  lastLoginAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );
              if (cancelled) return;
              watchOwnerUserDoc(targetBusinessId);
              return;
            }
          }

          // Otherwise check employee membership in /stores/{targetBusinessId}/employees/{rawEmail}
          const empInviteRef = doc(db, 'stores', targetBusinessId, 'employees', rawEmail);
          let empInviteSnap;
          try {
            empInviteSnap = await getDocFromServer(empInviteRef);
          } catch {
            empInviteSnap = await getDoc(empInviteRef).catch(() => null);
          }
          if (cancelled) return;

          const empInvite = empInviteSnap?.exists()
            ? parseEmployeeInviteRecord(empInviteSnap.id, empInviteSnap.data())
            : null;

          if (!empInvite || empInvite.businessId !== targetBusinessId) {
            wasActiveRef.current = false;
            setAccountUser(null);
            setRevokedNotice(null);
            setOutletLoginError(
              `Gmail Anda (${rawEmail}) belum terdaftar sebagai karyawan di outlet ${targetOutletEmail}. Hubungi Owner outlet tersebut untuk mendaftarkan Gmail Anda.`
            );
            setAccountReady(true);
            return;
          }

          if (empInvite.status === 'INACTIVE') {
            wasActiveRef.current = false;
            setAccountUser({
              uid,
              businessId: empInvite.businessId,
              nama: empInvite.nama,
              email: rawEmail,
              photoUrl: photoUrl || empInvite.photoUrl,
              role: 'EMPLOYEE',
              status: 'INACTIVE',
              createdAt: empInvite.createdAt,
              updatedAt: empInvite.updatedAt,
            });
            setOutletLoginError(null);
            setRevokedNotice('Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.');
            setAccountReady(true);
            return;
          }

          const existingCreatedAt =
            userSnap.exists() && userSnap.data().createdAt instanceof Timestamp
              ? userSnap.data().createdAt
              : serverTimestamp();
          await setDoc(
            userRef,
            stripUndefined({
              uid,
              businessId: empInvite.businessId,
              nama: clampStr(empInvite.nama || fallbackName, 100, fallbackName),
              email: rawEmail,
              photoUrl: photoUrl || empInvite.photoUrl || undefined,
              role: 'EMPLOYEE',
              status: 'ACTIVE',
              createdAt: existingCreatedAt,
              updatedAt: serverTimestamp(),
            })
          );

          await updateDoc(
            empInviteRef,
            stripUndefined({
              linkedUid: uid,
              photoUrl: photoUrl || empInvite.photoUrl || undefined,
              lastLoginAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );

          if (cancelled) return;
          attachEmployeeRealtimeWatchers(
            empInvite.businessId,
            empInvite.nama,
            empInvite.photoUrl
          );
          return;
        }

        // 1. Legacy designated Cireng Primadona owner bootstrap/preserve
        if (legacyOwnerMatch && rawEmail) {
          if (!userSnap.exists()) {
            await setDoc(
              userRef,
              stripUndefined({
                uid,
                businessId: LEGACY_CIRENG_BUSINESS_ID,
                nama: fallbackName,
                email: rawEmail,
                photoUrl: photoUrl || undefined,
                role: 'OWNER',
                status: 'ACTIVE',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            );
          } else {
            const existingData = userSnap.data();
            if (
              existingData.role !== 'OWNER' ||
              existingData.status !== 'ACTIVE' ||
              existingData.businessId !== LEGACY_CIRENG_BUSINESS_ID
            ) {
              await setDoc(
                userRef,
                stripUndefined({
                  uid,
                  businessId: LEGACY_CIRENG_BUSINESS_ID,
                  nama: clampStr(
                    String(existingData.nama || existingData.displayName || fallbackName),
                    100,
                    fallbackName
                  ),
                  email: rawEmail,
                  photoUrl:
                    clampStr(String(existingData.photoUrl || photoUrl || ''), 200000) ||
                    undefined,
                  role: 'OWNER',
                  status: 'ACTIVE',
                  createdAt:
                    existingData.createdAt instanceof Timestamp
                      ? existingData.createdAt
                      : serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );
            }
          }
          if (cancelled) return;
          watchOwnerUserDoc(LEGACY_CIRENG_BUSINESS_ID);
          return;
        }

        // 2. Existing registered /users/{uid} record (returning UMKM OWNER or EMPLOYEE)
        if (userSnap.exists()) {
          const existingRecord = parseAppUserRecord(userSnap.id, userSnap.data());
          if (existingRecord && existingRecord.role === 'OWNER') {
            if (rawEmail && firebaseUser.emailVerified) {
              const ownerInviteRef = doc(
                db,
                'stores',
                existingRecord.businessId,
                'owners',
                rawEmail
              );
              const ownerInviteSnap = await getDocFromServer(ownerInviteRef).catch(() =>
                getDoc(ownerInviteRef).catch(() => null)
              );
              if (cancelled) return;
              if (ownerInviteSnap?.exists()) {
                const ownerRec = parseOwnerInviteRecord(
                  ownerInviteSnap.id,
                  ownerInviteSnap.data()
                );
                if (ownerRec && ownerRec.status === 'INACTIVE') {
                  wasActiveRef.current = false;
                  setAccountUser({ ...existingRecord, status: 'INACTIVE' });
                  setRevokedNotice(
                    'Akses Owner Anda di outlet ini telah dinonaktifkan. Silakan hubungi Owner utama.'
                  );
                  setAccountReady(true);
                  return;
                }
                if (ownerRec && ownerRec.status === 'ACTIVE') {
                  await updateDoc(
                    ownerInviteRef,
                    stripUndefined({
                      linkedUid: uid,
                      photoUrl: photoUrl || ownerRec.photoUrl || undefined,
                      lastLoginAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                    })
                  ).catch(() => {});
                }
              }
            }
            watchOwnerUserDoc(existingRecord.businessId);
            return;
          }

          if (existingRecord && existingRecord.role === 'EMPLOYEE') {
            if (!rawEmail || !firebaseUser.emailVerified) {
              wasActiveRef.current = false;
              setAccountUser({ ...existingRecord, status: 'INACTIVE' });
              setRevokedNotice('Email Google Anda belum terverifikasi.');
              setAccountReady(true);
              return;
            }

            const inviteRef = doc(
              db,
              'stores',
              existingRecord.businessId,
              'employees',
              rawEmail
            );
            let inviteSnap;
            try {
              inviteSnap = await getDocFromServer(inviteRef);
            } catch {
              inviteSnap = await getDoc(inviteRef);
            }
            if (cancelled) return;

            const invite = inviteSnap.exists()
              ? parseEmployeeInviteRecord(inviteSnap.id, inviteSnap.data())
              : null;

            if (
              !invite ||
              invite.businessId !== existingRecord.businessId ||
              invite.status === 'INACTIVE' ||
              existingRecord.status === 'INACTIVE'
            ) {
              wasActiveRef.current = false;
              setAccountUser({
                ...existingRecord,
                status: 'INACTIVE',
              });
              setRevokedNotice('Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.');
              setAccountReady(true);
              return;
            }

            await updateDoc(
              inviteRef,
              stripUndefined({
                linkedUid: uid,
                photoUrl: photoUrl || invite.photoUrl || undefined,
                lastLoginAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            );
            if (cancelled) return;
            attachEmployeeRealtimeWatchers(
              existingRecord.businessId,
              invite.nama,
              invite.photoUrl
            );
            return;
          }
        }

        // 3. No /users/{uid} yet -> check co-owner invite via /outlet_lookup/{hash} first, then /employee_access/{emailKey}
        if (rawEmail && firebaseUser.emailVerified) {
          const coOwnerBusinessId = await resolveBusinessIdByOutletEmail(rawEmail);
          if (cancelled) return;
          if (coOwnerBusinessId) {
            const ownerInviteRef = doc(db, 'stores', coOwnerBusinessId, 'owners', rawEmail);
            const ownerInviteSnap = await getDocFromServer(ownerInviteRef).catch(() =>
              getDoc(ownerInviteRef).catch(() => null)
            );
            if (cancelled) return;
            const ownerInvite = ownerInviteSnap?.exists()
              ? parseOwnerInviteRecord(ownerInviteSnap.id, ownerInviteSnap.data())
              : null;

            if (ownerInvite && ownerInvite.businessId === coOwnerBusinessId) {
              if (ownerInvite.status === 'INACTIVE') {
                wasActiveRef.current = false;
                setAccountUser({
                  uid,
                  businessId: ownerInvite.businessId,
                  nama: ownerInvite.nama,
                  email: rawEmail,
                  photoUrl: photoUrl || ownerInvite.photoUrl,
                  role: 'OWNER',
                  status: 'INACTIVE',
                  createdAt: ownerInvite.createdAt,
                  updatedAt: ownerInvite.updatedAt,
                });
                setRevokedNotice(
                  'Akses Owner Anda di outlet ini telah dinonaktifkan. Silakan hubungi Owner utama.'
                );
                setAccountReady(true);
                return;
              }

              await setDoc(
                userRef,
                stripUndefined({
                  uid,
                  businessId: ownerInvite.businessId,
                  nama: clampStr(ownerInvite.nama || fallbackName, 100, fallbackName),
                  email: rawEmail,
                  photoUrl: photoUrl || ownerInvite.photoUrl || undefined,
                  role: 'OWNER',
                  status: 'ACTIVE',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );

              await updateDoc(
                ownerInviteRef,
                stripUndefined({
                  linkedUid: uid,
                  photoUrl: photoUrl || ownerInvite.photoUrl || undefined,
                  lastLoginAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );

              if (cancelled) return;
              watchOwnerUserDoc(ownerInvite.businessId);
              return;
            }
          }

          let invitedBusinessId = '';
          const accessRef = doc(db, 'employee_access', rawEmail);
          try {
            const accessSnap = await getDocFromServer(accessRef);
            if (accessSnap.exists() && accessSnap.data().businessId) {
              invitedBusinessId = String(accessSnap.data().businessId);
            }
          } catch {
            const fallbackAccess = await getDoc(accessRef).catch(() => null);
            if (fallbackAccess?.exists() && fallbackAccess.data().businessId) {
              invitedBusinessId = String(fallbackAccess.data().businessId);
            }
          }

          if (!invitedBusinessId) {
            const legacyInviteRef = doc(
              db,
              'stores',
              LEGACY_CIRENG_BUSINESS_ID,
              'employees',
              rawEmail
            );
            const legacyInviteSnap = await getDocFromServer(legacyInviteRef).catch(() => null);
            if (legacyInviteSnap?.exists()) {
              invitedBusinessId = LEGACY_CIRENG_BUSINESS_ID;
            }
          }

          if (cancelled) return;

          if (invitedBusinessId) {
            const inviteRef = doc(db, 'stores', invitedBusinessId, 'employees', rawEmail);
            let inviteSnap;
            try {
              inviteSnap = await getDocFromServer(inviteRef);
            } catch {
              inviteSnap = await getDoc(inviteRef);
            }
            if (cancelled) return;

            const invite = inviteSnap.exists()
              ? parseEmployeeInviteRecord(inviteSnap.id, inviteSnap.data())
              : null;

            if (invite && invite.businessId === invitedBusinessId) {
              if (invite.status === 'INACTIVE') {
                wasActiveRef.current = false;
                setAccountUser({
                  uid,
                  businessId: invite.businessId,
                  nama: invite.nama,
                  email: rawEmail,
                  photoUrl: photoUrl || invite.photoUrl,
                  role: 'EMPLOYEE',
                  status: 'INACTIVE',
                  createdAt: invite.createdAt,
                  updatedAt: invite.updatedAt,
                });
                setRevokedNotice('Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.');
                setAccountReady(true);
                return;
              }

              await setDoc(
                userRef,
                stripUndefined({
                  uid,
                  businessId: invite.businessId,
                  nama: clampStr(invite.nama || fallbackName, 100, fallbackName),
                  email: rawEmail,
                  photoUrl: photoUrl || invite.photoUrl || undefined,
                  role: 'EMPLOYEE',
                  status: 'ACTIVE',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );

              await updateDoc(
                inviteRef,
                stripUndefined({
                  linkedUid: uid,
                  photoUrl: photoUrl || invite.photoUrl || undefined,
                  lastLoginAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );

              if (cancelled) return;
              attachEmployeeRealtimeWatchers(
                invite.businessId,
                invite.nama,
                invite.photoUrl
              );
              return;
            }
          }
        }

        // 4. Verified new Google user with no existing account & no invite -> UMKM registration or Outlet Gmail input
        wasActiveRef.current = false;
        clearWorkspaceAccessToken();
        setSheetsIntegration({ sheetsAutoSync: false });
        setAccountUser(null);
        setRevokedNotice(null);
        setAccountReady(true);
      } catch (error) {
        const msg = formatFirestoreErrorMessage(
          error,
          'Gagal memverifikasi akses akun Google Anda'
        );
        console.error('verifyAndWatchAccount error:', error);
        setRevokedNotice(msg);
        setAccountUser(null);
        setAccountReady(true);
      }
    };

    void verifyAndWatchAccount();

    return () => {
      cancelled = true;
      unsubUser?.();
      unsubInvite?.();
      unsubOwnerInvite?.();
    };
  }, [authReady, firebaseUser, pendingOutletEmail, verifyNonce, showToast]);

  const refreshEmployees = useCallback(async () => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) return;
    setEmployeesLoading(true);
    setEmployeeSyncError(null);
    try {
      const empQ = query(
        collection(db, 'stores', activeBusinessId, 'employees'),
        where('businessId', '==', activeBusinessId)
      );
      const ownerQ = query(
        collection(db, 'stores', activeBusinessId, 'owners'),
        where('businessId', '==', activeBusinessId)
      );
      const [empSnap, ownerSnap] = await Promise.all([
        getDocsFromServer(empQ),
        getDocsFromServer(ownerQ).catch(() => getDocs(ownerQ)),
      ]);
      const mapped = mapEmployeeInviteDocs(empSnap.docs);
      setEmployees(mapped);
      setOwners(mapOwnerInviteDocs(ownerSnap.docs));
      setEmployeeSyncError(null);

      // Silently ensure /employee_access lookup exists for legacy cireng_primadona invites
      if (activeBusinessId === LEGACY_CIRENG_BUSINESS_ID && mapped.length > 0) {
        void Promise.all(
          mapped.map(async (emp) => {
            try {
              const accessRef = doc(db, 'employee_access', emp.emailKey);
              const accessSnap = await getDocFromServer(accessRef);
              if (!accessSnap.exists()) {
                await setDoc(accessRef, {
                  emailKey: emp.emailKey,
                  businessId: emp.businessId,
                  ownerId: emp.ownerId || firebaseUser.uid,
                  role: 'EMPLOYEE',
                  status: emp.status,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            } catch {
              // Non-blocking backfill
            }
          })
        );
      }
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal mengambil daftar karyawan & owner UMKM dari Firestore'
      );
      setEmployeeSyncError(errMsg);
      console.error('refreshEmployees error:', error);
    } finally {
      setEmployeesLoading(false);
    }
  }, [firebaseUser, isOwnerAccount, activeBusinessId]);

  // Real-time listeners for OWNER /stores/{activeBusinessId}/employees & /owners
  useEffect(() => {
    if (!authReady || !firebaseUser || !accountReady || !isOwnerAccount || !activeBusinessId) {
      setEmployees([]);
      setOwners([]);
      setEmployeesLoading(false);
      setEmployeeSyncError(null);
      return;
    }

    const empQ = query(
      collection(db, 'stores', activeBusinessId, 'employees'),
      where('businessId', '==', activeBusinessId)
    );
    const ownerQ = query(
      collection(db, 'stores', activeBusinessId, 'owners'),
      where('businessId', '==', activeBusinessId)
    );
    setEmployeesLoading(true);
    setEmployeeSyncError(null);

    const unsubscribeEmp = onSnapshot(
      empQ,
      (snap) => {
        setEmployees(mapEmployeeInviteDocs(snap.docs));
        setEmployeesLoading(false);
        setEmployeeSyncError(null);
      },
      (error) => {
        const errMsg = formatFirestoreErrorMessage(
          error,
          'Gagal sinkronisasi daftar karyawan UMKM'
        );
        setEmployeesLoading(false);
        setEmployeeSyncError(errMsg);
        console.error('Firestore employees listener error:', error);
      }
    );

    const unsubscribeOwner = onSnapshot(
      ownerQ,
      (snap) => {
        setOwners(mapOwnerInviteDocs(snap.docs));
      },
      (error) => {
        console.error('Firestore owners listener error:', error);
      }
    );

    void refreshEmployees();

    return () => {
      unsubscribeEmp();
      unsubscribeOwner();
    };
  }, [authReady, firebaseUser, accountReady, isOwnerAccount, activeBusinessId, refreshEmployees]);

  // Subscribe to tenant store data ONLY when accountUser.status === 'ACTIVE' and activeBusinessId exists
  useEffect(() => {
    if (!authReady || !firebaseUser || !accountReady) return;
    if (!accountUser || accountUser.status !== 'ACTIVE' || !accountUser.businessId) {
      setEmployees([]);
      setCashiers([]);
      setProducts([]);
      setTransactions([]);
      setProductsLoaded(false);
      setTransactionsLoaded(false);
      setStoreOwnerId('');
      setSettings(NEUTRAL_STORE_SETTINGS);
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
      lastSyncedProductsSigRef.current = null;
      return;
    }

    const uid = firebaseUser.uid;
    const storeId = accountUser.businessId;
    const isOwner = accountUser.role === 'OWNER';
    if (!isOwner) {
      clearWorkspaceAccessToken();
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
    }
    const isLegacyCireng = storeId === LEGACY_CIRENG_BUSINESS_ID;
    const defaultSettingsForStore = isLegacyCireng
      ? INITIAL_SETTINGS
      : {
          ...NEUTRAL_STORE_SETTINGS,
          storeName: accountUser.nama ? `UMKM ${accountUser.nama}` : NEUTRAL_STORE_SETTINGS.storeName,
        };

    let cancelled = false;
    let unsubSettings: (() => void) | undefined;
    let unsubSheetsInteg: (() => void) | undefined;
    let unsubProducts: (() => void) | undefined;
    let unsubCashiers: (() => void) | undefined;
    let unsubTransactions: (() => void) | undefined;

    setProductsLoaded(false);
    setTransactionsLoaded(false);
    lastSyncedProductsSigRef.current = null;

    const bootstrapStoreAndSubscribe = async () => {
      try {
        const settingsPath = `stores/${storeId}/store/settings`;
        const settingsRef = doc(db, 'stores', storeId, 'store', 'settings');
        const productsPath = `stores/${storeId}/products`;
        const cashiersPath = `stores/${storeId}/cashiers`;
        const trxPath = `stores/${storeId}/transactions`;

        if (isOwner) {
          const settingsSnap = await getDoc(settingsRef);

          if (!settingsSnap.exists()) {
            if (isLegacyCireng) {
              // Legacy per-user data migration once for Cireng Primadona only
              const legacySettingsSnap = await getDoc(
                doc(db, 'users', uid, 'store', 'settings')
              );
              const lsData = legacySettingsSnap.exists() ? legacySettingsSnap.data() : null;

              await setDoc(settingsRef, {
                storeId,
                ownerId: uid,
                storeName: clampStr(
                  lsData?.storeName ? String(lsData.storeName) : INITIAL_SETTINGS.storeName,
                  100
                ),
                branchName: clampStr(
                  lsData?.branchName ? String(lsData.branchName) : INITIAL_SETTINGS.branchName,
                  100
                ),
                address: clampStr(
                  lsData?.address !== undefined ? String(lsData.address) : INITIAL_SETTINGS.address,
                  250
                ),
                phone: clampStr(
                  lsData?.phone !== undefined ? String(lsData.phone) : INITIAL_SETTINGS.phone,
                  40
                ),
                logoUrl: clampStr(
                  lsData?.logoUrl ? String(lsData.logoUrl) : INITIAL_SETTINGS.logoUrl,
                  350000
                ),
                shiftName: clampStr(
                  lsData?.shiftName ? String(lsData.shiftName) : INITIAL_SETTINGS.shiftName,
                  60
                ),
                shiftHours: clampStr(
                  lsData?.shiftHours ? String(lsData.shiftHours) : INITIAL_SETTINGS.shiftHours,
                  60
                ),
                dailyTarget: Math.max(
                  0,
                  Number(lsData?.dailyTarget ?? INITIAL_SETTINGS.dailyTarget) || 0
                ),
                monthlyTarget: Math.max(
                  0,
                  Number(lsData?.monthlyTarget ?? INITIAL_SETTINGS.monthlyTarget) || 0
                ),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });

              const legacyProdsSnap = await getDocs(
                query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid))
              );
              if (!legacyProdsSnap.empty) {
                const pBatch = writeBatch(db);
                legacyProdsSnap.docs.forEach((pDoc) => {
                  const d = pDoc.data();
                  pBatch.set(
                    doc(db, 'stores', storeId, 'products', pDoc.id),
                    stripUndefined({
                      storeId,
                      ownerId: uid,
                      sku: clampStr(String(d.sku || 'SKU'), 60),
                      name: clampStr(String(d.name || 'Produk'), 120),
                      shortDesc: clampStr(String(d.shortDesc || ''), 250),
                      category: d.category || 'goreng',
                      categoryLabel: clampStr(String(d.categoryLabel || 'Cireng Goreng'), 80),
                      badgeText: d.badgeText ? clampStr(String(d.badgeText), 40) : undefined,
                      badgeVariant: d.badgeVariant,
                      price: Math.max(0, Number(d.price) || 0),
                      hpp: Math.max(0, Number(d.hpp) || 0),
                      stock: Math.max(0, Number(d.stock) || 0),
                      unit: clampStr(String(d.unit || 'porsi'), 30),
                      minStock: Math.max(0, Number(d.minStock) || 0),
                      imageUrl: clampStr(String(d.imageUrl || ''), 350000),
                      featuredInPos: Boolean(d.featuredInPos),
                      createdAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                    })
                  );
                });
                await pBatch.commit();
              }

              const legacyCashiersSnap = await getDocs(
                query(collection(db, 'users', uid, 'cashiers'), where('ownerId', '==', uid))
              );
              if (!legacyCashiersSnap.empty) {
                const cBatch = writeBatch(db);
                legacyCashiersSnap.docs.forEach((cDoc) => {
                  const d = cDoc.data();
                  cBatch.set(doc(db, 'stores', storeId, 'cashiers', cDoc.id), {
                    storeId,
                    ownerId: uid,
                    name: clampStr(String(d.name || accountUser.nama), 100),
                    email: clampStr(String(d.email || accountUser.email), 160),
                    role: d.role === 'owner' ? 'owner' : 'kasir',
                    roleTitle: clampStr(String(d.roleTitle || 'Kasir Shift Pagi'), 80),
                    shift: clampStr(String(d.shift || INITIAL_SETTINGS.shiftHours), 60),
                    avatarUrl: clampStr(String(d.avatarUrl || DEWI_AVATAR_URL), 350000),
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                });
                await cBatch.commit();
              }

              const legacyTrxSnap = await getDocs(
                query(collection(db, 'users', uid, 'transactions'), where('ownerId', '==', uid))
              );
              if (!legacyTrxSnap.empty) {
                const docsToCopy = legacyTrxSnap.docs;
                const chunkSize = 200;
                for (let i = 0; i < docsToCopy.length; i += chunkSize) {
                  const slice = docsToCopy.slice(i, i + chunkSize);
                  const tBatch = writeBatch(db);
                  slice.forEach((tDoc) => {
                    const d = tDoc.data();
                    tBatch.set(
                      doc(db, 'stores', storeId, 'transactions', tDoc.id),
                      stripUndefined({
                        storeId,
                        ownerId: uid,
                        createdByUid: d.createdByUid ? String(d.createdByUid) : uid,
                        createdByEmail: d.createdByEmail
                          ? String(d.createdByEmail)
                          : accountUser.email,
                        code: String(d.code || '-'),
                        timestamp: String(d.timestamp || new Date().toISOString()),
                        displayTime: String(d.displayTime || '09:00'),
                        displayDate: String(d.displayDate || ''),
                        cashierName: String(d.cashierName || accountUser.nama),
                        method: d.method === 'qris' ? 'qris' : 'cash',
                        methodLabel: String(d.methodLabel || 'Cash / Tunai'),
                        referenceCode: d.referenceCode ? String(d.referenceCode) : undefined,
                        items:
                          Array.isArray(d.items) && d.items.length > 0
                            ? d.items
                            : [{ productId: '-', name: 'Penjualan', qty: 0, price: 0, hpp: 0 }],
                        subtotal: Math.max(0, Number(d.subtotal) || 0),
                        tax: Math.max(0, Number(d.tax) || 0),
                        total: Math.max(0, Number(d.total) || 0),
                        cashTendered:
                          d.cashTendered !== undefined ? Math.max(0, Number(d.cashTendered)) : undefined,
                        changeAmount:
                          d.changeAmount !== undefined ? Math.max(0, Number(d.changeAmount)) : undefined,
                        status: d.status === 'Selesai' ? 'Selesai' : 'Sukses',
                        channel:
                          d.channel === 'Takeaway' || d.channel === 'GoFood'
                            ? d.channel
                            : 'Kasir',
                        relativeTimeLabel: d.relativeTimeLabel
                          ? String(d.relativeTimeLabel)
                          : undefined,
                        createdAt: serverTimestamp(),
                      })
                    );
                  });
                  await tBatch.commit();
                }
              }
            } else {
              // Fallback initialization for any new UMKM if settings weren't created yet
              await setDoc(settingsRef, {
                storeId,
                ownerId: uid,
                storeName: clampStr(defaultSettingsForStore.storeName, 100),
                branchName: clampStr(defaultSettingsForStore.branchName, 100),
                address: clampStr(accountUser.phone ? '' : defaultSettingsForStore.address, 250),
                phone: clampStr(accountUser.phone || defaultSettingsForStore.phone, 40),
                logoUrl: '',
                shiftName: clampStr(NEUTRAL_STORE_SETTINGS.shiftName, 60),
                shiftHours: clampStr(NEUTRAL_STORE_SETTINGS.shiftHours, 60),
                dailyTarget: 0,
                monthlyTarget: 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }

          if (cancelled) return;

          // Migrate any legacy Google Sheets fields out of employee-readable store/settings into Owner-only integrations/googleSheets
          const sheetsIntegRef = doc(db, 'stores', storeId, 'integrations', 'googleSheets');
          const [curSettingsSnap, curIntegSnap] = await Promise.all([
            getDocFromServer(settingsRef).catch(() => getDoc(settingsRef).catch(() => null)),
            getDocFromServer(sheetsIntegRef).catch(() => getDoc(sheetsIntegRef).catch(() => null)),
          ]);
          if (cancelled) return;
          const curSettingsData = curSettingsSnap?.exists() ? curSettingsSnap.data() : null;
          const hasLegacySheetsInSettings = Boolean(
            curSettingsData &&
              (curSettingsData.sheetsSpreadsheetId !== undefined ||
                curSettingsData.sheetsSpreadsheetUrl !== undefined ||
                curSettingsData.sheetsSpreadsheetName !== undefined ||
                curSettingsData.sheetsAutoSync !== undefined ||
                curSettingsData.sheetsOwnerEmail !== undefined ||
                curSettingsData.sheetsLastSyncAt !== undefined)
          );
          if (hasLegacySheetsInSettings && curSettingsData) {
            const legacySheetId = String(curSettingsData.sheetsSpreadsheetId || '').trim();
            if (!curIntegSnap?.exists() && legacySheetId) {
              await setDoc(
                sheetsIntegRef,
                stripUndefined({
                  storeId,
                  ownerId: uid,
                  sheetsSpreadsheetId: clampStr(legacySheetId, 128),
                  sheetsSpreadsheetUrl: curSettingsData.sheetsSpreadsheetUrl
                    ? clampStr(String(curSettingsData.sheetsSpreadsheetUrl), 300)
                    : undefined,
                  sheetsSpreadsheetName: curSettingsData.sheetsSpreadsheetName
                    ? clampStr(String(curSettingsData.sheetsSpreadsheetName), 120)
                    : undefined,
                  sheetsAutoSync: Boolean(curSettingsData.sheetsAutoSync),
                  sheetsOwnerEmail: curSettingsData.sheetsOwnerEmail
                    ? clampStr(String(curSettingsData.sheetsOwnerEmail), 160)
                    : undefined,
                  sheetsLastSyncAt: curSettingsData.sheetsLastSyncAt
                    ? clampStr(String(curSettingsData.sheetsLastSyncAt), 64)
                    : undefined,
                  sheetsFormatVersion: 1,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              );
            }
            await updateDoc(settingsRef, {
              sheetsSpreadsheetId: deleteField(),
              sheetsSpreadsheetUrl: deleteField(),
              sheetsSpreadsheetName: deleteField(),
              sheetsAutoSync: deleteField(),
              sheetsOwnerEmail: deleteField(),
              sheetsLastSyncAt: deleteField(),
              updatedAt: serverTimestamp(),
            });
          }

          if (cancelled) return;

          // Ensure current active Owner exists in /stores/{storeId}/owners and /outlet_lookup/{hash}
          const latestSettingsSnap = await getDoc(settingsRef).catch(() => settingsSnap);
          const latestSettingsData = latestSettingsSnap.exists() ? latestSettingsSnap.data() : null;
          const resolvedSettingsOwnerId = latestSettingsData?.ownerId
            ? String(latestSettingsData.ownerId)
            : uid;
          const resolvedStoreName = clampStr(
            latestSettingsData?.storeName
              ? String(latestSettingsData.storeName)
              : defaultSettingsForStore.storeName,
            100,
            defaultSettingsForStore.storeName
          );
          const currentOwnerEmail = clampStr(
            firebaseUser.email || accountUser.email || '',
            160
          ).toLowerCase();

          if (currentOwnerEmail && isValidEmailAddress(currentOwnerEmail)) {
            const ownerDirRef = doc(db, 'stores', storeId, 'owners', currentOwnerEmail);
            const ownerDirSnap = await getDocFromServer(ownerDirRef).catch(() =>
              getDoc(ownerDirRef).catch(() => null)
            );
            if (!ownerDirSnap?.exists()) {
              await setDoc(
                ownerDirRef,
                stripUndefined({
                  emailKey: currentOwnerEmail,
                  businessId: storeId,
                  ownerId: uid,
                  nama: clampStr(
                    accountUser.nama || firebaseUser.displayName || 'Owner',
                    100,
                    'Owner'
                  ),
                  email: currentOwnerEmail,
                  role: 'OWNER',
                  status: 'ACTIVE',
                  isPrimary: Boolean(isLegacyCireng || resolvedSettingsOwnerId === uid),
                  linkedUid: uid,
                  photoUrl:
                    clampStr(firebaseUser.photoURL || accountUser.photoUrl || '', 200000) ||
                    undefined,
                  lastLoginAt: serverTimestamp(),
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                })
              ).catch(() => {});
            }

            try {
              const ownerHash = await sha256EmailHash(currentOwnerEmail);
              const lookupRef = doc(db, 'outlet_lookup', ownerHash);
              const lookupSnap = await getDocFromServer(lookupRef).catch(() =>
                getDoc(lookupRef).catch(() => null)
              );
              if (!lookupSnap?.exists()) {
                await setDoc(lookupRef, {
                  emailHash: ownerHash,
                  businessId: storeId,
                  ownerId: uid,
                  storeName: resolvedStoreName,
                  status: 'ACTIVE',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } else if (
                lookupSnap.data()?.businessId === storeId &&
                (lookupSnap.data()?.storeName !== resolvedStoreName ||
                  lookupSnap.data()?.status !== 'ACTIVE')
              ) {
                await updateDoc(lookupRef, {
                  ownerId: uid,
                  storeName: resolvedStoreName,
                  status: 'ACTIVE',
                  updatedAt: serverTimestamp(),
                });
              }
            } catch {
              // Non-blocking lookup backfill
            }
          }

          if (cancelled) return;

          // Ensure at least one primary cashier exists in this tenant store
          const existingCashiers = await getDocs(
            query(
              collection(db, 'stores', storeId, 'cashiers'),
              where('storeId', '==', storeId)
            )
          );
          if (existingCashiers.empty) {
            await setDoc(doc(db, 'stores', storeId, 'cashiers', 'kasir_primary'), {
              storeId,
              ownerId: uid,
              name: clampStr(accountUser.nama, 100, 'Owner POS'),
              email: clampStr(accountUser.email, 160),
              role: 'owner',
              roleTitle: `Owner · ${NEUTRAL_STORE_SETTINGS.shiftName}`,
              shift: NEUTRAL_STORE_SETTINGS.shiftHours,
              avatarUrl: clampStr(
                accountUser.photoUrl || (isLegacyCireng ? DEWI_AVATAR_URL : ''),
                350000
              ),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          if (cancelled) return;

          // Seed historical CSV transactions if store has no transactions yet and hasn't been seeded/reset
          const csvSeedKey = `${STORAGE_KEYS.CSV_SEEDED_PREFIX}${storeId}`;
          if (!localStorage.getItem(csvSeedKey)) {
            const existingTrxSnap = await getDocs(
              query(
                collection(db, 'stores', storeId, 'transactions'),
                where('storeId', '==', storeId)
              )
            );
            const staleCsvDocs = existingTrxSnap.docs.filter(
              (d) => d.id.startsWith('csv_cp') && d.data().code !== '-'
            );
            const hasV2CsvAlready = existingTrxSnap.docs.some(
              (d) => d.id.startsWith('csv_cp') && d.data().code === '-'
            );

            if (staleCsvDocs.length > 0) {
              const delChunk = 250;
              for (let i = 0; i < staleCsvDocs.length; i += delChunk) {
                const delBatch = writeBatch(db);
                staleCsvDocs.slice(i, i + delChunk).forEach((d) => delBatch.delete(d.ref));
                await delBatch.commit();
              }
            }

            if (existingTrxSnap.empty || (!hasV2CsvAlready && staleCsvDocs.length > 0)) {
              const csvList = buildCsvTransactions();
              const chunkSize = 200;
              for (let i = 0; i < csvList.length; i += chunkSize) {
                const slice = csvList.slice(i, i + chunkSize);
                const batch = writeBatch(db);
                slice.forEach((trx) => {
                  const trxRef = doc(db, 'stores', storeId, 'transactions', trx.id);
                  batch.set(
                    trxRef,
                    stripUndefined({
                      storeId,
                      ownerId: uid,
                      createdByUid: uid,
                      createdByEmail: accountUser.email,
                      code: trx.code,
                      timestamp: trx.timestamp,
                      displayTime: trx.displayTime,
                      displayDate: trx.displayDate,
                      cashierName: trx.cashierName,
                      method: trx.method,
                      methodLabel: trx.methodLabel,
                      referenceCode: trx.referenceCode,
                      items: trx.items,
                      subtotal: trx.subtotal,
                      tax: trx.tax,
                      total: trx.total,
                      cashTendered: trx.cashTendered,
                      changeAmount: trx.changeAmount,
                      status: trx.status,
                      channel: trx.channel,
                      relativeTimeLabel: trx.relativeTimeLabel,
                      createdAt: serverTimestamp(),
                    })
                  );
                });
                await batch.commit();
              }
              if (!cancelled) {
                showToast('307 transaksi data lama CSV berhasil dimuat!', 'success');
              }
            }
            localStorage.setItem(csvSeedKey, '1');
          }
        }

        if (cancelled) return;

        // Subscribe to tenant store settings (Drive/Sheets metadata intentionally excluded from employee-readable doc)
        unsubSettings = onSnapshot(
          settingsRef,
          (snap) => {
            if (!snap.exists()) return;
            const d = snap.data();
            if (d.ownerId) setStoreOwnerId(String(d.ownerId));
            setSettings({
              ...defaultSettingsForStore,
              storeName: String(d.storeName || defaultSettingsForStore.storeName),
              branchName: String(d.branchName || defaultSettingsForStore.branchName),
              address: String(d.address ?? defaultSettingsForStore.address),
              phone: String(d.phone ?? defaultSettingsForStore.phone),
              logoUrl: String(
                d.logoUrl !== undefined ? d.logoUrl : defaultSettingsForStore.logoUrl || ''
              ),
              shiftName: String(d.shiftName || NEUTRAL_STORE_SETTINGS.shiftName),
              shiftHours: String(d.shiftHours || NEUTRAL_STORE_SETTINGS.shiftHours),
              dailyTarget: Number(d.dailyTarget ?? 0),
              monthlyTarget: Number(d.monthlyTarget ?? 0),
              pb1Enabled: false,
            });
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, settingsPath);
            } catch (err) {
              setFirestoreError(err as Error);
            }
          }
        );

        // Owner-only Google Sheets / Drive integration listener (strictly denied to Employees in firestore.rules)
        if (isOwner) {
          const sheetsIntegPath = `stores/${storeId}/integrations/googleSheets`;
          const sheetsIntegRef = doc(db, 'stores', storeId, 'integrations', 'googleSheets');
          unsubSheetsInteg = onSnapshot(
            sheetsIntegRef,
            (snap) => {
              if (!snap.exists()) {
                setSheetsIntegration({ sheetsAutoSync: false });
                return;
              }
              const d = snap.data();
              setSheetsIntegration({
                sheetsSpreadsheetId: d.sheetsSpreadsheetId
                  ? String(d.sheetsSpreadsheetId)
                  : undefined,
                sheetsSpreadsheetUrl: d.sheetsSpreadsheetUrl
                  ? String(d.sheetsSpreadsheetUrl)
                  : undefined,
                sheetsSpreadsheetName: d.sheetsSpreadsheetName
                  ? String(d.sheetsSpreadsheetName)
                  : undefined,
                sheetsAutoSync: Boolean(d.sheetsAutoSync),
                sheetsOwnerEmail: d.sheetsOwnerEmail
                  ? String(d.sheetsOwnerEmail)
                  : undefined,
                sheetsLastSyncAt: d.sheetsLastSyncAt
                  ? String(d.sheetsLastSyncAt)
                  : undefined,
                sheetsFormatVersion:
                  d.sheetsFormatVersion !== undefined
                    ? Number(d.sheetsFormatVersion)
                    : undefined,
              });
            },
            (error) => {
              try {
                handleFirestoreError(error, OperationType.GET, sheetsIntegPath);
              } catch (err) {
                setFirestoreError(err as Error);
              }
            }
          );
        } else {
          setSheetsIntegration({ sheetsAutoSync: false });
        }

        // Subscribe to tenant products
        const productsQ = query(
          collection(db, 'stores', storeId, 'products'),
          where('storeId', '==', storeId)
        );
        unsubProducts = onSnapshot(
          productsQ,
          (snap) => {
            const nextProducts: Product[] = snap.docs
              .map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: docSnap.id,
                  sku: String(d.sku || ''),
                  name: String(d.name || ''),
                  shortDesc: String(d.shortDesc || ''),
                  category: d.category || 'umum',
                  categoryLabel: String(d.categoryLabel || 'Produk'),
                  badgeText: d.badgeText ? String(d.badgeText) : undefined,
                  badgeVariant: d.badgeVariant || undefined,
                  price: Number(d.price || 0),
                  hpp: Number(d.hpp || 0),
                  stock: Number(d.stock || 0),
                  unit: String(d.unit || 'pcs'),
                  minStock: Number(d.minStock ?? 5),
                  imageUrl: String(d.imageUrl || ''),
                  featuredInPos: Boolean(d.featuredInPos),
                  _createdMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : 0,
                };
              })
              .sort((a, b) => b._createdMs - a._createdMs)
              .map(({ _createdMs: _unused, ...rest }) => rest);
            setProducts(nextProducts);
            setProductsLoaded(true);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, productsPath);
            } catch (err) {
              setFirestoreError(err as Error);
            }
          }
        );

        // Subscribe to tenant cashiers
        const cashiersQ = query(
          collection(db, 'stores', storeId, 'cashiers'),
          where('storeId', '==', storeId)
        );
        unsubCashiers = onSnapshot(
          cashiersQ,
          (snap) => {
            const list: UserProfile[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                name: String(d.name || accountUser.nama),
                email: String(d.email || accountUser.email),
                role: d.role === 'owner' ? 'owner' : 'kasir',
                roleTitle: String(d.roleTitle || 'Kasir Shift Pagi'),
                shift: String(d.shift || '07:00 - 15:00'),
                avatarUrl: String(d.avatarUrl || ''),
              };
            });
            setCashiers(list);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, cashiersPath);
            } catch (err) {
              setFirestoreError(err as Error);
            }
          }
        );

        // Subscribe to tenant transactions
        const trxQ = query(
          collection(db, 'stores', storeId, 'transactions'),
          where('storeId', '==', storeId)
        );
        unsubTransactions = onSnapshot(
          trxQ,
          (snap) => {
            const list: Transaction[] = snap.docs
              .map((docSnap) => {
                const d = docSnap.data();
                return {
                  id: docSnap.id,
                  code: String(d.code || ''),
                  timestamp: String(d.timestamp || ''),
                  displayTime: String(d.displayTime || ''),
                  displayDate: String(d.displayDate || ''),
                  cashierName: String(d.cashierName || 'Kasir'),
                  method: d.method === 'qris' ? 'qris' : 'cash',
                  methodLabel: String(d.methodLabel || 'Cash / Tunai'),
                  referenceCode: d.referenceCode ? String(d.referenceCode) : undefined,
                  items: Array.isArray(d.items) ? d.items : [],
                  subtotal: Number(d.subtotal || 0),
                  tax: Number(d.tax || 0),
                  total: Number(d.total || 0),
                  cashTendered:
                    d.cashTendered !== undefined ? Number(d.cashTendered) : undefined,
                  changeAmount:
                    d.changeAmount !== undefined ? Number(d.changeAmount) : undefined,
                  status: d.status === 'Selesai' ? 'Selesai' : 'Sukses',
                  channel:
                    d.channel === 'Takeaway' || d.channel === 'GoFood'
                      ? d.channel
                      : 'Kasir',
                  relativeTimeLabel: d.relativeTimeLabel
                    ? String(d.relativeTimeLabel)
                    : undefined,
                  sheetsSynced: Boolean(d.sheetsSynced),
                  sheetsSyncedAt: d.sheetsSyncedAt ? String(d.sheetsSyncedAt) : undefined,
                  sheetsSpreadsheetId: d.sheetsSpreadsheetId
                    ? String(d.sheetsSpreadsheetId)
                    : undefined,
                } as Transaction;
              })
              .sort(
                (a, b) =>
                  new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
              );
            setTransactions(list);
            setTransactionsLoaded(true);
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, trxPath);
            } catch (err) {
              setFirestoreError(err as Error);
            }
          }
        );
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
        } catch (err) {
          setFirestoreError(err as Error);
        }
      }
    };

    void bootstrapStoreAndSubscribe();

    return () => {
      cancelled = true;
      unsubSettings?.();
      unsubSheetsInteg?.();
      unsubProducts?.();
      unsubCashiers?.();
      unsubTransactions?.();
    };
  }, [
    authReady,
    firebaseUser,
    accountReady,
    accountUser?.uid,
    accountUser?.businessId,
    accountUser?.status,
    accountUser?.role,
    showToast,
  ]);

  const user = useMemo<UserProfile | null>(() => {
    if (!firebaseUser || !accountUser || accountUser.status !== 'ACTIVE') return null;

    if (accountUser.role === 'OWNER') {
      const found = cashiers.find((c) => c.id === activeCashierId);
      if (found) return found;
      if (cashiers.length > 0) return cashiers[0];
      return {
        id: accountUser.uid,
        name: accountUser.nama,
        email: accountUser.email,
        role: 'owner',
        roleTitle: `Owner · ${settings.shiftName}`,
        shift: settings.shiftHours,
        avatarUrl: accountUser.photoUrl || firebaseUser.photoURL || '',
      };
    }

    const employeeShiftName = accountUser.shiftName || settings.shiftName;
    const employeeShiftHours = accountUser.shiftHours || settings.shiftHours;
    return {
      id: accountUser.uid,
      name: accountUser.nama,
      email: accountUser.email,
      role: 'kasir',
      roleTitle: `Karyawan · ${employeeShiftName}`,
      shift: employeeShiftHours,
      avatarUrl: accountUser.photoUrl || firebaseUser.photoURL || '',
    };
  }, [
    firebaseUser,
    accountUser,
    cashiers,
    activeCashierId,
    settings.shiftName,
    settings.shiftHours,
  ]);

  const clearPendingOutletEmail = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEYS.PENDING_OUTLET_EMAIL);
    } catch {
      // ignore
    }
    setPendingOutletEmail('');
    setOutletLoginError(null);
  }, []);

  const loginWithGoogle = async (outletEmail?: string) => {
    const cleanOutlet = (outletEmail ?? '').trim().toLowerCase();
    setOutletLoginError(null);
    setRevokedNotice(null);
    setRegisterBusinessError(null);

    if (cleanOutlet) {
      if (!isValidEmailAddress(cleanOutlet)) {
        const msg = 'Masukkan alamat Gmail Outlet / Owner yang valid.';
        setOutletLoginError(msg);
        showToast(msg, 'error');
        return;
      }
      try {
        sessionStorage.setItem(STORAGE_KEYS.PENDING_OUTLET_EMAIL, cleanOutlet);
      } catch {
        // ignore
      }
      setPendingOutletEmail(cleanOutlet);
    } else {
      clearPendingOutletEmail();
    }

    setAuthLoading(true);
    try {
      clearWorkspaceAccessToken();
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('Login Google dibatalkan.', 'info');
      } else if (code === 'auth/popup-blocked') {
        showToast('Popup Google diblokir browser. Izinkan popup untuk login.', 'error');
      } else {
        showToast('Gagal masuk dengan akun Google. Silakan coba lagi.', 'error');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const verifyOutletLogin = async (outletEmail: string): Promise<boolean> => {
    const cleanOutlet = outletEmail.trim().toLowerCase();
    setOutletLoginError(null);
    setRevokedNotice(null);
    if (!firebaseUser) {
      const msg = 'Silakan login dengan Google terlebih dahulu.';
      setOutletLoginError(msg);
      showToast(msg, 'error');
      return false;
    }
    if (!isValidEmailAddress(cleanOutlet)) {
      const msg = 'Masukkan alamat Gmail Outlet / Owner yang valid.';
      setOutletLoginError(msg);
      showToast(msg, 'error');
      return false;
    }
    try {
      sessionStorage.setItem(STORAGE_KEYS.PENDING_OUTLET_EMAIL, cleanOutlet);
    } catch {
      // ignore
    }
    setAccountReady(false);
    setPendingOutletEmail(cleanOutlet);
    setVerifyNonce((n) => n + 1);
    return true;
  };

  const registerBusiness = async (input: RegisterBusinessInput): Promise<boolean> => {
    setRegisterBusinessError(null);
    if (!firebaseUser) {
      const msg = 'Silakan login dengan Google terlebih dahulu.';
      setRegisterBusinessError(msg);
      return false;
    }
    const rawEmail = clampStr(firebaseUser.email || '', 160).toLowerCase();
    if (!rawEmail || !firebaseUser.emailVerified) {
      const msg = 'Email Google Anda harus terverifikasi untuk mendaftarkan UMKM.';
      setRegisterBusinessError(msg);
      showToast(msg, 'error');
      return false;
    }

    const cleanStoreName = clampStr(input.storeName, 100);
    const cleanOwnerName = clampStr(input.ownerName, 100);
    const cleanBranchName = clampStr(input.branchName, 100, 'Cabang Utama') || 'Cabang Utama';
    const cleanAddress = clampStr(input.address, 250);
    const cleanPhone = clampStr(input.phone, 40);

    if (!cleanStoreName) {
      const msg = 'Nama UMKM / usaha wajib diisi.';
      setRegisterBusinessError(msg);
      showToast(msg, 'error');
      return false;
    }
    if (!cleanOwnerName) {
      const msg = 'Nama lengkap pemilik wajib diisi.';
      setRegisterBusinessError(msg);
      showToast(msg, 'error');
      return false;
    }

    setAccountActionLoading(true);
    const uid = firebaseUser.uid;
    const userRef = doc(db, 'users', uid);

    try {
      const existingUserSnap = await getDocFromServer(userRef).catch(() => null);
      if (existingUserSnap?.exists()) {
        const existingRec = parseAppUserRecord(existingUserSnap.id, existingUserSnap.data());
        if (existingRec) {
          clearPendingOutletEmail();
          setAccountUser(existingRec);
          setAccountReady(true);
          setActiveScreenState('dashboard');
          return true;
        }
      }

      const newBusinessId = isLegacyCirengOwnerEmail(rawEmail)
        ? LEGACY_CIRENG_BUSINESS_ID
        : generateBusinessId(cleanStoreName);
      const photoUrl = clampStr(firebaseUser.photoURL || '', 200000);

      // Step 1: Create /users/{uid} with OWNER role & unique businessId
      await setDoc(
        userRef,
        stripUndefined({
          uid,
          businessId: newBusinessId,
          nama: cleanOwnerName,
          email: rawEmail,
          phone: cleanPhone || undefined,
          photoUrl: photoUrl || undefined,
          role: 'OWNER',
          status: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      const verifyUserSnap = await getDocFromServer(userRef);
      const verifiedUser = verifyUserSnap.exists()
        ? parseAppUserRecord(verifyUserSnap.id, verifyUserSnap.data())
        : null;
      if (
        !verifiedUser ||
        verifiedUser.role !== 'OWNER' ||
        verifiedUser.status !== 'ACTIVE' ||
        verifiedUser.businessId !== newBusinessId
      ) {
        throw new Error('Verifikasi akun Owner di Firestore gagal.');
      }

      // Step 2: Initialize isolated UMKM store settings, primary cashier, owner directory & outlet_lookup
      const settingsRef = doc(db, 'stores', newBusinessId, 'store', 'settings');
      const primaryCashierRef = doc(db, 'stores', newBusinessId, 'cashiers', 'kasir_primary');
      const ownerDirRef = doc(db, 'stores', newBusinessId, 'owners', rawEmail);
      const emailHash = await sha256EmailHash(rawEmail);
      const lookupRef = doc(db, 'outlet_lookup', emailHash);

      const initBatch = writeBatch(db);
      initBatch.set(settingsRef, {
        storeId: newBusinessId,
        ownerId: uid,
        storeName: cleanStoreName,
        branchName: cleanBranchName,
        address: cleanAddress,
        phone: cleanPhone,
        logoUrl: '',
        shiftName: NEUTRAL_STORE_SETTINGS.shiftName,
        shiftHours: NEUTRAL_STORE_SETTINGS.shiftHours,
        dailyTarget: 0,
        monthlyTarget: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      initBatch.set(primaryCashierRef, {
        storeId: newBusinessId,
        ownerId: uid,
        name: cleanOwnerName,
        email: rawEmail,
        role: 'owner',
        roleTitle: `Owner · ${NEUTRAL_STORE_SETTINGS.shiftName}`,
        shift: NEUTRAL_STORE_SETTINGS.shiftHours,
        avatarUrl: photoUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      initBatch.set(
        ownerDirRef,
        stripUndefined({
          emailKey: rawEmail,
          businessId: newBusinessId,
          ownerId: uid,
          nama: cleanOwnerName,
          email: rawEmail,
          role: 'OWNER',
          status: 'ACTIVE',
          isPrimary: true,
          linkedUid: uid,
          photoUrl: photoUrl || undefined,
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      initBatch.set(lookupRef, {
        emailHash,
        businessId: newBusinessId,
        ownerId: uid,
        storeName: cleanStoreName,
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await initBatch.commit();

      const verifyStoreSnap = await getDocFromServer(settingsRef);
      if (!verifyStoreSnap.exists()) {
        throw new Error('Gagal memverifikasi ruang data UMKM di Firestore.');
      }

      clearPendingOutletEmail();
      wasActiveRef.current = true;
      setRevokedNotice(null);
      setSettings({
        ...NEUTRAL_STORE_SETTINGS,
        storeName: cleanStoreName,
        branchName: cleanBranchName,
        address: cleanAddress,
        phone: cleanPhone,
        logoUrl: '',
      });
      setSheetsIntegration({ sheetsAutoSync: false });
      setAccountUser(verifiedUser);
      setAccountReady(true);
      setActiveScreenState('dashboard');
      showToast(`UMKM "${cleanStoreName}" berhasil didaftarkan!`, 'success');
      return true;
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal mendaftarkan UMKM baru di Firestore'
      );
      setRegisterBusinessError(errMsg);
      showToast(errMsg, 'error');
      console.error('registerBusiness error:', error);
      return false;
    } finally {
      setAccountActionLoading(false);
    }
  };

  const addEmployeeInvite = async (
    input: AddEmployeeInviteInput
  ): Promise<boolean> => {
    setAddEmployeeError(null);
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      const msg = 'Hanya Owner aktif yang dapat menambahkan karyawan.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    const cleanNama = clampStr(input.nama, 100);
    if (!cleanNama) {
      const msg = 'Nama lengkap karyawan wajib diisi.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    const cleanEmail = clampStr(input.email, 160).toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      const msg = 'Masukkan alamat Gmail karyawan yang valid.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    const ownerEmail = clampStr(firebaseUser.email || '', 160).toLowerCase();
    if (
      cleanEmail === ownerEmail ||
      (isLegacyCirengStore && isLegacyCirengOwnerEmail(cleanEmail)) ||
      owners.some((o) => o.emailKey === cleanEmail || o.email === cleanEmail)
    ) {
      const msg = 'Email tersebut sudah terdaftar sebagai Owner outlet ini.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    if (employees.some((e) => e.emailKey === cleanEmail || e.email === cleanEmail)) {
      const msg = `Email ${cleanEmail} sudah terdaftar di UMKM ${settings.storeName}.`;
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    setAccountActionLoading(true);
    const inviteRef = doc(db, 'stores', activeBusinessId, 'employees', cleanEmail);
    const ownerDirCheckRef = doc(db, 'stores', activeBusinessId, 'owners', cleanEmail);
    const accessRef = doc(db, 'employee_access', cleanEmail);

    try {
      const [existingSnap, existingOwnerSnap] = await Promise.all([
        getDocFromServer(inviteRef),
        getDocFromServer(ownerDirCheckRef).catch(() => null),
      ]);
      if (existingOwnerSnap?.exists()) {
        const msg = `Email ${cleanEmail} sudah terdaftar sebagai Owner outlet ini.`;
        setAddEmployeeError(msg);
        showToast(msg, 'error');
        return false;
      }
      if (existingSnap.exists()) {
        const msg = `Email ${cleanEmail} sudah terdaftar di UMKM ${settings.storeName}.`;
        setAddEmployeeError(msg);
        showToast(msg, 'error');
        return false;
      }

      // Write default /employee_access only if unclaimed; employees working across multiple outlets
      // can always sign in to this outlet by providing this outlet's Gmail.
      let shouldWriteAccessIndex = false;
      try {
        const accessSnap = await getDocFromServer(accessRef);
        if (!accessSnap.exists()) {
          shouldWriteAccessIndex = true;
        }
      } catch {
        shouldWriteAccessIndex = false;
      }

      const cleanShiftName = clampStr(
        input.shiftName,
        60,
        settings.shiftName || 'Shift Pagi'
      );
      const cleanShiftHours = clampStr(
        input.shiftHours,
        60,
        settings.shiftHours || '07:00 - 15:00'
      );

      const batch = writeBatch(db);
      batch.set(inviteRef, {
        emailKey: cleanEmail,
        businessId: activeBusinessId,
        ownerId: firebaseUser.uid,
        nama: cleanNama,
        email: cleanEmail,
        role: 'EMPLOYEE',
        status: 'ACTIVE',
        shiftName: cleanShiftName,
        shiftHours: cleanShiftHours,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (shouldWriteAccessIndex) {
        batch.set(accessRef, {
          emailKey: cleanEmail,
          businessId: activeBusinessId,
          ownerId: firebaseUser.uid,
          role: 'EMPLOYEE',
          status: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      const verifySnap = await getDocFromServer(inviteRef);
      const verified = verifySnap.exists()
        ? parseEmployeeInviteRecord(verifySnap.id, verifySnap.data())
        : null;
      if (
        !verified ||
        verified.businessId !== activeBusinessId ||
        verified.role !== 'EMPLOYEE' ||
        verified.status !== 'ACTIVE'
      ) {
        throw new Error('Data karyawan belum terkonfirmasi di server Firestore.');
      }

      await refreshEmployees();
      showToast(`Karyawan ${cleanNama} (${cleanEmail}) berhasil ditambahkan & aktif!`, 'success');
      return true;
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal menambahkan karyawan ke Firestore'
      );
      setAddEmployeeError(errMsg);
      showToast(errMsg, 'error');
      console.error('addEmployeeInvite error:', error);
      return false;
    } finally {
      setAccountActionLoading(false);
    }
  };

  const addOwnerInvite = async (
    input: AddEmployeeInviteInput
  ): Promise<boolean> => {
    setAddEmployeeError(null);
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      const msg = 'Hanya Owner aktif yang dapat menambahkan Owner outlet.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    const cleanNama = clampStr(input.nama, 100);
    if (!cleanNama) {
      const msg = 'Nama lengkap Owner wajib diisi.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    const cleanEmail = clampStr(input.email, 160).toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      const msg = 'Masukkan alamat Gmail Owner yang valid.';
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    const myEmail = clampStr(firebaseUser.email || '', 160).toLowerCase();
    if (
      cleanEmail === myEmail ||
      owners.some((o) => o.emailKey === cleanEmail || o.email === cleanEmail)
    ) {
      const msg = `Email ${cleanEmail} sudah terdaftar sebagai Owner di outlet ${settings.storeName}.`;
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    if (employees.some((e) => e.emailKey === cleanEmail || e.email === cleanEmail)) {
      const msg = `Email ${cleanEmail} sudah terdaftar sebagai Karyawan di outlet ini.`;
      setAddEmployeeError(msg);
      showToast(msg, 'error');
      return false;
    }

    setAccountActionLoading(true);
    try {
      const ownerDirRef = doc(db, 'stores', activeBusinessId, 'owners', cleanEmail);
      const empDirRef = doc(db, 'stores', activeBusinessId, 'employees', cleanEmail);
      const emailHash = await sha256EmailHash(cleanEmail);
      const lookupRef = doc(db, 'outlet_lookup', emailHash);

      const [existingOwnerSnap, existingEmpSnap, existingLookupSnap] = await Promise.all([
        getDocFromServer(ownerDirRef),
        getDocFromServer(empDirRef).catch(() => null),
        getDocFromServer(lookupRef).catch(() => null),
      ]);

      if (existingOwnerSnap.exists()) {
        const msg = `Email ${cleanEmail} sudah terdaftar sebagai Owner di outlet ini.`;
        setAddEmployeeError(msg);
        showToast(msg, 'error');
        return false;
      }
      if (existingEmpSnap?.exists()) {
        const msg = `Email ${cleanEmail} sudah terdaftar sebagai Karyawan di outlet ini.`;
        setAddEmployeeError(msg);
        showToast(msg, 'error');
        return false;
      }
      if (
        existingLookupSnap?.exists() &&
        existingLookupSnap.data()?.businessId !== activeBusinessId &&
        existingLookupSnap.data()?.status === 'ACTIVE'
      ) {
        const msg = `Email ${cleanEmail} sudah menjadi Owner aktif di outlet lain.`;
        setAddEmployeeError(msg);
        showToast(msg, 'error');
        return false;
      }

      const storeLabel = clampStr(settings.storeName, 100, 'Outlet UMKM');
      const batch = writeBatch(db);
      batch.set(ownerDirRef, {
        emailKey: cleanEmail,
        businessId: activeBusinessId,
        ownerId: firebaseUser.uid,
        nama: cleanNama,
        email: cleanEmail,
        role: 'OWNER',
        status: 'ACTIVE',
        isPrimary: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (existingLookupSnap?.exists() && existingLookupSnap.data()?.businessId === activeBusinessId) {
        batch.update(lookupRef, {
          ownerId: firebaseUser.uid,
          storeName: storeLabel,
          status: 'ACTIVE',
          updatedAt: serverTimestamp(),
        });
      } else if (!existingLookupSnap?.exists()) {
        batch.set(lookupRef, {
          emailHash,
          businessId: activeBusinessId,
          ownerId: firebaseUser.uid,
          storeName: storeLabel,
          status: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      const verifySnap = await getDocFromServer(ownerDirRef);
      const verified = verifySnap.exists()
        ? parseOwnerInviteRecord(verifySnap.id, verifySnap.data())
        : null;
      if (
        !verified ||
        verified.businessId !== activeBusinessId ||
        verified.role !== 'OWNER' ||
        verified.status !== 'ACTIVE'
      ) {
        throw new Error('Data Owner tambahan belum terkonfirmasi di server Firestore.');
      }

      await refreshEmployees();
      showToast(`Owner ${cleanNama} (${cleanEmail}) berhasil ditambahkan!`, 'success');
      return true;
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal menambahkan Owner tambahan ke Firestore'
      );
      setAddEmployeeError(errMsg);
      showToast(errMsg, 'error');
      console.error('addOwnerInvite error:', error);
      return false;
    } finally {
      setAccountActionLoading(false);
    }
  };

  const updateEmployeeStatus = async (
    emailKey: string,
    nextStatus: AccountStatus
  ): Promise<void> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat mengubah status karyawan.', 'error');
      return;
    }
    const cleanKey = emailKey.trim().toLowerCase();
    const target = employees.find((e) => e.emailKey === cleanKey);
    if (!target) {
      showToast('Data karyawan tidak ditemukan.', 'error');
      return;
    }

    try {
      const batch = writeBatch(db);
      const inviteRef = doc(db, 'stores', activeBusinessId, 'employees', target.emailKey);
      batch.update(inviteRef, {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const accessRef = doc(db, 'employee_access', target.emailKey);
      const accessSnap = await getDocFromServer(accessRef).catch(() => null);
      if (accessSnap) {
        if (accessSnap.exists()) {
          if (accessSnap.data()?.businessId === activeBusinessId) {
            batch.update(accessRef, {
              status: nextStatus,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          batch.set(accessRef, {
            emailKey: target.emailKey,
            businessId: activeBusinessId,
            ownerId: firebaseUser.uid,
            role: 'EMPLOYEE',
            status: nextStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (target.linkedUid) {
        const linkedUserRef = doc(db, 'users', target.linkedUid);
        const linkedSnap = await getDocFromServer(linkedUserRef).catch(() => null);
        if (linkedSnap?.exists() && linkedSnap.data()?.businessId === activeBusinessId) {
          batch.update(linkedUserRef, {
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      showToast(
        `Akun ${target.nama} berhasil ${nextStatus === 'ACTIVE' ? 'diaktifkan' : 'dinonaktifkan'}.`,
        nextStatus === 'ACTIVE' ? 'success' : 'info'
      );
      await refreshEmployees();
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal memperbarui status karyawan'
      );
      showToast(errMsg, 'error');
      console.error('updateEmployeeStatus error:', error);
    }
  };

  const updateEmployeeShift = async (
    emailKey: string,
    shiftName: string,
    shiftHours: string
  ): Promise<boolean> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat mengubah shift karyawan.', 'error');
      return false;
    }
    const cleanKey = emailKey.trim().toLowerCase();
    const target = employees.find((e) => e.emailKey === cleanKey);
    if (!target) {
      showToast('Data karyawan tidak ditemukan.', 'error');
      return false;
    }
    const cleanShiftName = clampStr(shiftName, 60);
    const cleanShiftHours = clampStr(shiftHours, 60);
    if (!cleanShiftName || !cleanShiftHours) {
      showToast('Nama shift dan jam kerja wajib diisi.', 'error');
      return false;
    }

    try {
      const inviteRef = doc(db, 'stores', activeBusinessId, 'employees', target.emailKey);
      await updateDoc(inviteRef, {
        shiftName: cleanShiftName,
        shiftHours: cleanShiftHours,
        updatedAt: serverTimestamp(),
      });
      await refreshEmployees();
      showToast(
        `Shift ${target.nama} diperbarui ke ${cleanShiftName} (${cleanShiftHours}).`,
        'success'
      );
      return true;
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal memperbarui shift karyawan'
      );
      showToast(errMsg, 'error');
      console.error('updateEmployeeShift error:', error);
      return false;
    }
  };

  const deleteEmployeeInvite = async (emailKey: string): Promise<boolean> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner aktif yang dapat menghapus akun karyawan.', 'error');
      return false;
    }
    const cleanKey = emailKey.trim().toLowerCase();
    const target = employees.find((e) => e.emailKey === cleanKey);
    if (!target) {
      showToast('Data karyawan tidak ditemukan.', 'error');
      return false;
    }
    if (isLegacyCirengOwnerEmail(cleanKey)) {
      showToast('Akun Owner utama tidak dapat dihapus.', 'error');
      return false;
    }

    try {
      const batch = writeBatch(db);
      const inviteRef = doc(db, 'stores', activeBusinessId, 'employees', target.emailKey);
      batch.delete(inviteRef);

      const accessRef = doc(db, 'employee_access', target.emailKey);
      const accessSnap = await getDocFromServer(accessRef).catch(() => null);
      if (accessSnap?.exists() && accessSnap.data()?.businessId === activeBusinessId) {
        batch.delete(accessRef);
      }

      if (target.linkedUid && target.linkedUid !== firebaseUser.uid) {
        const linkedUserRef = doc(db, 'users', target.linkedUid);
        const linkedSnap = await getDocFromServer(linkedUserRef).catch(() => null);
        if (
          linkedSnap?.exists() &&
          linkedSnap.data()?.businessId === activeBusinessId &&
          linkedSnap.data()?.role === 'EMPLOYEE'
        ) {
          batch.delete(linkedUserRef);
        }
      }

      await batch.commit();
      const verifySnap = await getDocFromServer(inviteRef).catch(() => null);
      if (verifySnap?.exists()) {
        throw new Error('Akun karyawan masih terdaftar di Firestore.');
      }

      await refreshEmployees();
      showToast(
        `Akun karyawan ${target.nama} (${target.email}) telah dihapus. Riwayat transaksi tetap tersimpan.`,
        'info'
      );
      return true;
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal menghapus akun karyawan dari Firestore'
      );
      showToast(errMsg, 'error');
      console.error('deleteEmployeeInvite error:', error);
      return false;
    }
  };

  const updateOwnerStatus = async (
    emailKey: string,
    nextStatus: AccountStatus
  ): Promise<void> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner aktif yang dapat mengubah status Owner lain.', 'error');
      return;
    }
    const cleanKey = emailKey.trim().toLowerCase();
    const myEmail = clampStr(firebaseUser.email || '', 160).toLowerCase();
    const target = owners.find((o) => o.emailKey === cleanKey);
    if (!target) {
      showToast('Data Owner tidak ditemukan.', 'error');
      return;
    }
    if (cleanKey === myEmail) {
      showToast('Anda tidak dapat menonaktifkan akun Owner Anda sendiri.', 'error');
      return;
    }
    if (target.isPrimary || isLegacyCirengOwnerEmail(target.emailKey)) {
      showToast('Owner utama outlet tidak dapat dinonaktifkan.', 'error');
      return;
    }

    try {
      const batch = writeBatch(db);
      const ownerDirRef = doc(db, 'stores', activeBusinessId, 'owners', target.emailKey);
      batch.update(ownerDirRef, {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const emailHash = await sha256EmailHash(target.emailKey);
      const lookupRef = doc(db, 'outlet_lookup', emailHash);
      const lookupSnap = await getDocFromServer(lookupRef).catch(() => null);
      if (lookupSnap?.exists() && lookupSnap.data()?.businessId === activeBusinessId) {
        batch.update(lookupRef, {
          ownerId: firebaseUser.uid,
          storeName: clampStr(settings.storeName, 100, 'Outlet UMKM'),
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } else if (lookupSnap && !lookupSnap.exists() && nextStatus === 'ACTIVE') {
        batch.set(lookupRef, {
          emailHash,
          businessId: activeBusinessId,
          ownerId: firebaseUser.uid,
          storeName: clampStr(settings.storeName, 100, 'Outlet UMKM'),
          status: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (target.linkedUid) {
        const linkedUserRef = doc(db, 'users', target.linkedUid);
        const linkedSnap = await getDocFromServer(linkedUserRef).catch(() => null);
        if (linkedSnap?.exists() && linkedSnap.data()?.businessId === activeBusinessId) {
          batch.update(linkedUserRef, {
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      showToast(
        `Akses Owner ${target.nama} berhasil ${nextStatus === 'ACTIVE' ? 'diaktifkan' : 'dinonaktifkan'}.`,
        nextStatus === 'ACTIVE' ? 'success' : 'info'
      );
      await refreshEmployees();
    } catch (error) {
      const errMsg = formatFirestoreErrorMessage(
        error,
        'Gagal memperbarui status Owner'
      );
      showToast(errMsg, 'error');
      console.error('updateOwnerStatus error:', error);
    }
  };

  const logout = async () => {
    try {
      clearPendingOutletEmail();
      clearWorkspaceAccessToken();
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
      setProductsLoaded(false);
      setTransactionsLoaded(false);
      lastSyncedProductsSigRef.current = null;
      setSheetsSyncError(null);
      setRevokedNotice(null);
      setRegisterBusinessError(null);
      await signOut(auth);
      setActiveScreenState('login');
      showToast('Anda telah keluar dari akun Google.', 'info');
    } catch {
      showToast('Gagal keluar dari sesi.', 'error');
    }
  };

  const updateUserProfile = (next: Partial<UserProfile>) => {
    if (!firebaseUser || !user || !isOwnerAccount || !activeBusinessId) return;
    const targetCashier = cashiers.find((c) => c.id === user.id);
    if (!targetCashier) return;

    const updated = { ...targetCashier, ...next };
    const path = `stores/${activeBusinessId}/cashiers/${targetCashier.id}`;
    void updateDoc(doc(db, 'stores', activeBusinessId, 'cashiers', targetCashier.id), {
      name: clampStr(updated.name, 100, 'Kasir'),
      email: clampStr(updated.email, 160),
      role: updated.role === 'owner' ? 'owner' : 'kasir',
      roleTitle: clampStr(updated.roleTitle, 80, 'Kasir Shift Pagi'),
      shift: clampStr(updated.shift, 60, '07:00 - 15:00'),
      avatarUrl: clampStr(updated.avatarUrl || '', 350000),
      updatedAt: serverTimestamp(),
    }).catch((error) => {
      handleFirestoreError(error, OperationType.UPDATE, path);
    });
  };

  const addCashier = (input: NewCashierInput) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat menambah kasir.', 'error');
      return;
    }
    const cleanName = clampStr(input.name, 100);
    if (!cleanName) {
      showToast('Nama kasir wajib diisi.', 'error');
      return;
    }
    const uid = firebaseUser.uid;
    const cleanShiftName = clampStr(input.shiftName, 40, 'Shift Pagi');
    const cleanShiftHours = clampStr(input.shiftHours, 60, '07:00 - 15:00');
    const cashierId = `kasir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const emailSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '.') || 'kasir';
    const email = clampStr(input.email || `${emailSlug}@kasir.umkm`, 160);
    const path = `stores/${activeBusinessId}/cashiers/${cashierId}`;

    void setDoc(doc(db, 'stores', activeBusinessId, 'cashiers', cashierId), {
      storeId: activeBusinessId,
      ownerId: uid,
      name: cleanName,
      email,
      role: 'kasir',
      roleTitle: clampStr(`Kasir ${cleanShiftName}`, 80),
      shift: cleanShiftHours,
      avatarUrl: clampStr(input.avatarUrl || '', 350000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
      .then(() => {
        showToast(`Kasir "${cleanName}" berhasil ditambahkan!`, 'success');
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, path);
      });
  };

  const switchCashier = (cashierId: string) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) return;
    const target = cashiers.find((c) => c.id === cashierId);
    if (!target) return;
    setActiveCashierId(cashierId);
    const derivedShiftName = target.roleTitle.replace(/^Kasir\s+/i, '').trim();
    if (derivedShiftName || target.shift) {
      const settingsPath = `stores/${activeBusinessId}/store/settings`;
      void updateDoc(doc(db, 'stores', activeBusinessId, 'store', 'settings'), {
        shiftName: clampStr(derivedShiftName || settings.shiftName, 60),
        shiftHours: clampStr(target.shift || settings.shiftHours, 60),
        updatedAt: serverTimestamp(),
      }).catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, settingsPath);
      });
    }
    showToast(`Kasir aktif diganti ke ${target.name}.`, 'success');
  };

  const deleteCashier = (cashierId: string) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat menghapus kasir.', 'error');
      return;
    }
    if (cashiers.length <= 1) {
      showToast('Minimal harus ada 1 kasir aktif.', 'error');
      return;
    }
    const target = cashiers.find((c) => c.id === cashierId);
    const path = `stores/${activeBusinessId}/cashiers/${cashierId}`;
    void deleteDoc(doc(db, 'stores', activeBusinessId, 'cashiers', cashierId))
      .then(() => {
        if (activeCashierId === cashierId) {
          const next = cashiers.find((c) => c.id !== cashierId);
          if (next) setActiveCashierId(next.id);
        }
        if (target) {
          showToast(`Kasir "${target.name}" dihapus dari daftar.`, 'info');
        }
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.DELETE, path);
      });
  };

  const addProduct = (productInput: Omit<Product, 'id'>) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat menambah produk.', 'error');
      return;
    }
    const uid = firebaseUser.uid;
    const productId = `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const path = `stores/${activeBusinessId}/products/${productId}`;

    const payload = stripUndefined({
      storeId: activeBusinessId,
      ownerId: uid,
      sku: clampStr(productInput.sku, 60, `SKU-${Date.now()}`),
      name: clampStr(productInput.name, 120, 'Produk Baru'),
      shortDesc: clampStr(productInput.shortDesc, 250),
      category: productInput.category || 'umum',
      categoryLabel: clampStr(productInput.categoryLabel, 80, 'Produk'),
      badgeText: productInput.badgeText ? clampStr(productInput.badgeText, 40) : undefined,
      badgeVariant: productInput.badgeVariant,
      price: Math.max(0, Number(productInput.price) || 0),
      hpp: Math.max(0, Number(productInput.hpp) || 0),
      stock: Math.max(0, Number(productInput.stock) || 0),
      unit: clampStr(productInput.unit, 30, 'pcs'),
      minStock: Math.max(0, Number(productInput.minStock) || 0),
      imageUrl: clampStr(productInput.imageUrl || '', 350000),
      featuredInPos: Boolean(productInput.featuredInPos),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    void setDoc(doc(db, 'stores', activeBusinessId, 'products', productId), payload)
      .then(() => {
        showToast(`Produk "${productInput.name}" berhasil ditambahkan!`, 'success');
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.CREATE, path);
      });
  };

  const updateProduct = (updated: Product) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat mengedit harga atau detail produk.', 'error');
      return;
    }
    const path = `stores/${activeBusinessId}/products/${updated.id}`;

    const payload = stripUndefined({
      sku: clampStr(updated.sku, 60, 'SKU'),
      name: clampStr(updated.name, 120, 'Produk'),
      shortDesc: clampStr(updated.shortDesc, 250),
      category: updated.category || 'umum',
      categoryLabel: clampStr(updated.categoryLabel, 80, 'Produk'),
      badgeText: updated.badgeText ? clampStr(updated.badgeText, 40) : undefined,
      badgeVariant: updated.badgeVariant,
      price: Math.max(0, Number(updated.price) || 0),
      hpp: Math.max(0, Number(updated.hpp) || 0),
      stock: Math.max(0, Number(updated.stock) || 0),
      unit: clampStr(updated.unit, 30, 'pcs'),
      minStock: Math.max(0, Number(updated.minStock) || 0),
      imageUrl: clampStr(updated.imageUrl || '', 350000),
      featuredInPos: Boolean(updated.featuredInPos),
      updatedAt: serverTimestamp(),
    });

    void updateDoc(doc(db, 'stores', activeBusinessId, 'products', updated.id), payload)
      .then(() => {
        showToast(`Perubahan pada "${updated.name}" disimpan.`, 'success');
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, path);
      });
  };

  const deleteProduct = (id: string) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat menghapus produk.', 'error');
      return;
    }
    const target = products.find((p) => p.id === id);
    const path = `stores/${activeBusinessId}/products/${id}`;
    setCart((prev) => prev.filter((c) => c.productId !== id));

    void deleteDoc(doc(db, 'stores', activeBusinessId, 'products', id))
      .then(() => {
        if (target) {
          showToast(`"${target.name}" dihapus dari katalog.`, 'info');
        }
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.DELETE, path);
      });
  };

  const adjustStock = (id: string, newStock: number) => {
    if (!firebaseUser || !isActiveAccount || !activeBusinessId) {
      showToast('Akses ditolak: akun belum berstatus ACTIVE.', 'error');
      return;
    }
    const safeStock = Math.max(0, Number(newStock) || 0);
    const target = products.find((p) => p.id === id);
    const path = `stores/${activeBusinessId}/products/${id}`;

    void updateDoc(doc(db, 'stores', activeBusinessId, 'products', id), {
      stock: safeStock,
      updatedAt: serverTimestamp(),
    })
      .then(() => {
        if (target) {
          showToast(
            `Stok ${target.name} diperbarui menjadi ${safeStock} ${target.unit}.`,
            'success'
          );
        }
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, path);
      });
  };

  const addToCart = (product: Product) => {
    if (product.stock <= 0) {
      showToast(`Stok ${product.name} sedang habis!`, 'error');
      return;
    }
    if (cart.length >= 50 && !cart.some((c) => c.productId === product.id)) {
      showToast('Maksimal 50 jenis produk per transaksi.', 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          showToast(
            `Stok maksimal ${product.name} tercapai (${product.stock}).`,
            'error'
          );
          return prev;
        }
        return prev.map((c) =>
          c.productId === product.id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      return [
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          price: product.price,
          hpp: product.hpp,
          qty: 1,
        },
        ...prev,
      ];
    });
    showToast(`+1 ${product.name} masuk keranjang`, 'success');
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.productId !== productId) return c;
          const nextQty = c.qty + delta;
          if (nextQty <= 0) return null;
          const prod = products.find((p) => p.id === productId);
          if (prod && nextQty > prod.stock) {
            showToast(`Stok ${prod.name} tersisa ${prod.stock}.`, 'error');
            return c;
          }
          return { ...c, qty: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  };

  const clearCart = () => {
    setCart([]);
  };

  const resetCartAfterSale = () => {
    setCart([]);
  };

  const completeCheckout = (
    method: PaymentMethod,
    cashTendered?: number
  ): Transaction | null => {
    if (!firebaseUser || !isActiveAccount || !activeBusinessId) {
      showToast('Akses kasir ditolak: akun belum aktif.', 'error');
      return null;
    }
    if (cart.length === 0) {
      showToast('Keranjang belanja masih kosong.', 'error');
      return null;
    }

    const uid = firebaseUser.uid;
    const boundedCart = cart.slice(0, 50);
    const subtotal = boundedCart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const tax = 0;
    const total = subtotal;

    const methodLabels: Record<PaymentMethod, string> = {
      cash: 'Cash / Tunai',
      qris: 'QRIS',
    };

    const codePrefix = isLegacyCirengStore ? '#CP-' : '#TRX-';
    const maxCodeNum = transactions.reduce((max, t) => {
      const m = /^#(?:CP|TRX)-(\d+)$/i.exec(t.code.trim());
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const nextNumber = maxCodeNum + 1;
    const padded = String(nextNumber).padStart(3, '0');
    const now = new Date();
    const trxId = `trx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const newTrx: Transaction = {
      id: trxId,
      code: `${codePrefix}${padded}`,
      timestamp: now.toISOString(),
      displayTime: formatIndoTime(now),
      displayDate: formatIndoDate(now),
      cashierName: clampStr(user?.name || accountUser?.nama || 'Kasir', 100),
      method,
      methodLabel: methodLabels[method],
      referenceCode:
        method === 'qris'
          ? `QRIS-${Math.floor(10000000 + Math.random() * 89999999)}`
          : undefined,
      items: boundedCart.map((c) =>
        stripUndefined({
          productId: c.productId,
          name: c.name,
          qty: c.qty,
          price: c.price,
          hpp: c.hpp,
          note: c.note,
        }) as unknown as Transaction['items'][number]
      ),
      subtotal,
      tax,
      total,
      cashTendered: method === 'cash' ? cashTendered || total : undefined,
      changeAmount:
        method === 'cash' && cashTendered
          ? Math.max(0, cashTendered - total)
          : 0,
      status: 'Sukses',
      channel: 'Kasir',
      relativeTimeLabel: clampStr(
        accountUser?.role === 'EMPLOYEE' && accountUser.shiftName
          ? accountUser.shiftName
          : settings.shiftName || 'Sesi 1',
        40
      ),
    };

    const batch = writeBatch(db);
    const trxRef = doc(db, 'stores', activeBusinessId, 'transactions', trxId);
    batch.set(
      trxRef,
      stripUndefined({
        storeId: activeBusinessId,
        ownerId: storeOwnerId || uid,
        createdByUid: uid,
        createdByEmail: clampStr(accountUser?.email || firebaseUser.email || '', 160),
        code: newTrx.code,
        timestamp: newTrx.timestamp,
        displayTime: newTrx.displayTime,
        displayDate: newTrx.displayDate,
        cashierName: newTrx.cashierName,
        method: newTrx.method,
        methodLabel: newTrx.methodLabel,
        referenceCode: newTrx.referenceCode,
        items: newTrx.items,
        subtotal: newTrx.subtotal,
        tax: newTrx.tax,
        total: newTrx.total,
        cashTendered: newTrx.cashTendered,
        changeAmount: newTrx.changeAmount,
        status: newTrx.status,
        channel: newTrx.channel,
        relativeTimeLabel: newTrx.relativeTimeLabel,
        createdAt: serverTimestamp(),
      })
    );

    boundedCart.forEach((bought) => {
      const prod = products.find((p) => p.id === bought.productId);
      if (prod) {
        const prodRef = doc(db, 'stores', activeBusinessId, 'products', prod.id);
        batch.update(prodRef, {
          stock: Math.max(0, prod.stock - bought.qty),
          updatedAt: serverTimestamp(),
        });
      }
    });

    const batchPath = `stores/${activeBusinessId}/transactions/${trxId}`;
    void batch
      .commit()
      .then(() => {
        if (
          isOwnerAccount &&
          sheetsIntegration.sheetsAutoSync &&
          sheetsIntegration.sheetsSpreadsheetId &&
          sheetsIntegration.sheetsFormatVersion === 2
        ) {
          void syncTransactionsBatch([newTrx], {
            spreadsheetId: sheetsIntegration.sheetsSpreadsheetId,
            silentIfNoToken: true,
          });
        }
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.WRITE, batchPath);
      });

    setCart([]);
    return newTrx;
  };

  const updateSettings = (next: Partial<StoreSettings>) => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat mengubah pengaturan toko.', 'error');
      return;
    }
    const settingsPath = `stores/${activeBusinessId}/store/settings`;
    const merged = { ...settings, ...next };

    const updatePayload = stripUndefined({
      storeName: clampStr(merged.storeName, 100, settings.storeName || 'Kasir UMKM'),
      branchName: clampStr(merged.branchName, 100, 'Cabang Utama'),
      address: clampStr(merged.address, 250),
      phone: clampStr(merged.phone, 40),
      logoUrl: clampStr(merged.logoUrl ?? '', 350000),
      shiftName: clampStr(merged.shiftName, 60, 'Shift Pagi'),
      shiftHours: clampStr(merged.shiftHours, 60, '07:00 - 15:00'),
      dailyTarget: Math.max(0, Number(merged.dailyTarget) || 0),
      monthlyTarget: Math.max(0, Number(merged.monthlyTarget) || 0),
      updatedAt: serverTimestamp(),
    });

    void updateDoc(doc(db, 'stores', activeBusinessId, 'store', 'settings'), updatePayload)
      .then(() => {
        if (next.storeName !== undefined) {
          const nextStoreName = clampStr(
            merged.storeName,
            100,
            settings.storeName || 'Kasir UMKM'
          );
          const ownerEmails = Array.from(
            new Set(
              [
                ...owners.filter((o) => o.status === 'ACTIVE').map((o) => o.emailKey),
                clampStr(firebaseUser.email || '', 160).toLowerCase(),
              ].filter((e) => isValidEmailAddress(e))
            )
          );
          void Promise.all(
            ownerEmails.map(async (oEmail) => {
              try {
                const emailHash = await sha256EmailHash(oEmail);
                const lookupRef = doc(db, 'outlet_lookup', emailHash);
                const snap = await getDocFromServer(lookupRef).catch(() => null);
                if (snap?.exists() && snap.data()?.businessId === activeBusinessId) {
                  await updateDoc(lookupRef, {
                    ownerId: firebaseUser.uid,
                    storeName: nextStoreName,
                    status: 'ACTIVE',
                    updatedAt: serverTimestamp(),
                  });
                }
              } catch {
                // non-blocking lookup sync
              }
            })
          );
        }
        if ((next.shiftName !== undefined || next.shiftHours !== undefined) && user) {
          const targetCashier = cashiers.find((c) => c.id === user.id);
          if (targetCashier) {
            void updateDoc(
              doc(db, 'stores', activeBusinessId, 'cashiers', targetCashier.id),
              {
                roleTitle:
                  targetCashier.role === 'kasir'
                    ? clampStr(`Kasir ${merged.shiftName}`, 80)
                    : targetCashier.roleTitle,
                shift:
                  targetCashier.role === 'kasir'
                    ? clampStr(merged.shiftHours, 60)
                    : targetCashier.shift,
                updatedAt: serverTimestamp(),
              }
            ).catch((error) => {
              handleFirestoreError(
                error,
                OperationType.UPDATE,
                `stores/${activeBusinessId}/cashiers/${targetCashier.id}`
              );
            });
          }
        }
        showToast('Pengaturan toko berhasil diperbarui.', 'success');
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.UPDATE, settingsPath);
      });
  };

  const resetAllDemoData = () => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat mereset data toko.', 'error');
      return;
    }
    localStorage.setItem(`${STORAGE_KEYS.CSV_SEEDED_PREFIX}${activeBusinessId}`, '1');

    const deleteRefs = [
      ...products.map((p) => doc(db, 'stores', activeBusinessId, 'products', p.id)),
      ...transactions.map((t) => doc(db, 'stores', activeBusinessId, 'transactions', t.id)),
    ];

    const runReset = async () => {
      const chunkSize = 300;
      for (let i = 0; i < deleteRefs.length; i += chunkSize) {
        const batch = writeBatch(db);
        deleteRefs.slice(i, i + chunkSize).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }

      const settingsRef = doc(db, 'stores', activeBusinessId, 'store', 'settings');
      await updateDoc(settingsRef, {
        dailyTarget: 0,
        monthlyTarget: 0,
        updatedAt: serverTimestamp(),
      });
    };

    setCart([]);
    void runReset()
      .then(() => {
        showToast('Produk & transaksi UMKM direset ke awal (0 transaksi).', 'info');
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.WRITE, `stores/${activeBusinessId}`);
      });
  };

  const importCsvTransactions = async () => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat memuat data transaksi CSV.', 'error');
      return;
    }
    const uid = firebaseUser.uid;
    const csvList = buildCsvTransactions();
    try {
      const existingCsvSnap = await getDocs(
        query(
          collection(db, 'stores', activeBusinessId, 'transactions'),
          where('storeId', '==', activeBusinessId)
        )
      );
      const existingCsvDocs = existingCsvSnap.docs.filter((d) =>
        d.id.startsWith('csv_cp')
      );
      const delChunk = 250;
      for (let i = 0; i < existingCsvDocs.length; i += delChunk) {
        const delBatch = writeBatch(db);
        existingCsvDocs.slice(i, i + delChunk).forEach((d) => delBatch.delete(d.ref));
        await delBatch.commit();
      }

      const chunkSize = 200;
      for (let i = 0; i < csvList.length; i += chunkSize) {
        const slice = csvList.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        slice.forEach((trx) => {
          const trxRef = doc(db, 'stores', activeBusinessId, 'transactions', trx.id);
          batch.set(
            trxRef,
            stripUndefined({
              storeId: activeBusinessId,
              ownerId: storeOwnerId || uid,
              createdByUid: uid,
              createdByEmail: clampStr(accountUser?.email || firebaseUser.email || '', 160),
              code: trx.code,
              timestamp: trx.timestamp,
              displayTime: trx.displayTime,
              displayDate: trx.displayDate,
              cashierName: trx.cashierName,
              method: trx.method,
              methodLabel: trx.methodLabel,
              referenceCode: trx.referenceCode,
              items: trx.items,
              subtotal: trx.subtotal,
              tax: trx.tax,
              total: trx.total,
              cashTendered: trx.cashTendered,
              changeAmount: trx.changeAmount,
              status: trx.status,
              channel: trx.channel,
              relativeTimeLabel: trx.relativeTimeLabel,
              createdAt: serverTimestamp(),
            })
          );
        });
        await batch.commit();
      }
      localStorage.setItem(`${STORAGE_KEYS.CSV_SEEDED_PREFIX}${activeBusinessId}`, '1');
      showToast('307 transaksi data lama CSV berhasil dimuat!', 'success');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `stores/${activeBusinessId}/transactions`
      );
    }
  };

  // Enforce strict Drive/Sheets token & integration isolation for non-Owners
  useEffect(() => {
    if (accountReady && (!isOwnerAccount || accountUser?.role !== 'OWNER')) {
      clearWorkspaceAccessToken();
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
    }
  }, [accountReady, isOwnerAccount, accountUser?.role]);

  // Subscribe to strictly in-memory Workspace OAuth token changes
  useEffect(() => {
    setWorkspaceTokenReady(Boolean(getWorkspaceAccessToken()));
    return subscribeWorkspaceTokenChange(() => {
      setWorkspaceTokenReady(Boolean(getWorkspaceAccessToken()));
    });
  }, []);

  // Compute anonymized sheet fingerprint so transaction docs never expose raw Drive IDs to Employees
  useEffect(() => {
    let cancelled = false;
    const sheetId = sheetsIntegration.sheetsSpreadsheetId || '';
    if (!isOwnerAccount || !sheetId) {
      setSheetsTargetHash('');
      return;
    }
    void sha256EmailHash(`sheet:${sheetId}`).then((hash) => {
      if (!cancelled) setSheetsTargetHash(hash);
    });
    return () => {
      cancelled = true;
    };
  }, [isOwnerAccount, sheetsIntegration.sheetsSpreadsheetId]);

  // Reset attempted Sheets sync cache whenever tenant, spreadsheet, or token changes
  useEffect(() => {
    sheetsAttemptedIdsRef.current.clear();
    if (!workspaceTokenReady) {
      sheetsUpgradeAttemptedRef.current.clear();
      lastSyncedProductsSigRef.current = null;
    }
    setSheetsSyncError(null);
  }, [activeBusinessId, sheetsIntegration.sheetsSpreadsheetId, workspaceTokenReady]);

  const productsSyncSignature = useMemo(() => {
    return [...products]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p) => `${p.id}|${p.sku}|${p.name}|${p.categoryLabel}|${p.price}|${p.hpp}`)
      .join(';;');
  }, [products]);

  const effectiveSettings = useMemo<StoreSettings>(() => {
    if (!isOwnerAccount) {
      const employeeShiftName =
        accountUser?.role === 'EMPLOYEE' && accountUser.shiftName
          ? accountUser.shiftName
          : settings.shiftName;
      const employeeShiftHours =
        accountUser?.role === 'EMPLOYEE' && accountUser.shiftHours
          ? accountUser.shiftHours
          : settings.shiftHours;
      return {
        ...settings,
        shiftName: employeeShiftName,
        shiftHours: employeeShiftHours,
        sheetsSpreadsheetId: undefined,
        sheetsSpreadsheetUrl: undefined,
        sheetsSpreadsheetName: undefined,
        sheetsAutoSync: false,
        sheetsOwnerEmail: undefined,
        sheetsLastSyncAt: undefined,
      };
    }
    return {
      ...settings,
      sheetsSpreadsheetId: sheetsIntegration.sheetsSpreadsheetId,
      sheetsSpreadsheetUrl: sheetsIntegration.sheetsSpreadsheetUrl,
      sheetsSpreadsheetName: sheetsIntegration.sheetsSpreadsheetName,
      sheetsAutoSync: sheetsIntegration.sheetsAutoSync,
      sheetsOwnerEmail: sheetsIntegration.sheetsOwnerEmail,
      sheetsLastSyncAt: sheetsIntegration.sheetsLastSyncAt,
    };
  }, [
    settings,
    isOwnerAccount,
    accountUser?.role,
    accountUser?.shiftName,
    accountUser?.shiftHours,
    sheetsIntegration,
  ]);

  const saveGoogleSheetsIntegration = useCallback(
    async (fields: Partial<SheetsIntegrationState>) => {
      if (!firebaseUser || !isOwnerAccount || !activeBusinessId) return;
      const integRef = doc(db, 'stores', activeBusinessId, 'integrations', 'googleSheets');
      const existingSnap = await getDocFromServer(integRef).catch(() =>
        getDoc(integRef).catch(() => null)
      );
      const cleanFields = stripUndefined({
        sheetsSpreadsheetId:
          fields.sheetsSpreadsheetId !== undefined
            ? clampStr(fields.sheetsSpreadsheetId, 128)
            : undefined,
        sheetsSpreadsheetUrl:
          fields.sheetsSpreadsheetUrl !== undefined
            ? clampStr(fields.sheetsSpreadsheetUrl, 300)
            : undefined,
        sheetsSpreadsheetName:
          fields.sheetsSpreadsheetName !== undefined
            ? clampStr(fields.sheetsSpreadsheetName, 120)
            : undefined,
        sheetsAutoSync:
          fields.sheetsAutoSync !== undefined ? Boolean(fields.sheetsAutoSync) : undefined,
        sheetsOwnerEmail:
          fields.sheetsOwnerEmail !== undefined
            ? clampStr(fields.sheetsOwnerEmail, 160)
            : undefined,
        sheetsLastSyncAt:
          fields.sheetsLastSyncAt !== undefined
            ? clampStr(fields.sheetsLastSyncAt, 64)
            : undefined,
        sheetsFormatVersion:
          fields.sheetsFormatVersion !== undefined
            ? Math.max(1, Number(fields.sheetsFormatVersion) || 1)
            : undefined,
      });

      if (existingSnap?.exists()) {
        await updateDoc(integRef, {
          ...cleanFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(integRef, {
          storeId: activeBusinessId,
          ownerId: firebaseUser.uid,
          sheetsAutoSync: Boolean(fields.sheetsAutoSync),
          ...cleanFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    },
    [firebaseUser, isOwnerAccount, activeBusinessId]
  );

  const isTransactionSyncedToCurrentSheet = useCallback(
    (trx: Transaction, targetSheetId: string, targetHash: string) => {
      if (!trx.sheetsSynced) return false;
      return (
        trx.sheetsSpreadsheetId === targetSheetId ||
        (Boolean(targetHash) && trx.sheetsSpreadsheetId === targetHash)
      );
    },
    []
  );

  const markTransactionsSyncedInFirestore = useCallback(
    async (trxIds: string[], spreadsheetId: string, syncedAtIso: string) => {
      if (!activeBusinessId || !isOwnerAccount) return;
      const sheetFingerprint = await sha256EmailHash(`sheet:${spreadsheetId}`);
      if (trxIds.length > 0) {
        const chunkSize = 350;
        for (let i = 0; i < trxIds.length; i += chunkSize) {
          const slice = trxIds.slice(i, i + chunkSize);
          const batch = writeBatch(db);
          slice.forEach((tid) => {
            const trxRef = doc(db, 'stores', activeBusinessId, 'transactions', tid);
            batch.update(trxRef, {
              sheetsSynced: true,
              sheetsSyncedAt: clampStr(syncedAtIso, 64),
              sheetsSpreadsheetId: sheetFingerprint,
            });
          });
          await batch.commit();
        }
      }
      await saveGoogleSheetsIntegration({
        sheetsLastSyncAt: clampStr(syncedAtIso, 64),
      });
    },
    [activeBusinessId, isOwnerAccount, saveGoogleSheetsIntegration]
  );

  const syncTransactionsBatch = useCallback(
    async (
      targetTransactions: Transaction[],
      options?: {
        spreadsheetId?: string;
        silentIfNoToken?: boolean;
        showSuccessToast?: boolean;
      }
    ): Promise<boolean> => {
      const targetSheetId =
        options?.spreadsheetId || sheetsIntegration.sheetsSpreadsheetId || '';
      if (
        !firebaseUser ||
        !isOwnerAccount ||
        !activeBusinessId ||
        !targetSheetId ||
        targetTransactions.length === 0
      ) {
        return false;
      }

      const token = getWorkspaceAccessToken();
      if (!token) {
        if (!options?.silentIfNoToken) {
          setSheetsSyncError(
            'Sesi otorisasi Google Sheets perlu dihubungkan ulang untuk merekap transaksi.'
          );
        }
        return false;
      }

      if (sheetsSyncLockRef.current) return false;
      sheetsSyncLockRef.current = true;
      setSheetsSyncing(true);
      setSheetsSyncError(null);

      try {
        const result = await appendTransactionsToSheet({
          accessToken: token,
          spreadsheetId: targetSheetId,
          transactions: targetTransactions,
          products,
        });

        const syncedAtIso = new Date().toISOString();
        if (result.syncedTransactionIds.length > 0) {
          await markTransactionsSyncedInFirestore(
            result.syncedTransactionIds,
            targetSheetId,
            syncedAtIso
          );
        }

        if (options?.showSuccessToast && result.appendedTransactionsCount > 0) {
          showToast(
            `${result.appendedTransactionsCount} transaksi berhasil direkap ke Google Sheets!`,
            'success'
          );
        } else if (
          !options?.silentIfNoToken &&
          result.appendedTransactionsCount === 1
        ) {
          showToast('Transaksi otomatis terekap ke Google Sheets.', 'success');
        }
        return true;
      } catch (error) {
        if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
          clearWorkspaceAccessToken();
          targetTransactions.forEach((t) => sheetsAttemptedIdsRef.current.delete(t.id));
          setSheetsSyncError(
            'Izin Google Sheets sesi ini habis. Klik Hubungkan Ulang untuk melanjutkan auto-rekap.'
          );
        } else {
          const msg =
            error instanceof Error
              ? error.message
              : 'Gagal merekap transaksi ke Google Sheets.';
          setSheetsSyncError(msg);
          if (!options?.silentIfNoToken) {
            showToast(msg, 'error');
          }
        }
        return false;
      } finally {
        sheetsSyncLockRef.current = false;
        setSheetsSyncing(false);
      }
    },
    [
      firebaseUser,
      isOwnerAccount,
      activeBusinessId,
      sheetsIntegration.sheetsSpreadsheetId,
      products,
      markTransactionsSyncedInFirestore,
      showToast,
    ]
  );

  // Automatic one-time upgrade for existing/legacy spreadsheets (rebuilds PETUNJUK, 8-col tbl_transaksi, live tbl_produk, and resets dark navy rows to clean white)
  useEffect(() => {
    if (
      !firebaseUser ||
      !isOwnerAccount ||
      !activeBusinessId ||
      !sheetsIntegration.sheetsSpreadsheetId ||
      sheetsIntegration.sheetsFormatVersion === 2 ||
      !workspaceTokenReady ||
      !productsLoaded ||
      !transactionsLoaded ||
      sheetsSyncing ||
      sheetsSyncLockRef.current
    ) {
      return;
    }

    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    const attemptKey = `${activeBusinessId}:${targetSheetId}`;
    if (sheetsUpgradeAttemptedRef.current.has(attemptKey)) return;

    const token = getWorkspaceAccessToken();
    if (!token) return;

    sheetsUpgradeAttemptedRef.current.add(attemptKey);
    sheetsSyncLockRef.current = true;
    setSheetsSyncing(true);
    setSheetsSyncError(null);

    void (async () => {
      try {
        const result = await rebuildAllTransactionsInSheet({
          accessToken: token,
          spreadsheetId: targetSheetId,
          transactions,
          products,
        });
        lastSyncedProductsSigRef.current = productsSyncSignature;
        const nowIso = new Date().toISOString();
        await markTransactionsSyncedInFirestore(
          transactions.map((t) => t.id),
          targetSheetId,
          nowIso
        );
        await saveGoogleSheetsIntegration({
          sheetsFormatVersion: 2,
          sheetsLastSyncAt: nowIso,
        });
        sheetsAttemptedIdsRef.current.clear();
        showToast(
          `Format & data lama Google Sheets diperbarui otomatis (${result.totalTransactions} transaksi).`,
          'success'
        );
      } catch (error) {
        if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
          clearWorkspaceAccessToken();
          sheetsUpgradeAttemptedRef.current.delete(attemptKey);
        }
        const msg =
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui format lama Google Sheets.';
        setSheetsSyncError(msg);
      } finally {
        sheetsSyncLockRef.current = false;
        setSheetsSyncing(false);
      }
    })();
  }, [
    firebaseUser,
    isOwnerAccount,
    activeBusinessId,
    sheetsIntegration.sheetsSpreadsheetId,
    sheetsIntegration.sheetsFormatVersion,
    workspaceTokenReady,
    productsLoaded,
    transactionsLoaded,
    sheetsSyncing,
    transactions,
    products,
    productsSyncSignature,
    markTransactionsSyncedInFirestore,
    saveGoogleSheetsIntegration,
    showToast,
  ]);

  // Automatic background sync for Owner: catches up Employee & offline transactions in real time
  useEffect(() => {
    if (
      !isOwnerAccount ||
      !sheetsIntegration.sheetsAutoSync ||
      !sheetsIntegration.sheetsSpreadsheetId ||
      sheetsIntegration.sheetsFormatVersion !== 2 ||
      !workspaceTokenReady ||
      !transactionsLoaded ||
      !productsLoaded ||
      sheetsSyncing
    ) {
      return;
    }

    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    const pending = transactions.filter(
      (t) =>
        !isTransactionSyncedToCurrentSheet(t, targetSheetId, sheetsTargetHash) &&
        !sheetsAttemptedIdsRef.current.has(t.id)
    );
    if (pending.length === 0) return;

    pending.forEach((t) => sheetsAttemptedIdsRef.current.add(t.id));
    void syncTransactionsBatch(pending, {
      spreadsheetId: targetSheetId,
      silentIfNoToken: true,
      showSuccessToast: pending.length > 1,
    });
  }, [
    isOwnerAccount,
    sheetsIntegration.sheetsAutoSync,
    sheetsIntegration.sheetsSpreadsheetId,
    sheetsIntegration.sheetsFormatVersion,
    sheetsTargetHash,
    workspaceTokenReady,
    transactionsLoaded,
    productsLoaded,
    sheetsSyncing,
    transactions,
    isTransactionSyncedToCurrentSheet,
    syncTransactionsBatch,
  ]);

  // Automatic background sync for tbl_produk whenever Owner adds/edits/deletes products
  useEffect(() => {
    if (
      !firebaseUser ||
      !isOwnerAccount ||
      !activeBusinessId ||
      !sheetsIntegration.sheetsAutoSync ||
      !sheetsIntegration.sheetsSpreadsheetId ||
      sheetsIntegration.sheetsFormatVersion !== 2 ||
      !workspaceTokenReady ||
      !productsLoaded ||
      sheetsSyncing
    ) {
      return;
    }

    if (lastSyncedProductsSigRef.current === productsSyncSignature) {
      return;
    }

    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    const timer = setTimeout(() => {
      if (sheetsSyncLockRef.current) return;
      const token = getWorkspaceAccessToken();
      if (!token) return;

      sheetsSyncLockRef.current = true;
      setSheetsSyncing(true);
      setSheetsSyncError(null);

      void (async () => {
        try {
          await syncProductsTabToSheet({
            accessToken: token,
            spreadsheetId: targetSheetId,
            products,
          });
          lastSyncedProductsSigRef.current = productsSyncSignature;
          await saveGoogleSheetsIntegration({
            sheetsLastSyncAt: new Date().toISOString(),
          });
        } catch (error) {
          if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
            clearWorkspaceAccessToken();
          }
          const msg =
            error instanceof Error
              ? error.message
              : 'Gagal menyinkronkan tab tbl_produk ke Google Sheets.';
          setSheetsSyncError(msg);
        } finally {
          sheetsSyncLockRef.current = false;
          setSheetsSyncing(false);
        }
      })();
    }, 650);

    return () => clearTimeout(timer);
  }, [
    firebaseUser,
    isOwnerAccount,
    activeBusinessId,
    sheetsIntegration.sheetsAutoSync,
    sheetsIntegration.sheetsSpreadsheetId,
    sheetsIntegration.sheetsFormatVersion,
    workspaceTokenReady,
    productsLoaded,
    sheetsSyncing,
    products,
    productsSyncSignature,
    saveGoogleSheetsIntegration,
  ]);

  const unsyncedSheetsCount = useMemo(() => {
    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    if (!isOwnerAccount || !targetSheetId) return transactions.length;
    return transactions.filter(
      (t) => !isTransactionSyncedToCurrentSheet(t, targetSheetId, sheetsTargetHash)
    ).length;
  }, [
    isOwnerAccount,
    transactions,
    sheetsIntegration.sheetsSpreadsheetId,
    sheetsTargetHash,
    isTransactionSyncedToCurrentSheet,
  ]);

  const authorizeGoogleSheets = async (): Promise<boolean> => {
    if (!firebaseUser || !isOwnerAccount) {
      showToast('Hanya Owner yang dapat menghubungkan Google Sheets.', 'error');
      return false;
    }
    setSheetsSyncing(true);
    setSheetsSyncError(null);
    try {
      await authorizeWorkspaceAccess(firebaseUser.email || accountUser?.email);
      sheetsAttemptedIdsRef.current.clear();
      sheetsUpgradeAttemptedRef.current.clear();
      showToast('Izin Google Sheets & Drive berhasil dihubungkan!', 'success');
      return true;
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal menghubungkan izin Google Sheets.';
      setSheetsSyncError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setSheetsSyncing(false);
    }
  };

  const createAndConnectGoogleSheets = async (
    syncExistingTransactions = true
  ): Promise<boolean> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) {
      showToast('Hanya Owner yang dapat membuat Google Sheets rekap.', 'error');
      return false;
    }
    setSheetsSyncing(true);
    setSheetsSyncError(null);

    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await authorizeWorkspaceAccess(
          firebaseUser.email || accountUser?.email
        );
      }

      const info = await createOwnerSalesSpreadsheet({
        accessToken: token,
        storeName: settings.storeName,
        branchName: settings.branchName,
        products,
      });

      const ownerEmail = clampStr(
        firebaseUser.email || accountUser?.email || '',
        160
      ).toLowerCase();
      const nowIso = new Date().toISOString();

      await saveGoogleSheetsIntegration({
        sheetsSpreadsheetId: clampStr(info.spreadsheetId, 128),
        sheetsSpreadsheetUrl: clampStr(info.spreadsheetUrl, 300),
        sheetsSpreadsheetName: clampStr(info.title, 120),
        sheetsAutoSync: true,
        sheetsOwnerEmail: ownerEmail,
        sheetsLastSyncAt: nowIso,
        sheetsFormatVersion: 2,
      });
      lastSyncedProductsSigRef.current = productsSyncSignature;

      if (syncExistingTransactions && transactions.length > 0) {
        const res = await appendTransactionsToSheet({
          accessToken: token,
          spreadsheetId: info.spreadsheetId,
          transactions,
          products,
        });
        if (res.syncedTransactionIds.length > 0) {
          await markTransactionsSyncedInFirestore(
            res.syncedTransactionIds,
            info.spreadsheetId,
            new Date().toISOString()
          );
        }
      }

      sheetsAttemptedIdsRef.current.clear();
      showToast(
        `Google Sheets "${info.title}" dibuat di Google Drive Anda & auto-rekap aktif!`,
        'success'
      );
      return true;
    } catch (error) {
      if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
        clearWorkspaceAccessToken();
      }
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal membuat spreadsheet di Google Drive.';
      setSheetsSyncError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setSheetsSyncing(false);
    }
  };

  const previewExistingGoogleSheet = async (
    urlOrId: string
  ): Promise<SpreadsheetInfo | null> => {
    if (!firebaseUser || !isOwnerAccount) return null;
    const spreadsheetId = extractSpreadsheetId(urlOrId);
    if (!spreadsheetId) {
      showToast('Masukkan link atau ID Google Sheets yang valid.', 'error');
      return null;
    }
    setSheetsSyncing(true);
    setSheetsSyncError(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await authorizeWorkspaceAccess(
          firebaseUser.email || accountUser?.email
        );
      }
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}?fields=spreadsheetId,spreadsheetUrl,properties.title`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) {
        if (res.status === 401) clearWorkspaceAccessToken();
        throw new Error(
          res.status === 403 || res.status === 404
            ? 'Spreadsheet tidak ditemukan atau akun Google Anda belum memiliki izin edit ke file ini (scope drive.file hanya mengakses file yang dibuat/dibuka aplikasi atau pilih Buat Sheet Otomatis).'
            : `Gagal membaca metadata spreadsheet (${res.status}).`
        );
      }
      const data = (await res.json()) as {
        spreadsheetId: string;
        spreadsheetUrl: string;
        properties: { title: string };
      };
      return {
        spreadsheetId: data.spreadsheetId,
        spreadsheetUrl: data.spreadsheetUrl,
        title: data.properties.title,
      };
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal memeriksa file Google Sheets.';
      setSheetsSyncError(msg);
      showToast(msg, 'error');
      return null;
    } finally {
      setSheetsSyncing(false);
    }
  };

  const linkExistingGoogleSheet = async (
    urlOrId: string,
    syncExistingTransactions = true
  ): Promise<boolean> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) return false;
    const spreadsheetId = extractSpreadsheetId(urlOrId);
    if (!spreadsheetId) {
      showToast('Masukkan link atau ID Google Sheets yang valid.', 'error');
      return false;
    }
    setSheetsSyncing(true);
    setSheetsSyncError(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await authorizeWorkspaceAccess(
          firebaseUser.email || accountUser?.email
        );
      }

      const legacyDetected = await isLegacyAppSheetFormat({
        accessToken: token,
        spreadsheetId,
      });

      const info = await verifyAndEnsureSheetStructure({
        accessToken: token,
        spreadsheetId,
      });

      const ownerEmail = clampStr(
        firebaseUser.email || accountUser?.email || '',
        160
      ).toLowerCase();
      const nowIso = new Date().toISOString();

      if (legacyDetected) {
        await rebuildAllTransactionsInSheet({
          accessToken: token,
          spreadsheetId: info.spreadsheetId,
          transactions: syncExistingTransactions ? transactions : [],
          products,
        });
        if (syncExistingTransactions && transactions.length > 0) {
          await markTransactionsSyncedInFirestore(
            transactions.map((t) => t.id),
            info.spreadsheetId,
            nowIso
          );
        }
      } else {
        await syncProductsTabToSheet({
          accessToken: token,
          spreadsheetId: info.spreadsheetId,
          products,
        });
        if (syncExistingTransactions && transactions.length > 0) {
          const res = await appendTransactionsToSheet({
            accessToken: token,
            spreadsheetId: info.spreadsheetId,
            transactions,
            products,
          });
          if (res.syncedTransactionIds.length > 0) {
            await markTransactionsSyncedInFirestore(
              res.syncedTransactionIds,
              info.spreadsheetId,
              nowIso
            );
          }
        }
      }

      await saveGoogleSheetsIntegration({
        sheetsSpreadsheetId: clampStr(info.spreadsheetId, 128),
        sheetsSpreadsheetUrl: clampStr(info.spreadsheetUrl, 300),
        sheetsSpreadsheetName: clampStr(info.title, 120),
        sheetsAutoSync: true,
        sheetsOwnerEmail: ownerEmail,
        sheetsLastSyncAt: nowIso,
        sheetsFormatVersion: 2,
      });
      lastSyncedProductsSigRef.current = productsSyncSignature;

      sheetsAttemptedIdsRef.current.clear();
      showToast(
        `Terhubung ke "${info.title}" & rekap otomatis diaktifkan!`,
        'success'
      );
      return true;
    } catch (error) {
      if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
        clearWorkspaceAccessToken();
      }
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal menghubungkan Google Sheets.';
      setSheetsSyncError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setSheetsSyncing(false);
    }
  };

  const toggleGoogleSheetsAutoSync = async (enabled: boolean): Promise<void> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) return;
    try {
      await saveGoogleSheetsIntegration({
        sheetsAutoSync: enabled,
      });
      showToast(
        enabled
          ? 'Rekap otomatis ke Google Sheets diaktifkan.'
          : 'Rekap otomatis ke Google Sheets dijeda.',
        'info'
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `stores/${activeBusinessId}/integrations/googleSheets`
      );
    }
  };

  const syncPendingTransactionsToSheets = async (
    promptAuthIfNeeded = true
  ): Promise<void> => {
    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    if (!firebaseUser || !isOwnerAccount || !targetSheetId) return;
    let token = getWorkspaceAccessToken();
    if (!token && promptAuthIfNeeded) {
      const ok = await authorizeGoogleSheets();
      if (!ok) return;
      token = getWorkspaceAccessToken();
    }
    if (!token) return;

    if (sheetsIntegration.sheetsFormatVersion !== 2) {
      await resyncAllToGoogleSheets();
      return;
    }

    const pending = transactions.filter(
      (t) => !isTransactionSyncedToCurrentSheet(t, targetSheetId, sheetsTargetHash)
    );
    if (pending.length === 0) {
      showToast('Semua transaksi sudah terekap di Google Sheets.', 'info');
      return;
    }
    sheetsAttemptedIdsRef.current.clear();
    await syncTransactionsBatch(pending, {
      spreadsheetId: targetSheetId,
      silentIfNoToken: false,
      showSuccessToast: true,
    });
  };

  const syncProductsToGoogleSheets = async (): Promise<boolean> => {
    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    if (!firebaseUser || !isOwnerAccount || !targetSheetId) {
      return false;
    }
    setSheetsSyncing(true);
    setSheetsSyncError(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await authorizeWorkspaceAccess(
          firebaseUser.email || accountUser?.email
        );
      }
      await syncProductsTabToSheet({
        accessToken: token,
        spreadsheetId: targetSheetId,
        products,
      });
      lastSyncedProductsSigRef.current = productsSyncSignature;
      await saveGoogleSheetsIntegration({
        sheetsLastSyncAt: new Date().toISOString(),
      });
      showToast('Daftar produk berhasil diperbarui di tab tbl_produk.', 'success');
      return true;
    } catch (error) {
      if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
        clearWorkspaceAccessToken();
      }
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui daftar produk di Google Sheets.';
      setSheetsSyncError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setSheetsSyncing(false);
    }
  };

  const resyncAllToGoogleSheets = async (): Promise<boolean> => {
    const targetSheetId = sheetsIntegration.sheetsSpreadsheetId;
    if (!firebaseUser || !isOwnerAccount || !targetSheetId) {
      return false;
    }
    setSheetsSyncing(true);
    setSheetsSyncError(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await authorizeWorkspaceAccess(
          firebaseUser.email || accountUser?.email
        );
      }
      const result = await rebuildAllTransactionsInSheet({
        accessToken: token,
        spreadsheetId: targetSheetId,
        transactions,
        products,
      });
      lastSyncedProductsSigRef.current = productsSyncSignature;
      const nowIso = new Date().toISOString();
      await markTransactionsSyncedInFirestore(
        transactions.map((t) => t.id),
        targetSheetId,
        nowIso
      );
      await saveGoogleSheetsIntegration({
        sheetsFormatVersion: 2,
        sheetsLastSyncAt: nowIso,
      });
      sheetsAttemptedIdsRef.current.clear();
      showToast(
        `Rekap penuh berhasil (${result.totalTransactions} transaksi / ${result.totalRows} baris).`,
        'success'
      );
      return true;
    } catch (error) {
      if (error instanceof GoogleSheetsApiError && error.code === 'TOKEN_EXPIRED') {
        clearWorkspaceAccessToken();
      }
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal melakukan rekap ulang ke Google Sheets.';
      setSheetsSyncError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setSheetsSyncing(false);
    }
  };

  const disconnectGoogleSheets = async (): Promise<void> => {
    if (!firebaseUser || !isOwnerAccount || !activeBusinessId) return;
    try {
      await deleteDoc(
        doc(db, 'stores', activeBusinessId, 'integrations', 'googleSheets')
      );
      sheetsAttemptedIdsRef.current.clear();
      sheetsUpgradeAttemptedRef.current.clear();
      lastSyncedProductsSigRef.current = null;
      setSheetsIntegration({ sheetsAutoSync: false });
      setSheetsTargetHash('');
      setSheetsSyncError(null);
      showToast(
        'Koneksi Google Sheets dilepas. File di Google Drive Anda tetap aman.',
        'info'
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `stores/${activeBusinessId}/integrations/googleSheets`
      );
    }
  };

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= p.minStock),
    [products]
  );

  return (
    <PosContext.Provider
      value={{
        authReady,
        authLoading,
        accountReady,
        accountActionLoading,
        firebaseUser,
        accountUser,
        activeBusinessId,
        isLegacyCirengStore,
        employees,
        owners,
        employeesLoading,
        employeeSyncError,
        addEmployeeError,
        registerBusinessError,
        outletLoginError,
        pendingOutletEmail,
        isOwnerAccount,
        isActiveAccount,
        revokedNotice,
        activeScreen: activeScreenState,
        setActiveScreen,
        user,
        cashiers,
        addCashier,
        switchCashier,
        deleteCashier,
        loginWithGoogle,
        verifyOutletLogin,
        clearPendingOutletEmail,
        registerBusiness,
        addEmployeeInvite,
        addOwnerInvite,
        updateEmployeeStatus,
        updateEmployeeShift,
        deleteEmployeeInvite,
        updateOwnerStatus,
        refreshEmployees,
        updateUserProfile,
        logout,
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        resetCartAfterSale,
        transactions,
        completeCheckout,
        settings: effectiveSettings,
        updateSettings,
        resetAllDemoData,
        importCsvTransactions,
        workspaceTokenReady,
        sheetsSyncing,
        sheetsSyncError,
        unsyncedSheetsCount,
        authorizeGoogleSheets,
        createAndConnectGoogleSheets,
        previewExistingGoogleSheet,
        linkExistingGoogleSheet,
        toggleGoogleSheetsAutoSync,
        syncPendingTransactionsToSheets,
        syncProductsToGoogleSheets,
        resyncAllToGoogleSheets,
        disconnectGoogleSheets,
        toast,
        showToast,
        lowStockProducts,
      }}
    >
      {children}
    </PosContext.Provider>
  );
};

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext);
  if (!ctx) {
    throw new Error('usePos must be used within a PosProvider');
  }
  return ctx;
}
