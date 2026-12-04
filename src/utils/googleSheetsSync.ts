import { Product, Transaction } from '../types/pos';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const GUIDE_TAB_TITLE = 'PETUNJUK';
export const TRX_TAB_TITLE = 'tbl_transaksi';
export const PROD_TAB_TITLE = 'tbl_produk';

export type SheetsApiErrorCode =
  | 'TOKEN_EXPIRED'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'UNKNOWN';

export class GoogleSheetsApiError extends Error {
  status: number;
  code: SheetsApiErrorCode;

  constructor(message: string, status: number, code: SheetsApiErrorCode) {
    super(message);
    this.name = 'GoogleSheetsApiError';
    this.status = status;
    this.code = code;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(trimmed);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{15,128}$/.test(trimmed)) return trimmed;
  return null;
}

function formatDmyDateOnly(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  const target = Number.isNaN(d.getTime()) ? new Date() : d;
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${day}/${m}/${y}`;
}

function parseNumericNilai(raw: string | number | undefined): number {
  if (typeof raw === 'number') return Math.round(raw);
  const str = String(raw || '').trim();
  if (!str) return 0;
  const digits = str.replace(/[^0-9-]/g, '');
  const parsed = Number(digits);
  return Number.isNaN(parsed) ? 0 : Math.round(parsed);
}

function isLegacyTransaction(trx: Transaction): boolean {
  return (
    trx.code === '-' ||
    trx.items.length === 0 ||
    trx.items.every((i) => i.productId === '-' || i.qty <= 0)
  );
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let apiMessage = `Google Sheets API error (${res.status})`;
    try {
      const errData = (await res.json()) as { error?: { message?: string } };
      if (errData?.error?.message) {
        apiMessage = errData.error.message;
      }
    } catch {
      // ignore json parse failure
    }

    if (res.status === 401) {
      throw new GoogleSheetsApiError(
        'Sesi izin Google Sheets telah berakhir. Silakan otorisasi ulang.',
        401,
        'TOKEN_EXPIRED'
      );
    }
    if (res.status === 403) {
      throw new GoogleSheetsApiError(
        `Akses ke Google Sheets ditolak: ${apiMessage}`,
        403,
        'PERMISSION_DENIED'
      );
    }
    if (res.status === 404) {
      throw new GoogleSheetsApiError(
        'File Google Sheets tidak ditemukan atau telah dihapus dari Google Drive.',
        404,
        'NOT_FOUND'
      );
    }
    if (res.status === 400) {
      throw new GoogleSheetsApiError(apiMessage, 400, 'BAD_REQUEST');
    }
    throw new GoogleSheetsApiError(apiMessage, res.status, 'UNKNOWN');
  }

  return (await res.json()) as T;
}

const GUIDE_HEADER_ROWS: (string | number)[][] = [
  ['TEMPLATE BASIS DATA AKUNTANSI UMKM'],
  [''],
  ['Cara menggunakan'],
  [1, 'Data otomatis terisi jika diekspor dari web aplikasi kasir.'],
  [
    2,
    'Data satu transaksi boleh terdiri dari beberapa baris jika pembeli membeli beberapa jenis produk. Ulangi id_transaksi, tanggal, dan cara_bayar; bedakan id_produk, kuantitas, dan harga satuan.',
  ],
  [3, 'Tanggal ditulis dengan format tanggal yang konsisten (contoh: 2026-01-02).'],
  [
    4,
    'Data kasir dan daftar menu produk otomatis tersimpan pada sheet tbl_transaksi dan tbl_produk.',
  ],
  ['Contoh pembelian 2 produk'],
  [
    'TRX-001 = 1 pembelian: 2 Produk A (Rp10.000) + 1 Produk B (Rp7.000) = total transaksi Rp17.000.',
  ],
];

const TRX_HEADER_ROWS: (string | number)[][] = [
  ['Data transaksi penjualan'],
  [
    'Satu baris untuk setiap jenis produk dalam transaksi. Jika satu pembeli membeli 2 produk berbeda, gunakan id_transaksi yang sama pada 2 baris.',
  ],
  [''],
  [
    'id_transaksi',
    'tanggal',
    'id_produk',
    'kuantitas',
    'harga_satuan',
    'nilai',
    'cara_bayar',
    'sesi',
  ],
];

const PROD_HEADER_ROWS: (string | number)[][] = [
  ['Daftar produk atau jasa'],
  [
    'Daftar produk atau jasa UMKM. Satu produk memiliki satu id_produk yang digunakan pada lembar transaksi.',
  ],
  [''],
  ['id_produk', 'nama', 'kategori', 'harga_jual', 'harga_pokok'],
];

function buildProductRows(products: Product[]): (string | number)[][] {
  return products.map((product) => [
    product.sku || product.id,
    product.name,
    product.categoryLabel || 'Produk',
    product.price,
    product.hpp,
  ]);
}

export function buildTransactionSheetRows(
  transactions: Transaction[],
  products: Product[],
  startRowIndex = 5
): { rows: (string | number)[][]; includedTransactionIds: string[] } {
  const productSkuMap = new Map<string, string>();
  products.forEach((p) => {
    productSkuMap.set(p.id, p.sku || p.id);
  });

  const chronological = [...transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const rows: (string | number)[][] = [];
  const includedTransactionIds: string[] = [];
  let rowIndex = startRowIndex;

  chronological.forEach((trx) => {
    const dateStr = formatDmyDateOnly(trx.timestamp);
    const paymentLabel = trx.method === 'cash' ? 'Cash' : 'Qris';
    const sessionLabel = trx.relativeTimeLabel || 'Sesi 1';

    if (isLegacyTransaction(trx)) {
      rows.push([
        '-',
        dateStr,
        '-',
        '-',
        '-',
        trx.total,
        paymentLabel,
        sessionLabel,
      ]);
      rowIndex++;
      includedTransactionIds.push(trx.id);
      return;
    }

    trx.items.forEach((item) => {
      const prodCode = productSkuMap.get(item.productId) || item.productId;
      rows.push([
        trx.code,
        dateStr,
        prodCode,
        item.qty,
        item.price,
        `=D${rowIndex}*E${rowIndex}`,
        paymentLabel,
        sessionLabel,
      ]);
      rowIndex++;
    });
    includedTransactionIds.push(trx.id);
  });

  return { rows, includedTransactionIds };
}

interface SheetMetaResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties: { title: string };
  sheets?: {
    properties: {
      sheetId: number;
      title: string;
    };
  }[];
}

const NAVY = { red: 0.122, green: 0.22, blue: 0.392 };
const CREAM = { red: 1.0, green: 0.949, blue: 0.8 };
const YELLOW = { red: 1.0, green: 1.0, blue: 0.0 };
const WHITE = { red: 1, green: 1, blue: 1 };
const DARK_TEXT = { red: 0.059, green: 0.09, blue: 0.165 };
const GUIDE_TEXT = { red: 0.118, green: 0.161, blue: 0.231 };
const BLUE_TEXT = { red: 0.114, green: 0.306, blue: 0.847 };
const BORDER_COLOR = { red: 0.851, green: 0.882, blue: 0.949 };

const THIN_BORDER = {
  style: 'SOLID',
  width: 1,
  color: BORDER_COLOR,
};

function buildColumnWidthRequests(
  sheetId: number,
  widthsPx: number[]
): Record<string, unknown>[] {
  return widthsPx.map((pixelSize, idx) => ({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: idx,
        endIndex: idx + 1,
      },
      properties: { pixelSize },
      fields: 'pixelSize',
    },
  }));
}

function buildDataRowFormattingRequests(params: {
  sheetId: number;
  startRow1Based: number;
  endRow1Based: number;
  kind: 'trx' | 'prod';
}): Record<string, unknown>[] {
  const { sheetId, startRow1Based, endRow1Based, kind } = params;
  if (endRow1Based < startRow1Based) return [];

  const colCount = kind === 'trx' ? 8 : 5;
  const startRowIndex = startRow1Based - 1;
  const endRowIndex = endRow1Based;

  const requests: Record<string, unknown>[] = [
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex,
          endRowIndex,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: WHITE,
            textFormat: {
              foregroundColor: DARK_TEXT,
              bold: false,
              italic: false,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
            horizontalAlignment: 'LEFT',
            borders: {
              top: THIN_BORDER,
              bottom: THIN_BORDER,
              left: THIN_BORDER,
              right: THIN_BORDER,
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,horizontalAlignment,borders)',
      },
    },
  ];

  if (kind === 'trx') {
    requests.push(
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex,
            endRowIndex,
            startColumnIndex: 3,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'RIGHT',
              numberFormat: { type: 'NUMBER', pattern: '#,##0' },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,numberFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex,
            endRowIndex,
            startColumnIndex: 4,
            endColumnIndex: 6,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'RIGHT',
              numberFormat: { type: 'CURRENCY', pattern: '"Rp "#,##0' },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,numberFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex,
            endRowIndex,
            startColumnIndex: 7,
            endColumnIndex: 8,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'CENTER',
            },
          },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      }
    );
  } else {
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex,
          endRowIndex,
          startColumnIndex: 3,
          endColumnIndex: 5,
        },
        cell: {
          userEnteredFormat: {
            horizontalAlignment: 'RIGHT',
            numberFormat: { type: 'CURRENCY', pattern: '"Rp "#,##0' },
          },
        },
        fields: 'userEnteredFormat(horizontalAlignment,numberFormat)',
      },
    });
  }

  return requests;
}

function buildFormattingRequests(options: {
  guideSheetId?: number;
  trxSheetId?: number;
  prodSheetId?: number;
}): Record<string, unknown>[] {
  const { guideSheetId, trxSheetId, prodSheetId } = options;
  const requests: Record<string, unknown>[] = [];

  if (guideSheetId !== undefined) {
    requests.push(
      {
        mergeCells: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      ...[3, 4, 5, 6].map((r) => ({
        mergeCells: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: r,
            endRowIndex: r + 1,
            startColumnIndex: 1,
            endColumnIndex: 4,
          },
          mergeType: 'MERGE_ALL',
        },
      })),
      {
        mergeCells: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 7,
            endRowIndex: 8,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 8,
            endRowIndex: 9,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: NAVY,
              textFormat: { foregroundColor: WHITE, bold: true, fontSize: 12 },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 1,
            endRowIndex: 9,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: YELLOW,
              textFormat: { foregroundColor: GUIDE_TEXT, fontSize: 10 },
              wrapStrategy: 'WRAP',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,wrapStrategy,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 3,
            endRowIndex: 7,
            startColumnIndex: 0,
            endColumnIndex: 1,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: YELLOW,
              textFormat: { foregroundColor: BLUE_TEXT, bold: true, fontSize: 10 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: YELLOW,
              textFormat: { foregroundColor: NAVY, bold: true, fontSize: 10 },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: guideSheetId,
            startRowIndex: 7,
            endRowIndex: 8,
            startColumnIndex: 0,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: YELLOW,
              textFormat: { foregroundColor: NAVY, bold: true, fontSize: 10 },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat)',
        },
      },
      ...buildColumnWidthRequests(guideSheetId, [85, 220, 190, 220])
    );
  }

  if (trxSheetId !== undefined) {
    requests.push(
      {
        mergeCells: {
          range: {
            sheetId: trxSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 8,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId: trxSheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 8,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: trxSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 8,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: NAVY,
              textFormat: { foregroundColor: WHITE, bold: true, fontSize: 12 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: trxSheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 8,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: CREAM,
              textFormat: { foregroundColor: DARK_TEXT, italic: true, fontSize: 10 },
              wrapStrategy: 'WRAP',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,wrapStrategy,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: trxSheetId,
            startRowIndex: 3,
            endRowIndex: 4,
            startColumnIndex: 0,
            endColumnIndex: 8,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: NAVY,
              textFormat: { foregroundColor: WHITE, bold: true, fontSize: 11 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
              borders: {
                top: THIN_BORDER,
                bottom: THIN_BORDER,
                left: THIN_BORDER,
                right: THIN_BORDER,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,borders)',
        },
      },
      {
        updateSheetProperties: {
          properties: {
            sheetId: trxSheetId,
            gridProperties: { frozenRowCount: 4 },
          },
          fields: 'gridProperties.frozenRowCount',
        },
      },
      ...buildColumnWidthRequests(trxSheetId, [120, 105, 120, 90, 120, 125, 105, 95])
    );
  }

  if (prodSheetId !== undefined) {
    requests.push(
      {
        mergeCells: {
          range: {
            sheetId: prodSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 5,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId: prodSheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 5,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: prodSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 5,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: NAVY,
              textFormat: { foregroundColor: WHITE, bold: true, fontSize: 12 },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: prodSheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 5,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: CREAM,
              textFormat: { foregroundColor: DARK_TEXT, italic: true, fontSize: 10 },
              wrapStrategy: 'WRAP',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,wrapStrategy,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: prodSheetId,
            startRowIndex: 3,
            endRowIndex: 4,
            startColumnIndex: 0,
            endColumnIndex: 5,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: NAVY,
              textFormat: { foregroundColor: WHITE, bold: true, fontSize: 11 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
              borders: {
                top: THIN_BORDER,
                bottom: THIN_BORDER,
                left: THIN_BORDER,
                right: THIN_BORDER,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,borders)',
        },
      },
      {
        updateSheetProperties: {
          properties: {
            sheetId: prodSheetId,
            gridProperties: { frozenRowCount: 4 },
          },
          fields: 'gridProperties.frozenRowCount',
        },
      },
      ...buildColumnWidthRequests(prodSheetId, [120, 210, 135, 120, 120])
    );
  }

  return requests;
}

export interface SpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  guideSheetId?: number;
  trxSheetId?: number;
  prodSheetId?: number;
}

export async function isLegacyAppSheetFormat(params: {
  accessToken: string;
  spreadsheetId: string;
}): Promise<boolean> {
  const { accessToken, spreadsheetId } = params;
  const meta = await sheetsFetch<SheetMetaResponse>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,sheets.properties(sheetId,title)`,
    accessToken
  );

  const sheets = meta.sheets || [];
  const hasGuide = sheets.some((s) => s.properties.title === GUIDE_TAB_TITLE);
  const hasTrx = sheets.some((s) => s.properties.title === TRX_TAB_TITLE);
  const hasProd = sheets.some((s) => s.properties.title === PROD_TAB_TITLE);
  if (!hasGuide || !hasTrx || !hasProd) return true;

  const [trxHeader, prodHeader] = await Promise.all([
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${TRX_TAB_TITLE}'!A4:M4`)}`,
      accessToken
    ),
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${PROD_TAB_TITLE}'!A4:G4`)}`,
      accessToken
    ),
  ]);

  const trxRow = trxHeader.values?.[0] || [];
  const prodRow = prodHeader.values?.[0] || [];
  if (
    trxRow[2] !== 'id_produk' ||
    trxRow.length > 8 ||
    prodRow.length > 5
  ) {
    return true;
  }
  return false;
}

