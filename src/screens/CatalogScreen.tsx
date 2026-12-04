import React, { useMemo, useRef, useState } from 'react';
import { AppImage } from '../components/AppImage';
import { usePos } from '../context/PosContext';
import { formatRupiah, IMG_CIRENG_ORI_POS } from '../data/seedData';
import { Product, ProductCategory } from '../types/pos';
import { readImageFileAsDataUrl } from '../utils/imageUpload';
import {
  buildLowStockWhatsAppMessage,
  buildLowStockWhatsAppUrl,
  openExternalLink,
} from '../utils/whatsappShare';

export const CatalogScreen: React.FC = () => {
  const {
    isOwnerAccount,
    isLegacyCirengStore,
    products,
    addProduct,
    updateProduct,
    deleteProduct,
    adjustStock,
    lowStockProducts,
    settings,
    showToast,
  } = usePos();

  const [searchQuery, setSearchQuery] = useState('');

  // Stock stepper modal state
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [pendingStock, setPendingStock] = useState(0);

  // Add / Edit Product modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState<ProductCategory>('umum');
  const [formPrice, setFormPrice] = useState('0');
  const [formHpp, setFormHpp] = useState('0');
  const [formStock, setFormStock] = useState('0');
  const [formMinStock, setFormMinStock] = useState('0');
  const [formUnit, setFormUnit] = useState('pack');
  const [formImageUrl, setFormImageUrl] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Delete confirmation modal
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery]);

  const valuation = useMemo(() => {
    return products.reduce(
      (acc, p) => ({
        hppTotal: acc.hppTotal + p.hpp * p.stock,
        revenueTotal: acc.revenueTotal + p.price * p.stock,
      }),
      { hppTotal: 0, revenueTotal: 0 }
    );
  }, [products]);

  const openStockStepper = (product: Product) => {
    setStockModalProduct(product);
    setPendingStock(product.stock);
  };

  const openAddModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormSku(
      isLegacyCirengStore
        ? `SKU-CR${String(products.length + 1).padStart(2, '0')}`
        : `SKU-${String(products.length + 1).padStart(3, '0')}`
    );
    setFormDesc('');
    setFormCategory('umum');
    setFormPrice('0');
    setFormHpp('0');
    setFormStock('0');
    setFormMinStock('0');
    setFormUnit('pack');
    setFormImageUrl('');
    setEditModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormSku(p.sku);
    setFormDesc(p.shortDesc);
    setFormCategory(p.category);
    setFormPrice(String(p.price));
    setFormHpp(String(p.hpp));
    setFormStock(String(p.stock));
    setFormMinStock(String(p.minStock));
    setFormUnit(p.unit);
    setFormImageUrl(p.imageUrl);
    setEditModalOpen(true);
  };

  const handleProductPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 640, 0.82);
      setFormImageUrl(dataUrl);
      showToast('Foto produk berhasil diambil dari galeri.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memuat foto produk.',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const categoryLabelMap: Record<ProductCategory, string> = {
      goreng: 'Cireng Goreng',
      isi: 'Aneka Isi',
      frozen: 'Cireng Frozen',
      saus: 'Topping & Saus',
      makanan: 'Makanan',
      minuman: 'Minuman',
      snack: 'Snack & Camilan',
      paket: 'Paket Bundling',
      jasa: 'Jasa / Layanan',
      umum: 'Produk Umum',
    };
    const parsedPrice = Math.max(0, Number(formPrice) || 0);
    const parsedHpp = Math.max(0, Number(formHpp) || 0);
    const parsedStock = Math.max(0, Number(formStock) || 0);
    const parsedMinStock = Math.max(0, Number(formMinStock) || 0);

    if (editingProduct) {
      updateProduct({
        ...editingProduct,
        name: formName.trim() || editingProduct.name,
        sku: formSku.trim() || editingProduct.sku,
        shortDesc: formDesc.trim() || editingProduct.shortDesc,
        category: formCategory,
        categoryLabel: categoryLabelMap[formCategory] || 'Produk Umum',
        price: parsedPrice,
        hpp: parsedHpp,
        stock: parsedStock,
        minStock: parsedMinStock,
        unit: formUnit.trim() || 'pack',
        imageUrl: formImageUrl || editingProduct.imageUrl,
      });
    } else {
      addProduct({
        sku: formSku.trim() || `SKU-NEW`,
        name: formName.trim() || 'Produk Baru',
        shortDesc: formDesc.trim() || `Produk ${settings.storeName}`,
        category: formCategory,
        categoryLabel: categoryLabelMap[formCategory] || 'Produk Umum',
        price: parsedPrice,
        hpp: parsedHpp,
        stock: parsedStock,
        unit: formUnit.trim() || 'pack',
        minStock: parsedMinStock,
        imageUrl: formImageUrl || (isLegacyCirengStore ? IMG_CIRENG_ORI_POS : ''),
      });
    }
    setEditModalOpen(false);
  };

  const handleSendLowStockToWhatsApp = async () => {
    if (lowStockProducts.length === 0) return;
    const msg = buildLowStockWhatsAppMessage(lowStockProducts, settings);
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      // ignore clipboard errors
    }
    openExternalLink(buildLowStockWhatsAppUrl(lowStockProducts, settings));
    showToast('Daftar stok menipis dibuka di WhatsApp!', 'success');
  };

  return (
    <div className="flex flex-col w-full pb-8">
      {/* Content Header Area */}
      <div className="px-4 pt-3 pb-3 bg-surface">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-[20px] font-bold text-on-surface truncate">
              Manajemen Produk
            </h1>
            <span className="text-xs font-semibold text-primary whitespace-nowrap tabular-nums">
              · {products.length} Aktif
            </span>
          </div>
          {isOwnerAccount && (
            <button
              type="button"
              onClick={openAddModal}
              className="h-10 px-3.5 bg-primary text-on-primary rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md hover:bg-primary-container transition-all shrink-0 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]">add_circle</span>
              <span>Tambah</span>
            </button>
          )}
        </div>
        <p className="text-xs text-on-surface-variant">
          Kelola ketersediaan stok, harga jual, dan modal etalase cabang
        </p>
      </div>

      {/* Search Bar */}
      <div className="px-4 py-2.5 bg-surface/95 backdrop-blur-md sticky top-16 z-30 shadow-[0_4px_12px_-6px_rgba(17,28,45,0.08)]">
        <div className="relative w-full">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama produk, SKU..."
            className="w-full h-12 pl-11 pr-10 bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant/60 rounded-xl text-sm shadow-[0_2px_8px_-2px_rgba(30,41,59,0.06)] focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Hapus Pencarian"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-[18px]">cancel</span>
            </button>
          )}
        </div>
      </div>

      {/* Product List Grid */}
      <div className="px-4 py-4">
        {filteredProducts.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-10 text-center shadow-xs">
            <span className="material-symbols-outlined text-4xl text-on-surface-variant/50 mb-2">
              inventory_2
            </span>
            <p className="text-sm font-bold text-on-surface">
              {products.length === 0 ? 'Belum ada produk' : 'Tidak ada produk cocok'}
            </p>
            <p className="text-xs text-on-surface-variant mt-1">
              {products.length === 0
                ? 'Klik tombol Tambah di atas untuk menambahkan produk pertama Anda.'
                : 'Tambahkan varian produk baru atau ubah kata kunci pencarian.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredProducts.map((product) => {
              const isLowStock = product.stock <= product.minStock;
              const isOutOfStock = product.stock === 0;
              const marginPct =
                product.price > 0
                  ? Math.round(((product.price - product.hpp) / product.price) * 100)
                  : 0;

              return (
                <div
                  key={product.id}
                  className="group bg-surface-container-lowest rounded-2xl p-3.5 shadow-[0_2px_10px_-2px_rgba(30,41,59,0.06)] hover:shadow-md transition-shadow flex flex-col justify-between"
                >
                  <div className="flex gap-3">
                    <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-surface-container-low shrink-0">
                      <AppImage
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-1 right-1 bg-inverse-surface/85 text-inverse-on-surface text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md">
                        {product.sku}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <h2 className="text-sm sm:text-base font-bold text-on-surface truncate leading-snug">
                            {product.name}
                          </h2>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              isOutOfStock
                                ? 'text-error'
                                : isLowStock
                                  ? 'text-secondary'
                                  : 'text-tertiary'
                            }`}
                          >
                            {isOutOfStock
                              ? 'Habis'
                              : isLowStock
                                ? 'Stok Menipis'
                                : 'Tersedia'}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-on-surface-variant flex items-center gap-1.5 mt-0.5 tabular-nums">
                          <span>{product.categoryLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className={isLowStock ? 'text-secondary font-bold' : 'text-tertiary font-bold'}>
                            Stok: {product.stock} {product.unit}
                          </span>
                        </p>
                      </div>

                      <div className="mt-2 bg-surface-container-low/70 rounded-xl px-2.5 py-1.5 flex items-center justify-between tabular-nums">
                        <div>
                          <span className="text-[11px] text-on-surface-variant block">
                            Jual / Pcs
                          </span>
                          <span className="text-base text-primary font-bold">
                            {formatRupiah(product.price)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-on-surface-variant block">
                            HPP: {formatRupiah(product.hpp)}
                          </span>
                          <span className="text-[11px] text-tertiary font-bold">
                            Margin +{marginPct}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Quick Action Toolbar */}
                  <div className="mt-3 pt-2.5 flex items-center justify-between border-t border-surface-container-high/50">
                    <button
                      type="button"
                      onClick={() => openStockStepper(product)}
                      className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        isLowStock
                          ? 'bg-secondary-fixed/60 hover:bg-secondary-fixed text-on-secondary-fixed-variant'
                          : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-[16px] ${
                          isLowStock ? 'text-secondary' : 'text-primary'
                        }`}
                      >
                        {isLowStock ? 'notification_important' : 'inventory'}
                      </span>
                      <span>{isLowStock ? 'Restock Segera' : 'Ubah Stok'}</span>
                    </button>

                    {isOwnerAccount && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          title="Edit Produk"
                          onClick={() => openEditModal(product)}
                          className="w-9 h-9 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                        >
                          <span className="material-symbols-outlined text-[18px]">edit</span>
                        </button>
                        <button
                          type="button"
                          title="Hapus Produk"
                          onClick={() => setDeletingProduct(product)}
                          className="w-9 h-9 rounded-lg bg-error-container/40 hover:bg-error-container text-error flex items-center justify-center transition-colors"
                        >
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Stat & Stock Valuation Bar */}
      <div className="px-4 pb-4">
        <div className="bg-surface-container-low rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2 gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  account_balance_wallet
                </span>
              </span>
              <div>
                <div className="text-[11px] font-semibold text-on-surface-variant">
                  Total Nilai HPP Etalase
                </div>
                <div className="text-lg text-on-surface font-extrabold tabular-nums">
                  {formatRupiah(valuation.hppTotal)}
                </div>
              </div>
            </div>
            <div className="text-right tabular-nums">
              <span className="text-[11px] font-semibold text-on-surface-variant block">
                Potensi Omzet
              </span>
              <span className="text-sm text-tertiary font-bold">
                {formatRupiah(valuation.revenueTotal)}
              </span>
            </div>
          </div>

          {lowStockProducts.length > 0 && (
            <div className="mt-2 bg-secondary-fixed/50 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="material-symbols-outlined text-secondary text-[20px] shrink-0">
                  warning
                </span>
                <span className="text-xs text-on-secondary-fixed-variant truncate">
                  <strong>{lowStockProducts.length} Produk</strong> mencapai batas minimum stok (
                  {lowStockProducts[0].name})
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleSendLowStockToWhatsApp}
                  className="px-3 py-1.5 rounded-lg bg-tertiary text-on-tertiary text-xs font-bold hover:opacity-90 flex items-center gap-1 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[15px]">share</span>
                  <span>Kirim ke WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => openStockStepper(lowStockProducts[0])}
                  className="px-3 py-1.5 rounded-lg bg-secondary text-on-secondary text-xs font-bold hover:opacity-90 whitespace-nowrap"
                >
                  PO Stok
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Quick Modal: Stock Stepper */}
      {stockModalProduct && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={() => setStockModalProduct(null)}
        >
          <div
            className="w-full max-w-lg bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-surface-container-highest rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-2">
              <div>
                <span className="text-[11px] text-primary font-bold">Penyesuaian Cepat</span>
                <h3 className="text-lg font-bold text-on-surface">
                  {stockModalProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStockModalProduct(null)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="my-4 p-4 bg-surface-container-low rounded-2xl flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPendingStock((s) => Math.max(0, s - 1))}
                className="w-12 h-12 rounded-xl bg-surface-container-lowest text-on-surface shadow-sm text-2xl font-bold flex items-center justify-center active:scale-95 transition-transform"
              >
                -
              </button>
              <div className="text-center">
                <span className="text-3xl text-on-surface font-extrabold tabular-nums">
                  {pendingStock}
                </span>
                <span className="block text-[11px] font-semibold text-on-surface-variant capitalize">
                  Satuan {stockModalProduct.unit}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPendingStock((s) => s + 1)}
                className="w-12 h-12 rounded-xl bg-surface-container-lowest text-on-surface shadow-sm text-2xl font-bold flex items-center justify-center active:scale-95 transition-transform"
              >
                +
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-4">
              {[10, 25, 50].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setPendingStock((s) => s + amt)}
                  className="py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface tabular-nums"
                >
                  +{amt} {stockModalProduct.unit}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                adjustStock(stockModalProduct.id, pendingStock);
                setStockModalProduct(null);
              }}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold shadow-md hover:bg-primary-container transition-colors"
            >
              Simpan Perubahan Stok
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {editModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-surface-container-lowest rounded-3xl p-5 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-on-surface">
                {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-3">
              {/* Foto Produk dari Galeri */}
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1.5">
                  Foto Produk
                </label>
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-surface-container-low">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-surface-container shrink-0">
                    <AppImage
                      src={formImageUrl || (isLegacyCirengStore ? IMG_CIRENG_ORI_POS : '')}
                      alt={formName || 'Preview Foto Produk'}
                      className="w-full h-full object-cover"
                      fallbackIcon="add_a_photo"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleProductPhotoPick}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="h-9 px-3 rounded-lg bg-surface-container-lowest text-primary text-xs font-bold shadow-xs hover:bg-primary hover:text-on-primary transition-colors inline-flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[16px]">photo_library</span>
                      <span>Pilih Foto dari Galeri</span>
                    </button>
                    {formImageUrl && (
                      <button
                        type="button"
                        onClick={() => setFormImageUrl('')}
                        className="ml-2 text-[11px] font-semibold text-error hover:underline"
                      >
                        Reset
                      </button>
                    )}
                    <p className="text-[11px] text-on-surface-variant">
                      Ambil foto menu langsung dari galeri perangkat.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Nama Produk
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={isLegacyCirengStore ? 'Contoh: Cireng Mercon Spesial' : 'Contoh: Menu Spesial'}
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Kode SKU
                  </label>
                  <input
                    type="text"
                    required
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm font-mono outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Kategori
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ProductCategory)}
                    className="w-full h-11 px-3 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                  >
                    {(isLegacyCirengStore ||
                      ['goreng', 'isi', 'frozen', 'saus'].includes(formCategory)) && (
                      <>
                        <option value="goreng">Cireng Goreng</option>
                        <option value="isi">Aneka Isi</option>
                        <option value="frozen">Cireng Frozen</option>
                        <option value="saus">Topping &amp; Saus</option>
                      </>
                    )}
                    <option value="umum">Produk Umum</option>
                    <option value="makanan">Makanan</option>
                    <option value="minuman">Minuman</option>
                    <option value="snack">Snack &amp; Camilan</option>
                    <option value="paket">Paket Bundling</option>
                    <option value="jasa">Jasa / Layanan</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    HPP / Modal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formHpp}
                    onChange={(e) => setFormHpp(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Stok Awal
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1">
                    Satuan
                  </label>
                  <input
                    type="text"
                    required
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="pack / porsi"
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
              <div className="bg-secondary-fixed/35 rounded-xl p-3 space-y-1.5">
                <label className="text-xs font-semibold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-secondary text-[17px]">
                    notification_important
                  </span>
                  <span>Peringatan Stok (Batas Minimum)</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    required
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(e.target.value)}
                    className="w-28 h-10 px-3 rounded-lg bg-surface-container-lowest text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-primary"
                  />
                  <span className="text-xs font-semibold text-on-surface-variant">
                    {formUnit || 'pcs'}
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  Peringatan muncul otomatis jika stok tersisa &le;{' '}
                  <strong className="text-on-surface tabular-nums">
                    {Math.max(0, Number(formMinStock) || 0)} {formUnit || 'pcs'}
                  </strong>
                  .
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold text-on-surface block mb-1">
                  Deskripsi Singkat
                </label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Rasa gurih & renyah..."
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="flex-1 h-11 rounded-xl bg-surface-container text-on-surface text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container"
                >
                  Simpan Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingProduct && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeletingProduct(null)}
        >
          <div
            className="w-full max-w-xs bg-surface-container-lowest rounded-3xl p-5 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-error-container text-error flex items-center justify-center mx-auto mb-3">
              <span className="material-symbols-outlined text-[24px]">delete_forever</span>
            </div>
            <h3 className="text-base font-bold text-on-surface">Hapus Produk?</h3>
            <p className="text-xs text-on-surface-variant mt-1 mb-4">
              Produk <strong>{deletingProduct.name}</strong> akan dihapus permanen dari daftar etalase.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                className="flex-1 h-10 rounded-xl bg-surface-container text-on-surface text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteProduct(deletingProduct.id);
                  setDeletingProduct(null);
                }}
                className="flex-1 h-10 rounded-xl bg-error text-on-error text-xs font-bold"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
