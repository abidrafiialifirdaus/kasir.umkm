import { Product, Transaction } from '../types/pos';
import { formatIndoDate } from './whatsappShare';

export type DateRangePreset = 'all' | 'today' | '7d' | '30d' | 'ytd' | 'custom';

export const DATE_RANGE_LABELS: Record<DateRangePreset, string> = {
  all: 'Semua',
  today: 'Hari Ini',
  '7d': '7 Hari Terakhir',
  '30d': '30 Hari Terakhir',
  ytd: 'YTD',
  custom: 'Custom',
};

export function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateRangeBounds(
  range: DateRangePreset,
  now: Date,
  customStart: string,
  customEnd: string,
  transactions?: Transaction[]
): { startMs: number; endMs: number; chipLabel: string } {
  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  ).getTime();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  if (range === 'all') {
    if (transactions && transactions.length > 0) {
      let minMs = Infinity;
      let maxMs = -Infinity;
      transactions.forEach((trx) => {
        const t = new Date(trx.timestamp).getTime();
        if (!Number.isNaN(t)) {
          if (t < minMs) minMs = t;
          if (t > maxMs) maxMs = t;
        }
      });
      if (Number.isFinite(minMs) && Number.isFinite(maxMs)) {
        const minDate = new Date(minMs);
        const maxDate = new Date(maxMs);
        const startMs = new Date(
          minDate.getFullYear(),
          minDate.getMonth(),
          minDate.getDate(),
          0,
          0,
          0,
          0
        ).getTime();
        const endMs = new Date(
          maxDate.getFullYear(),
          maxDate.getMonth(),
          maxDate.getDate(),
          23,
          59,
          59,
          999
        ).getTime();
        const sameDay =
          minDate.getFullYear() === maxDate.getFullYear() &&
          minDate.getMonth() === maxDate.getMonth() &&
          minDate.getDate() === maxDate.getDate();
        return {
          startMs,
          endMs,
          chipLabel: sameDay
            ? formatIndoDate(minDate)
            : `${formatIndoDate(minDate)} – ${formatIndoDate(maxDate)}`,
        };
      }
    }
    return {
      startMs: startOfToday,
      endMs: endOfToday,
      chipLabel: 'Semua Periode',
    };
  }

  if (range === 'today') {
    return {
      startMs: startOfToday,
      endMs: endOfToday,
      chipLabel: formatIndoDate(now),
    };
  }

  if (range === '7d') {
    const start = new Date(startOfToday - 6 * 24 * 60 * 60 * 1000);
    return {
      startMs: start.getTime(),
      endMs: endOfToday,
      chipLabel: `${formatIndoDate(start)} – ${formatIndoDate(now)}`,
    };
  }

  if (range === '30d') {
    const start = new Date(startOfToday - 29 * 24 * 60 * 60 * 1000);
    return {
      startMs: start.getTime(),
      endMs: endOfToday,
      chipLabel: `${formatIndoDate(start)} – ${formatIndoDate(now)}`,
    };
  }

  if (range === 'ytd') {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return {
      startMs: start.getTime(),
      endMs: endOfToday,
      chipLabel: `YTD ${now.getFullYear()} (01 Jan – ${formatIndoDate(now)})`,
    };
  }

  const parsedStart = customStart ? new Date(`${customStart}T00:00:00`) : new Date(startOfToday);
  const parsedEnd = customEnd ? new Date(`${customEnd}T23:59:59.999`) : new Date(endOfToday);
  const sMs = Number.isNaN(parsedStart.getTime()) ? startOfToday : parsedStart.getTime();
  const eMs = Number.isNaN(parsedEnd.getTime()) ? endOfToday : parsedEnd.getTime();
  const lowMs = Math.min(sMs, eMs);
  const highMs = Math.max(sMs, eMs);

  return {
    startMs: lowMs,
    endMs: highMs,
    chipLabel: `${formatIndoDate(new Date(lowMs))} – ${formatIndoDate(new Date(highMs))}`,
  };
}

export function filterTransactionsByRange(
  transactions: Transaction[],
  range: DateRangePreset,
  now: Date,
  customStart: string,
  customEnd: string
): Transaction[] {
  if (range === 'all') {
    return transactions;
  }
  const { startMs, endMs } = getDateRangeBounds(range, now, customStart, customEnd);
  return transactions.filter((trx) => {
    const t = new Date(trx.timestamp).getTime();
    if (Number.isNaN(t)) return true;
    return t >= startMs && t <= endMs;
  });
}

export interface ProductSoldStat {
  productId: string;
  label: string;
  shortLabel: string;
  qty: number;
  colorClass: string;
  fillHex: string;
}

const PRODUCT_BAR_PALETTE = [
  { colorClass: 'bg-primary', fillHex: '#ab2f00' },
  { colorClass: 'bg-primary-container', fillHex: '#ce461a' },
  { colorClass: 'bg-secondary-container', fillHex: '#fea619' },
  { colorClass: 'bg-tertiary', fillHex: '#006e4a' },
  { colorClass: 'bg-tertiary-container', fillHex: '#00855b' },
  { colorClass: 'bg-secondary', fillHex: '#92400e' },
];

function makeShortProductLabel(name: string): string {
  const withoutPrefix = name.replace(/^cireng\s+/i, '').trim();
  const base = withoutPrefix.length >= 3 ? withoutPrefix : name.trim();
  return base.length > 8 ? `${base.slice(0, 7)}…` : base;
}

export function buildProductSoldStats(
  transactions: Transaction[],
  products: Product[]
): ProductSoldStat[] {
  const soldQtyById = new Map<string, number>();
  const soldNameById = new Map<string, string>();

  transactions.forEach((trx) => {
    trx.items.forEach((item) => {
      if (item.productId === '-' || item.qty <= 0) return;
      soldQtyById.set(item.productId, (soldQtyById.get(item.productId) || 0) + item.qty);
      if (!soldNameById.has(item.productId)) {
        soldNameById.set(item.productId, item.name);
      }
    });
  });

  const rows: { productId: string; label: string; qty: number; order: number }[] = [];
  const seen = new Set<string>();

  products.forEach((p, idx) => {
    seen.add(p.id);
    rows.push({
      productId: p.id,
      label: p.name,
      qty: soldQtyById.get(p.id) || 0,
      order: idx,
    });
  });

  soldQtyById.forEach((qty, productId) => {
    if (!seen.has(productId)) {
      rows.push({
        productId,
        label: soldNameById.get(productId) || 'Produk',
        qty,
        order: rows.length,
      });
    }
  });

  rows.sort((a, b) => {
    if (b.qty !== a.qty) return b.qty - a.qty;
    return a.order - b.order;
  });

  return rows.map((row, idx) => {
    const palette = PRODUCT_BAR_PALETTE[idx % PRODUCT_BAR_PALETTE.length];
    return {
      productId: row.productId,
      label: row.label,
      shortLabel: makeShortProductLabel(row.label),
      qty: row.qty,
      colorClass: palette.colorClass,
      fillHex: palette.fillHex,
    };
  });
}