export async function verifyAndEnsureSheetStructure(params: {
  accessToken: string;
  spreadsheetId: string;
}): Promise<SpreadsheetInfo> {
  const { accessToken, spreadsheetId } = params;
  const meta = await sheetsFetch<SheetMetaResponse>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    accessToken
  );

  const existingSheets = meta.sheets || [];
  let guideSheet = existingSheets.find(
    (s) => s.properties.title === GUIDE_TAB_TITLE
  );
  let trxSheet = existingSheets.find((s) => s.properties.title === TRX_TAB_TITLE);
  let prodSheet = existingSheets.find(
    (s) => s.properties.title === PROD_TAB_TITLE
  );

  const addRequests: Record<string, unknown>[] = [];
  if (!guideSheet) {
    addRequests.push({
      addSheet: {
        properties: { title: GUIDE_TAB_TITLE, index: 0 },
      },
    });
  }
  if (!trxSheet) {
    addRequests.push({
      addSheet: {
        properties: {
          title: TRX_TAB_TITLE,
          gridProperties: { frozenRowCount: 4 },
        },
      },
    });
  }
  if (!prodSheet) {
    addRequests.push({
      addSheet: {
        properties: {
          title: PROD_TAB_TITLE,
          gridProperties: { frozenRowCount: 4 },
        },
      },
    });
  }

  let updatedMeta = meta;
  if (addRequests.length > 0) {
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: addRequests }),
      }
    );
    updatedMeta = await sheetsFetch<SheetMetaResponse>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
      accessToken
    );
  }

  const finalSheets = updatedMeta.sheets || [];
  guideSheet = finalSheets.find((s) => s.properties.title === GUIDE_TAB_TITLE);
  trxSheet = finalSheets.find((s) => s.properties.title === TRX_TAB_TITLE);
  prodSheet = finalSheets.find((s) => s.properties.title === PROD_TAB_TITLE);

  const [guideCheck, trxHeaderCheck, prodHeaderCheck] = await Promise.all([
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${GUIDE_TAB_TITLE}'!A1:D1`)}`,
      accessToken
    ),
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${TRX_TAB_TITLE}'!A4:M4`)}`,
      accessToken
    ),
    sheetsFetch<{ values?: string[][] }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${PROD_TAB_TITLE}'!A4:G4`)}`,
      accessToken
    ),
  ]);

  const hasGuideHeader = Boolean(guideCheck.values?.[0]?.length);
  const trxHeaderRow = trxHeaderCheck.values?.[0] || [];
  const prodHeaderRow = prodHeaderCheck.values?.[0] || [];
  const hasValidTrxHeaders =
    trxHeaderRow.length === 8 && trxHeaderRow[2] === 'id_produk';
  const hasValidProdHeaders =
    prodHeaderRow.length === 5 && prodHeaderRow[0] === 'id_produk';

  const valueData: { range: string; values: (string | number)[][] }[] = [];
  if (!hasGuideHeader) {
    valueData.push({ range: `'${GUIDE_TAB_TITLE}'!A1:D9`, values: GUIDE_HEADER_ROWS });
  }
  if (!hasValidTrxHeaders) {
    valueData.push({ range: `'${TRX_TAB_TITLE}'!A1:H4`, values: TRX_HEADER_ROWS });
  }
  if (!hasValidProdHeaders) {
    valueData.push({ range: `'${PROD_TAB_TITLE}'!A1:E4`, values: PROD_HEADER_ROWS });
  }

  if (valueData.length > 0) {
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: valueData,
        }),
      }
    );

    const styleReqs = buildFormattingRequests({
      guideSheetId: !hasGuideHeader ? guideSheet?.properties.sheetId : undefined,
      trxSheetId: !hasValidTrxHeaders ? trxSheet?.properties.sheetId : undefined,
      prodSheetId: !hasValidProdHeaders ? prodSheet?.properties.sheetId : undefined,
    });
    if (styleReqs.length > 0) {
      await sheetsFetch<unknown>(
        `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ requests: styleReqs }),
        }
      );
    }
  }

  return {
    spreadsheetId: updatedMeta.spreadsheetId,
    spreadsheetUrl: updatedMeta.spreadsheetUrl,
    title: updatedMeta.properties.title,
    guideSheetId: guideSheet?.properties.sheetId,
    trxSheetId: trxSheet?.properties.sheetId,
    prodSheetId: prodSheet?.properties.sheetId,
  };
}

export async function createOwnerSalesSpreadsheet(params: {
  accessToken: string;
  storeName: string;
  branchName?: string;
  products: Product[];
}): Promise<SpreadsheetInfo> {
  const { accessToken, storeName, branchName, products } = params;
  const cleanStore = storeName.trim() || 'UMKM';
  const cleanBranch = (branchName || '').trim();
  const title = cleanBranch
    ? `DATA ${cleanStore.toUpperCase()} (${cleanBranch})`
    : `DATA ${cleanStore.toUpperCase()}`;

  const created = await sheetsFetch<SheetMetaResponse>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title,
      },
      sheets: [
        {
          properties: {
            sheetId: 0,
            title: GUIDE_TAB_TITLE,
          },
        },
        {
          properties: {
            sheetId: 1,
            title: TRX_TAB_TITLE,
            gridProperties: { frozenRowCount: 4 },
          },
        },
        {
          properties: {
            sheetId: 2,
            title: PROD_TAB_TITLE,
            gridProperties: { frozenRowCount: 4 },
          },
        },
      ],
    }),
  });

  const prodRows = buildProductRows(products);
  const valueUpdates: { range: string; values: (string | number)[][] }[] = [
    { range: `'${GUIDE_TAB_TITLE}'!A1:D9`, values: GUIDE_HEADER_ROWS },
    { range: `'${TRX_TAB_TITLE}'!A1:H4`, values: TRX_HEADER_ROWS },
    { range: `'${PROD_TAB_TITLE}'!A1:E4`, values: PROD_HEADER_ROWS },
  ];
  if (prodRows.length > 0) {
    valueUpdates.push({
      range: `'${PROD_TAB_TITLE}'!A5:E${4 + prodRows.length}`,
      values: prodRows,
    });
  }

  await sheetsFetch<unknown>(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueUpdates,
      }),
    }
  );

  const styleReqs = [
    ...buildFormattingRequests({
      guideSheetId: 0,
      trxSheetId: 1,
      prodSheetId: 2,
    }),
    ...buildDataRowFormattingRequests({
      sheetId: 2,
      startRow1Based: 5,
      endRow1Based: 4 + prodRows.length,
      kind: 'prod',
    }),
  ];

  await sheetsFetch<unknown>(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests: styleReqs }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: created.properties.title,
    guideSheetId: 0,
    trxSheetId: 1,
    prodSheetId: 2,
  };
}

interface ExistingSheetTrxState {
  trxSheetId?: number;
  nextRowIndex: number;
  existingCodes: Set<string>;
  existingLegacyCounts: Map<string, number>;
}

async function fetchExistingTrxSheetState(params: {
  accessToken: string;
  spreadsheetId: string;
}): Promise<ExistingSheetTrxState> {
  const { accessToken, spreadsheetId } = params;
  const info = await verifyAndEnsureSheetStructure({ accessToken, spreadsheetId });

  const res = await sheetsFetch<{ values?: (string | number)[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${TRX_TAB_TITLE}'!A5:H`)}`,
    accessToken
  );

  const rows = res.values || [];
  const existingCodes = new Set<string>();
  const existingLegacyCounts = new Map<string, number>();

  rows.forEach((r) => {
    const code = String(r[0] || '').trim();
    if (!code) return;
    if (code === '-') {
      const date = String(r[1] || '').trim();
      const nilai = parseNumericNilai(r[5]);
      const pay = String(r[6] || '').trim();
      const sesi = String(r[7] || '').trim();
      const sig = `${date}|${nilai}|${pay}|${sesi}`;
      existingLegacyCounts.set(sig, (existingLegacyCounts.get(sig) || 0) + 1);
    } else {
      existingCodes.add(code);
    }
  });

  return {
    trxSheetId: info.trxSheetId,
    nextRowIndex: 5 + rows.length,
    existingCodes,
    existingLegacyCounts,
  };
}

export interface AppendResult {
  appendedTransactionsCount: number;
  appendedRowsCount: number;
  skippedCount: number;
  syncedTransactionIds: string[];
}

export async function appendTransactionsToSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  transactions: Transaction[];
  products: Product[];
}): Promise<AppendResult> {
  const { accessToken, spreadsheetId, transactions, products } = params;
  if (transactions.length === 0) {
    return {
      appendedTransactionsCount: 0,
      appendedRowsCount: 0,
      skippedCount: 0,
      syncedTransactionIds: [],
    };
  }

  const sheetState = await fetchExistingTrxSheetState({
    accessToken,
    spreadsheetId,
  });

  const remainingLegacyCounts = new Map(sheetState.existingLegacyCounts);
  const pending: Transaction[] = [];
  const alreadyPresentIds: string[] = [];

  const chronological = [...transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  chronological.forEach((trx) => {
    if (isLegacyTransaction(trx)) {
      const dateStr = formatDmyDateOnly(trx.timestamp);
      const paymentLabel = trx.method === 'cash' ? 'Cash' : 'Qris';
      const sessionLabel = trx.relativeTimeLabel || 'Sesi 1';
      const sig = `${dateStr}|${Math.round(trx.total)}|${paymentLabel}|${sessionLabel}`;
      const existingCount = remainingLegacyCounts.get(sig) || 0;
      if (existingCount > 0) {
        remainingLegacyCounts.set(sig, existingCount - 1);
        alreadyPresentIds.push(trx.id);
        return;
      }
      pending.push(trx);
      return;
    }

    if (sheetState.existingCodes.has(trx.code)) {
      alreadyPresentIds.push(trx.id);
      return;
    }

    pending.push(trx);
  });

  if (pending.length === 0) {
    return {
      appendedTransactionsCount: 0,
      appendedRowsCount: 0,
      skippedCount: alreadyPresentIds.length,
      syncedTransactionIds: alreadyPresentIds,
    };
  }

  const startRow = sheetState.nextRowIndex;
  const { rows, includedTransactionIds } = buildTransactionSheetRows(
    pending,
    products,
    startRow
  );

  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `'${TRX_TAB_TITLE}'!A:H`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk }),
      }
    );
  }

  if (sheetState.trxSheetId !== undefined && rows.length > 0) {
    const styleReqs = buildDataRowFormattingRequests({
      sheetId: sheetState.trxSheetId,
      startRow1Based: startRow,
      endRow1Based: startRow + rows.length - 1,
      kind: 'trx',
    });
    if (styleReqs.length > 0) {
      await sheetsFetch<unknown>(
        `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ requests: styleReqs }),
        }
      );
    }
  }

  return {
    appendedTransactionsCount: includedTransactionIds.length,
    appendedRowsCount: rows.length,
    skippedCount: alreadyPresentIds.length,
    syncedTransactionIds: [...alreadyPresentIds, ...includedTransactionIds],
  };
}

