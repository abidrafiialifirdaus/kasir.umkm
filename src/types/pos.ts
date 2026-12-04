export type ScreenId =
  | 'login'
  | 'dashboard'
  | 'kasir'
  | 'produk'
  | 'riwayat'
  | 'analisis'
  | 'karyawan'
  | 'pengaturan';

export type UserRole = 'kasir' | 'owner';

export type AccountRole = 'OWNER' | 'EMPLOYEE';

export type AccountStatus = 'ACTIVE' | 'INACTIVE';

export interface AppUserRecord {
  uid: string;
  businessId: string;
  nama: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  role: AccountRole;
  status: AccountStatus;
  shiftName?: string;
  shiftHours?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeInviteRecord {
  emailKey: string;
  businessId: string;
  ownerId: string;
  nama: string;
  email: string;
  role: 'EMPLOYEE';
  status: AccountStatus;
  shiftName?: string;
  shiftHours?: string;
  linkedUid?: string;
  photoUrl?: string;
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OwnerInviteRecord {
  emailKey: string;
  businessId: string;
  ownerId: string;
  nama: string;
  email: string;
  role: 'OWNER';
  status: AccountStatus;
  isPrimary?: boolean;
  linkedUid?: string;
  photoUrl?: string;
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RegisterBusinessInput {
  storeName: string;
  ownerName: string;
  branchName: string;
  address?: string;
  phone?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roleTitle: string;
  shift: string;
  avatarUrl: string;
}

export type ProductCategory =
  | 'goreng'
  | 'isi'
  | 'frozen'
  | 'saus'
  | 'makanan'
  | 'minuman'
  | 'snack'
  | 'paket'
  | 'jasa'
  | 'umum';

export interface Product {
  id: string;
  sku: string;
  name: string;
  shortDesc: string;
  category: ProductCategory;
  categoryLabel: string;
  badgeText?: string;
  badgeVariant?: 'primary' | 'secondary' | 'tertiary' | 'inverse' | 'neutral';
  price: number;
  hpp: number;
  stock: number;
  unit: string;
  minStock: number;
  imageUrl: string;
  featuredInPos?: boolean;
}

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  price: number;
  hpp: number;
  qty: number;
  note?: string;
}

export type PaymentMethod = 'cash' | 'qris';

export interface TransactionItem {
  productId: string;
  name: string;
  qty: number;
  price: number;
  hpp: number;
  note?: string;
}

export interface Transaction {
  id: string;
  code: string;
  timestamp: string;
  displayTime: string;
  displayDate: string;
  cashierName: string;
  method: PaymentMethod;
  methodLabel: string;
  referenceCode?: string;
  items: TransactionItem[];
  subtotal: number;
  tax: number;
  total: number;
  cashTendered?: number;
  changeAmount?: number;
  status: 'Sukses' | 'Selesai';
  channel: 'Kasir' | 'Takeaway' | 'GoFood';
  relativeTimeLabel?: string;
  sheetsSynced?: boolean;
  sheetsSyncedAt?: string;
  sheetsSpreadsheetId?: string;
}

export interface StoreSettings {
  storeName: string;
  branchName: string;
  address: string;
  phone: string;
  logoUrl?: string;
  shiftName: string;
  shiftHours: string;
  pb1Enabled: boolean;
  pb1Rate: number;
  printerConnected: boolean;
  printerName: string;
  dailyTarget: number;
  monthlyTarget: number;
  sheetsSpreadsheetId?: string;
  sheetsSpreadsheetUrl?: string;
  sheetsSpreadsheetName?: string;
  sheetsAutoSync?: boolean;
  sheetsOwnerEmail?: string;
  sheetsLastSyncAt?: string;
}
