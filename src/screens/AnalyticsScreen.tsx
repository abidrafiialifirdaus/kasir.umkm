import React, { useEffect, useMemo, useState } from 'react';
import { AppImage } from '../components/AppImage';
import { usePos } from '../context/PosContext';
import {
  formatRupiah,
  IMG_ANALISIS_ORI,
} from '../data/seedData';
import {
  buildProductSoldStats,
  DATE_RANGE_LABELS,
  DateRangePreset,
  filterTransactionsByRange,
  getDateRangeBounds,
  toDateInputValue,
} from '../utils/dateRange';
import { formatIndoDate } from '../utils/whatsappShare';
import { exportPosAccountingExcel } from '../utils/excelExport';

interface BarDay {
  day: string;
  hppHeight: number;
  omzetHeight: number;
  hppLabel: string;
  omzetLabel: string;
  isPeak?: boolean;
}

interface TrendChartPoint {
  label: string;
  x: number;
  y: number;
  valueLabel: string;
  detailLabel: string;
}

function formatShortRp(val: number): string {
  if (val <= 0) return 'Rp 0';
  if (val >= 1000000) return `Rp ${(val / 1000000).toFixed(1)}jt`;
  if (val >= 1000) return `Rp ${Math.round(val / 1000)}rb`;
  return formatRupiah(val);
}

