import React, { useMemo, useRef, useState } from 'react';
import { AppImage } from '../components/AppImage';
import { usePos } from '../context/PosContext';
import { formatRupiah } from '../data/seedData';
import { PaymentMethod, Transaction } from '../types/pos';
import { shareReceiptImageToWhatsApp } from '../utils/whatsappShare';

export const PosScreen: React.FC = () => {
  const {
    products,
    cart,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    completeCheckout,
    settings,
    isOwnerAccount,
    workspaceTokenReady,
    sheetsSyncing,
    authorizeGoogleSheets,
    showToast,
  } = usePos();

  const [searchQuery, setSearchQuery] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [cashTendered, setCashTendered] = useState<number | ''>('');
  const [completedTrx, setCompletedTrx] = useState<Transaction | null>(null);
  const [waSharing, setWaSharing] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanSkuInput, setScanSkuInput] = useState('');

  const cartSectionRef = useRef<HTMLDivElement>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.shortDesc.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart]
  );
  const totalBill = subtotal;
  const totalItemCount = cart.reduce((sum, item) => sum + item.qty, 0);

  const effectiveCash =
    typeof cashTendered === 'number' && cashTendered > 0 ? cashTendered : totalBill;
  const changeDue = Math.max(0, effectiveCash - totalBill);

  const handleCheckout = () => {
    if (cart.length === 0) {
      showToast('Tambahkan produk ke keranjang terlebih dahulu.', 'error');
      return;
    }
    if (
      paymentMethod === 'cash' &&
      typeof cashTendered === 'number' &&
      cashTendered < totalBill
    ) {
      showToast('Nominal tunai kurang dari total tagihan.', 'error');
      return;
    }
    const trx = completeCheckout(
      paymentMethod,
      paymentMethod === 'cash' ? effectiveCash : undefined
    );
    if (trx) {
      setCompletedTrx(trx);
      setCashTendered('');
    }
  };

  const handleScanSkuSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scanSkuInput.trim().toLowerCase();
    const found = products.find(
      (p) => p.sku.toLowerCase() === cleaned || p.name.toLowerCase().includes(cleaned)
    );
    if (found) {
      addToCart(found);
      setScanSkuInput('');
      setScannerOpen(false);
    } else {
      showToast(`Produk dengan kode "${scanSkuInput}" tidak ditemukan.`, 'error');
    }
  };

  const getBadgeStyle = (variant?: string) => {
    switch (variant) {
      case 'primary':
        return 'bg-primary text-on-primary';
      case 'tertiary':
        return 'bg-tertiary-container text-on-tertiary-container';
      case 'inverse':
        return 'bg-inverse-surface text-inverse-on-surface';
      case 'neutral':
        return 'bg-surface-container-highest text-on-surface';
      default:
        return 'bg-secondary-container text-on-secondary-container';
    }
  };

  return (
    <div className="w-full px-4 pt-3 pb-8">
      <div className="flex flex-col gap-5">
        {isOwnerAccount &&
          settings.sheetsAutoSync &&
          settings.sheetsSpreadsheetId &&
          !workspaceTokenReady && (
            <div className="bg-surface-container-lowest rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2.5 border border-primary/20">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
                  table_chart
                </span>
                <span className="text-xs text-on-surface truncate">
                  Aktifkan sesi Google Sheets untuk auto-rekap transaksi
                </span>
              </div>
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() => {
                  void authorizeGoogleSheets();
                }}
                className="h-8 px-3 rounded-lg bg-primary text-on-primary text-[11px] font-bold shrink-0 hover:bg-primary-container disabled:opacity-60"
              >
                {sheetsSyncing ? 'Memuat...' : 'Hubungkan'}
              </button>
            </div>
          )}

        {/* Top Search, Barcode & Product Grid */}
        <div className="space-y-4">
          {/* Search & Barcode Header Toolbar */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 flex items-center">
                <span className="material-symbols-outlined absolute left-3.5 text-on-surface-variant text-[20px] pointer-events-none">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari produk, varian, atau kode..."
                  className="w-full h-12 pl-10 pr-4 bg-surface-container-lowest text-on-surface rounded-xl text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all placeholder:text-on-surface-variant/60"
                />
              </div>
              <button
                type="button"
                aria-label="Scan Barcode"
                title="Scan Barcode / QR Produk"
                onClick={() => setScannerOpen(true)}
                className="h-12 w-12 rounded-xl bg-surface-container-lowest text-primary shadow-sm flex items-center justify-center active:scale-95 transition-transform shrink-0 hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined text-[24px]">qr_code_scanner</span>
              </button>
              <button
                type="button"
                aria-label="Lihat Keranjang Belanja"
                onClick={() =>
                  cartSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                }
                className="relative h-12 px-3 rounded-xl bg-primary-container text-on-primary-container shadow-sm flex items-center gap-1.5 active:scale-95 transition-transform shrink-0"
              >
                <span className="material-symbols-outlined text-[22px]">shopping_bag</span>
                <span className="text-xs font-bold bg-secondary-container text-on-secondary-container px-1.5 py-0.5 rounded-full tabular-nums">
                  {totalItemCount}
                </span>
              </button>
            </div>
          </div>

          {/* Product Grid Header */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">
              Daftar Menu Kasir
            </span>
            <span className="text-[11px] font-semibold text-on-surface-variant tabular-nums">
              {filteredProducts.length} Item Tersedia
            </span>
          </div>

          {/* Product Catalog Grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl p-8 text-center shadow-xs">
              <span className="material-symbols-outlined text-4xl text-on-surface-variant/50 mb-2">
                search_off
              </span>
              <p className="text-sm font-semibold text-on-surface">
                {products.length === 0 ? 'Belum ada produk di etalase' : 'Menu tidak ditemukan'}
              </p>
              <p className="text-xs text-on-surface-variant mt-1">
                {products.length === 0
                  ? 'Tambahkan produk terlebih dahulu melalui menu Produk.'
                  : 'Coba ubah kata kunci pencarian Anda.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {filteredProducts.map((product) => {
                const inCart = cart.find((c) => c.productId === product.id);
                const outOfStock = product.stock <= 0;
                return (
                  <div
                    key={product.id}
                    className={`flex flex-col bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden transition-all border border-transparent hover:border-primary/20 ${
                      outOfStock ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="relative w-full aspect-[4/3] bg-surface-container-low overflow-hidden">
                      <AppImage
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[11px] font-semibold shadow-sm ${getBadgeStyle(
                          product.badgeVariant
                        )}`}
                      >
                        {product.badgeText || product.categoryLabel}
                      </span>
                      {inCart && (
                        <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-primary text-on-primary text-xs font-bold flex items-center justify-center shadow-md tabular-nums">
                          {inCart.qty}
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex flex-col flex-1 justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-on-surface line-clamp-1">
                          {product.name}
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-1">
                          {product.shortDesc}
                        </p>
                      </div>
                      <div className="flex items-center justify-between mt-1 gap-1">
                        <div>
                          <span className="text-base font-bold text-primary tabular-nums block">
                            {formatRupiah(product.price)}
                          </span>
                          <span className="text-[11px] text-on-surface-variant tabular-nums">
                            Stok: {product.stock}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={outOfStock}
                          aria-label={`Tambah ${product.name}`}
                          onClick={() => addToCart(product)}
                          className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shadow-sm hover:bg-primary-container active:scale-95 transition-all disabled:opacity-40 shrink-0"
                        >
                          <span className="material-symbols-outlined text-[20px]">add</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Cart & Checkout Card */}
        <div ref={cartSectionRef}>
          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-xl flex flex-col gap-4 border border-surface-variant/40">
            {/* Cart Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-primary-fixed flex items-center justify-center text-on-primary-fixed">
                  <span className="material-symbols-outlined text-[20px]">receipt_long</span>
                </div>
                <div>
                  <h2 className="text-base font-bold text-on-surface">Keranjang Belanja</h2>
                  <span className="text-[11px] font-semibold text-on-surface-variant tabular-nums">
                    {totalItemCount} Item Pesanan
                  </span>
                </div>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-semibold text-error hover:bg-error-container px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
                  <span>Kosongkan</span>
                </button>
              )}
            </div>

            {/* Cart Items List */}
            <div className="flex flex-col gap-2.5 max-h-[320px] overflow-y-auto pr-0.5">
              {cart.length === 0 ? (
                <div className="py-8 flex flex-col items-center justify-center text-on-surface-variant bg-surface-container-low/50 rounded-2xl">
                  <span className="material-symbols-outlined text-[32px] mb-1 opacity-60">
                    remove_shopping_cart
                  </span>
                  <span className="text-xs font-medium">Keranjang kasir kosong</span>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between bg-surface-container-low p-2.5 rounded-xl gap-2"
                  >
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-semibold text-on-surface truncate">
                        {item.name}
                      </h4>
                      <div className="flex items-center gap-1.5 mt-0.5 text-xs tabular-nums">
                        <span className="text-on-surface-variant">
                          {formatRupiah(item.price)}
                        </span>
                        <span aria-hidden="true" className="text-on-surface-variant/40">
                          ·
                        </span>
                        <span className="text-primary font-bold">
                          {formatRupiah(item.price * item.qty)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="flex items-center bg-surface-container-lowest rounded-lg p-0.5 shadow-xs">
                        <button
                          type="button"
                          aria-label="Kurang Qty"
                          onClick={() => updateCartQty(item.productId, -1)}
                          className="w-7 h-7 flex items-center justify-center text-on-surface hover:bg-surface-container rounded transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]">remove</span>
                        </button>
                        <span className="w-6 text-center text-sm font-semibold text-on-surface tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Tambah Qty"
                          onClick={() => updateCartQty(item.productId, 1)}
                          className="w-7 h-7 flex items-center justify-center text-on-surface hover:bg-surface-container rounded transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]">add</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label="Hapus Item"
                        onClick={() => removeFromCart(item.productId)}
                        className="w-8 h-8 flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error-container/40 rounded-lg transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Payment Method Selection: QRIS & Cash Only */}
            <div className="flex flex-col gap-2 pt-1">
              <span className="text-xs font-semibold text-on-surface-variant">
                Metode Pembayaran
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'qris' as PaymentMethod, icon: 'qr_code_2', label: 'QRIS' },
                  { id: 'cash' as PaymentMethod, icon: 'payments', label: 'Cash / Tunai' },
                ].map((m) => {
                  const active = paymentMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`flex flex-col items-center justify-center py-3 px-3 rounded-xl text-xs font-semibold gap-1 active:scale-95 transition-all whitespace-nowrap ${
                        active
                          ? 'bg-primary text-on-primary shadow-sm'
                          : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[22px]">{m.icon}</span>
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Cash Tender Chips & Input */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                {[totalBill || 0, 50000, 100000].map((amt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setPaymentMethod('cash');
                      setCashTendered(amt);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition-colors tabular-nums whitespace-nowrap ${
                      paymentMethod === 'cash' && cashTendered === amt
                        ? 'bg-secondary-container text-on-secondary-container'
                        : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    {idx === 0 && totalBill > 0 ? 'Uang Pas' : formatRupiah(amt)}
                  </button>
                ))}
              </div>
              {paymentMethod === 'cash' && cart.length > 0 && (
                <div className="flex items-center justify-between gap-2 bg-surface-container-low rounded-xl px-3 py-2 text-xs">
                  <label htmlFor="cash-input" className="text-on-surface-variant font-semibold">
                    Uang Diterima:
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="cash-input"
                      type="number"
                      min={0}
                      step={1000}
                      value={cashTendered}
                      onChange={(e) =>
                        setCashTendered(e.target.value ? Number(e.target.value) : '')
                      }
                      placeholder={String(totalBill)}
                      className="w-28 h-8 px-2 bg-surface-container-lowest rounded-lg text-right font-bold text-on-surface outline-none focus:ring-2 focus:ring-primary tabular-nums"
                    />
                    <span className="text-tertiary font-bold tabular-nums">
                      Kembali: {formatRupiah(changeDue)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Calculation Breakdown */}
            <div className="bg-surface-container-low rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-on-surface-variant text-xs tabular-nums">
                <span>Subtotal Pesanan</span>
                <span className="text-on-surface font-semibold text-sm">
                  {formatRupiah(subtotal)}
                </span>
              </div>
              <div className="pt-2 flex items-center justify-between border-t border-on-surface-variant/10">
                <div>
                  <span className="text-sm font-bold text-on-surface block">
                    Total Tagihan
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Sudah termasuk pembulatan
                  </span>
                </div>
                <span className="text-2xl sm:text-[28px] font-extrabold text-primary tabular-nums">
                  {formatRupiah(totalBill)}
                </span>
              </div>
            </div>

            {/* Checkout Action Button */}
            <button
              type="button"
              onClick={handleCheckout}
              disabled={cart.length === 0}
              className="w-full h-14 rounded-2xl bg-primary text-on-primary text-sm font-bold shadow-lg flex items-center justify-center gap-2 hover:bg-primary-container active:scale-[0.99] transition-all disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[22px]">verified</span>
              <span className="tabular-nums">
                {paymentMethod === 'cash' && typeof cashTendered === 'number' && cashTendered > 0
                  ? `Terima ${formatRupiah(cashTendered)} (Lanjut)`
                  : `Bayar Sekarang (${formatRupiah(totalBill)})`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Barcode / SKU Quick Scanner Modal */}
      {scannerOpen && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setScannerOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-surface-container-lowest rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-on-surface">
                  Scan Barcode / SKU Produk
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Ketik kode SKU atau pilih cepat menu populer
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(false)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleScanSkuSubmit} className="flex gap-2">
              <input
                type="text"
                value={scanSkuInput}
                onChange={(e) => setScanSkuInput(e.target.value)}
                placeholder="Contoh: SKU-CR01"
                className="flex-1 h-11 px-3.5 rounded-xl bg-surface-container-low text-sm font-mono outline-none focus:ring-2 focus:ring-primary"
                autoFocus
              />
              <button
                type="submit"
                className="px-4 h-11 rounded-xl bg-primary text-on-primary text-xs font-bold"
              >
                Tambah
              </button>
            </form>
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {products.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    addToCart(p);
                    setScannerOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-on-surface truncate">{p.name}</div>
                    <div className="text-[11px] font-mono text-on-surface-variant">{p.sku}</div>
                  </div>
                  <span className="text-xs font-bold text-primary tabular-nums shrink-0">
                    {formatRupiah(p.price)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Checkout Success Modal Dialog */}
      {completedTrx && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm"
          onClick={() => setCompletedTrx(null)}
        >
          <div
            className="w-full max-w-sm bg-surface-container-lowest rounded-3xl p-5 shadow-2xl flex flex-col items-center text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-20 h-20 rounded-full bg-tertiary-fixed flex items-center justify-center mb-3 shadow-md">
              <span className="material-symbols-outlined material-symbols-filled text-[44px] text-on-tertiary-fixed">
                check_circle
              </span>
            </div>
            <span className="text-[11px] uppercase tracking-wider text-tertiary font-bold">
              Sukses Dibayar
            </span>
            <h3 className="text-[22px] font-bold text-on-surface mt-1">
              Transaksi Berhasil!
            </h3>
            <p className="text-xs text-on-surface-variant mt-1">
              Pesanan telah masuk ke sistem kasir {settings.storeName}.
            </p>

            {/* Transaction Slip Preview Box */}
            <div className="w-full bg-surface-container-low rounded-2xl p-3.5 my-4 text-left space-y-2">
              <div className="flex items-center justify-between text-on-surface-variant text-xs">
                <span>No. Transaksi</span>
                <span className="font-semibold text-on-surface font-mono tabular-nums">
                  {completedTrx.code}
                </span>
              </div>
              <div className="flex items-center justify-between text-on-surface-variant text-xs">
                <span>Waktu Kasir</span>
                <span className="text-on-surface tabular-nums">
                  {completedTrx.displayDate}, {completedTrx.displayTime}
                </span>
              </div>
              <div className="flex items-center justify-between text-on-surface-variant text-xs">
                <span>Metode Bayar</span>
                <span className="text-primary font-bold">{completedTrx.methodLabel}</span>
              </div>
              {completedTrx.changeAmount !== undefined && completedTrx.changeAmount > 0 && (
                <div className="flex items-center justify-between text-on-surface-variant text-xs">
                  <span>Kembalian</span>
                  <span className="text-tertiary font-bold tabular-nums">
                    {formatRupiah(completedTrx.changeAmount)}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-on-surface-variant/10 flex items-center justify-between">
                <span className="text-sm font-semibold text-on-surface">Total Lunas</span>
                <span className="text-xl font-bold text-tertiary tabular-nums">
                  {formatRupiah(completedTrx.total)}
                </span>
              </div>
            </div>

            <div className="w-full space-y-2">
              <button
                type="button"
                disabled={waSharing}
                onClick={async () => {
                  setWaSharing(true);
                  try {
                    const mode = await shareReceiptImageToWhatsApp(completedTrx, settings);
                    showToast(
                      mode === 'shared'
                        ? 'Gambar struk berhasil dibagikan ke WhatsApp!'
                        : 'Gambar struk diunduh & siap dikirim ke WhatsApp!',
                      'success'
                    );
                  } catch (err) {
                    if (!(err instanceof Error && err.name === 'AbortError')) {
                      showToast('Gagal membuat gambar struk.', 'error');
                    }
                  } finally {
                    setWaSharing(false);
                  }
                }}
                className="w-full h-12 rounded-xl bg-tertiary text-on-tertiary text-sm font-bold flex items-center justify-center gap-2 hover:opacity-95 shadow-sm transition-all disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[20px]">image</span>
                <span>
                  {waSharing ? 'Membuat Gambar Struk...' : 'Kirim Nota Gambar ke WhatsApp'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  showToast(`Mencetak struk ${completedTrx.code}...`, 'success');
                }}
                className="w-full h-12 rounded-xl bg-surface-container-high text-on-surface text-sm font-bold flex items-center justify-center gap-2 hover:bg-surface-container-highest transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">print</span>
                <span>Cetak Struk</span>
              </button>
              <button
                type="button"
                onClick={() => setCompletedTrx(null)}
                className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold flex items-center justify-center gap-2 hover:bg-primary-container shadow-sm transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">add_circle</span>
                <span>Transaksi Baru</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
