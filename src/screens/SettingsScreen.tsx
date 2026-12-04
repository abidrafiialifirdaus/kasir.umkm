import React, { useEffect, useRef, useState } from 'react';
import { AppImage } from '../components/AppImage';
import { usePos } from '../context/PosContext';
import { BRAND_LOGO_URL } from '../data/seedData';
import { exportPosAccountingExcel } from '../utils/excelExport';
import { readImageFileAsDataUrl } from '../utils/imageUpload';

export const SettingsScreen: React.FC = () => {
  const {
    isOwnerAccount,
    activeBusinessId,
    isLegacyCirengStore,
    settings,
    updateSettings,
    resetAllDemoData,
    importCsvTransactions,
    user,
    firebaseUser,
    cashiers,
    addCashier,
    switchCashier,
    deleteCashier,
    updateUserProfile,
    logout,
    transactions,
    products,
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
    showToast,
  } = usePos();

  const [storeName, setStoreName] = useState(settings.storeName);
  const [branchName, setBranchName] = useState(settings.branchName);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [shiftName, setShiftName] = useState(settings.shiftName);
  const [shiftHours, setShiftHours] = useState(settings.shiftHours);
  const [cashierName, setCashierName] = useState(user?.name || 'Kasir');

  // Add Cashier Modal state
  const [addCashierOpen, setAddCashierOpen] = useState(false);
  const [newCashierName, setNewCashierName] = useState('');
  const [newCashierEmail, setNewCashierEmail] = useState('');
  const [newCashierShiftName, setNewCashierShiftName] = useState('Shift Pagi');
  const [newCashierShiftHours, setNewCashierShiftHours] = useState('07:00 - 15:00');
  const [newCashierAvatar, setNewCashierAvatar] = useState('');

  // Google Sheets integration UI state
  const [syncExistingOnConnect, setSyncExistingOnConnect] = useState(true);
  const [showLinkExistingInput, setShowLinkExistingInput] = useState(false);
  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [sheetsConfirmModal, setSheetsConfirmModal] = useState<
    | null
    | {
        kind: 'link_existing' | 'sync_products' | 'rebuild_all' | 'disconnect';
        title: string;
        description: string;
        confirmLabel: string;
        targetUrlOrId?: string;
      }
  >(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const newCashierAvatarRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStoreName(settings.storeName);
    setBranchName(settings.branchName);
    setAddress(settings.address);
    setPhone(settings.phone);
    setShiftName(settings.shiftName);
    setShiftHours(settings.shiftHours);
  }, [
    settings.storeName,
    settings.branchName,
    settings.address,
    settings.phone,
    settings.shiftName,
    settings.shiftHours,
  ]);

  useEffect(() => {
    if (user?.name) {
      setCashierName(user.name);
    }
  }, [user?.id, user?.name]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 400, 0.85);
      updateUserProfile({ avatarUrl: dataUrl });
      showToast('Foto profil kasir berhasil diperbarui dari galeri!', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengganti foto profil.',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 400, 0.9);
      updateSettings({ logoUrl: dataUrl });
      showToast('Logo gerai berhasil diperbarui dari galeri!', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengganti logo gerai.',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleNewCashierAvatarUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 400, 0.85);
      setNewCashierAvatar(dataUrl);
      showToast('Foto kasir baru diambil dari galeri.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memuat foto kasir.',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanShiftName = shiftName.trim() || settings.shiftName;
    const cleanShiftHours = shiftHours.trim() || settings.shiftHours;
    const cleanCashierName = cashierName.trim() || user?.name || 'Kasir';

    updateSettings({
      storeName: storeName.trim() || settings.storeName,
      branchName: branchName.trim() || settings.branchName,
      address: address.trim(),
      phone: phone.trim(),
      shiftName: cleanShiftName,
      shiftHours: cleanShiftHours,
      pb1Enabled: false,
    });

    updateUserProfile({
      name: cleanCashierName,
      shift: cleanShiftHours,
      roleTitle: user?.role === 'owner' ? user.roleTitle : `Kasir ${cleanShiftName}`,
    });
  };

  const handleCreateCashier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCashierName.trim()) return;
    addCashier({
      name: newCashierName,
      email: newCashierEmail,
      shiftName: newCashierShiftName,
      shiftHours: newCashierShiftHours,
      avatarUrl: newCashierAvatar,
    });
    setNewCashierName('');
    setNewCashierEmail('');
    setNewCashierShiftName('Shift Pagi');
    setNewCashierShiftHours('07:00 - 15:00');
    setNewCashierAvatar('');
    setAddCashierOpen(false);
  };

  if (!isOwnerAccount) {
    return (
      <div className="w-full px-4 py-8 text-center">
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-xs space-y-2">
          <span className="material-symbols-outlined text-4xl text-error">lock</span>
          <h1 className="text-base font-bold text-on-surface">Akses Ditolak</h1>
          <p className="text-xs text-on-surface-variant">
            Halaman Pengaturan Toko hanya dapat diakses oleh Owner.
          </p>
        </div>
      </div>
    );
  }

  const resolvedLogoUrl = settings.logoUrl || (isLegacyCirengStore ? BRAND_LOGO_URL : '');

  return (
    <div className="w-full px-4 py-4 space-y-4 pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[20px] font-bold text-on-surface">Pengaturan Toko &amp; POS</h1>
          <p className="text-xs text-on-surface-variant">
            Konfigurasi logo, gerai, daftar kasir, serta shift &amp; foto kasir
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div className="space-y-4">
          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-on-surface">
                Identitas Gerai &amp; Shift Kasir
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-surface-container text-[10px] font-mono font-semibold text-on-surface-variant truncate max-w-[150px]">
                {activeBusinessId}
              </span>
            </div>

            {/* Logo Gerai */}
            <div className="flex items-center gap-3.5 p-3 rounded-xl bg-surface-container-low">
              <div className="w-16 h-16 rounded-xl bg-surface-container-lowest p-1.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                <AppImage
                  src={resolvedLogoUrl}
                  alt={`Logo ${settings.storeName}`}
                  className="w-full h-full object-contain rounded-lg"
                  fallbackIcon="storefront"
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="text-xs font-bold text-on-surface">Logo Gerai / Brand</div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="h-9 px-3 rounded-lg bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-primary hover:text-on-primary transition-colors inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[16px]">photo_library</span>
                    <span>Ganti Logo dari Galeri</span>
                  </button>
                  {isLegacyCirengStore &&
                    settings.logoUrl &&
                    settings.logoUrl !== BRAND_LOGO_URL && (
                      <button
                        type="button"
                        onClick={() => {
                          updateSettings({ logoUrl: BRAND_LOGO_URL });
                          showToast('Logo dikembalikan ke logo default.', 'info');
                        }}
                        className="h-9 px-2.5 rounded-lg text-xs font-semibold text-error hover:bg-error-container/50 transition-colors"
                      >
                        Reset Default
                      </button>
                    )}
                  {!isLegacyCirengStore && settings.logoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        updateSettings({ logoUrl: '' });
                        showToast('Logo dihapus.', 'info');
                      }}
                      className="h-9 px-2.5 rounded-lg text-xs font-semibold text-error hover:bg-error-container/50 transition-colors"
                    >
                      Hapus Logo
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  Tampil di header kasir, sidebar, dan identitas struk UMKM Anda.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Nama Gerai
                </label>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Cabang
                </label>
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-on-surface block mb-1">
                Alamat Outlet
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Contoh No. 12, Kota Anda"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Telepon / WA
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Shift Kasir
                </label>
                <input
                  type="text"
                  value={shiftName}
                  onChange={(e) => setShiftName(e.target.value)}
                  placeholder="Shift Pagi / Siang / Malam"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Jam Shift
                </label>
                <input
                  type="text"
                  value={shiftHours}
                  onChange={(e) => setShiftHours(e.target.value)}
                  placeholder="07:00 - 15:00"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm font-mono outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Quick Shift Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Preset Shift:
              </span>
              {[
                { name: 'Shift Pagi', hours: '07:00 - 15:00' },
                { name: 'Shift Siang', hours: '11:00 - 19:00' },
                { name: 'Shift Malam', hours: '15:00 - 22:00' },
              ].map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setShiftName(preset.name);
                    setShiftHours(preset.hours);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    shiftName === preset.name
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                  }`}
                >
                  {preset.name} ({preset.hours})
                </button>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="h-11 px-5 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container transition-colors"
              >
                Simpan Pengaturan
              </button>
            </div>
          </div>

          {/* Manajemen Daftar Kasir & Tambah Kasir */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-on-surface">
                  Daftar Kasir ({cashiers.length})
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Tambah kasir baru atau ganti kasir yang sedang bertugas
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddCashierOpen(true)}
                className="h-10 px-3.5 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                <span>Tambah Kasir</span>
              </button>
            </div>

            <div className="space-y-2">
              {cashiers.map((c) => {
                const isActive = user?.id === c.id;
                return (
                  <div
                    key={c.id}
                    className={`p-3 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-primary-fixed/40 ring-1 ring-primary/30'
                        : 'bg-surface-container-low'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0">
                        <AppImage
                          src={c.avatarUrl || ''}
                          alt={c.name}
                          className="w-full h-full object-cover"
                          fallbackIcon="person"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-on-surface truncate flex items-center gap-1.5">
                          <span>{c.name}</span>
                          {isActive && (
                            <span className="px-1.5 py-0.5 rounded bg-tertiary text-on-tertiary text-[10px] font-bold">
                              Aktif
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-on-surface-variant truncate">
                          {c.roleTitle} · {c.shift}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => switchCashier(c.id)}
                          className="h-8 px-3 rounded-lg bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-primary hover:text-on-primary transition-colors"
                        >
                          Aktifkan
                        </button>
                      )}
                      {cashiers.length > 1 && (
                        <button
                          type="button"
                          title="Hapus Kasir"
                          onClick={() => deleteCashier(c.id)}
                          className="w-8 h-8 rounded-lg bg-error-container/50 text-error hover:bg-error-container flex items-center justify-center transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {/* Profil Kasir: Edit Nama & Foto Profil dari Galeri */}
          <div className="bg-surface-container-low rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 ring-2 ring-surface-container-lowest">
                  <AppImage
                    src={user?.avatarUrl || ''}
                    alt={user?.name || 'Profil Kasir'}
                    className="w-full h-full object-cover"
                    fallbackIcon="person"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-on-surface truncate">
                    Profil Kasir Aktif
                  </div>
                  <div className="text-xs text-on-surface-variant truncate">
                    {user?.name} ({user?.roleTitle})
                  </div>
                  {firebaseUser?.email && (
                    <div className="text-[11px] text-primary font-medium truncate">
                      Google: {firebaseUser.email}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void logout();
                }}
                className="px-3.5 py-2 rounded-xl bg-error-container text-on-error-container text-xs font-bold hover:bg-error hover:text-on-error transition-colors shrink-0"
              >
                Logout Google
              </button>
            </div>

            <div className="space-y-2.5 pt-1">
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Nama Kasir
                </label>
                <input
                  type="text"
                  value={cashierName}
                  onChange={(e) => setCashierName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="flex-1 h-10 px-3 rounded-xl bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-primary hover:text-on-primary transition-colors flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">photo_library</span>
                  <span>Ganti Foto Profil dari Galeri</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                void importCsvTransactions();
              }}
              className="w-full h-10 rounded-xl bg-primary-fixed/60 text-primary hover:bg-primary hover:text-on-primary text-xs font-bold transition-colors"
            >
              Muat Data Transaksi CSV (307 Nota)
            </button>

            <button
              type="button"
              onClick={resetAllDemoData}
              className="w-full h-10 rounded-xl bg-surface-container-lowest text-on-surface-variant hover:text-on-surface text-xs font-semibold transition-colors"
            >
              Reset Data Produk &amp; Transaksi (0 Transaksi)
            </button>
          </div>
        </div>
      </form>

      {/* Rekap Otomatis Google Sheets (Google Drive Owner) */}
      <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-tertiary-container/25 text-tertiary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[24px]">table_chart</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-on-surface">
                Rekap Otomatis Google Sheets
              </h2>
              <p className="text-xs text-on-surface-variant">
                Rekap transaksi otomatis ke Google Drive Owner {settings.storeName}
              </p>
            </div>
          </div>
          {settings.sheetsSpreadsheetId && (
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                settings.sheetsAutoSync
                  ? 'bg-tertiary-container/25 text-tertiary'
                  : 'bg-surface-container text-on-surface-variant'
              }`}
            >
              {settings.sheetsAutoSync ? 'Auto-Rekap Aktif' : 'Dijeda'}
            </span>
          )}
        </div>

        {!settings.sheetsSpreadsheetId ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface-variant leading-relaxed space-y-1.5">
              <p>
                Setiap transaksi penjualan yang berhasil disimpan di aplikasi (baik dari kasir Owner maupun Karyawan) akan otomatis direkap ke file Google Sheets khusus milik UMKM Anda.
              </p>
              <p className="text-[11px] text-on-surface-variant/90">
                Struktur sheet otomatis dibuatkan sesuai format Excel Anda lengkap dengan tab <strong className="text-on-surface">PETUNJUK</strong>, <strong className="text-on-surface">tbl_transaksi</strong>, dan <strong className="text-on-surface">tbl_produk</strong>.
              </p>
            </div>

            {transactions.length > 0 && (
              <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface-container-low cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncExistingOnConnect}
                  onChange={(e) => setSyncExistingOnConnect(e.target.checked)}
                  className="w-4 h-4 accent-primary rounded"
                />
                <span className="text-xs font-semibold text-on-surface">
                  Sekaligus rekap {transactions.length} transaksi yang sudah tercatat
                </span>
              </label>
            )}

            {sheetsSyncError && (
              <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-xs flex items-start gap-2">
                <span className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5">
                  error
                </span>
                <span className="leading-relaxed">{sheetsSyncError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={sheetsSyncing}
              onClick={() => {
                void createAndConnectGoogleSheets(syncExistingOnConnect);
              }}
              className="w-full h-11 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-2 hover:bg-primary-container transition-colors disabled:opacity-60"
            >
              <span
                className={`material-symbols-outlined text-[18px] ${
                  sheetsSyncing ? 'animate-spin' : ''
                }`}
              >
                {sheetsSyncing ? 'progress_activity' : 'add_to_drive'}
              </span>
              <span>
                {sheetsSyncing
                  ? 'Membuat Google Sheets di Drive...'
                  : 'Buat & Hubungkan Google Sheets Otomatis'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const safeStore =
                  (settings.storeName || 'UMKM')
                    .replace(/[^a-zA-Z0-9]+/g, '_')
                    .replace(/^_+|_+$/g, '') || 'UMKM';
                void exportPosAccountingExcel({
                  transactions,
                  products,
                  storeName: settings.storeName,
                  fileName: `DATA_${safeStore.toUpperCase()}.xlsx`,
                })
                  .then(() => {
                    showToast('File Excel (.xlsx) sesuai template berhasil diunduh.', 'success');
                  })
                  .catch(() => {
                    showToast('Gagal membuat file Excel (.xlsx).', 'error');
                  });
              }}
              className="w-full h-10 px-4 rounded-xl bg-surface-container-low text-on-surface text-xs font-bold flex items-center justify-center gap-2 hover:bg-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[17px]">download</span>
              <span>Unduh Rekap Excel (.xlsx)</span>
            </button>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowLinkExistingInput((prev) => !prev)}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {showLinkExistingInput ? 'expand_less' : 'link'}
                </span>
                <span>Atau hubungkan ke URL / ID Spreadsheet yang sudah ada</span>
              </button>

              {showLinkExistingInput && (
                <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={existingSheetInput}
                    onChange={(e) => setExistingSheetInput(e.target.value)}
                    placeholder="Tempel link Google Sheets atau ID Spreadsheet"
                    className="flex-1 h-10 px-3 rounded-xl bg-surface-container-low text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                  <button
                    type="button"
                    disabled={sheetsSyncing || !existingSheetInput.trim()}
                    onClick={() => {
                      void (async () => {
                        const info = await previewExistingGoogleSheet(existingSheetInput);
                        if (!info) return;
                        setSheetsConfirmModal({
                          kind: 'link_existing',
                          title: 'Hubungkan ke Spreadsheet Ini?',
                          description: `Aplikasi akan menambahkan/memastikan tab "PETUNJUK", "tbl_transaksi" & "tbl_produk" pada spreadsheet "${info.title}" di Google Drive Anda dan mengaktifkan rekap penjualan otomatis${
                            syncExistingOnConnect && transactions.length > 0
                              ? ` (beserta ${transactions.length} transaksi yang belum terekap)`
                              : ''
                          }.`,
                          confirmLabel: 'Ya, Hubungkan Sekarang',
                          targetUrlOrId: info.spreadsheetId,
                        });
                      })();
                    }}
                    className="h-10 px-4 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high disabled:opacity-50 shrink-0"
                  >
                    Periksa &amp; Hubungkan
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-surface-container-low space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-on-surface truncate">
                    {settings.sheetsSpreadsheetName || 'Spreadsheet Rekap Penjualan'}
                  </div>
                  <div className="text-[11px] text-on-surface-variant truncate mt-0.5">
                    Google Drive: {settings.sheetsOwnerEmail || firebaseUser?.email || '-'}
                  </div>
                  {settings.sheetsLastSyncAt && (
                    <div className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
                      Sinkron terakhir:{' '}
                      {new Date(settings.sheetsLastSyncAt).toLocaleString('id-ID')}
                    </div>
                  )}
                </div>
                <a
                  href={
                    settings.sheetsSpreadsheetUrl ||
                    `https://docs.google.com/spreadsheets/d/${settings.sheetsSpreadsheetId}/edit`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-lg bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-primary hover:text-on-primary transition-colors inline-flex items-center gap-1.5 shrink-0"
                >
                  <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                  <span>Buka Sheet</span>
                </a>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-outline-variant/25">
                <span className="text-xs font-semibold text-on-surface">
                  Rekap Otomatis Setiap Transaksi
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void toggleGoogleSheetsAutoSync(!settings.sheetsAutoSync);
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-bold transition-colors ${
                    settings.sheetsAutoSync
                      ? 'bg-tertiary text-on-tertiary'
                      : 'bg-surface-container text-on-surface-variant'
                  }`}
                >
                  {settings.sheetsAutoSync ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>
            </div>

            {!workspaceTokenReady && (
              <div className="p-3 rounded-xl bg-secondary-container/40 text-on-secondary-container text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[18px] text-secondary shrink-0 mt-0.5">
                    key
                  </span>
                  <span>
                    Perlu otorisasi Google untuk sesi browser ini agar auto-rekap dapat menulis ke Google Drive Anda.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={sheetsSyncing}
                  onClick={() => {
                    void authorizeGoogleSheets();
                  }}
                  className="h-9 px-3.5 rounded-lg bg-primary text-on-primary text-xs font-bold shrink-0 hover:bg-primary-container disabled:opacity-60"
                >
                  {sheetsSyncing ? 'Menghubungkan...' : 'Otorisasi Sesi Ini'}
                </button>
              </div>
            )}

            {sheetsSyncError && (
              <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-xs flex items-start gap-2">
                <span className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5">
                  error
                </span>
                <span>{sheetsSyncError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() => {
                  void syncPendingTransactionsToSheets(true);
                }}
                className="h-10 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-primary-container disabled:opacity-60"
              >
                <span
                  className={`material-symbols-outlined text-[18px] ${
                    sheetsSyncing ? 'animate-spin' : ''
                  }`}
                >
                  sync
                </span>
                <span>
                  {unsyncedSheetsCount > 0
                    ? `Rekap ${unsyncedSheetsCount} Transaksi Tertunda`
                    : 'Sinkronkan Transaksi Baru'}
                </span>
              </button>

              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() =>
                  setSheetsConfirmModal({
                    kind: 'sync_products',
                    title: 'Perbarui Tab Produk di Google Sheets?',
                    description: `Isi data pada tab "tbl_produk" di spreadsheet "${
                      settings.sheetsSpreadsheetName || 'Rekap Penjualan'
                    }" akan diganti dengan ${products.length} produk terbaru dari katalog Anda.`,
                    confirmLabel: 'Ya, Perbarui Produk',
                  })
                }
                className="h-10 px-3 rounded-xl bg-surface-container-low text-on-surface text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-surface-container disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]">inventory_2</span>
                <span>Perbarui Tab Produk</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() =>
                  setSheetsConfirmModal({
                    kind: 'rebuild_all',
                    title: 'Rekap Ulang Seluruh Data ke Sheet?',
                    description: `Tindakan ini akan membersihkan baris data lama pada tab "tbl_transaksi" dan "tbl_produk" di spreadsheet "${
                      settings.sheetsSpreadsheetName || 'Rekap Penjualan'
                    }", lalu menulis ulang seluruh ${transactions.length} transaksi & ${products.length} produk dari database UMKM.`,
                    confirmLabel: 'Ya, Rekap Ulang Semua',
                  })
                }
                className="text-xs font-semibold text-primary hover:underline"
              >
                Rekap Ulang Semua Data
              </button>

              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() =>
                  setSheetsConfirmModal({
                    kind: 'disconnect',
                    title: 'Putuskan Koneksi Google Sheets?',
                    description: `Rekap otomatis untuk ${settings.storeName} akan dihentikan. File spreadsheet yang sudah ada di Google Drive Anda tidak akan dihapus.`,
                    confirmLabel: 'Ya, Putuskan Koneksi',
                  })
                }
                className="text-xs font-semibold text-error hover:underline"
              >
                Putuskan Koneksi Sheet
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Aksi Mutasi Google Sheets */}
      {sheetsConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-inverse-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !sheetsSyncing && setSheetsConfirmModal(null)}
        >
          <div
            className="w-full max-w-md bg-surface-container-lowest rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">table_chart</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-on-surface">
                  {sheetsConfirmModal.title}
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                  {sheetsConfirmModal.description}
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() => setSheetsConfirmModal(null)}
                className="flex-1 h-11 rounded-xl bg-surface-container text-on-surface text-xs font-semibold disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() => {
                  const currentModal = sheetsConfirmModal;
                  void (async () => {
                    if (currentModal.kind === 'link_existing' && currentModal.targetUrlOrId) {
                      const ok = await linkExistingGoogleSheet(
                        currentModal.targetUrlOrId,
                        syncExistingOnConnect
                      );
                      if (ok) {
                        setExistingSheetInput('');
                        setShowLinkExistingInput(false);
                      }
                    } else if (currentModal.kind === 'sync_products') {
                      await syncProductsToGoogleSheets();
                    } else if (currentModal.kind === 'rebuild_all') {
                      await resyncAllToGoogleSheets();
                    } else if (currentModal.kind === 'disconnect') {
                      await disconnectGoogleSheets();
                    }
                    setSheetsConfirmModal(null);
                  })();
                }}
                className={`flex-1 h-11 rounded-xl text-xs font-bold disabled:opacity-60 ${
                  sheetsConfirmModal.kind === 'disconnect'
                    ? 'bg-error text-on-error'
                    : 'bg-primary text-on-primary hover:bg-primary-container'
                }`}
              >
                {sheetsSyncing ? 'Memproses...' : sheetsConfirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Kasir Baru */}
      {addCashierOpen && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAddCashierOpen(false)}
        >
          <div
            className="w-full max-w-md bg-surface-container-lowest rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-on-surface">Tambah Kasir Baru</h3>
              <button
                type="button"
                onClick={() => setAddCashierOpen(false)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateCashier} className="space-y-3">
              {/* Foto Kasir dari Galeri */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low">
                <div className="w-14 h-14 rounded-full overflow-hidden bg-surface-container shrink-0">
                  <AppImage
                    src={newCashierAvatar || ''}
                    alt="Foto Kasir Baru"
                    className="w-full h-full object-cover"
                    fallbackIcon="person"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <input
                    ref={newCashierAvatarRef}
                    type="file"
                    accept="image/*"
                    onChange={handleNewCashierAvatarUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => newCashierAvatarRef.current?.click()}
                    className="h-9 px-3 rounded-lg bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-primary hover:text-on-primary transition-colors inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[16px]">photo_library</span>
                    <span>Pilih Foto dari Galeri</span>
                  </button>
                  <p className="text-[11px] text-on-surface-variant mt-1">
                    Opsional: ambil foto profil kasir baru.
                  </p>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Nama Lengkap Kasir
                </label>
                <input
                  type="text"
                  required
                  value={newCashierName}
                  onChange={(e) => setNewCashierName(e.target.value)}
                  placeholder="Contoh: Siti Rahmawati"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Email / Kontak Kasir (Opsional)
                </label>
                <input
                  type="text"
                  value={newCashierEmail}
                  onChange={(e) => setNewCashierEmail(e.target.value)}
                  placeholder="kasir.sore@gmail.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Shift Kasir
                  </label>
                  <input
                    type="text"
                    required
                    value={newCashierShiftName}
                    onChange={(e) => setNewCashierShiftName(e.target.value)}
                    placeholder="Shift Siang"
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Jam Shift
                  </label>
                  <input
                    type="text"
                    required
                    value={newCashierShiftHours}
                    onChange={(e) => setNewCashierShiftHours(e.target.value)}
                    placeholder="11:00 - 19:00"
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm font-mono outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddCashierOpen(false)}
                  className="flex-1 h-11 rounded-xl bg-surface-container text-on-surface text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container"
                >
                  Simpan Kasir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
