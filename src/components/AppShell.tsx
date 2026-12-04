import React, { useEffect, useRef, useState } from 'react';
import { usePos } from '../context/PosContext';
import { BRAND_LOGO_URL } from '../data/seedData';
import { ScreenId } from '../types/pos';
import { formatIndoDate } from '../utils/whatsappShare';
import { AppImage } from './AppImage';

interface NavItem {
  id: ScreenId;
  label: string;
  drawerLabel: string;
  icon: string;
}

const BOTTOM_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', drawerLabel: 'Dashboard', icon: 'dashboard' },
  { id: 'kasir', label: 'Kasir', drawerLabel: 'Kasir POS', icon: 'point_of_sale' },
  { id: 'produk', label: 'Produk', drawerLabel: 'Katalog & Stok', icon: 'inventory_2' },
  { id: 'riwayat', label: 'Riwayat', drawerLabel: 'Riwayat Penjualan', icon: 'receipt_long' },
  { id: 'analisis', label: 'Analisis', drawerLabel: 'Analisis & Insight', icon: 'monitoring' },
];

const OWNER_ONLY_DRAWER_ITEMS: NavItem[] = [
  { id: 'karyawan', label: 'Karyawan', drawerLabel: 'Manajemen Karyawan', icon: 'badge' },
  { id: 'pengaturan', label: 'Pengaturan', drawerLabel: 'Pengaturan Toko', icon: 'settings' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeScreen,
    setActiveScreen,
    user,
    accountUser,
    isLegacyCirengStore,
    isOwnerAccount,
    cashiers,
    switchCashier,
    logout,
    settings,
    lowStockProducts,
    cart,
    toast,
  } = usePos();

  const pendingEmployeeCount = 0;
  const drawerItems = isOwnerAccount
    ? [...BOTTOM_NAV_ITEMS, ...OWNER_ONLY_DRAWER_ITEMS]
    : BOTTOM_NAV_ITEMS;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navigate = (screen: ScreenId) => {
    setActiveScreen(screen);
    setDrawerOpen(false);
    setProfileOpen(false);
    setNotifOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cartCount = cart.reduce((acc, item) => acc + item.qty, 0);
  const activeLogoUrl =
    settings.logoUrl || (isLegacyCirengStore ? BRAND_LOGO_URL : '');

  return (
    <div className="min-h-screen w-full bg-surface-container-low/70 flex justify-center">
      {/* Dedicated Mobile Handphone App Frame */}
      <div className="w-full max-w-[430px] min-h-screen bg-surface text-on-surface flex flex-col relative shadow-[0_0_40px_rgba(17,28,45,0.08)]">
        {/* Mobile Top Header */}
        <header className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-surface/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.05)] no-print">
          <div className="h-16 px-3.5 flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                aria-label="Buka Menu Navigasi"
                onClick={() => setDrawerOpen(true)}
                className="w-10 h-10 -ml-1 rounded-xl flex items-center justify-center text-on-surface hover:bg-surface-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[24px]">menu</span>
              </button>
              <div className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg overflow-hidden bg-surface-container-low p-0.5">
                <AppImage
                  src={activeLogoUrl}
                  alt={`Logo ${settings.storeName}`}
                  className="h-full w-full object-contain rounded-md"
                  fallbackIcon="storefront"
                />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-bold text-primary truncate leading-tight">
                  {settings.storeName}
                </span>
                <span className="text-[10px] font-semibold text-on-surface-variant flex items-center gap-1 truncate">
                  <span className="truncate">{settings.shiftName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums shrink-0">{formatIndoDate()}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Notifications Popover Trigger */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  aria-label="Notifikasi"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setProfileOpen(false);
                  }}
                  className="relative w-10 h-10 rounded-xl flex items-center justify-center text-on-surface hover:bg-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[22px]">notifications</span>
                  {lowStockProducts.length > 0 && (
                    <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-primary ring-2 ring-surface" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-surface-container-lowest rounded-2xl shadow-[0_16px_36px_-6px_rgba(30,41,59,0.18)] border border-surface-variant/60 p-3.5 z-50">
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-sm font-bold text-on-surface">
                        Notifikasi Operasional
                      </span>
                      <span className="text-[11px] font-semibold text-primary">
                        {lowStockProducts.length} Peringatan
                      </span>
                    </div>
                    {lowStockProducts.length === 0 ? (
                      <p className="text-xs text-on-surface-variant py-4 text-center">
                        Semua stok bahan &amp; produk dalam kondisi aman.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {lowStockProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => navigate('produk')}
                            className="w-full text-left p-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors flex items-start gap-2.5"
                          >
                            <span className="material-symbols-outlined text-error text-[18px] mt-0.5 shrink-0">
                              warning
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-on-surface truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                Tersisa {p.stock} {p.unit} · Perlu restock segera
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Profile Modal Trigger */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  aria-label="Profil Kasir"
                  onClick={() => {
                    setProfileOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  className="p-0.5 rounded-full hover:ring-2 ring-primary transition-all focus:outline-none"
                >
                  <div className="w-8 h-8 rounded-full overflow-hidden">
                    <AppImage
                      src={user?.avatarUrl || ''}
                      alt={user?.name || 'Profil Pengguna'}
                      className="w-full h-full object-cover"
                      fallbackIcon="person"
                    />
                  </div>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-surface-container-lowest rounded-2xl shadow-[0_16px_36px_-6px_rgba(30,41,59,0.18)] border border-surface-variant/60 p-4 z-50">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-12 h-12 rounded-full overflow-hidden shrink-0">
                        <AppImage
                          src={user?.avatarUrl || ''}
                          alt={user?.name || 'Profil Pengguna'}
                          className="w-full h-full object-cover"
                          fallbackIcon="person"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-bold text-on-surface leading-snug truncate">
                          {user?.name || 'Kasir'}
                        </div>
                        <div className="text-[11px] text-tertiary font-bold truncate">
                          {user?.roleTitle || 'Kasir'}
                        </div>
                        <div className="text-xs text-on-surface-variant truncate font-mono">
                          UMKM: {accountUser?.businessId || '-'}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1 mb-4">
                      {isOwnerAccount && cashiers.length > 1 && (
                        <div className="mb-2 pb-2 border-b border-surface-container">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant px-1 block mb-1">
                            Ganti Kasir Aktif
                          </span>
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {cashiers.map((c) => {
                              const isCurrent = c.id === user?.id;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => {
                                    switchCashier(c.id);
                                    setProfileOpen(false);
                                  }}
                                  className={`w-full flex items-center justify-between py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                                    isCurrent
                                      ? 'bg-primary-fixed/60 text-primary'
                                      : 'hover:bg-surface-container text-on-surface'
                                  }`}
                                >
                                  <span className="truncate">{c.name}</span>
                                  <span className="text-[10px] text-on-surface-variant shrink-0 ml-2">
                                    {isCurrent ? 'Aktif' : c.shift}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {isOwnerAccount && (
                        <>
                          <button
                            type="button"
                            onClick={() => navigate('karyawan')}
                            className="w-full flex items-center justify-between py-2 px-3 rounded-lg text-on-surface hover:bg-surface-container text-xs font-semibold transition-colors"
                          >
                            <span className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-[18px]">
                                badge
                              </span>
                              <span>Manajemen Karyawan</span>
                            </span>
                            {pendingEmployeeCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant text-[10px] font-bold tabular-nums">
                                {pendingEmployeeCount}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate('pengaturan')}
                            className="w-full flex items-center gap-2 py-2 px-3 rounded-lg text-on-surface hover:bg-surface-container text-xs font-semibold transition-colors"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              person_add
                            </span>
                            <span>Pengaturan Toko &amp; Kasir</span>
                          </button>
                        </>
                      )}
                      <div className="flex items-center justify-between py-2 px-3 text-on-surface-variant text-xs font-semibold">
                        <span>Peran Akun</span>
                        <span className="text-tertiary font-bold">
                          {accountUser?.role === 'OWNER' ? 'OWNER' : 'EMPLOYEE'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={logout}
                      className="w-full h-11 rounded-xl bg-error-container text-on-error-container hover:bg-error hover:text-on-error text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">logout</span>
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Scrollable Phone Viewport */}
        <main className="flex-1 w-full bg-surface pt-16 pb-24">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Navigasi Utama"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-surface/95 backdrop-blur-xl shadow-[0_-1px_12px_rgba(0,0,0,0.06)] border-t border-surface-variant/40 no-print pb-[env(safe-area-inset-bottom)]"
        >
          <div className="flex justify-between items-center h-16 px-1.5">
            {BOTTOM_NAV_ITEMS.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex-1 flex flex-col items-center justify-center h-full transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-primary font-bold'
                      : 'text-on-surface-variant hover:text-on-surface font-medium'
                  }`}
                >
                  <div className="relative">
                    <span
                      className={`material-symbols-outlined text-[22px] ${
                        isActive ? 'material-symbols-filled' : ''
                      }`}
                    >
                      {item.icon}
                    </span>
                    {item.id === 'kasir' && cartCount > 0 && (
                      <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {cartCount}
                      </span>
                    )}
                    {item.id === 'produk' && lowStockProducts.length > 0 && (
                      <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-error text-on-error text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {lowStockProducts.length}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] mt-0.5 leading-none">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Mobile Slide-Out Drawer Container constrained to phone frame */}
        <div
          className={`fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 overflow-hidden no-print ${
            drawerOpen ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {drawerOpen && (
            <div
              className="absolute inset-0 bg-inverse-surface/40 backdrop-blur-sm transition-opacity"
              onClick={() => setDrawerOpen(false)}
            />
          )}

          <aside
            className={`absolute top-0 left-0 bottom-0 w-72 max-w-[82%] bg-surface-container-lowest shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
              drawerOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <div className="p-4 flex items-center justify-between border-b border-surface-container-low">
              <div className="flex items-center gap-2.5 min-w-0">
                <AppImage
                  src={activeLogoUrl}
                  alt={`Logo ${settings.storeName}`}
                  className="h-7 w-7 rounded-md object-contain shrink-0"
                  fallbackIcon="storefront"
                />
                <span className="text-base font-bold text-on-surface truncate">
                  {settings.storeName}
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup Menu"
                onClick={() => setDrawerOpen(false)}
                className="w-10 h-10 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container shrink-0"
              >
                <span className="material-symbols-outlined text-[22px]">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-3 space-y-1">
              {drawerItems.map((item) => {
                const isActive = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-colors ${
                      isActive
                        ? 'bg-primary-fixed/60 text-primary font-bold'
                        : 'text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="material-symbols-outlined text-[22px] text-primary">
                        {item.icon}
                      </span>
                      <span className="truncate">{item.drawerLabel}</span>
                    </span>
                    {item.id === 'produk' && lowStockProducts.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-secondary-fixed text-on-secondary-fixed-variant tabular-nums">
                        {lowStockProducts.length}
                      </span>
                    )}
                    {item.id === 'karyawan' && pendingEmployeeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-secondary-fixed text-on-secondary-fixed-variant tabular-nums">
                        {pendingEmployeeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-4 bg-surface-container-low rounded-t-2xl">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full overflow-hidden shrink-0">
                  <AppImage
                    src={user?.avatarUrl || ''}
                    alt={user?.name || 'Profil Pengguna'}
                    className="w-full h-full object-cover"
                    fallbackIcon="person"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-on-surface truncate">
                    {user?.name || 'Kasir'}
                  </div>
                  <div className="text-[11px] font-semibold text-on-surface-variant truncate">
                    {user?.roleTitle || 'Kasir'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
                className="w-full h-11 rounded-xl bg-error-container text-on-error-container text-sm font-bold flex items-center justify-center gap-2 hover:bg-error hover:text-on-error transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">logout</span>
                <span>Keluar Sesi</span>
              </button>
            </div>
          </aside>
        </div>

        {/* Global Toast Notification */}
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-[390px] px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 text-xs font-semibold transition-all duration-200 pointer-events-none no-print ${
            toast.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
          } ${
            toast.type === 'error'
              ? 'bg-error text-on-error'
              : 'bg-inverse-surface text-inverse-on-surface'
          }`}
        >
          <span
            className={`material-symbols-outlined text-[18px] shrink-0 ${
              toast.type === 'error' ? 'text-on-error' : 'text-tertiary-fixed'
            }`}
          >
            {toast.type === 'error' ? 'error' : 'check_circle'}
          </span>
          <span className="truncate">{toast.message}</span>
        </div>
      </div>
    </div>
  );
};
