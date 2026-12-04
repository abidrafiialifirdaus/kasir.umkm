import React, { useEffect, useMemo, useState } from 'react';
import { usePos } from '../context/PosContext';
import { formatRupiah } from '../data/seedData';
import { Transaction } from '../types/pos';
import {
  DateRangePreset,
  filterTransactionsByRange,
  getDateRangeBounds,
  toDateInputValue,
} from '../utils/dateRange';
import { formatIndoDate, shareReceiptImageToWhatsApp } from '../utils/whatsappShare';

type HistoryFilter = 'all' | 'qris' | 'cash' | 'selesai';

export const HistoryScreen: React.FC = () => {
  const {
    transactions,
    settings,
    isOwnerAccount,
    workspaceTokenReady,
    sheetsSyncing,
    unsyncedSheetsCount,
    syncPendingTransactionsToSheets,
    showToast,
  } = usePos();

  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<HistoryFilter>('all');
  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toDateInputValue(new Date()));
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [selectedTrx, setSelectedTrx] = useState<Transaction | null>(null);
  const [printState, setPrintState] = useState<'idle' | 'printing' | 'done'>('idle');
  const [waState, setWaState] = useState<'idle' | 'sharing' | 'done'>('idle');
  const [visibleCount, setVisibleCount] = useState<number>(50);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setVisibleCount(50);
  }, [dateRange, methodFilter, searchQuery, customStart, customEnd]);

  const rangeBounds = useMemo(
    () => getDateRangeBounds(dateRange, now, customStart, customEnd, transactions),
    [dateRange, now, customStart, customEnd, transactions]
  );

  const dateFilteredTransactions = useMemo(
    () => filterTransactionsByRange(transactions, dateRange, now, customStart, customEnd),
    [transactions, dateRange, now, customStart, customEnd]
  );

  const totalOrderBannerCount = dateFilteredTransactions.length;
  const totalRevenueBanner = useMemo(
    () => dateFilteredTransactions.reduce((sum, t) => sum + t.total, 0),
    [dateFilteredTransactions]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return dateFilteredTransactions.filter((trx) => {
      const matchMethod =
        methodFilter === 'all' ||
        methodFilter === 'selesai' ||
        trx.method === methodFilter;
      const itemsText = trx.items.map((i) => i.name.toLowerCase()).join(' ');
      const matchSearch =
        !q ||
        trx.code.toLowerCase().includes(q) ||
        trx.cashierName.toLowerCase().includes(q) ||
        trx.methodLabel.toLowerCase().includes(q) ||
        itemsText.includes(q);
      return matchMethod && matchSearch;
    });
  }, [dateFilteredTransactions, methodFilter, searchQuery]);

  const topSellingItem = useMemo(() => {
    const counts = new Map<string, { name: string; qty: number }>();
    dateFilteredTransactions.forEach((trx) => {
      trx.items.forEach((i) => {
        if (i.productId === '-' || i.qty <= 0) return;
        const prev = counts.get(i.productId) || { name: i.name, qty: 0 };
        counts.set(i.productId, { name: i.name, qty: prev.qty + i.qty });
      });
    });
    const sorted = Array.from(counts.values()).sort((a, b) => b.qty - a.qty);
    return sorted[0] || null;
  }, [dateFilteredTransactions]);

  const handlePrintReceipt = () => {
    if (!selectedTrx) return;
    setPrintState('printing');
    setTimeout(() => {
      setPrintState('done');
      showToast(`Struk ${selectedTrx.code} berhasil dicetak.`, 'success');
      setTimeout(() => setPrintState('idle'), 1500);
    }, 800);
  };

  const handleShareWhatsApp = async () => {
    if (!selectedTrx) return;
    setWaState('sharing');
    try {
      const mode = await shareReceiptImageToWhatsApp(selectedTrx, settings);
      setWaState('done');
      showToast(
        mode === 'shared'
          ? 'Gambar struk berhasil dikirim ke WhatsApp!'
          : 'Gambar struk diunduh & siap dikirim ke WhatsApp!',
        'success'
      );
      setTimeout(() => setWaState('idle'), 1500);
    } catch (err) {
      setWaState('idle');
      if (!(err instanceof Error && err.name === 'AbortError')) {
        showToast('Gagal membuat gambar struk untuk WhatsApp.', 'error');
      }
    }
  };

  const dateLabels: Record<DateRangePreset, string> = {
    all: `Semua (${rangeBounds.chipLabel})`,
    today: `Hari Ini (${formatIndoDate(now)})`,
    '7d': '7 Hari Terakhir',
    '30d': '30 Hari Terakhir',
    ytd: `YTD (${now.getFullYear()})`,
    custom: `Custom (${rangeBounds.chipLabel})`,
  };

  return (
    <div className="flex flex-col w-full px-4 py-4 space-y-4 pb-8">
      {/* Overview Stat Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-primary-container text-on-primary p-5 shadow-lg">
        <div className="absolute -right-6 -bottom-8 opacity-15 pointer-events-none">
          <span className="material-symbols-outlined text-[140px] text-surface-container-lowest">
            receipt_long
          </span>
        </div>
        <div className="relative z-10 flex flex-col space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider uppercase opacity-90">
              Riwayat Penjualan
            </span>
            <span className="text-xs font-semibold text-tertiary-fixed">
              {settings.shiftName}
            </span>
          </div>
          <div className="flex items-baseline gap-2 pt-1 tabular-nums">
            <span className="text-[28px] sm:text-3xl font-extrabold tracking-tight">
              {formatRupiah(totalRevenueBanner)}
            </span>
            <span className="text-xs opacity-85">/ {totalOrderBannerCount} pesanan</span>
          </div>
          <div className="pt-2 flex items-center justify-between text-xs opacity-95">
            <span className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">calendar_today</span>
              <span>{dateLabels[dateRange]}</span>
            </span>
            <span className="text-xs font-semibold">{settings.branchName}</span>
          </div>
        </div>
      </div>

      {/* Owner-only Google Sheets Quick Sync Bar */}
      {isOwnerAccount && settings.sheetsSpreadsheetId && (
        <div className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-tertiary-container/25 text-tertiary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">table_chart</span>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-on-surface truncate">
                {settings.sheetsSpreadsheetName || 'Google Sheets Rekap'}
              </div>
              <div className="text-[11px] text-on-surface-variant">
                {unsyncedSheetsCount > 0
                  ? `${unsyncedSheetsCount} transaksi belum direkap ke Sheets`
                  : 'Semua transaksi telah terekap ke Sheets'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(unsyncedSheetsCount > 0 || !workspaceTokenReady) && (
              <button
                type="button"
                disabled={sheetsSyncing}
                onClick={() => {
                  void syncPendingTransactionsToSheets(true);
                }}
                className="h-8 px-3 rounded-lg bg-primary text-on-primary text-[11px] font-bold hover:bg-primary-container disabled:opacity-60"
              >
                {sheetsSyncing
                  ? 'Merekap...'
                  : !workspaceTokenReady
                    ? 'Otorisasi & Rekap'
                    : `Rekap (${unsyncedSheetsCount})`}
              </button>
            )}
            <a
              href={
                settings.sheetsSpreadsheetUrl ||
                `https://docs.google.com/spreadsheets/d/${settings.sheetsSpreadsheetId}/edit`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-2.5 rounded-lg bg-surface-container text-primary text-[11px] font-bold inline-flex items-center gap-1 hover:bg-surface-container-high"
            >
              <span>Buka</span>
              <span className="material-symbols-outlined text-[14px]">open_in_new</span>
            </a>
          </div>
        </div>
      )}

      {/* Search & Date Filter Bar */}
      <div className="flex flex-col space-y-2.5">
        <div className="flex flex-col gap-2.5">
          <div className="relative">
            <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-on-surface-variant">
              <span className="material-symbols-outlined text-[20px]">search</span>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari No Transaksi, Menu, Kasir..."
              className="w-full h-12 pl-10 pr-10 rounded-xl bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus Pencarian"
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-2 flex items-center px-2 text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[18px]">cancel</span>
              </button>
            )}
          </div>

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDateMenuOpen((prev) => !prev)}
              className="flex-1 h-12 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface text-xs font-semibold shadow-sm flex items-center justify-between active:scale-[0.99] transition-transform"
            >
              <span className="flex items-center gap-1.5 truncate">
                <span className="material-symbols-outlined text-[18px] text-primary">
                  event
                </span>
                <span className="truncate">{dateLabels[dateRange]}</span>
              </span>
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                arrow_drop_down
              </span>
            </button>
            <button
              type="button"
              title="Reset Filter"
              onClick={() => {
                setMethodFilter('all');
                setSearchQuery('');
                setDateRange('all');
                showToast('Filter transaksi direset.', 'info');
              }}
              className="h-12 w-12 rounded-xl bg-surface-container-lowest text-on-surface-variant hover:text-primary shadow-sm flex items-center justify-center shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]">tune</span>
            </button>

            {dateMenuOpen && (
              <div className="absolute top-14 left-0 right-14 bg-surface-container-lowest rounded-2xl shadow-xl border border-surface-variant/60 p-1.5 z-30">
                {(['all', 'today', '7d', '30d', 'ytd', 'custom'] as DateRangePreset[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setDateRange(key);
                      setDateMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      dateRange === key
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface hover:bg-surface-container-low'
                    }`}
                  >
                    {dateLabels[key]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Custom Date Range Picker */}
        {dateRange === 'custom' && (
          <div className="bg-surface-container-lowest rounded-xl p-3 shadow-xs flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="hist-start" className="text-xs font-semibold text-on-surface-variant">
                Dari:
              </label>
              <input
                id="hist-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="hist-end" className="text-xs font-semibold text-on-surface-variant">
                Sampai:
              </label>
              <input
                id="hist-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        )}

        {/* Quick Period Chips + Method Chips */}
        <div className="flex items-center gap-2 overflow-x-auto py-1 no-scrollbar">
          {[
            { id: 'all' as HistoryFilter, label: `Semua (${totalOrderBannerCount})` },
            { id: 'qris' as HistoryFilter, label: 'QRIS' },
            { id: 'cash' as HistoryFilter, label: 'Cash / Tunai' },
            { id: 'selesai' as HistoryFilter, label: 'Selesai' },
          ].map((chip) => {
            const active = methodFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setMethodFilter(chip.id)}
                className={`shrink-0 px-4 h-9 rounded-full text-xs font-semibold shadow-sm transition-all whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Transaction List */}
      {filteredTransactions.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-2xl p-10 text-center shadow-xs">
          <span className="material-symbols-outlined text-4xl text-on-surface-variant/50 mb-2">
            receipt_long
          </span>
          <p className="text-sm font-bold text-on-surface">Belum ada transaksi</p>
          <p className="text-xs text-on-surface-variant mt-1">
            Transaksi yang diselesaikan di Kasir POS akan muncul otomatis di sini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredTransactions.slice(0, visibleCount).map((trx, idx) => {
            const isLegacy =
              trx.code === '-' ||
              trx.items.every((i) => i.productId === '-' || i.qty <= 0);
            const totalUnits = isLegacy
              ? 0
              : trx.items.reduce((s, i) => s + i.qty, 0);
            const methodIcon = trx.method === 'qris' ? 'qr_code_scanner' : 'payments';
            const methodIconColor =
              trx.method === 'cash' ? 'text-secondary' : 'text-tertiary';

            return (
              <div
                key={trx.id}
                className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-on-surface font-mono tabular-nums">
                        {isLegacy ? 'Data Lama (-)' : trx.code}
                      </span>
                      <span className="text-[11px] font-semibold text-tertiary">
                        {trx.status}
                      </span>
                    </div>
                    <span className="text-xs text-on-surface-variant flex items-center gap-1 mt-0.5 tabular-nums">
                      <span className="material-symbols-outlined text-[14px]">schedule</span>
                      <span>
                        {trx.displayDate} · {trx.displayTime} · {trx.relativeTimeLabel || trx.cashierName}
                      </span>
                    </span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-lg font-bold text-primary">
                      {formatRupiah(trx.total)}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-on-surface mt-0.5">
                      <span
                        className={`material-symbols-outlined text-[14px] ${methodIconColor}`}
                      >
                        {methodIcon}
                      </span>
                      <span>{trx.methodLabel}</span>
                    </span>
                  </div>
                </div>

                {/* Item Snapshot */}
                <div className="bg-surface-container-low/70 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0 text-xs font-bold tabular-nums">
                      {isLegacy ? '—' : `${totalUnits}x`}
                    </div>
                    {isLegacy ? (
                      <p className="text-xs text-on-surface-variant truncate">
                        Transaksi masa lalu (tanpa id produk, kuantitas, harga satuan)
                      </p>
                    ) : (
                      <p className="text-xs text-on-surface-variant truncate">
                        {trx.items.map((i, k) => (
                          <span key={`${i.productId}-${k}`}>
                            {k > 0 ? ', ' : ''}
                            <strong className="text-on-surface font-semibold">{i.name}</strong> (x
                            {i.qty})
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTrx(trx)}
                    className={`shrink-0 h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1 active:scale-95 transition-all whitespace-nowrap ${
                      idx === 0
                        ? 'bg-primary text-on-primary shadow-sm hover:bg-primary-container'
                        : 'bg-surface-container text-on-surface hover:bg-surface-container-high'
                    }`}
                  >
                    <span>Detail</span>
                    <span className="material-symbols-outlined text-[16px]">
                      chevron_right
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
          {filteredTransactions.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 50)}
              className="w-full h-11 rounded-xl bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-surface-container transition-colors"
            >
              Tampilkan Lebih Banyak ({filteredTransactions.length - visibleCount} tersisa)
            </button>
          )}
        </div>
      )}

      {/* Daily Summary Highlight */}
      <div className="p-4 rounded-2xl bg-surface-container-low flex items-center gap-4 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center shrink-0 text-primary">
          <span className="material-symbols-outlined text-[28px]">workspace_premium</span>
        </div>
        <div className="flex flex-col min-w-0">
          <span className="text-sm font-bold text-on-surface">
            Produk Terlaris
          </span>
          <p className="text-xs text-on-surface-variant truncate">
            {topSellingItem
              ? `${topSellingItem.name} sudah laku ${topSellingItem.qty} porsi.`
              : 'Belum ada penjualan tercatat (0 porsi).'}
          </p>
        </div>
      </div>

      {/* Digital Paper Receipt Sheet Modal */}
      {selectedTrx && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={() => setSelectedTrx(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-3 pb-1 sm:hidden">
              <div className="w-12 h-1.5 rounded-full bg-surface-container-high" />
            </div>

            {/* Receipt Header */}
            <div className="px-5 pt-3 pb-3 flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
                  <span className="material-symbols-outlined text-[24px]">receipt</span>
                </div>
                <div>
                  <div className="text-base font-bold text-on-surface font-mono">
                    Detail Transaksi {selectedTrx.code === '-' ? '(Data Lama)' : selectedTrx.code}
                  </div>
                  <span className="text-[11px] font-semibold text-tertiary">
                    Transaksi Berhasil (Lunas)
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup Struk"
                onClick={() => setSelectedTrx(null)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Digital Paper Slip */}
            <div className="px-5 py-1">
              <div className="bg-surface-container-low rounded-2xl p-4 shadow-inner flex flex-col space-y-3">
                <div className="text-center pb-2">
                  <div className="text-base font-bold text-primary tracking-wide uppercase">
                    {settings.storeName}
                  </div>
                  <div className="text-xs text-on-surface-variant">
                    {settings.branchName}
                    {settings.address ? ` · ${settings.address}` : ''}
                  </div>
                  <div className="text-[11px] text-on-surface-variant mt-1 tabular-nums">
                    {selectedTrx.displayDate}, {selectedTrx.displayTime} · Kasir:{' '}
                    {selectedTrx.cashierName}
                  </div>
                </div>

                <div className="w-full border-b border-dashed border-outline-variant/70" />

                <div className="space-y-2.5">
                  {selectedTrx.code === '-' ||
                  selectedTrx.items.every((i) => i.productId === '-' || i.qty <= 0) ? (
                    <div className="flex justify-between items-start text-on-surface gap-2">
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-semibold">
                          Transaksi Data Lama ({selectedTrx.relativeTimeLabel || 'Sesi'})
                        </span>
                        <span className="text-xs text-on-surface-variant">
                          id_transaksi: - · id_produk: - · qty: - · harga satuan: -
                        </span>
                      </div>
                      <span className="text-sm font-semibold text-on-surface tabular-nums shrink-0">
                        {formatRupiah(selectedTrx.total)}
                      </span>
                    </div>
                  ) : (
                    selectedTrx.items.map((item, idx) => (
                      <div
                        key={`${item.productId}-${idx}`}
                        className="flex justify-between items-start text-on-surface gap-2"
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-semibold">{item.name}</span>
                          <span className="text-xs text-on-surface-variant tabular-nums">
                            {item.qty}x @ {formatRupiah(item.price)}
                            {item.note ? ` (${item.note})` : ''}
                          </span>
                        </div>
                        <span className="text-sm font-semibold text-on-surface tabular-nums shrink-0">
                          {formatRupiah(item.price * item.qty)}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="w-full border-b border-dashed border-outline-variant/70" />

                <div className="space-y-1 text-xs text-on-surface-variant tabular-nums">
                  <div className="flex justify-between">
                    <span>Subtotal Item</span>
                    <span className="text-on-surface font-semibold">
                      {formatRupiah(selectedTrx.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline pt-2">
                    <span className="text-base font-bold text-on-surface">Total Tagihan</span>
                    <span className="text-lg font-extrabold text-primary">
                      {formatRupiah(selectedTrx.total)}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-surface-container rounded-xl flex items-center justify-between text-on-surface">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-tertiary">
                      {selectedTrx.method === 'qris' ? 'qr_code_2' : 'payments'}
                    </span>
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold">{selectedTrx.methodLabel}</span>
                      <span className="text-[11px] font-mono text-on-surface-variant">
                        Reff: {selectedTrx.referenceCode || selectedTrx.code}
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-tertiary-container/20 text-tertiary text-[11px] font-bold">
                    LUNAS
                  </span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="p-5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  className="h-12 rounded-xl bg-primary text-on-primary text-sm font-bold flex items-center justify-center gap-2 shadow-md hover:bg-primary-container transition-all whitespace-nowrap"
                >
                  <span
                    className={`material-symbols-outlined text-[20px] ${
                      printState === 'printing' ? 'animate-spin' : ''
                    }`}
                  >
                    {printState === 'printing'
                      ? 'refresh'
                      : printState === 'done'
                        ? 'check'
                        : 'print'}
                  </span>
                  <span>
                    {printState === 'printing'
                      ? 'Mencetak...'
                      : printState === 'done'
                        ? 'Dicetak!'
                        : 'Cetak Struk'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={waState === 'sharing'}
                  onClick={handleShareWhatsApp}
                  className="h-12 rounded-xl bg-tertiary text-on-tertiary text-sm font-bold flex items-center justify-center gap-2 shadow-md hover:opacity-95 transition-all whitespace-nowrap disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {waState === 'done' ? 'done' : 'image'}
                  </span>
                  <span>
                    {waState === 'sharing'
                      ? 'Membuat...'
                      : waState === 'done'
                        ? 'Siap Dikirim!'
                        : 'Kirim WA (Gambar)'}
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrx(null)}
                className="w-full h-11 rounded-xl bg-surface-container text-on-surface text-xs font-bold flex items-center justify-center hover:bg-surface-container-high transition-colors"
              >
                Tutup Tampilan Struk
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
