import { formatRupiah } from '../data/seedData';
import { StoreSettings, Transaction } from '../types/pos';
import { buildWhatsAppUrl } from './dateTime';

function drawDashedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number
) {
  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

export async function generateReceiptImageBlob(
  trx: Transaction,
  settings: StoreSettings
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
  const width = 640;
  const paddingX = 44;
  const rowHeight = 56;
  const baseHeight = 520 + trx.items.length * rowHeight + (trx.changeAmount ? 44 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = baseHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia pada browser ini.');
  }

  // Background paper
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, baseHeight);

  // Top accent bar
  ctx.fillStyle = '#ab2f00';
  ctx.fillRect(0, 0, width, 12);

  let y = 56;

  // Store title
  ctx.fillStyle = '#ab2f00';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(settings.storeName.toUpperCase(), width / 2, y);

  y += 28;
  ctx.fillStyle = '#475569';
  ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${settings.branchName} · ${settings.phone}`, width / 2, y);

  y += 24;
  ctx.font = '15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(settings.address, width / 2, y);

  y += 26;
  drawDashedLine(ctx, paddingX, width - paddingX, y);

  y += 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`No. Nota: ${trx.code}`, paddingX, y);
  ctx.textAlign = 'right';
  ctx.fillText(`${trx.displayDate} · ${trx.displayTime}`, width - paddingX, y);

  y += 26;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Kasir: ${trx.cashierName}`, paddingX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#00855b';
  ctx.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('LUNAS', width - paddingX, y);

  y += 22;
  drawDashedLine(ctx, paddingX, width - paddingX, y);

  // Items
  y += 34;
  for (const item of trx.items) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(item.name, paddingX, y);

    ctx.textAlign = 'right';
    ctx.fillText(formatRupiah(item.price * item.qty), width - paddingX, y);

    y += 22;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${item.qty}x @ ${formatRupiah(item.price)}${item.note ? ` (${item.note})` : ''}`,
      paddingX,
      y
    );

    y += 34;
  }

  drawDashedLine(ctx, paddingX, width - paddingX, y);
  y += 32;

  // Subtotal
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Subtotal Item', paddingX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatRupiah(trx.subtotal), width - paddingX, y);

  y += 34;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TOTAL TAGIHAN', paddingX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ab2f00';
  ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatRupiah(trx.total), width - paddingX, y);

  y += 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Metode Bayar: ${trx.methodLabel}`, paddingX, y);
  if (trx.referenceCode) {
    ctx.textAlign = 'right';
    ctx.font = '14px monospace';
    ctx.fillText(trx.referenceCode, width - paddingX, y);
  }

  if (trx.changeAmount !== undefined && trx.changeAmount > 0) {
    y += 26;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#00855b';
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Kembalian', paddingX, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatRupiah(trx.changeAmount), width - paddingX, y);
  }

  y += 30;
  drawDashedLine(ctx, paddingX, width - paddingX, y);

  y += 34;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Terima kasih telah berbelanja di ${settings.storeName}!`, width / 2, y);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Gagal membuat gambar struk.'));
    }, 'image/png');
  });

  const safeCode = trx.code.replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    blob,
    dataUrl,
    filename: `struk-${safeCode}.png`,
  };
}

export interface WhatsAppReceiptShareResult {
  method: 'webshare' | 'download_and_clipboard';
  dataUrl: string;
  filename: string;
  waUrl: string;
}

export async function prepareAndShareReceiptImageToWhatsApp(
  trx: Transaction,
  settings: StoreSettings
): Promise<WhatsAppReceiptShareResult> {
  const { blob, dataUrl, filename } = await generateReceiptImageBlob(trx, settings);
  const file = new File([blob], filename, { type: 'image/png' });

  const caption = `Struk Pembayaran ${settings.storeName} (${trx.code}) - Total ${formatRupiah(trx.total)} (${trx.methodLabel})`;
  const waUrl = buildWhatsAppUrl(caption);

  // 1. Jika browser/device mendukung Web Share File API (Android / iOS / OS modern),
  // langsung buka sheet share dengan file gambar PNG agar bisa dikirim ke WhatsApp.
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Struk ${trx.code} - ${settings.storeName}`,
        text: caption,
        files: [file],
      });
      return {
        method: 'webshare',
        dataUrl,
        filename,
        waUrl,
      };
    } catch (err) {
      // Jika user membatalkan share sheet atau tidak didukung di konteks iframe, lanjut ke fallback download + clipboard
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {
          method: 'download_and_clipboard',
          dataUrl,
          filename,
          waUrl,
        };
      }
    }
  }

  // 2. Fallback: Salin gambar PNG ke clipboard (jika didukung) + unduh file PNG otomatis
  try {
    if (
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    ) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    }
  } catch {
    // Abaikan jika clipboard image diblokir izin browser
  }

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return {
    method: 'download_and_clipboard',
    dataUrl,
    filename,
    waUrl,
  };
}