export async function syncProductsTabToSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  products: Product[];
}): Promise<void> {
  const { accessToken, spreadsheetId, products } = params;
  const info = await verifyAndEnsureSheetStructure({ accessToken, spreadsheetId });

  await sheetsFetch<unknown>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${PROD_TAB_TITLE}'!A5:Z`)}:clear`,
    accessToken,
    { method: 'POST', body: JSON.stringify({}) }
  );

  const prodRows = buildProductRows(products);
  if (prodRows.length > 0) {
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `'${PROD_TAB_TITLE}'!A5:E${4 + prodRows.length}`
      )}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: prodRows }),
      }
    );

    if (info.prodSheetId !== undefined) {
      const styleReqs = buildDataRowFormattingRequests({
        sheetId: info.prodSheetId,
        startRow1Based: 5,
        endRow1Based: 4 + prodRows.length,
        kind: 'prod',
      });
      await sheetsFetch<unknown>(
        `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ requests: styleReqs }),
        }
      );
    }
  }
}

export async function rebuildAllTransactionsInSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  transactions: Transaction[];
  products: Product[];
}): Promise<{ totalTransactions: number; totalRows: number }> {
  const { accessToken, spreadsheetId, transactions, products } = params;
  const info = await verifyAndEnsureSheetStructure({ accessToken, spreadsheetId });

  // Unmerge & reset old cell formats across A:Z on all 3 sheets so legacy columns I..M and navy rows disappear cleanly
  const resetRequests: Record<string, unknown>[] = [];
  [info.guideSheetId, info.trxSheetId, info.prodSheetId].forEach((sheetId) => {
    if (sheetId === undefined) return;
    resetRequests.push(
      {
        unmergeCells: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 20,
            startColumnIndex: 0,
            endColumnIndex: 20,
          },
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 0,
            endColumnIndex: 20,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: WHITE,
              textFormat: {
                foregroundColor: DARK_TEXT,
                bold: false,
                italic: false,
                fontSize: 10,
              },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat)',
        },
      }
    );
  });

  if (resetRequests.length > 0) {
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: resetRequests }),
      }
    );
  }

  await Promise.all([
    sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${GUIDE_TAB_TITLE}'!A1:Z`)}:clear`,
      accessToken,
      { method: 'POST', body: JSON.stringify({}) }
    ),
    sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${TRX_TAB_TITLE}'!A1:Z`)}:clear`,
      accessToken,
      { method: 'POST', body: JSON.stringify({}) }
    ),
    sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${PROD_TAB_TITLE}'!A1:Z`)}:clear`,
      accessToken,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  ]);

  const { rows, includedTransactionIds } = buildTransactionSheetRows(
    transactions,
    products,
    5
  );
  const prodRows = buildProductRows(products);

  const batchValues: { range: string; values: (string | number)[][] }[] = [
    { range: `'${GUIDE_TAB_TITLE}'!A1:D9`, values: GUIDE_HEADER_ROWS },
    { range: `'${TRX_TAB_TITLE}'!A1:H4`, values: TRX_HEADER_ROWS },
    { range: `'${PROD_TAB_TITLE}'!A1:E4`, values: PROD_HEADER_ROWS },
  ];
  if (prodRows.length > 0) {
    batchValues.push({
      range: `'${PROD_TAB_TITLE}'!A5:E${4 + prodRows.length}`,
      values: prodRows,
    });
  }

  await sheetsFetch<unknown>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: batchValues,
      }),
    }
  );

  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `'${TRX_TAB_TITLE}'!A:H`
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ values: chunk }),
      }
    );
  }

  const finalStyleRequests = [
    ...buildFormattingRequests({
      guideSheetId: info.guideSheetId,
      trxSheetId: info.trxSheetId,
      prodSheetId: info.prodSheetId,
    }),
    ...(info.trxSheetId !== undefined && rows.length > 0
      ? buildDataRowFormattingRequests({
          sheetId: info.trxSheetId,
          startRow1Based: 5,
          endRow1Based: 4 + rows.length,
          kind: 'trx',
        })
      : []),
    ...(info.prodSheetId !== undefined && prodRows.length > 0
      ? buildDataRowFormattingRequests({
          sheetId: info.prodSheetId,
          startRow1Based: 5,
          endRow1Based: 4 + prodRows.length,
          kind: 'prod',
        })
      : []),
  ];

  if (finalStyleRequests.length > 0) {
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: finalStyleRequests }),
      }
    );
  }

  return {
    totalTransactions: includedTransactionIds.length,
    totalRows: rows.length,
  };
}

