import React, { useEffect, useState } from 'react';
import { AppImage } from '../components/AppImage';
import { usePos } from '../context/PosContext';

type PreLoginMode = 'owner' | 'employee';
type PostLoginTab = 'outlet' | 'register';

export const LoginScreen: React.FC = () => {
  const {
    firebaseUser,
    accountReady,
    accountUser,
    accountActionLoading,
    revokedNotice,
    registerBusinessError,
    outletLoginError,
    pendingOutletEmail,
    loginWithGoogle,
    verifyOutletLogin,
    clearPendingOutletEmail,
    registerBusiness,
    logout,
    authLoading,
    toast,
  } = usePos();

  const googleEmail = firebaseUser?.email || '';
  const isDeactivated = accountUser?.status === 'INACTIVE';
  const showBlockedNotice = Boolean(
    firebaseUser && accountReady && (isDeactivated || revokedNotice)
  );
  const showPostLoginForm = Boolean(
    firebaseUser && accountReady && !accountUser && !revokedNotice
  );

  const [preLoginMode, setPreLoginMode] = useState<PreLoginMode>(() =>
    pendingOutletEmail || outletLoginError ? 'employee' : 'owner'
  );
  const [postLoginTab, setPostLoginTab] = useState<PostLoginTab>(() =>
    pendingOutletEmail || outletLoginError ? 'outlet' : 'register'
  );
  const [outletEmail, setOutletEmail] = useState<string>(pendingOutletEmail || '');

  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [branchName, setBranchName] = useState('Cabang Utama');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    if (pendingOutletEmail) {
      setOutletEmail(pendingOutletEmail);
    }
  }, [pendingOutletEmail]);

  useEffect(() => {
    if (outletLoginError || pendingOutletEmail) {
      setPostLoginTab('outlet');
    }
  }, [outletLoginError, pendingOutletEmail]);

  useEffect(() => {
    if (firebaseUser) {
      setOwnerName(
        firebaseUser.displayName || (googleEmail ? googleEmail.split('@')[0] : '')
      );
    } else {
      setStoreName('');
      setOwnerName('');
      setBranchName('Cabang Utama');
      setAddress('');
      setPhone('');
    }
  }, [firebaseUser, googleEmail]);

  const handleEmployeeGoogleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await loginWithGoogle(outletEmail);
  };

  const handlePostOutletVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyOutletLogin(outletEmail);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await registerBusiness({
      storeName,
      ownerName,
      branchName,
      address,
      phone,
    });
  };

  const headingTitle = showPostLoginForm
    ? postLoginTab === 'outlet'
      ? 'Masuk ke Outlet UMKM'
      : 'Daftarkan UMKM Anda'
    : 'Kasir UMKM Cloud';

  return (
    <div className="min-h-screen w-full bg-surface-container-low/70 flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-surface font-sans text-on-surface flex flex-col justify-center items-center px-5 py-8 relative overflow-hidden shadow-[0_0_40px_rgba(17,28,45,0.08)]">
        {/* Subtle culinary ambient backdrop shapes */}
        <div className="absolute -top-24 -left-20 w-72 h-72 rounded-full bg-primary-fixed/30 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-16 w-80 h-80 rounded-full bg-secondary-fixed/40 blur-3xl pointer-events-none" />

        {/* Main Card */}
        <div className="w-full bg-surface-container-lowest rounded-2xl shadow-xl p-6 flex flex-col items-center relative z-10 border border-surface-variant/40">
          <div className="w-20 h-20 rounded-full bg-surface-container-low flex items-center justify-center p-2 mb-3.5 shadow-sm overflow-hidden">
            <AppImage
              src=""
              alt="Logo Kasir UMKM Cloud"
              className="w-full h-full object-contain drop-shadow-sm rounded-full"
              fallbackIcon="storefront"
            />
          </div>

          <h1 className="text-[22px] leading-7 font-bold text-on-surface text-center tracking-tight">
            {headingTitle}
          </h1>

          {/* Case 1: Not signed in with Google yet */}
          {!firebaseUser && (
            <div className="w-full mt-2 space-y-4">
              <p className="text-sm text-on-surface-variant text-center leading-relaxed">
                {preLoginMode === 'owner'
                  ? 'Masuk dengan Akun Google Owner Anda atau daftarkan UMKM baru.'
                  : 'Masukkan Gmail Owner outlet tujuan, lalu lanjutkan login dengan Gmail pribadi Anda.'}
              </p>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-low">
                <button
                  type="button"
                  onClick={() => {
                    setPreLoginMode('owner');
                    clearPendingOutletEmail();
                  }}
                  className={`h-9 rounded-lg text-xs font-bold transition-all ${
                    preLoginMode === 'owner'
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Owner / Daftar UMKM
                </button>
                <button
                  type="button"
                  onClick={() => setPreLoginMode('employee')}
                  className={`h-9 rounded-lg text-xs font-bold transition-all ${
                    preLoginMode === 'employee'
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Karyawan Outlet
                </button>
              </div>

              {preLoginMode === 'owner' ? (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    void loginWithGoogle();
                  }}
                  className="w-full h-[54px] bg-surface-container-lowest border border-surface-variant text-on-surface hover:bg-surface-container-low active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed shadow-sm rounded-xl flex items-center justify-center gap-3 px-4 transition-all duration-150 group"
                >
                  {authLoading ? (
                    <>
                      <span className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
                      <span className="text-sm font-bold tracking-wide">
                        Menghubungkan Google...
                      </span>
                    </>
                  ) : (
                    <>
                      <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          fill="#4285F4"
                        />
                        <path
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          fill="#34A853"
                        />
                        <path
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          fill="#FBBC05"
                        />
                        <path
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          fill="#EA4335"
                        />
                      </svg>
                      <span className="text-sm font-bold tracking-wide group-hover:translate-x-0.5 transition-transform duration-150">
                        Continue with Google
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <form onSubmit={handleEmployeeGoogleLogin} className="space-y-3">
                  <div>
                    <label
                      htmlFor="pre-outlet-email"
                      className="text-xs font-semibold text-on-surface block mb-1"
                    >
                      Gmail Outlet / Owner Tujuan <span className="text-error">*</span>
                    </label>
                    <input
                      id="pre-outlet-email"
                      type="email"
                      required
                      maxLength={160}
                      value={outletEmail}
                      onChange={(e) => setOutletEmail(e.target.value)}
                      placeholder="contoh.owner@gmail.com"
                      className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                    />
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                      Masukkan salah satu Gmail Owner outlet tempat Anda bekerja, lalu pilih akun Gmail Anda sendiri di popup Google.
                    </p>
                  </div>

                  {outletLoginError && (
                    <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-xs flex items-start gap-2">
                      <span className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5">
                        error
                      </span>
                      <span className="leading-relaxed">{outletLoginError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full h-[54px] bg-surface-container-lowest border border-surface-variant text-on-surface hover:bg-surface-container-low active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed shadow-sm rounded-xl flex items-center justify-center gap-3 px-4 transition-all duration-150 group"
                  >
                    {authLoading ? (
                      <>
                        <span className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
                        <span className="text-sm font-bold tracking-wide">
                          Menghubungkan Google...
                        </span>
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                            fill="#4285F4"
                          />
                          <path
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                            fill="#34A853"
                          />
                          <path
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                            fill="#FBBC05"
                          />
                          <path
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                            fill="#EA4335"
                          />
                        </svg>
                        <span className="text-sm font-bold tracking-wide group-hover:translate-x-0.5 transition-transform duration-150">
                          Continue with Google (Masuk Outlet)
                        </span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Case 2: Signed in, verifying account / invite / role */}
          {firebaseUser && !accountReady && (
            <div className="w-full py-6 flex flex-col items-center text-center">
              <span className="w-8 h-8 rounded-full border-3 border-primary/25 border-t-primary animate-spin mb-3" />
              <p className="text-sm font-semibold text-on-surface">
                Memeriksa akun UMKM Anda...
              </p>
              <p className="text-xs text-on-surface-variant mt-1 break-all">
                {googleEmail}
              </p>
              {pendingOutletEmail && (
                <p className="text-[11px] text-on-surface-variant mt-1 break-all">
                  Outlet: {pendingOutletEmail}
                </p>
              )}
            </div>
          )}

          {/* Case 3: Signed in Google user -> Enter Outlet via Outlet Gmail OR Register New UMKM */}
          {showPostLoginForm && (
            <div className="w-full mt-2 space-y-4">
              <div className="px-3 py-2 rounded-xl bg-tertiary-fixed/40 flex items-center justify-between gap-2 text-xs">
                <span className="text-on-surface-variant shrink-0">Akun Google Anda</span>
                <span className="font-bold text-on-surface truncate">{googleEmail}</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-low">
                <button
                  type="button"
                  onClick={() => setPostLoginTab('outlet')}
                  className={`h-9 rounded-lg text-xs font-bold transition-all ${
                    postLoginTab === 'outlet'
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Masuk ke Outlet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPostLoginTab('register');
                    clearPendingOutletEmail();
                  }}
                  className={`h-9 rounded-lg text-xs font-bold transition-all ${
                    postLoginTab === 'register'
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Daftar UMKM Baru
                </button>
              </div>

              {postLoginTab === 'outlet' ? (
                <form onSubmit={handlePostOutletVerify} className="space-y-3">
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Masukkan alamat <strong>Gmail Owner / Outlet</strong> tempat akun Anda didaftarkan sebagai Karyawan atau Owner tambahan.
                  </p>

                  <div>
                    <label
                      htmlFor="post-outlet-email"
                      className="text-xs font-semibold text-on-surface block mb-1"
                    >
                      Gmail Outlet / Owner <span className="text-error">*</span>
                    </label>
                    <input
                      id="post-outlet-email"
                      type="email"
                      required
                      maxLength={160}
                      value={outletEmail}
                      onChange={(e) => setOutletEmail(e.target.value)}
                      placeholder="contoh.owner@gmail.com"
                      className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>

                  {outletLoginError && (
                    <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-xs flex items-start gap-2">
                      <span className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5">
                        error
                      </span>
                      <span className="leading-relaxed">{outletLoginError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={accountActionLoading}
                    className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold shadow-md hover:bg-primary-container transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[18px]">login</span>
                    <span>Verifikasi &amp; Masuk Outlet</span>
                  </button>
                </form>
              ) : (
                <>
                  <p className="text-xs text-on-surface-variant text-center leading-relaxed">
                    Lengkapi data usaha di bawah ini untuk membuat ruang kasir Anda sendiri sebagai <strong>OWNER</strong>.
                  </p>

                  <form onSubmit={handleRegisterSubmit} className="space-y-3">
                    <div>
                      <label
                        htmlFor="reg-store-name"
                        className="text-xs font-semibold text-on-surface block mb-1"
                      >
                        Nama UMKM / Usaha <span className="text-error">*</span>
                      </label>
                      <input
                        id="reg-store-name"
                        type="text"
                        required
                        maxLength={100}
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        placeholder="Contoh: Kopi Kenangan Senja"
                        className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="reg-owner-name"
                        className="text-xs font-semibold text-on-surface block mb-1"
                      >
                        Nama Lengkap Pemilik <span className="text-error">*</span>
                      </label>
                      <input
                        id="reg-owner-name"
                        type="text"
                        required
                        maxLength={100}
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="reg-branch-name"
                          className="text-xs font-semibold text-on-surface block mb-1"
                        >
                          Cabang <span className="text-error">*</span>
                        </label>
                        <input
                          id="reg-branch-name"
                          type="text"
                          required
                          maxLength={100}
                          value={branchName}
                          onChange={(e) => setBranchName(e.target.value)}
                          placeholder="Cabang Utama"
                          className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="reg-phone"
                          className="text-xs font-semibold text-on-surface block mb-1"
                        >
                          No. Telepon / WA
                        </label>
                        <input
                          id="reg-phone"
                          type="text"
                          maxLength={40}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="0812-xxxx"
                          className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-address"
                        className="text-xs font-semibold text-on-surface block mb-1"
                      >
                        Alamat Usaha (Opsional)
                      </label>
                      <input
                        id="reg-address"
                        type="text"
                        maxLength={250}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Jl. Merdeka No. 10, Bandung"
                        className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    {registerBusinessError && (
                      <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-xs flex items-start gap-2">
                        <span className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5">
                          error
                        </span>
                        <span className="leading-relaxed">{registerBusinessError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={accountActionLoading}
                      className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold shadow-md hover:bg-primary-container transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {accountActionLoading ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-on-primary border-t-transparent animate-spin shrink-0" />
                          <span>Menyiapkan Ruang UMKM...</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-[18px]">storefront</span>
                          <span>Daftarkan UMKM &amp; Masuk</span>
                        </>
                      )}
                    </button>
                  </form>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  void logout();
                }}
                className="w-full h-10 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high transition-colors flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]">logout</span>
                <span>Ganti Akun Google / Keluar</span>
              </button>
            </div>
          )}

          {/* Case 4: Deactivated account OR error notice */}
          {showBlockedNotice && (
            <div className="w-full mt-4 space-y-4">
              <div className="p-4 rounded-2xl bg-error-container/50 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-error text-on-error flex items-center justify-center mx-auto">
                  <span className="material-symbols-outlined text-[26px]">block</span>
                </div>
                <h2 className="text-sm font-bold text-error">
                  {isDeactivated ? 'Akses Akun Dinonaktifkan' : 'Akses Ditolak'}
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {revokedNotice ||
                    'Akses akun Anda telah dinonaktifkan. Silakan hubungi Owner.'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low space-y-1.5 text-xs">
                {accountUser?.nama && (
                  <div className="flex justify-between gap-2">
                    <span className="text-on-surface-variant">Nama</span>
                    <span className="font-bold text-on-surface truncate">
                      {accountUser.nama}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">Email Google</span>
                  <span className="font-semibold text-on-surface truncate">
                    {googleEmail || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">Status Akses</span>
                  <span className="font-bold text-error">
                    {isDeactivated ? `${accountUser?.role || 'USER'} · INACTIVE` : 'TERBLOKIR'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  void logout();
                }}
                className="w-full h-11 rounded-xl bg-error-container text-on-error-container hover:bg-error hover:text-on-error text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
                <span>Ganti Akun Google / Keluar</span>
              </button>
            </div>
          )}

          <div className="w-full mt-5 pt-4 border-t border-surface-container-low flex items-center justify-center gap-2 text-xs text-on-surface-variant">
            <span className="material-symbols-outlined text-[16px] text-tertiary">
              cloud_done
            </span>
            <span>Data terisolasi per UMKM di Firebase Cloud</span>
          </div>
        </div>

        {/* Operational Footer */}
        <div className="mt-6 flex flex-col items-center gap-1 text-center relative z-10">
          <span className="text-xs font-semibold text-on-surface-variant">
            Kasir UMKM Cloud · Multi-Tenant POS
          </span>
          <p className="text-xs text-outline/80">
            © {new Date().getFullYear()} Kasir UMKM Cloud
          </p>
        </div>

        {/* Toast on Login Screen */}
        {toast.visible && (
          <div
            role="status"
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[390px] px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 text-xs font-semibold ${
              toast.type === 'error'
                ? 'bg-error text-on-error'
                : 'bg-inverse-surface text-inverse-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px] shrink-0">
              {toast.type === 'error' ? 'error' : 'check_circle'}
            </span>
            <span className="truncate">{toast.message}</span>
          </div>
        )}
      </div>
    </div>
  );
};
