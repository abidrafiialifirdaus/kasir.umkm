const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatDateId(date: Date = new Date()): string {
  const day = date.getDate();
  const month = MONTHS_ID[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatShortDateId(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = SHORT_MONTHS_ID[date.getMonth()];
  return `${day} ${month}`;
}

export function formatMonthYearId(date: Date = new Date()): string {
  return `${MONTHS_ID[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatWeekRangeId(date: Date = new Date()): string {
  const start = new Date(date);
  start.setDate(date.getDate() - 6);
  if (start.getMonth() === date.getMonth()) {
    return `${String(start.getDate()).padStart(2, '0')} – ${String(date.getDate()).padStart(2, '0')} ${SHORT_MONTHS_ID[date.getMonth()]}`;
  }
  return `${formatShortDateId(start)} – ${formatShortDateId(date)}`;
}

export function formatTimeWib(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

export function isSameLocalDay(isoString: string, refDate: Date = new Date()): boolean {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function isWithinLastDays(isoString: string, days: number, refDate: Date = new Date()): boolean {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return false;
  const start = new Date(refDate);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return d.getTime() >= start.getTime() && d.getTime() <= refDate.getTime() + 86400000;
}

/**
 * Resize and compress a selected gallery image file into a JPEG Data URL
 * so it stays lightweight for localStorage persistence.
 */
export function readGalleryImageAsDataUrl(file: File, maxDim = 600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('Data gambar kosong.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function buildWhatsAppUrl(message: string, phoneNumber?: string): string {
  const cleaned = (phoneNumber || '').replace(/[^0-9]/g, '');
  let normalizedPhone = cleaned;
  if (normalizedPhone.startsWith('0')) {
    normalizedPhone = '62' + normalizedPhone.slice(1);
  }
  const encoded = encodeURIComponent(message);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
