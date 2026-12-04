import { formatRupiah } from '../data/seedData';
import { Product, StoreSettings, Transaction } from '../types/pos';

export function formatIndoDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatIndoMonthYear(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatIndoTime(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

export function openExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function buildLowStockWhatsAppMessage(
  lowStockProducts: Product[],
  settings: StoreSettings
): string {
  const now = new Date();
  const header = [
    `*PERINGATAN STOK MENIPIS — ${settings.storeName.toUpperCase()}*`,
    `Cabang: ${settings.branchName}`,
    `Tanggal: ${formatIndoDate(now)}, ${formatIndoTime(now)}`,
    '--------------------------------',
  ];

  const lines = lowStockProducts.map((p, idx) => {
    const status = p.stock <= 0 ? 'HABIS' : 'MENIPIS';
    return `${idx + 1}. *${p.name}* (${p.sku})\n   Sisa: *${p.stock} ${p.unit}* [${status}] (Min: ${p.minStock} ${p.unit})`;
  });

  const footer = [
    '--------------------------------',
    'Mohon segera dilakukan restock bahan/produk.',
  ];

  return [...header, ...lines, ...footer].join('\n');
}

export function buildLowStockWhatsAppUrl(
  lowStockProducts: Product[],
  settings: StoreSettings
): string {
  const text = buildLowStockWhatsAppMessage(lowStockProducts, settings);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function drawDashedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number
) {
  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

/**
 * Membuat gambar struk transaksi beresolusi tinggi (PNG) di Canvas 2D
 * untuk dikirim atau dibagikan ke WhatsApp dalam bentuk gambar.
 */
export async function generateReceiptImageBlob(
  trx: Transaction,
  settings: StoreSettings
): Promise<Blob> {
  const width = 640;
  const padX = 44;
  const contentWidth = width - padX * 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Canvas tidak tersedia di browser.');
  }
  mCtx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';

  const wrappedItems = trx.items.map((item) => ({
    item,
    titleLines: wrapCanvasText(mCtx, item.name, contentWidth - 180),
  }));

  let totalHeight = 290; // header
  for (const entry of wrappedItems) {
    totalHeight += entry.titleLines.length * 28 + 34;
  }
  totalHeight += 240; // totals & payment box
  if (trx.method === 'cash' && trx.cashTendered !== undefined) {
    totalHeight += 64;
  }
  totalHeight += 96; // footer

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal membuat gambar struk.');
  }

  // Background paper
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, totalHeight);

  // Top brand accent strip
  ctx.fillStyle = '#ab2f00';
  ctx.fillRect(0, 0, width, 14);

  let y = 62;

  // Store title
  ctx.fillStyle = '#ab2f00';
  ctx.textAlign = 'center';
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(settings.storeName.toUpperCase(), width / 2, y);
  y += 30;

  ctx.fillStyle = '#475569';
  ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${settings.branchName} · ${settings.phone}`, width / 2, y);
  y += 26;

  ctx.fillStyle = '#64748b';
  ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(settings.address, width / 2, y);
  y += 32;

  drawDashedLine(ctx, padX, width - padX, y);
  y += 34;

  // Meta row: Code & Date
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(trx.code, padX, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${trx.displayDate} · ${trx.displayTime}`, width - padX, y);
  y += 28;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Kasir: ${trx.cashierName}`, padX, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#006e4a';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('LUNAS', width - padX, y);
  y += 26;

  drawDashedLine(ctx, padX, width - padX, y);
  y += 34;

  // Line items
  for (const entry of wrappedItems) {
    const { item, titleLines } = entry;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, padX, y + idx * 28);
    });

    ctx.textAlign = 'right';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(formatRupiah(item.price * item.qty), width - padX, y);

    y += titleLines.length * 28;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `${item.qty}x @ ${formatRupiah(item.price)}${item.note ? ` (${item.note})` : ''}`,
      padX,
      y
    );
    y += 34;
  }

  drawDashedLine(ctx, padX, width - padX, y);
  y += 34;

  // Subtotal
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Subtotal', padX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(formatRupiah(trx.subtotal), width - padX, y);
  y += 38;

  // Total box
  ctx.fillStyle = '#fff5f0';
  ctx.beginPath();
  ctx.roundRect(padX, y - 26, contentWidth, 64, 14);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TOTAL LUNAS', padX + 18, y + 14);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ab2f00';
  ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(formatRupiah(trx.total), width - padX - 18, y + 14);
  y += 66;

  // Payment details
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Metode Pembayaran', padX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(trx.methodLabel, width - padX, y);
  y += 28;

  if (trx.method === 'cash' && trx.cashTendered !== undefined) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Uang Diterima', padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(formatRupiah(trx.cashTendered), width - padX, y);
    y += 28;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Kembalian', padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#006e4a';
    ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(formatRupiah(trx.changeAmount || 0), width - padX, y);
    y += 32;
  }

  if (trx.referenceCode) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillText(`Reff: ${trx.referenceCode}`, padX, y);
    y += 26;
  }

  y += 14;
  drawDashedLine(ctx, padX, width - padX, y);
  y += 38;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Terima kasih telah berbelanja!', width / 2, y);
  y += 26;
  ctx.fillStyle = '#64748b';
  ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${settings.storeName} · ${settings.branchName}`, width / 2, y);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Gagal mengekspor gambar struk.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function shareReceiptImageToWhatsApp(
  trx: Transaction,
  settings: StoreSettings
): Promise<'shared' | 'downloaded'> {
  const blob = await generateReceiptImageBlob(trx, settings);
  const fileName = `struk-${trx.code.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  // 1. Jika browser mendukung Web Share API untuk file gambar (Android / iOS / modern browser)
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };
  if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({
        title: `Struk ${settings.storeName} ${trx.code}`,
        text: `Nota transaksi ${trx.code} (${formatRupiah(trx.total)})`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      // Jika user membatalkan dialog share atau browser menolak, lanjut ke fallback download + WhatsApp
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  // 2. Fallback desktop/browser: salin gambar ke clipboard (siap paste di WhatsApp Web)
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
    }
  } catch {
    // Abaikan jika clipboard gambar tidak diizinkan oleh iframe/browser
  }

  // 3. Unduh gambar struk PNG dan buka WhatsApp
  const url = URL.createObjectURL(blob);
  const downloadLink = document.createElement('a');
  downloadLink.href = url;
  downloadLink.download = fileName;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  document.body.removeChild(downloadLink);
  setTimeout(() => URL.revokeObjectURL(url), 4000);

  const caption = `Struk Pembayaran ${settings.storeName} (${trx.code}) — Total ${formatRupiah(trx.total)} [${trx.methodLabel}]. (Lampirkan gambar struk ${fileName})`;
  openExternalLink(`https://wa.me/?text=${encodeURIComponent(caption)}`);

  return 'downloaded';
}