export const AnalyticsScreen: React.FC = () => {
  const {
    transactions,
    products,
    settings,
    showToast,
    setActiveScreen,
    isLegacyCirengStore,
  } = usePos();

  const [now, setNow] = useState<Date>(() => new Date());
  const [period, setPeriod] = useState<DateRangePreset>('all');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toDateInputValue(d);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toDateInputValue(new Date()));
  const [activeBarIdx, setActiveBarIdx] = useState<number>(0);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number>(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const rangeBounds = useMemo(
    () => getDateRangeBounds(period, now, customStart, customEnd, transactions),
    [period, now, customStart, customEnd, transactions]
  );

  const filteredTransactions = useMemo(
    () => filterTransactionsByRange(transactions, period, now, customStart, customEnd),
    [transactions, period, now, customStart, customEnd]
  );

  const metrics = useMemo(() => {
    let totalOmzet = 0;
    let totalHpp = 0;

    const prodMap = new Map<
      string,
      { productId: string; name: string; qty: number; revenue: number; imageUrl: string }
    >();

    filteredTransactions.forEach((trx) => {
      totalOmzet += trx.total;
      trx.items.forEach((item) => {
        if (item.productId === '-' || item.qty <= 0) return;
        totalHpp += item.hpp * item.qty;
        const prod = products.find((p) => p.id === item.productId);
        const lineRev = item.price * item.qty;

        const prev = prodMap.get(item.productId) || {
          productId: item.productId,
          name: item.name,
          qty: 0,
          revenue: 0,
          imageUrl: prod?.imageUrl || (isLegacyCirengStore ? IMG_ANALISIS_ORI : ''),
        };
        prodMap.set(item.productId, {
          ...prev,
          qty: prev.qty + item.qty,
          revenue: prev.revenue + lineRev,
        });
      });
    });

    const grossProfit = totalOmzet - totalHpp;
    const marginPct = totalOmzet > 0 ? Math.round((grossProfit / totalOmzet) * 100) : 0;
    const hppRatio = totalOmzet > 0 ? Math.round((totalHpp / totalOmzet) * 100) : 0;
    const target = period === 'today' ? settings.dailyTarget : settings.monthlyTarget;
    const targetPct = target > 0 ? Math.round((totalOmzet / target) * 100) : 0;
    const basketSize =
      filteredTransactions.length > 0
        ? Math.round(totalOmzet / filteredTransactions.length)
        : 0;

    const topProducts = Array.from(prodMap.values()).sort(
      (a, b) => b.revenue - a.revenue
    );

    return {
      totalOmzet,
      totalHpp,
      grossProfit,
      marginPct,
      hppRatio,
      target,
      targetPct,
      basketSize,
      topProducts,
    };
  }, [
    filteredTransactions,
    products,
    period,
    settings.dailyTarget,
    settings.monthlyTarget,
    isLegacyCirengStore,
  ]);

  const productSoldStats = useMemo(
    () => buildProductSoldStats(filteredTransactions, products),
    [filteredTransactions, products]
  );
  const maxProductSoldQty = useMemo(
    () => Math.max(0, ...productSoldStats.map((s) => s.qty)),
    [productSoldStats]
  );
  const totalProductSoldQty = useMemo(
    () => productSoldStats.reduce((sum, s) => sum + s.qty, 0),
    [productSoldStats]
  );
  const chartProductBars = useMemo(
    () => productSoldStats.slice(0, 6),
    [productSoldStats]
  );

  const paymentStats = useMemo(() => {
    let qrisCount = 0;
    let qrisAmount = 0;
    let cashCount = 0;
    let cashAmount = 0;

    filteredTransactions.forEach((trx) => {
      if (trx.method === 'qris') {
        qrisCount += 1;
        qrisAmount += trx.total;
      } else {
        cashCount += 1;
        cashAmount += trx.total;
      }
    });

    const totalCount = qrisCount + cashCount;
    const totalAmount = qrisAmount + cashAmount;
    const qrisCountPct = totalCount > 0 ? Math.round((qrisCount / totalCount) * 100) : 0;
    const cashCountPct = totalCount > 0 ? 100 - qrisCountPct : 0;
    const qrisAmountPct = totalAmount > 0 ? Math.round((qrisAmount / totalAmount) * 100) : 0;
    const cashAmountPct = totalAmount > 0 ? 100 - qrisAmountPct : 0;

    return {
      qrisCount,
      qrisAmount,
      cashCount,
      cashAmount,
      totalCount,
      totalAmount,
      qrisCountPct,
      cashCountPct,
      qrisAmountPct,
      cashAmountPct,
    };
  }, [filteredTransactions]);

  const bars = useMemo<BarDay[]>(() => {
    let slots: { day: string; startMs: number; endMs: number }[] = [];

    if (period === 'today') {
      const hours = [9, 11, 13, 15, 17, 19, 21];
      slots = hours.map((hr, idx) => {
        const prevHr = idx === 0 ? 0 : hours[idx - 1];
        const sDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), prevHr, 0, 0, 0);
        const eDate = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          idx === hours.length - 1 ? 23 : hr,
          59,
          59,
          999
        );
        return {
          day: `${String(hr).padStart(2, '0')}:00`,
          startMs: sDate.getTime(),
          endMs: eDate.getTime(),
        };
      });
    } else if (period === '7d') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const startMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
        const endMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
        const shortDay = new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(d);
        slots.push({ day: shortDay, startMs, endMs });
      }
    } else if (period === 'ytd') {
      const monthCount = now.getMonth() + 1;
      const startMonth = Math.max(0, monthCount - 7);
      for (let m = startMonth; m < monthCount; m++) {
        const startMs = new Date(now.getFullYear(), m, 1, 0, 0, 0, 0).getTime();
        const endMs = new Date(now.getFullYear(), m + 1, 0, 23, 59, 59, 999).getTime();
        const mName = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(
          new Date(now.getFullYear(), m, 1)
        );
        slots.push({ day: mName, startMs, endMs });
      }
    } else {
      const bucketCount = 7;
      const totalSpan = Math.max(1, rangeBounds.endMs - rangeBounds.startMs + 1);
      const step = totalSpan / bucketCount;
      for (let i = 0; i < bucketCount; i++) {
        const startMs = Math.floor(rangeBounds.startMs + i * step);
        const endMs =
          i === bucketCount - 1
            ? rangeBounds.endMs
            : Math.floor(rangeBounds.startMs + (i + 1) * step - 1);
        const dStart = new Date(startMs);
        slots.push({
          day: `${dStart.getDate()}/${dStart.getMonth() + 1}`,
          startMs,
          endMs,
        });
      }
    }

    const omzetBuckets = new Array<number>(slots.length).fill(0);
    const hppBuckets = new Array<number>(slots.length).fill(0);

    filteredTransactions.forEach((trx) => {
      const t = new Date(trx.timestamp).getTime();
      const idx = slots.findIndex((s) => t >= s.startMs && t <= s.endMs);
      if (idx >= 0) {
        omzetBuckets[idx] += trx.total;
        hppBuckets[idx] += trx.items.reduce((s, i) => s + i.hpp * i.qty, 0);
      }
    });

    const maxVal = Math.max(0, ...omzetBuckets);
    const peakIdx = maxVal > 0 ? omzetBuckets.indexOf(maxVal) : -1;

    return slots.map((slot, idx) => ({
      day: slot.day,
      hppHeight: maxVal > 0 ? Math.round((hppBuckets[idx] / maxVal) * 95) : 0,
      omzetHeight: maxVal > 0 ? Math.round((omzetBuckets[idx] / maxVal) * 95) : 0,
      hppLabel: formatShortRp(hppBuckets[idx]),
      omzetLabel: formatShortRp(omzetBuckets[idx]),
      isPeak: idx === peakIdx,
    }));
  }, [filteredTransactions, period, now, rangeBounds.startMs, rangeBounds.endMs]);

  const trendLineData = useMemo(() => {
    let slots: { label: string; detail: string; startMs: number; endMs: number }[] = [];

    if (period === 'today') {
      const hours = [9, 11, 12, 13, 15, 17, 19, 21];
      slots = hours.map((hr, idx) => {
        const prevHr = idx === 0 ? 0 : hours[idx - 1];
        const sDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), prevHr, 0, 0, 0);
        const eDate = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          idx === hours.length - 1 ? 23 : hr,
          59,
          59,
          999
        );
        const label = `${String(hr).padStart(2, '0')}:00`;
        return {
          label,
          detail: `Jam ${label}`,
          startMs: sDate.getTime(),
          endMs: eDate.getTime(),
        };
      });
    } else if (period === '7d') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const startMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
        const endMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
        const shortDay = new Intl.DateTimeFormat('id-ID', { weekday: 'short' }).format(d);
        slots.push({
          label: `${shortDay} ${d.getDate()}`,
          detail: formatIndoDate(d),
          startMs,
          endMs,
        });
      }
    } else if (period === 'ytd') {
      const monthCount = now.getMonth() + 1;
      for (let m = 0; m < monthCount; m++) {
        const startMs = new Date(now.getFullYear(), m, 1, 0, 0, 0, 0).getTime();
        const endMs = new Date(now.getFullYear(), m + 1, 0, 23, 59, 59, 999).getTime();
        const mName = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(
          new Date(now.getFullYear(), m, 1)
        );
        slots.push({
          label: mName,
          detail: `${mName} ${now.getFullYear()}`,
          startMs,
          endMs,
        });
      }
    } else {
      const bucketCount = 7;
      const totalSpan = Math.max(1, rangeBounds.endMs - rangeBounds.startMs + 1);
      const step = totalSpan / bucketCount;
      for (let i = 0; i < bucketCount; i++) {
        const startMs = Math.floor(rangeBounds.startMs + i * step);
        const endMs =
          i === bucketCount - 1
            ? rangeBounds.endMs
            : Math.floor(rangeBounds.startMs + (i + 1) * step - 1);
        const dStart = new Date(startMs);
        const dEnd = new Date(endMs);
        const label = `${dStart.getDate()}/${dStart.getMonth() + 1}`;
        slots.push({
          label,
          detail: `${formatIndoDate(dStart)} – ${formatIndoDate(dEnd)}`,
          startMs,
          endMs,
        });
      }
    }

    const buckets = new Array<number>(slots.length).fill(0);
    filteredTransactions.forEach((trx) => {
      const t = new Date(trx.timestamp).getTime();
      const idx = slots.findIndex((s) => t >= s.startMs && t <= s.endMs);
      if (idx >= 0) {
        buckets[idx] += trx.total;
      }
    });

    const maxVal = Math.max(0, ...buckets);
    let peakIdx = 0;
    buckets.forEach((v, i) => {
      if (v > buckets[peakIdx]) peakIdx = i;
    });

    const count = Math.max(1, slots.length);
    const points: TrendChartPoint[] = slots.map((s, idx) => {
      const x = count === 1 ? 160 : Math.round((idx / (count - 1)) * 320);
      const val = buckets[idx];
      const y = maxVal > 0 ? Math.round(100 - (val / maxVal) * 78) : 100;
      return {
        label: s.label,
        x,
        y,
        valueLabel: formatShortRp(val),
        detailLabel: s.detail,
      };
    });

    return {
      points,
      peakRate:
        maxVal > 0
          ? `${formatShortRp(maxVal)} ${period === 'today' ? '/jam' : '/periode'}`
          : 'Rp 0',
      peakHour:
        maxVal > 0 ? `Puncak: ${slots[peakIdx]?.label || '-'}` : 'Belum ada transaksi',
    };
  }, [filteredTransactions, period, now, rangeBounds.startMs, rangeBounds.endMs]);

  const bestSellerSlots = useMemo(() => {
    const styles = [
      { bar: 'bg-primary', badge: 'bg-primary-fixed text-primary' },
      { bar: 'bg-primary-container', badge: 'bg-secondary-fixed text-secondary' },
      { bar: 'bg-secondary-container', badge: 'bg-surface-container text-on-surface-variant' },
      { bar: 'bg-outline-variant', badge: 'bg-surface-container text-on-surface-variant' },
    ];
    const sortedBest = [...metrics.topProducts]
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 4);
    if (sortedBest.length === 0) {
      return [
        { rank: 1, name: 'Belum ada penjualan', pcs: 0, width: '0%', ...styles[0] },
      ];
    }
    const maxPcs = Math.max(1, sortedBest[0].qty);
    return sortedBest.map((item, idx) => ({
      rank: idx + 1,
      name: item.name,
      pcs: item.qty,
      width: `${Math.round((item.qty / maxPcs) * 100)}%`,
      ...styles[idx % styles.length],
    }));
  }, [metrics.topProducts]);

  const storeFileSlug =
    (settings.storeName || 'UMKM')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'UMKM';

  const handleDownloadExcel = async () => {
    try {
      await exportPosAccountingExcel({
        transactions: filteredTransactions,
        products,
        storeName: settings.storeName,
        fileName: `Excel_Kasir_${storeFileSlug}_${period}_${formatIndoDate(now).replace(/\s+/g, '-')}.xlsx`,
      });
      showToast('Laporan Excel (.xlsx) berhasil diunduh!', 'success');
    } catch {
      showToast('Gagal membuat file Excel. Coba lagi.', 'error');
    }
  };

  const handleExportCashierShift = async () => {
    try {
      await exportPosAccountingExcel({
        transactions,
        products,
        storeName: settings.storeName,
        fileName: `Rekap_Kasir_${storeFileSlug}_${settings.shiftName.toLowerCase().replace(/\s+/g, '-')}.xlsx`,
      });
      showToast(`Rekap Excel ${settings.shiftName} berhasil diexport!`, 'success');
    } catch {
      showToast('Gagal membuat file Excel rekap kasir.', 'error');
    }
  };

  const safeBarIdx = Math.min(activeBarIdx, Math.max(0, bars.length - 1));
  const selectedBar = bars[safeBarIdx] || bars[0];
  const trendPolylinePoints = trendLineData.points.map((p) => `${p.x},${p.y}`).join(' ');
  const trendPolygonPoints = `0,110 ${trendPolylinePoints} 320,110`;
  const safeTrendIdx = Math.min(hoveredTrendIdx, Math.max(0, trendLineData.points.length - 1));
  const activeTrendPoint = trendLineData.points[safeTrendIdx] || trendLineData.points[0];
  const top1 = metrics.topProducts[0];

  return (
    <div className="flex flex-col w-full pb-8 px-4 pt-3 space-y-4">
      {/* Top Operational Banner & Period Selector */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <div>
            <span className="text-xs font-semibold text-secondary">
              Ringkasan Keuangan UMKM · {rangeBounds.chipLabel}
            </span>
            <h1 className="text-[22px] font-bold text-on-surface mt-0.5">
              Analisis &amp; Laporan Bisnis
            </h1>
          </div>
          <div className="w-10 h-10 rounded-full bg-primary-fixed flex items-center justify-center text-primary shadow-sm shrink-0">
            <span className="material-symbols-outlined text-[24px]">insights</span>
          </div>
        </div>
        <p className="text-sm text-on-surface-variant">
          Pantau performa gerai, margin laba, dan penjualan setiap varian produk secara real-time.
        </p>

        {/* Periode Selector: Hari Ini, 7 Hari, 30 Hari, YTD, Custom */}
        <div className="flex items-center gap-2 overflow-x-auto py-3 no-scrollbar">
          {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => {
            const active = period === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setPeriod(key);
                  setActiveBarIdx(0);
                  setHoveredTrendIdx(0);
                  showToast(`Periode diperbarui: ${DATE_RANGE_LABELS[key]}`, 'info');
                }}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-lowest text-on-surface shadow-sm hover:bg-surface-container'
                }`}
              >
                {active && <span className="material-symbols-outlined text-[16px]">check</span>}
                {key === 'custom' && !active && (
                  <span className="material-symbols-outlined text-[16px]">calendar_month</span>
                )}
                <span>{DATE_RANGE_LABELS[key]}</span>
              </button>
            );
          })}
        </div>

        {/* Custom Date Range Inputs */}
        {period === 'custom' && (
          <div className="bg-surface-container-lowest rounded-xl p-3 shadow-xs flex flex-wrap items-center gap-3 mb-2">
            <div className="flex items-center gap-2">
              <label htmlFor="ana-start" className="text-xs font-semibold text-on-surface-variant">
                Dari:
              </label>
              <input
                id="ana-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="ana-end" className="text-xs font-semibold text-on-surface-variant">
                Sampai:
              </label>
              <input
                id="ana-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        )}
      </div>

      {/* Key Metrics Bento Grid + Smart Insights */}
      <div className="flex flex-col gap-4">
        {/* Basket Size Card */}
        <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed shrink-0">
              <span className="material-symbols-outlined text-[20px]">shopping_basket</span>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-on-surface-variant truncate">
                Rata-rata Nilai Transaksi (Basket Size)
              </div>
              <div className="text-base font-bold text-on-surface tabular-nums">
                {formatRupiah(metrics.basketSize)}{' '}
                <span className="text-xs font-normal text-on-surface-variant">
                  / struk pesanan
                </span>
              </div>
            </div>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <span className="text-xs text-tertiary font-bold block">Rp 0</span>
            <span className="text-[11px] text-outline">vs bln lalu</span>
          </div>
        </div>

        {/* Smart Insight Usaha Section */}
        <div className="p-4 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <span className="p-2 rounded-xl bg-secondary-container text-on-secondary-container">
                <span className="material-symbols-outlined text-[20px]">auto_awesome</span>
              </span>
              <div>
                <h2 className="text-sm font-bold text-on-surface leading-tight">
                  Ringkasan Cerdas Usaha
                </h2>
                <p className="text-[11px] font-semibold text-on-surface-variant">
                  Rangkuman otomatis berdasarkan transaksi kasir nyata
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="p-3 rounded-xl bg-surface-container-lowest shadow-xs flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-secondary-fixed flex items-center justify-center text-secondary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[18px]">
                    local_fire_department
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs sm:text-sm text-on-surface">
                    {top1 ? (
                      <>
                        <strong className="font-bold text-primary">{top1.name}</strong> adalah
                        produk terlaris! Terjual sebanyak{' '}
                        <span className="font-bold text-on-surface tabular-nums">
                          {top1.qty} porsi
                        </span>
                        .
                      </>
                    ) : (
                      <>
                        Belum ada rincian produk terjual (
                        <span className="font-bold text-on-surface tabular-nums">0 porsi</span>).
                      </>
                    )}
                  </p>
                  <span className="text-[11px] text-outline mt-0.5 block">
                    Transaksi data lama tanpa id_produk &amp; kuantitas tidak dihitung ke rincian per produk; rincian tercatat otomatis pada transaksi kasir.
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-lowest shadow-xs flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-tertiary-fixed flex items-center justify-center text-tertiary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[18px]">trending_up</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs sm:text-sm text-on-surface">
                    Total terjual periode ini:{' '}
                    <strong className="text-tertiary font-bold">{totalProductSoldQty} pcs</strong>{' '}
                    dari {filteredTransactions.length} transaksi.
                  </p>
                  <span className="text-[11px] text-outline mt-0.5 block">
                    Pembayaran aktif melalui QRIS dan Cash / Tunai.
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-lowest shadow-xs flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[18px]">schedule</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs sm:text-sm text-on-surface">
                    Shift aktif saat ini:{' '}
                    <strong className="font-bold text-on-surface">
                      {settings.shiftName} ({settings.shiftHours})
                    </strong>
                    .
                  </p>
                  <span className="text-[11px] text-outline mt-0.5 block">
                    Tanggal sistem: {formatIndoDate(now)}.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Visual Charts Section */}
      <div className="flex flex-col gap-4">
        {/* Tren Penjualan Line Chart (Dipindahkan dari Dashboard) */}
        <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="space-y-2.5 mb-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-on-surface">
                  Tren Penjualan ({DATE_RANGE_LABELS[period]})
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Arus transaksi {period === 'today' ? 'jam 09.00 - 21.00' : rangeBounds.chipLabel}
                </p>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <span className="text-sm text-primary font-bold">{trendLineData.peakRate}</span>
                <span className="block text-[11px] font-semibold text-on-surface-variant">
                  {trendLineData.peakHour}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl overflow-x-auto no-scrollbar">
              {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => {
                const active = period === key;
                return (
                  <button
                    key={`trend-${key}`}
                    type="button"
                    onClick={() => {
                      setPeriod(key);
                      setActiveBarIdx(0);
                      setHoveredTrendIdx(0);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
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

            {period === 'custom' && (
              <div className="bg-surface-container-low/70 rounded-xl p-2.5 flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="ana-line-start" className="text-[11px] font-semibold text-on-surface-variant">
                    Dari:
                  </label>
                  <input
                    id="ana-line-start"
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-surface-container-lowest text-[11px] font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="ana-line-end" className="text-[11px] font-semibold text-on-surface-variant">
                    Sampai:
                  </label>
                  <input
                    id="ana-line-end"
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-surface-container-lowest text-[11px] font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="relative w-full h-44 mt-1">
            <svg
              aria-label="Grafik Tren Penjualan"
              className="w-full h-full overflow-visible"
              preserveAspectRatio="none"
              viewBox="0 0 320 120"
            >
              <defs>
                <linearGradient id="warmLineGlow" x1="0%" x2="0%" y1="0%" y2="100%">
                  <stop offset="0%" stopColor="#ab2f00" stopOpacity="0.32" />
                  <stop offset="60%" stopColor="#fea619" stopOpacity="0.10" />
                  <stop offset="100%" stopColor="#fea619" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="strokeGradient" x1="0%" x2="100%" y1="0%" y2="0%">
                  <stop offset="0%" stopColor="#fea619" />
                  <stop offset="50%" stopColor="#ab2f00" />
                  <stop offset="100%" stopColor="#ce461a" />
                </linearGradient>
              </defs>
              <line stroke="#dee8ff" strokeDasharray="3 3" strokeWidth="1" x1="0" x2="320" y1="20" y2="20" />
              <line stroke="#dee8ff" strokeDasharray="3 3" strokeWidth="1" x1="0" x2="320" y1="60" y2="60" />
              <line stroke="#dee8ff" strokeWidth="1" x1="0" x2="320" y1="100" y2="100" />
              <polygon fill="url(#warmLineGlow)" points={trendPolygonPoints} />
              <polyline
                fill="none"
                points={trendPolylinePoints}
                stroke="url(#strokeGradient)"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3.5"
              />
              {trendLineData.points.map((pt, idx) => {
                const isSelected = idx === safeTrendIdx;
                return (
                  <g
                    key={`${pt.label}-${idx}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredTrendIdx(idx)}
                    onClick={() => setHoveredTrendIdx(idx)}
                  >
                    <circle cx={pt.x} cy={pt.y} r="12" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5.5 : 3.5}
                      fill={isSelected ? '#ab2f00' : '#fea619'}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                  </g>
                );
              })}
            </svg>
            {activeTrendPoint && (
              <div
                className="absolute top-1 bg-inverse-surface text-inverse-on-surface px-2.5 py-1 rounded-md text-[11px] font-semibold shadow-sm pointer-events-none tabular-nums transition-all"
                style={{
                  left: `${Math.min(82, Math.max(18, (activeTrendPoint.x / 320) * 100))}%`,
                  transform: 'translateX(-50%)',
                }}
              >
                {activeTrendPoint.detailLabel} ({activeTrendPoint.valueLabel})
              </div>
            )}
          </div>

          <div className="flex justify-between items-center text-on-surface-variant text-[10px] sm:text-[11px] font-semibold pt-2 tabular-nums gap-1">
            {trendLineData.points.map((pt, idx) => (
              <span key={`${pt.label}-${idx}`} className="truncate">
                {pt.label}
              </span>
            ))}
          </div>
        </div>

        {/* Bar Chart: Tren Penjualan & Modal */}
        <div className="p-4 rounded-2xl bg-surface-container-lowest shadow-sm">
          <div className="space-y-2.5 mb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  Tren Penjualan &amp; Modal ({DATE_RANGE_LABELS[period]})
                </h2>
                <span className="text-xs text-on-surface-variant">
                  Komparasi Omzet vs HPP ({rangeBounds.chipLabel})
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold shrink-0">
                <span className="inline-flex items-center gap-1.5 text-primary">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary" /> Omzet
                </span>
                <span className="inline-flex items-center gap-1.5 text-outline">
                  <span className="w-2.5 h-2.5 rounded-full bg-surface-dim" /> HPP
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl overflow-x-auto no-scrollbar">
              {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => {
                const active = period === key;
                return (
                  <button
                    key={`ana-trend-${key}`}
                    type="button"
                    onClick={() => {
                      setPeriod(key);
                      setActiveBarIdx(0);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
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

            {period === 'custom' && (
              <div className="bg-surface-container-low/70 rounded-xl p-2.5 flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="ana-trend-start" className="text-[11px] font-semibold text-on-surface-variant">
                    Dari:
                  </label>
                  <input
                    id="ana-trend-start"
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-surface-container-lowest text-[11px] font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="ana-trend-end" className="text-[11px] font-semibold text-on-surface-variant">
                    Sampai:
                  </label>
                  <input
                    id="ana-trend-end"
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-surface-container-lowest text-[11px] font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="w-full pt-2">
            <svg
              aria-label="Grafik Tren Omset vs HPP"
              className="w-full h-44 overflow-visible"
              viewBox="0 0 320 140"
            >
              <line stroke="#dee8ff" strokeDasharray="3 3" strokeWidth="1" x1="0" x2="320" y1="20" y2="20" />
              <line stroke="#dee8ff" strokeDasharray="3 3" strokeWidth="1" x1="0" x2="320" y1="65" y2="65" />
              <line stroke="#dee8ff" strokeWidth="1" x1="0" x2="320" y1="115" y2="115" />

              {bars.map((bar, idx) => {
                const slotWidth = 320 / Math.max(1, bars.length);
                const baseX = Math.round(idx * slotWidth + (slotWidth - 30) / 2);
                const isSelected = idx === safeBarIdx;
                return (
                  <g
                    key={`${bar.day}-${idx}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveBarIdx(idx)}
                    onClick={() => setActiveBarIdx(idx)}
                  >
                    <rect
                      x={baseX}
                      y={115 - bar.hppHeight}
                      width="14"
                      height={bar.hppHeight}
                      rx="3"
                      fill={isSelected ? '#b9c9eb' : '#cfdaf2'}
                    />
                    <rect
                      x={baseX + 16}
                      y={115 - bar.omzetHeight}
                      width="14"
                      height={bar.omzetHeight}
                      rx="3"
                      fill={bar.isPeak || isSelected ? '#ce461a' : '#ab2f00'}
                    />
                    <text
                      x={baseX + 15}
                      y="132"
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight={bar.isPeak || isSelected ? '700' : '500'}
                      fill={bar.isPeak || isSelected ? '#ab2f00' : '#59413a'}
                    >
                      {bar.day}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-2 bg-surface-container-low rounded-xl px-3 py-2 flex items-center justify-between text-xs gap-2 tabular-nums">
            <span className="text-on-surface-variant flex items-center gap-1.5 truncate">
              <span className="material-symbols-outlined text-[16px] text-tertiary shrink-0">
                verified
              </span>
              <span className="truncate">
                {selectedBar?.day}: Omzet <strong>{selectedBar?.omzetLabel}</strong> · HPP{' '}
                <strong>{selectedBar?.hppLabel}</strong>
              </span>
            </span>
            <span className="text-tertiary font-bold shrink-0">
              Total: {formatRupiah(metrics.totalOmzet)}
            </span>
          </div>
        </div>

        {/* Metode Pembayaran: QRIS vs Cash (Jumlah Orang & Total Rupiah) */}
        <div className="p-4 rounded-2xl bg-surface-container-lowest shadow-sm space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-on-surface">
                Metode Pembayaran ({DATE_RANGE_LABELS[period]})
              </h2>
              <p className="text-xs text-on-surface-variant">
                Jumlah pembeli &amp; total rupiah QRIS vs Cash ({rangeBounds.chipLabel})
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-[11px] font-bold text-on-surface tabular-nums shrink-0">
              {paymentStats.totalCount} orang
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {/* QRIS Card */}
            <div className="p-3 rounded-xl bg-primary-fixed/40 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
                  <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                  QRIS
                </span>
                <span className="text-[11px] font-bold text-primary tabular-nums">
                  {paymentStats.qrisAmountPct}%
                </span>
              </div>
              <div className="text-lg font-extrabold text-on-surface leading-tight tabular-nums">
                {paymentStats.qrisCount}{' '}
                <span className="text-xs font-semibold text-on-surface-variant">orang</span>
              </div>
              <div className="text-xs font-bold text-primary mt-1 tabular-nums">
                {formatRupiah(paymentStats.qrisAmount)}
              </div>
            </div>

            {/* Cash Card */}
            <div className="p-3 rounded-xl bg-secondary-fixed/50 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary">
                  <span className="material-symbols-outlined text-[16px]">payments</span>
                  Cash
                </span>
                <span className="text-[11px] font-bold text-secondary tabular-nums">
                  {paymentStats.cashAmountPct}%
                </span>
              </div>
              <div className="text-lg font-extrabold text-on-surface leading-tight tabular-nums">
                {paymentStats.cashCount}{' '}
                <span className="text-xs font-semibold text-on-surface-variant">orang</span>
              </div>
              <div className="text-xs font-bold text-secondary mt-1 tabular-nums">
                {formatRupiah(paymentStats.cashAmount)}
              </div>
            </div>
          </div>

          {/* Grafik Perbandingan QRIS vs Cash */}
          <div className="space-y-2.5 pt-1">
            <div>
              <div className="flex justify-between items-center text-[11px] font-semibold mb-1 tabular-nums">
                <span className="text-on-surface-variant">
                  Pembeli: QRIS {paymentStats.qrisCount} ({paymentStats.qrisCountPct}%)
                </span>
                <span className="text-on-surface-variant">
                  Cash {paymentStats.cashCount} ({paymentStats.cashCountPct}%)
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-surface-container overflow-hidden flex">
                {paymentStats.totalCount > 0 && (
                  <>
                    <div
                      className="bg-primary h-full transition-all duration-300"
                      style={{ width: `${paymentStats.qrisCountPct}%` }}
                    />
                    <div
                      className="bg-secondary h-full transition-all duration-300"
                      style={{ width: `${paymentStats.cashCountPct}%` }}
                    />
                  </>
                )}
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center text-[11px] font-semibold mb-1 tabular-nums">
                <span className="text-primary">
                  Nominal QRIS: {formatShortRp(paymentStats.qrisAmount)}
                </span>
                <span className="text-secondary">
                  Cash: {formatShortRp(paymentStats.cashAmount)}
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-surface-container overflow-hidden flex">
                {paymentStats.totalAmount > 0 && (
                  <>
                    <div
                      className="bg-primary h-full transition-all duration-300"
                      style={{ width: `${paymentStats.qrisAmountPct}%` }}
                    />
                    <div
                      className="bg-secondary h-full transition-all duration-300"
                      style={{ width: `${paymentStats.cashAmountPct}%` }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Penjualan per Produk (Grafik Batang per varian produk yang ditambahkan, dalam pcs) */}
        <div className="p-4 rounded-2xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
          <div className="space-y-2.5 mb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  Penjualan per Produk ({DATE_RANGE_LABELS[period]})
                </h2>
                <span className="text-xs text-on-surface-variant">
                  Grafik batang jumlah terjual (pcs) · {rangeBounds.chipLabel}
                </span>
              </div>
              <span className="text-xs font-bold text-primary tabular-nums shrink-0">
                {totalProductSoldQty} pcs
              </span>
            </div>

            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl overflow-x-auto no-scrollbar">
              {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => {
                const active = period === key;
                return (
                  <button
                    key={`ana-prod-${key}`}
                    type="button"
                    onClick={() => {
                      setPeriod(key);
                      setActiveBarIdx(0);
                      setHoveredTrendIdx(0);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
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

            {period === 'custom' && (
              <div className="bg-surface-container-low/70 rounded-xl p-2.5 flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="ana-prod-start" className="text-[11px] font-semibold text-on-surface-variant">
                    Dari:
                  </label>
                  <input
                    id="ana-prod-start"
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-surface-container-lowest text-[11px] font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="ana-prod-end" className="text-[11px] font-semibold text-on-surface-variant">
                    Sampai:
                  </label>
                  <input
                    id="ana-prod-end"
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-surface-container-lowest text-[11px] font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
            )}
          </div>

          {productSoldStats.length === 0 ? (
            <div className="py-8 text-center text-xs text-on-surface-variant bg-surface-container-low/50 rounded-xl my-2">
              Belum ada produk ditambahkan. Tambahkan produk di menu Produk terlebih dahulu.
            </div>
          ) : (
            <>
              {/* Vertical Bar Chart (Top 6 varian produk) */}
              <div className="w-full pt-1">
                <svg
                  aria-label="Grafik Batang Penjualan per Produk"
                  className="w-full h-36 overflow-visible"
                  viewBox="0 0 300 120"
                >
                  <line stroke="#dee8ff" strokeDasharray="3 3" strokeWidth="1" x1="0" x2="300" y1="20" y2="20" />
                  <line stroke="#dee8ff" strokeDasharray="3 3" strokeWidth="1" x1="0" x2="300" y1="58" y2="58" />
                  <line stroke="#dee8ff" strokeWidth="1" x1="0" x2="300" y1="95" y2="95" />

                  {chartProductBars.map((item, idx) => {
                    const count = chartProductBars.length;
                    const slotW = 300 / Math.max(1, count);
                    const barW = Math.min(32, Math.round(slotW * 0.55));
                    const x = Math.round(idx * slotW + (slotW - barW) / 2);
                    const barH = maxProductSoldQty > 0 ? Math.round((item.qty / maxProductSoldQty) * 72) : 0;
                    return (
                      <g key={item.productId}>
                        <title>{`${item.label}: ${item.qty} pcs`}</title>
                        <rect
                          x={x}
                          y={95 - barH}
                          width={barW}
                          height={barH}
                          rx="5"
                          fill={item.fillHex}
                        />
                        <text
                          x={x + barW / 2}
                          y={Math.max(12, 89 - barH)}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="700"
                          fill="#1e293b"
                        >
                          {item.qty}
                        </text>
                        <text
                          x={x + barW / 2}
                          y="112"
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="600"
                          fill="#59413a"
                        >
                          {item.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-2 mt-2 pt-2 border-t border-surface-container-low max-h-52 overflow-y-auto pr-1">
                {productSoldStats.map((item) => {
                  const barPct =
                    maxProductSoldQty > 0 ? Math.round((item.qty / maxProductSoldQty) * 100) : 0;
                  return (
                    <div key={item.productId}>
                      <div className="flex justify-between items-center text-xs mb-1 gap-2">
                        <span className="font-semibold text-on-surface flex items-center gap-1.5 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full ${item.colorClass} shrink-0`} />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="font-bold text-primary tabular-nums shrink-0">
                          {item.qty} pcs
                        </span>
                      </div>
                      <div className="w-full bg-surface-container rounded-full h-1.5">
                        <div
                          className={`${item.colorClass} h-1.5 rounded-full`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Produk Terlaris (Dipindahkan dari Dashboard) */}
        <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-bold text-on-surface">Produk Terlaris</h2>
              <p className="text-xs text-on-surface-variant">Paling digemari pelanggan</p>
            </div>
            <span className="inline-flex items-center gap-1 text-primary text-[11px] font-bold">
              <span className="material-symbols-outlined text-[16px]">local_fire_department</span>
              Hot
            </span>
          </div>
          <div className="space-y-3.5">
            {bestSellerSlots.map((item) => (
              <div key={item.rank}>
                <div className="flex justify-between items-center text-xs mb-1 gap-2">
                  <span className="text-on-surface font-bold flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-full ${item.badge} flex items-center justify-center text-[11px] shrink-0 tabular-nums`}
                    >
                      {item.rank}
                    </span>
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="text-primary font-bold shrink-0 tabular-nums">
                    {item.pcs} pcs
                  </span>
                </div>
                <div className="w-full bg-surface-container-low rounded-full h-2.5 overflow-hidden">
                  <div className={`${item.bar} h-full rounded-full`} style={{ width: item.width }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Margin Best Sellers & Export Section */}
      <div className="flex flex-col gap-4">
        {/* Top Margin Gallery */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-on-surface">
              Top Produk Penyumbang Margin
            </h2>
            <button
              type="button"
              onClick={() => setActiveScreen('produk')}
              className="text-xs text-primary font-semibold hover:underline"
            >
              Lihat Semua ({products.length})
            </button>
          </div>
          {metrics.topProducts.length === 0 ? (
            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm text-center flex flex-col items-center justify-center min-h-[156px]">
              <span className="material-symbols-outlined text-[32px] text-on-surface-variant/50 mb-1.5">
                leaderboard
              </span>
              <p className="text-sm font-bold text-on-surface">Belum ada penjualan</p>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Top produk penyumbang margin akan muncul setelah ada transaksi kasir.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {metrics.topProducts.slice(0, 2).map((item, idx) => (
                <div
                  key={item.productId}
                  className="p-3 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col"
                >
                  <div className="relative w-full aspect-square rounded-lg overflow-hidden mb-2 bg-surface-container">
                    <AppImage
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[11px] font-bold shadow-sm ${
                        idx === 0
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'bg-primary text-on-primary'
                      }`}
                    >
                      {idx === 0 ? '#1 Terlaris' : 'Trending'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-on-surface truncate">
                    {item.name}
                  </div>
                  <div className="flex items-center justify-between mt-1 tabular-nums">
                    <span className="text-[11px] text-on-surface-variant">
                      {item.qty} Porsi
                    </span>
                    <span className="text-sm text-primary font-bold">
                      {formatRupiah(item.revenue)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Export & Download Reports */}
        <div className="flex flex-col">
          <div className="p-4 rounded-2xl bg-surface-container-high shadow-sm flex flex-col justify-between">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">file_download</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-on-surface">
                  Export &amp; Unduh Laporan
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Dokumen rapi untuk laporan keuangan, pembukuan, atau evaluasi shift
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="w-full h-12 px-4 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-2 hover:bg-primary-container active:scale-[0.98] transition-all shadow-sm whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[20px]">
                  table_view
                </span>
                <span>Unduh Laporan Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={handleExportCashierShift}
                className="w-full h-12 px-4 rounded-xl bg-surface-container-lowest text-on-surface text-xs font-bold flex items-center justify-center gap-2 hover:bg-surface-container active:scale-[0.98] transition-all shadow-sm whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[20px] text-tertiary">
                  point_of_sale
                </span>
                <span>Export Rekap Kasir Shift (.xlsx)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
