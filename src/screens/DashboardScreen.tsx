import React, { useEffect, useMemo, useState } from 'react';
import { usePos } from '../context/PosContext';
import { formatRupiah } from '../data/seedData';
import {
  DATE_RANGE_LABELS,
  DateRangePreset,
  filterTransactionsByRange,
  getDateRangeBounds,
  toDateInputValue,
} from '../utils/dateRange';
import {
  buildLowStockWhatsAppMessage,
  buildLowStockWhatsAppUrl,
  formatIndoDate,
  openExternalLink,
} from '../utils/whatsappShare';

export const DashboardScreen: React.FC = () => {
  const {
    user,
    setActiveScreen,
    transactions,
    lowStockProducts,
    settings,
    showToast,
  } = usePos();

  const [now, setNow] = useState<Date>(() => new Date());
  const [range, setRange] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toDateInputValue(new Date()));

  // Real-time clock/date updater every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const rangeBounds = useMemo(
    () => getDateRangeBounds(range, now, customStart, customEnd, transactions),
    [range, now, customStart, customEnd, transactions]
  );

  const filteredTransactions = useMemo(
    () => filterTransactionsByRange(transactions, range, now, customStart, customEnd),
    [transactions, range, now, customStart, customEnd]
  );

  const stats = useMemo(() => {
    let sales = 0;
    let hpp = 0;
    let units = 0;

    filteredTransactions.forEach((trx) => {
      sales += trx.total;
      trx.items.forEach((item) => {
        if (item.productId === '-' || item.qty <= 0) return;
        hpp += item.hpp * item.qty;
        units += item.qty;
      });
    });

    const count = filteredTransactions.length;
    const grossProfit = sales - hpp;
    const marginPct = sales > 0 ? ((grossProfit / sales) * 100).toFixed(1) : '0.0';
    const target = range === 'today' ? settings.dailyTarget : settings.monthlyTarget;
    const targetPct = target > 0 ? Math.round((sales / target) * 100) : 0;
    const avgBasket = count > 0 ? Math.round(sales / count) : 0;

    return {
      sales,
      hpp,
      grossProfit,
      count,
      units,
      marginPct,
      target,
      targetPct,
      avgBasket,
    };
  }, [filteredTransactions, range, settings.dailyTarget, settings.monthlyTarget]);

  const handleSendLowStockWhatsApp = async () => {
    if (lowStockProducts.length === 0) return;
    const msg = buildLowStockWhatsAppMessage(lowStockProducts, settings);
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      // ignore clipboard errors
    }
    openExternalLink(buildLowStockWhatsAppUrl(lowStockProducts, settings));
    showToast('Daftar stok akan habis dibuka di WhatsApp!', 'success');
  };

  const firstName = (user?.name || 'Kasir').split(' ')[0];

  return (
    <div className="flex flex-col w-full pb-6 px-4 pt-3 space-y-4">
      {/* Top Greeting & Shift Quick Action Banner */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm relative overflow-hidden">
        <div className="absolute -right-6 -bottom-6 w-32 h-32 bg-primary-fixed/30 rounded-full blur-2xl pointer-events-none" />
        <div className="flex flex-col gap-3 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-xs font-semibold text-tertiary">
                Toko Buka · {settings.shiftName}
              </span>
              <span aria-hidden="true" className="text-on-surface-variant/40">·</span>
              <span className="text-xs text-on-surface-variant font-mono tabular-nums">
                {settings.shiftHours}
              </span>
            </div>
            <h1 className="text-[22px] leading-7 font-bold text-on-surface">
              Halo, {firstName}!
            </h1>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Pantau ringkasan penjualan kasir secara real-time hari ini ({formatIndoDate(now)}).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveScreen('kasir')}
            className="w-full h-11 px-4 bg-primary hover:bg-primary-container text-on-primary rounded-xl text-xs font-bold shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]">add_shopping_cart</span>
            <span>Buka Kasir</span>
          </button>
        </div>
      </section>

      {/* Interactive Time Range Selector: Hari Ini, 7 Hari, 30 Hari, YTD, Custom */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar py-0.5">
          <div className="flex items-center bg-surface-container-low p-1 rounded-xl shrink-0">
            {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => {
              const active = range === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setRange(key);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {DATE_RANGE_LABELS[key]}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 px-3 py-2 bg-surface-container-lowest rounded-xl shadow-xs text-on-surface shrink-0">
            <span className="material-symbols-outlined text-primary text-[18px]">
              calendar_today
            </span>
            <span className="text-xs font-semibold tabular-nums">{rangeBounds.chipLabel}</span>
          </div>
        </div>

        {/* Custom Date Range Inputs */}
        {range === 'custom' && (
          <div className="bg-surface-container-lowest rounded-xl p-3 shadow-xs flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="dash-start" className="text-xs font-semibold text-on-surface-variant">
                Dari:
              </label>
              <input
                id="dash-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="dash-end" className="text-xs font-semibold text-on-surface-variant">
                Sampai:
              </label>
              <input
                id="dash-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        )}
      </section>

      {/* 6 Key Financial & Operational Metric Cards */}
      <section className="grid grid-cols-2 gap-3">
        {/* Metric 1: Total Penjualan */}
        <div className="col-span-2 bg-gradient-to-br from-primary-container to-primary text-on-primary rounded-2xl p-4 shadow-md relative overflow-hidden flex flex-col justify-between">
          <div className="absolute right-0 top-0 translate-x-3 -translate-y-3 opacity-15 pointer-events-none">
            <span className="material-symbols-outlined text-[100px]">payments</span>
          </div>
          <div className="flex items-center justify-between mb-1.5 relative z-10">
            <span className="text-xs font-semibold text-primary-fixed-dim uppercase tracking-wider">
              Total Penjualan
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-tertiary-fixed tabular-nums">
              <span className="material-symbols-outlined text-[14px]">trending_up</span>
              {stats.sales > 0 ? '+100%' : '0%'}
            </span>
          </div>
          <div className="text-[28px] sm:text-[32px] leading-10 font-extrabold tracking-tight text-white mb-1 relative z-10 tabular-nums">
            {formatRupiah(stats.sales)}
          </div>
          <div className="text-xs text-primary-fixed-dim flex items-center gap-1.5 relative z-10 flex-wrap tabular-nums">
            <span>Target: {formatRupiah(stats.target)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-tertiary-fixed font-semibold">Tercapai {stats.targetPct}%</span>
          </div>
        </div>

        {/* Metric 2: Total Transaksi */}
        <div className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[18px]">receipt</span>
            </span>
            <span className="text-tertiary text-[11px] font-semibold tabular-nums">
              +{stats.count} nota
            </span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-on-surface-variant block">
              Total Transaksi
            </span>
            <div className="text-2xl font-bold text-on-surface leading-tight mt-0.5 tabular-nums">
              {stats.count.toLocaleString('id-ID')}
            </div>
            <span className="text-xs text-on-surface-variant mt-0.5 block tabular-nums">
              Avg. {formatRupiah(stats.avgBasket)}/trx
            </span>
          </div>
        </div>

        {/* Metric 3: Produk Terjual */}
        <div className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="w-8 h-8 rounded-lg bg-secondary-container/30 flex items-center justify-center text-secondary">
              <span className="material-symbols-outlined text-[18px]">skillet</span>
            </span>
            <span className="text-secondary text-[11px] font-semibold">
              {stats.units > 0 ? 'Aktif' : '0 terjual'}
            </span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-on-surface-variant block">
              Produk Terjual
            </span>
            <div className="text-2xl font-bold text-on-surface leading-tight mt-0.5 tabular-nums">
              {stats.units.toLocaleString('id-ID')}{' '}
              <span className="text-sm font-normal text-on-surface-variant">pcs</span>
            </div>
          </div>
        </div>

        {/* Metric 4: HPP */}
        <div className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-outline">
              <span className="material-symbols-outlined text-[18px]">inventory</span>
            </span>
            <span className="text-[11px] font-semibold text-on-surface-variant">Bahan Baku</span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-on-surface-variant block">
              HPP (Modal)
            </span>
            <div className="text-base font-bold text-on-surface leading-tight mt-0.5 tabular-nums">
              {formatRupiah(stats.hpp)}
            </div>
            <span className="text-xs text-on-surface-variant mt-0.5 block">
              Modal produk terjual
            </span>
          </div>
        </div>

        {/* Metric 5: Laba Kotor */}
        <div className="bg-surface-container-lowest rounded-2xl p-3.5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="w-8 h-8 rounded-lg bg-tertiary-container/15 flex items-center justify-center text-tertiary">
              <span className="material-symbols-outlined text-[18px]">
                account_balance_wallet
              </span>
            </span>
            <span className="text-tertiary text-[11px] font-semibold">Bersih</span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-on-surface-variant block">
              Laba Kotor
            </span>
            <div className="text-base font-bold text-tertiary leading-tight mt-0.5 tabular-nums">
              {formatRupiah(stats.grossProfit)}
            </div>
            <span className="text-xs text-on-surface-variant mt-0.5 block tabular-nums">
              Margin {stats.marginPct}%
            </span>
          </div>
        </div>

        {/* Metric 6: Margin Laba Kotor Bar */}
        <div className="col-span-2 bg-surface-container-lowest rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-secondary text-[18px]">
                pie_chart
              </span>
              <span className="text-xs font-semibold text-on-surface">Margin Laba Kotor</span>
            </div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-lg text-secondary font-bold">{stats.marginPct}%</span>
              <span className="text-[11px] text-tertiary font-semibold">
                {Number(stats.marginPct) >= 35 ? '(Sehat)' : '(Menunggu Transaksi)'}
              </span>
            </div>
          </div>
          <div className="w-full bg-surface-container rounded-full h-3 overflow-hidden p-0.5">
            <div
              className="bg-gradient-to-r from-secondary to-primary h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, Number(stats.marginPct)))}%` }}
            />
          </div>
          <div className="flex justify-between items-center mt-1.5 text-on-surface-variant text-[11px] font-semibold tabular-nums">
            <span>
              Modal HPP: {stats.sales > 0 ? (100 - Number(stats.marginPct)).toFixed(0) : '0'}%
            </span>
            <span>Ambang Target: &gt;35%</span>
          </div>
        </div>
      </section>

      {/* Operational Alerts & Recent Transactions Grid */}
      <section className="flex flex-col gap-4">
        {/* Low Stock Alert & Printer Sync */}
        <div className="flex flex-col gap-4">
          <div className="bg-surface-container-low rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-error-container text-error flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">warning</span>
                </span>
                <h3 className="text-sm font-bold text-on-surface truncate">Peringatan Stok Dapur</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lowStockProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSendLowStockWhatsApp}
                    className="px-2.5 py-1 rounded-lg bg-tertiary text-on-tertiary text-[11px] font-bold flex items-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[14px]">share</span>
                    <span>Kirim WA</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveScreen('produk')}
                  className="text-xs text-primary font-bold hover:underline whitespace-nowrap"
                >
                  Lihat Semua
                </button>
              </div>
            </div>
            {lowStockProducts.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-xl p-4 text-center text-xs text-on-surface-variant">
                Semua stok produk dapur terpantau aman.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {lowStockProducts.slice(0, 2).map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveScreen('produk')}
                    className="text-left bg-surface-container-lowest rounded-xl p-3 shadow-xs hover:shadow-sm transition-shadow flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-[11px] font-bold tabular-nums ${
                          idx === 0 ? 'text-error' : 'text-secondary'
                        }`}
                      >
                        Tersisa {item.stock} {item.unit}
                      </span>
                      <span
                        className={`material-symbols-outlined text-[16px] ${
                          idx === 0 ? 'text-error' : 'text-secondary'
                        }`}
                      >
                        {idx === 0 ? 'priority_high' : 'hourglass_bottom'}
                      </span>
                    </div>
                    <span className="text-sm font-semibold text-on-surface leading-tight truncate">
                      {item.name}
                    </span>
                    <span className="text-[11px] text-on-surface-variant mt-1">
                      {item.stock <= 0 ? 'Stok habis' : 'Perlu restock segera'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Transactions Feed */}
        <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold text-on-surface">Transaksi Terkini</h3>
              <p className="text-xs text-on-surface-variant">Update waktu nyata kasir</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScreen('riwayat')}
              className="px-3 py-1.5 bg-surface-container text-on-surface text-xs font-semibold rounded-lg hover:bg-surface-container-high transition-colors whitespace-nowrap"
            >
              Lihat Log
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="rounded-xl bg-surface-container-low/60 p-6 text-center text-xs text-on-surface-variant">
              Belum ada transaksi hari ini. Transaksi dari Kasir POS akan tampil di sini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {transactions.slice(0, 3).map((trx) => {
                const iconBg =
                  trx.method === 'qris'
                    ? 'bg-primary-fixed text-primary'
                    : 'bg-secondary-fixed text-secondary';
                const iconName = trx.method === 'cash' ? 'storefront' : 'qr_code_2';
                const isLegacy =
                  trx.code === '-' ||
                  trx.items.every((i) => i.productId === '-' || i.qty <= 0);
                const itemSummary = isLegacy
                  ? `Data lama (${trx.relativeTimeLabel || trx.cashierName}) · ${trx.displayDate}`
                  : trx.items.map((i) => `${i.qty}x ${i.name}`).join(', ');

                return (
                  <button
                    key={trx.id}
                    type="button"
                    onClick={() => setActiveScreen('riwayat')}
                    className="w-full text-left flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low/60 hover:bg-surface-container-low transition-colors gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center font-bold shrink-0`}
                      >
                        <span className="material-symbols-outlined text-[20px]">
                          {iconName}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-on-surface font-mono">
                            {trx.code === '-' ? 'Data Lama' : trx.code}
                          </span>
                          <span className="text-[11px] font-semibold text-tertiary">
                            {trx.methodLabel}
                          </span>
                        </div>
                        <span className="text-xs text-on-surface-variant truncate block">
                          {itemSummary}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="text-sm text-primary font-bold block">
                        {formatRupiah(trx.total)}
                      </span>
                      <span className="text-[11px] font-semibold text-on-surface-variant">
                        {trx.relativeTimeLabel || trx.displayTime}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
