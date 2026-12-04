import ExcelJS from 'exceljs';
import { Product, Transaction } from '../types/pos';

function formatDmyDateOnly(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  const target = Number.isNaN(d.getTime()) ? new Date() : d;
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${day}/${m}/${y}`;
}

const NAVY_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1F3864' },
};

const CREAM_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFF2CC' },
};

const YELLOW_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFFF00' },
};

const THIN_CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD9E1F2' } },
  left: { style: 'thin', color: { argb: 'FFD9E1F2' } },
  bottom: { style: 'thin', color: { argb: 'FFD9E1F2' } },
  right: { style: 'thin', color: { argb: 'FFD9E1F2' } },
};

export interface ExportExcelOptions {
  transactions: Transaction[];
  products: Product[];
  fileName: string;
  storeName?: string;
}

export async function exportPosAccountingExcel({
  transactions,
  products,
  fileName,
  storeName,
}: ExportExcelOptions): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = storeName ? `${storeName} POS` : 'Kasir UMKM Cloud POS';
  workbook.created = new Date();

  // =========================================================
  // SHEET 1: PETUNJUK
  // =========================================================
  const guideSheet = workbook.addWorksheet('PETUNJUK', {
    views: [{ showGridLines: true }],
  });

  guideSheet.columns = [
    { width: 10 },
    { width: 28 },
    { width: 24 },
    { width: 28 },
  ];

  // Title A1:D1
  guideSheet.mergeCells('A1:D1');
  const guideTitle = guideSheet.getCell('A1');
  guideTitle.value = 'TEMPLATE BASIS DATA AKUNTANSI UMKM';
  guideTitle.fill = NAVY_FILL;
  guideTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  guideTitle.alignment = { horizontal: 'left', vertical: 'middle' };
  guideSheet.getRow(1).height = 26;

  // Apply yellow fill across A2:D9
  for (let r = 2; r <= 9; r++) {
    for (let c = 1; c <= 4; c++) {
      const cell = guideSheet.getCell(r, c);
      cell.fill = YELLOW_FILL;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
    }
  }

  guideSheet.getRow(2).height = 14;

  guideSheet.mergeCells('A3:D3');
  const howToCell = guideSheet.getCell('A3');
  howToCell.value = 'Cara menggunakan';
  howToCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1F3864' } };
  howToCell.alignment = { horizontal: 'left', vertical: 'middle' };
  guideSheet.getRow(3).height = 20;

  const guideSteps: { num: number; text: string; height: number }[] = [
    {
      num: 1,
      text: 'Data otomatis terisi jika diekspor dari web aplikasi kasir.',
      height: 22,
    },
    {
      num: 2,
      text: 'Data satu transaksi boleh terdiri dari beberapa baris jika pembeli membeli beberapa jenis produk. Ulangi id_transaksi, tanggal, dan cara_bayar; bedakan id_produk, kuantitas, dan harga satuan.',
      height: 48,
    },
    {
      num: 3,
      text: 'Tanggal ditulis dengan format tanggal yang konsisten (contoh: 2026-01-02).',
      height: 24,
    },
    {
      num: 4,
      text: 'Data kasir dan daftar menu produk otomatis tersimpan pada sheet tbl_transaksi dan tbl_produk.',
      height: 24,
    },
  ];

  guideSteps.forEach((step, idx) => {
    const rowIdx = 4 + idx;
    const numCell = guideSheet.getCell(rowIdx, 1);
    numCell.value = step.num;
    numCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
    numCell.alignment = { horizontal: 'center', vertical: 'middle' };

    guideSheet.mergeCells(rowIdx, 2, rowIdx, 4);
    const textCell = guideSheet.getCell(rowIdx, 2);
    textCell.value = step.text;
    textCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
    textCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    guideSheet.getRow(rowIdx).height = step.height;
  });

  guideSheet.mergeCells('A8:D8');
  const exampleHeader = guideSheet.getCell('A8');
  exampleHeader.value = 'Contoh pembelian 2 produk';
  exampleHeader.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1F3864' } };
  exampleHeader.alignment = { horizontal: 'left', vertical: 'middle' };
  guideSheet.getRow(8).height = 20;

  guideSheet.mergeCells('A9:D9');
  const exampleBody = guideSheet.getCell('A9');
  exampleBody.value =
    'TRX-001 = 1 pembelian: 2 Produk A (Rp10.000) + 1 Produk B (Rp7.000) = total transaksi Rp17.000.';
  exampleBody.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
  exampleBody.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  guideSheet.getRow(9).height = 34;

  // =========================================================
  // SHEET 2: tbl_transaksi
  // =========================================================
  const trxSheet = workbook.addWorksheet('tbl_transaksi', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
  });

  trxSheet.columns = [
    { width: 16 }, // id_transaksi
    { width: 14 }, // tanggal
    { width: 16 }, // id_produk
    { width: 12 }, // kuantitas
    { width: 16 }, // harga_satuan
    { width: 16 }, // nilai
    { width: 14 }, // cara_bayar
    { width: 12 }, // sesi
  ];

  trxSheet.mergeCells('A1:H1');
  const trxTitle = trxSheet.getCell('A1');
  trxTitle.value = 'Data transaksi penjualan';
  trxTitle.fill = NAVY_FILL;
  trxTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  trxTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  trxSheet.getRow(1).height = 26;

  trxSheet.mergeCells('A2:H2');
  const trxSub = trxSheet.getCell('A2');
  trxSub.value =
    'Satu baris untuk setiap jenis produk dalam transaksi. Jika satu pembeli membeli 2 produk berbeda, gunakan id_transaksi yang sama pada 2 baris.';
  trxSub.fill = CREAM_FILL;
  trxSub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  trxSub.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  trxSheet.getRow(2).height = 38;

  trxSheet.getRow(3).height = 12;

  const trxHeaders = [
    'id_transaksi',
    'tanggal',
    'id_produk',
    'kuantitas',
    'harga_satuan',
    'nilai',
    'cara_bayar',
    'sesi',
  ];
  const trxHeaderRow = trxSheet.getRow(4);
  trxHeaderRow.height = 24;
  trxHeaders.forEach((h, idx) => {
    const cell = trxHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = NAVY_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_CELL_BORDER;
  });

  const productSkuMap = new Map<string, string>();
  products.forEach((p) => {
    productSkuMap.set(p.id, p.sku || p.id);
  });

  const chronologicalTrx = [...transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  let trxRowIndex = 5;
  chronologicalTrx.forEach((trx) => {
    const dateStr = formatDmyDateOnly(trx.timestamp);
    const paymentLabel = trx.method === 'cash' ? 'Cash' : 'Qris';
    const sessionLabel = trx.relativeTimeLabel || 'Sesi 1';
    const isLegacy =
      trx.code === '-' || trx.items.every((i) => i.productId === '-' || i.qty <= 0);

    if (isLegacy) {
      const row = trxSheet.getRow(trxRowIndex);
      row.height = 20;

      row.getCell(1).value = '-';
      row.getCell(2).value = dateStr;
      row.getCell(3).value = '-';
      row.getCell(4).value = '-';
      row.getCell(5).value = '-';
      row.getCell(6).value = trx.total;
      row.getCell(7).value = paymentLabel;
      row.getCell(8).value = sessionLabel;

      row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(6).numFmt = '"Rp "#,##0';
      row.getCell(7).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };

      for (let c = 1; c <= 8; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        cell.border = THIN_CELL_BORDER;
        if (trxRowIndex % 2 === 0) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' },
          };
        }
      }

      trxRowIndex++;
      return;
    }

    trx.items.forEach((item) => {
      const row = trxSheet.getRow(trxRowIndex);
      row.height = 20;
      const prodCode = productSkuMap.get(item.productId) || item.productId;

      row.getCell(1).value = trx.code;
      row.getCell(2).value = dateStr;
      row.getCell(3).value = prodCode;
      row.getCell(4).value = item.qty;
      row.getCell(5).value = item.price;
      row.getCell(6).value = {
        formula: `D${trxRowIndex}*E${trxRowIndex}`,
        result: item.qty * item.price,
      };
      row.getCell(7).value = paymentLabel;
      row.getCell(8).value = sessionLabel;

      row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(4).numFmt = '#,##0';
      row.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(5).numFmt = '"Rp "#,##0';
      row.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(6).numFmt = '"Rp "#,##0';
      row.getCell(7).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };

      for (let c = 1; c <= 8; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        cell.border = THIN_CELL_BORDER;
        if (trxRowIndex % 2 === 0) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' },
          };
        }
      }

      trxRowIndex++;
    });
  });

  trxSheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, trxRowIndex - 1), column: 8 },
  };

  // =========================================================
  // SHEET 3: tbl_produk
  // =========================================================
  const prodSheet = workbook.addWorksheet('tbl_produk', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
  });

  prodSheet.columns = [
    { width: 16 }, // id_produk
    { width: 28 }, // nama
    { width: 18 }, // kategori
    { width: 16 }, // harga_jual
    { width: 16 }, // harga_pokok
  ];

  prodSheet.mergeCells('A1:E1');
  const prodTitle = prodSheet.getCell('A1');
  prodTitle.value = 'Daftar produk atau jasa';
  prodTitle.fill = NAVY_FILL;
  prodTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  prodTitle.alignment = { horizontal: 'left', vertical: 'middle' };
  prodSheet.getRow(1).height = 26;

  prodSheet.mergeCells('A2:E2');
  const prodSub = prodSheet.getCell('A2');
  prodSub.value =
    'Daftar produk atau jasa UMKM. Satu produk memiliki satu id_produk yang digunakan pada lembar transaksi.';
  prodSub.fill = CREAM_FILL;
  prodSub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF334155' } };
  prodSub.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  prodSheet.getRow(2).height = 30;

  prodSheet.getRow(3).height = 12;

  const prodHeaders = ['id_produk', 'nama', 'kategori', 'harga_jual', 'harga_pokok'];
  const prodHeaderRow = prodSheet.getRow(4);
  prodHeaderRow.height = 24;
  prodHeaders.forEach((h, idx) => {
    const cell = prodHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = NAVY_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_CELL_BORDER;
  });

  let prodRowIndex = 5;
  products.forEach((product) => {
    const row = prodSheet.getRow(prodRowIndex);
    row.height = 20;

    row.getCell(1).value = product.sku || product.id;
    row.getCell(2).value = product.name;
    row.getCell(3).value = product.categoryLabel || 'Produk';
    row.getCell(4).value = product.price;
    row.getCell(5).value = product.hpp;

    row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
    row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
    row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle' };
    row.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
    row.getCell(4).numFmt = '"Rp "#,##0';
    row.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
    row.getCell(5).numFmt = '"Rp "#,##0';

    for (let c = 1; c <= 5; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.border = THIN_CELL_BORDER;
      if (prodRowIndex % 2 === 0) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
    }

    prodRowIndex++;
  });

  prodSheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, prodRowIndex - 1), column: 5 },
  };

  // Write buffer and trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
