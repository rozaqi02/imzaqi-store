import React, { useMemo } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import EmptyState from "../../../components/EmptyState";
import Modal from "../../../components/Modal";
import { formatIDR } from "../../../lib/format";
import { isOutOfStock, isThinStock } from "../adminPerf";
import { CATEGORY_OPTIONS, prettyCategory } from "../adminUtils";

export default function ProductsPane({
  products,
  allVariants,
  filteredProducts,
  criticalStockProductIds,
  productQuery,
  setProductQuery,
  productStockFilter,
  setProductStockFilter,
  visibleProductsCount,
  setVisibleProductsCount,
  selectedProductId,
  setSelectedProductId,
  selectedProduct,
  selectedVariants,
  productForm,
  setProductForm,
  variantCosts,
  bucketIcons,
  onOpenLowStockProducts,
  onOpenCreateProduct,
  onSaveProduct,
  onDeleteProduct,
  onUploadProductIcon,
  onOpenCreateVariant,
  onOpenEditVariant,
  onDeleteVariant,
  // Modals
  productModalOpen,
  setProductModalOpen,
  newProduct,
  setNewProduct,
  onUploadNewProductIcon,
  onCreateProduct,
  variantModalOpen,
  setVariantModalOpen,
  variantMode,
  variantForm,
  setVariantForm,
  onSaveVariant,
}) {
  const isProductDirty = useMemo(() => {
    if (!selectedProduct || !productForm) return false;
    return (
      String(productForm.name || "") !== String(selectedProduct.name || "") ||
      String(productForm.slug || "") !== String(selectedProduct.slug || "") ||
      String(productForm.category || "other") !== String(selectedProduct.category || "other") ||
      String(productForm.description || "") !== String(selectedProduct.description || "") ||
      String(productForm.icon_url || "") !== String(selectedProduct.icon_url || "") ||
      Number(productForm.sort_order ?? 100) !== Number(selectedProduct.sort_order ?? 100)
    );
  }, [productForm, selectedProduct]);

  return (
    <>
      <div className={`admin-products admin-workspacePane${selectedProductId ? " has-selection" : ""}`}>
        <div className="admin-panel admin-products-list">
          <div className="admin-panel-head">
            <div className="admin-panel-title">Katalog Produk</div>
            <button className="btn btn-sm btn-primary" type="button" onClick={onOpenCreateProduct}>
              <Plus size={14} aria-hidden="true" />
              <span>Tambah Produk</span>
            </button>
          </div>

          <div className="admin-panel-body admin-panel-body--scroll">
            <div className="admin-stickyTools">
              <input
                className="input"
                type="search"
                placeholder="Cari produk..."
                aria-label="Cari produk"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
              />
              <div className="admin-inlineStats" aria-label="Ringkasan katalog">
                <span>
                  <strong>{products.length}</strong> produk
                </span>
                <span>
                  <strong>{allVariants.length}</strong> varian
                </span>
                {criticalStockProductIds.size > 0 ? (
                  <button
                    type="button"
                    aria-pressed={productStockFilter === "low"}
                    className={`admin-inlineStatChip is-warn${productStockFilter === "low" ? " is-active" : ""}`}
                    onClick={() => {
                      if (productStockFilter === "low") {
                        setProductStockFilter("all");
                      } else {
                        onOpenLowStockProducts();
                      }
                    }}
                  >
                    <strong>{criticalStockProductIds.size}</strong> stok kritis
                  </button>
                ) : null}
              </div>
              {productStockFilter === "low" ? (
                <div className="admin-filterBanner is-warn" role="status">
                  <span>Menampilkan produk dengan varian habis (0) atau tipis (1–3)</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setProductStockFilter("all")}
                  >
                    Tampilkan semua
                  </button>
                </div>
              ) : null}
            </div>

            <div className="admin-list admin-list--dense">
              {(filteredProducts || []).slice(0, visibleProductsCount).map((p) => {
                const vars = p.product_variants || [];
                const outCount = vars.filter((v) => v?.is_active && isOutOfStock(v?.stock)).length;
                const thinCount = vars.filter((v) => v?.is_active && isThinStock(v?.stock)).length;
                const soldTotal = vars.reduce((sum, v) => sum + Number(v?.sold_count || 0), 0);
                const pillTone = outCount > 0 ? "danger" : thinCount > 0 ? "warn" : p.is_active ? "on" : "off";
                const pillText =
                  outCount > 0 ? "Habis" : thinCount > 0 ? "Tipis" : p.is_active ? "Aktif" : "Off";

                return (
                  <button
                    key={p.id}
                    className={"admin-product-row " + (p.id === selectedProductId ? "active" : "")}
                    onClick={() => setSelectedProductId(p.id)}
                    type="button"
                  >
                    <div className="admin-product-row-left">
                      {p.icon_url ? (
                        <img className="admin-product-icon" src={p.icon_url} alt={p.name} />
                      ) : (
                        <div className="admin-product-icon admin-product-icon-fallback">
                          {String(p.name || "P").slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="admin-product-name">{p.name}</div>
                        <div className="admin-product-sub">
                          {prettyCategory(p.category)}
                          {soldTotal > 0 ? ` · ${soldTotal} terjual` : ""}
                          {outCount > 0 ? ` · ${outCount} habis` : ""}
                          {thinCount > 0 ? ` · ${thinCount} tipis` : ""}
                        </div>
                      </div>
                    </div>

                    <div className={`admin-product-pill ${pillTone}`} title={pillText}>
                      {pillText}
                    </div>
                  </button>
                );
              })}

              {visibleProductsCount < filteredProducts.length ? (
                <div className="admin-loadMore">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setVisibleProductsCount((prev) => prev + 20)}
                  >
                    Muat Lebih Banyak
                  </button>
                </div>
              ) : null}

              {filteredProducts.length === 0 ? (
                <div className="admin-emptyInline" style={{ padding: "18px 8px" }}>
                  {productStockFilter === "low"
                    ? "Tidak ada produk dengan stok habis atau menipis."
                    : "Produk tidak ditemukan."}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="admin-panel admin-products-editor">
          {!selectedProduct || !productForm ? (
            <div className="admin-panel-body admin-panel-body--scroll admin-products-editorEmpty">
              <EmptyState
                icon="?"
                title="Pilih produk"
                description="Ketuk produk di daftar untuk mengedit detail, varian, stok, HPP, dan masa aktif."
              />
            </div>
          ) : (
            <>
              <div className="admin-productsEditorChrome">
                <button
                  type="button"
                  className="admin-mobileBack"
                  onClick={() => setSelectedProductId("")}
                  aria-label="Kembali ke daftar produk"
                >
                  <ArrowLeft size={16} strokeWidth={2.25} aria-hidden="true" />
                  <span>Kembali</span>
                </button>
                <div className="admin-panel-head admin-panel-head--split admin-productsEditorHead">
                  <div className="admin-panel-headMain">
                    <div className="admin-panel-title">
                      {selectedProduct.name || "Detail Produk"}
                      {isProductDirty ? <span className="admin-dirtyBadge">Belum disimpan</span> : null}
                    </div>
                    <div className="admin-panel-sub">
                      Terjual <b>{selectedVariants.reduce((sum, v) => sum + Number(v?.sold_count || 0), 0)}</b>
                    </div>
                  </div>
                  <div className="admin-head-actions admin-panel-headActions">
                    <a
                      className="btn btn-ghost btn-sm"
                      href={`/produk/${selectedProduct.slug}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Preview
                    </a>
                    <button
                      className="btn btn-danger btn-sm"
                      type="button"
                      onClick={() => onDeleteProduct(selectedProduct.id)}
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              </div>

              <div className="admin-panel-body admin-panel-body--scroll">
                <div className="admin-form-grid">
                  <label className="admin-field">
                    <span>Nama</span>
                    <input
                      className="input"
                      value={productForm.name}
                      onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
                    />
                  </label>

                  <label className="admin-field">
                    <span>Slug</span>
                    <input
                      className="input"
                      value={productForm.slug}
                      onChange={(e) => setProductForm((p) => ({ ...p, slug: e.target.value }))}
                    />
                  </label>

                  <label className="admin-field">
                    <span>Kategori</span>
                    <select
                      className="input"
                      value={productForm.category}
                      onChange={(e) => setProductForm((p) => ({ ...p, category: e.target.value }))}
                    >
                      {CATEGORY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="admin-field">
                    <span>Urutan tampil</span>
                    <input
                      className="input"
                      type="number"
                      value={productForm.sort_order}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, sort_order: Number(e.target.value) }))
                      }
                    />
                  </label>

                  <label className="admin-field admin-field-full">
                    <span>Deskripsi Produk</span>
                    <textarea
                      className="input admin-textarea"
                      value={productForm.description}
                      onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
                      rows={4}
                      placeholder="Deskripsi singkat untuk halaman detail"
                    />
                  </label>

                  <div className="admin-field admin-field-full">
                    <span>Ikon</span>
                    <div className="admin-icon-row">
                      {productForm.icon_url ? (
                        <img className="admin-icon-preview" src={productForm.icon_url} alt="preview" />
                      ) : (
                        <div className="admin-icon-preview admin-icon-fallback">No Icon</div>
                      )}
                      <div className="admin-icon-actions">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => onUploadProductIcon(e.target.files?.[0])}
                        />
                        <div className="hint subtle">Upload .jpg/.png/.webp (bucket: {bucketIcons})</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="admin-form-actions">
                  <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={!isProductDirty}
                    onClick={() => {
                      setProductForm({
                        id: selectedProduct.id,
                        name: selectedProduct.name || "",
                        slug: selectedProduct.slug || "",
                        category: selectedProduct.category || "other",
                        description: selectedProduct.description || "",
                        icon_url: selectedProduct.icon_url || "",
                        is_active: !!selectedProduct.is_active,
                        sort_order: Number.isFinite(selectedProduct.sort_order)
                          ? selectedProduct.sort_order
                          : 100,
                      });
                    }}
                    title="Buang perubahan yang belum disimpan"
                  >
                    Batalkan edit
                  </button>
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={onSaveProduct}
                  >
                    {isProductDirty ? "Simpan Perubahan" : "Simpan Produk"}
                  </button>
                </div>

                <div className="admin-dividerSoft" style={{ margin: "18px 0" }} />

                <div className="admin-panel-head admin-panel-head--inline">
                  <div className="admin-panel-title">Varian & Paket Harga</div>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={onOpenCreateVariant}
                    type="button"
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Tambah Paket</span>
                  </button>
                </div>

                <div className="admin-variants">
                  {selectedVariants.length === 0 ? (
                    <EmptyState
                      icon="?"
                      title="Belum ada paket"
                      description="Klik Tambah Paket untuk menambahkan harga, stok, HPP, dan masa aktif."
                    />
                  ) : (
                    selectedVariants.map((v) => {
                      const cost = Number(variantCosts?.[v.id] || 0);
                      const margin =
                        cost > 0 && Number(v.price_idr || 0) > 0
                          ? Math.round(((Number(v.price_idr) - cost) / Number(v.price_idr)) * 100)
                          : null;
                      const out = isOutOfStock(v.stock);
                      const low = isThinStock(v.stock);
                      return (
                        <div key={v.id} className="admin-variant-row">
                          <div className="admin-variant-main">
                            <div className="admin-variant-titleRow">
                              <span className="admin-variant-title">{v.name}</span>
                              {out ? (
                                <span className="admin-stockBadge is-out">Habis</span>
                              ) : low ? (
                                <span className="admin-stockBadge is-low">Sisa {v.stock}</span>
                              ) : null}
                            </div>
                            <div className="admin-variant-sub">
                              {v.duration_label} · <b>{formatIDR(v.price_idr)}</b> · stok <b>{v.stock}</b> · terjual{" "}
                              <b>{Number(v.sold_count || 0)}</b>
                              {cost > 0 ? ` · HPP ${formatIDR(cost)} (${margin}% margin)` : ""}
                              {v.duration_days ? ` · ${v.duration_days} hari` : ""}
                              {v.requires_buyer_email ? " · wajib email" : ""}
                            </div>
                            {v.description ? (
                              <div className="admin-variant-desc">{v.description}</div>
                            ) : null}
                          </div>

                          <div className="admin-variant-actions">
                            <button
                              className="btn btn-ghost btn-sm"
                              type="button"
                              onClick={() => onOpenEditVariant(v)}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              type="button"
                              onClick={() => onDeleteVariant(v.id)}
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Product Modal */}
      <Modal
        open={productModalOpen}
        title="Tambah Produk"
        size="sm"
        onClose={() => setProductModalOpen(false)}
        footer={
          <div className="modal-actions modal-actions--fill">
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => setProductModalOpen(false)}
            >
              Batal
            </button>
            <button className="btn btn-primary" type="button" onClick={onCreateProduct}>
              Simpan Produk
            </button>
          </div>
        }
      >
        <div className="admin-form-grid admin-form-grid--simple admin-form-grid--modal">
          <div className="admin-field admin-field-full">
            <span>Ikon produk</span>
            <div className="admin-icon-row">
              {newProduct.icon_url ? (
                <img className="admin-icon-preview" src={newProduct.icon_url} alt="preview" />
              ) : (
                <div className="admin-icon-preview admin-icon-fallback">
                  {String(newProduct.name || "?").trim().slice(0, 1).toUpperCase() || "?"}
                </div>
              )}
              <div className="admin-icon-actions">
                <label className="admin-fileBtn">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      onUploadNewProductIcon(file);
                      e.target.value = "";
                    }}
                  />
                  Pilih gambar
                </label>
                <div className="hint subtle">JPG / PNG / WebP</div>
                {newProduct.icon_url ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setNewProduct((p) => ({ ...p, icon_url: "" }))}
                  >
                    Hapus ikon
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <label className="admin-field admin-field-full">
            <span>Nama produk</span>
            <input
              className="input"
              value={newProduct.name}
              onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
              placeholder="Contoh: Netflix Premium"
              autoFocus
            />
          </label>

          <label className="admin-field admin-field-full">
            <span>Kategori</span>
            <select
              className="input"
              value={newProduct.category}
              onChange={(e) => setNewProduct((p) => ({ ...p, category: e.target.value }))}
            >
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-field admin-field-full">
            <span>
              Deskripsi singkat <em className="admin-fieldOptional">(opsional)</em>
            </span>
            <textarea
              className="input admin-textarea admin-textarea--short"
              value={newProduct.description}
              onChange={(e) => setNewProduct((p) => ({ ...p, description: e.target.value }))}
              rows={2}
              placeholder="Contoh: Akun ready, garansi replace full"
            />
          </label>

          <p className="admin-formHint admin-field-full">
            Slug & urutan otomatis. Setelah simpan, tambahkan paket di bagian Varian.
          </p>
        </div>
      </Modal>

      {/* Variant Modal (now includes HPP & Duration Days for DB Profit & Renewal Engine!) */}
      <Modal
        open={variantModalOpen}
        title={variantMode === "edit" ? "Edit Paket" : "Tambah Paket"}
        size="sm"
        onClose={() => setVariantModalOpen(false)}
        footer={
          <div className="modal-actions modal-actions--fill">
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => setVariantModalOpen(false)}
            >
              Batal
            </button>
            <button className="btn btn-primary" type="button" onClick={onSaveVariant}>
              Simpan Paket
            </button>
          </div>
        }
      >
        <div className="admin-form-grid admin-form-grid--simple admin-form-grid--modal">
          <label className="admin-field admin-field-full">
            <span>Nama paket</span>
            <input
              className="input"
              value={variantForm.name}
              onChange={(e) => setVariantForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Contoh: 1 Bulan · Private"
              autoFocus
            />
            <div className="admin-typeTagRow">
              <span className="admin-typeTagLabel">Tipe Akun:</span>
              {["Private", "Sharing", "Invite Email", "Family Plan", "Edu"].map((typeTag) => (
                <button
                  key={typeTag}
                  type="button"
                  className="btn btn-ghost btn-sm admin-typeTagBtn"
                  onClick={() => {
                    setVariantForm((p) => {
                      const base = p.name
                        ? p.name.replace(/\s*·\s*(Private|Sharing|Invite Email|Family Plan|Edu)/gi, "").trim()
                        : "";
                      return { ...p, name: base ? `${base} · ${typeTag}` : typeTag };
                    });
                  }}
                >
                  +{typeTag}
                </button>
              ))}
            </div>
          </label>

          <label className="admin-field">
            <span>Harga Jual (Rp)</span>
            <input
              className="input"
              type="number"
              min={0}
              step={1000}
              value={variantForm.price_idr}
              onChange={(e) => setVariantForm((p) => ({ ...p, price_idr: e.target.value }))}
              placeholder="35000"
            />
          </label>

          <label className="admin-field">
            <span>Harga Modal / HPP (Rp)</span>
            <input
              className="input"
              type="number"
              min={0}
              step={1000}
              value={variantForm.cost_idr ?? ""}
              onChange={(e) => setVariantForm((p) => ({ ...p, cost_idr: e.target.value }))}
              placeholder="20000"
            />
          </label>

          <label className="admin-field">
            <span>Stok</span>
            <input
              className="input"
              type="number"
              min={0}
              value={variantForm.stock}
              onChange={(e) => setVariantForm((p) => ({ ...p, stock: Number(e.target.value) }))}
            />
          </label>

          <label className="admin-field">
            <span>
              Masa Aktif (hari) <em className="admin-fieldOptional">(renewal H-3)</em>
            </span>
            <input
              className="input"
              type="number"
              min={1}
              value={variantForm.duration_days ?? ""}
              onChange={(e) => setVariantForm((p) => ({ ...p, duration_days: e.target.value }))}
              placeholder="30"
            />
          </label>

          <label className="admin-field admin-field-full">
            <span>
              Label Durasi <em className="admin-fieldOptional">(opsional)</em>
            </span>
            <input
              className="input"
              value={variantForm.duration_label}
              onChange={(e) => setVariantForm((p) => ({ ...p, duration_label: e.target.value }))}
              placeholder="1 bulan"
            />
          </label>

          <label className="admin-field admin-field-full">
            <span>Deskripsi paket</span>
            <textarea
              className="input admin-textarea admin-textarea--short"
              value={variantForm.description}
              onChange={(e) => setVariantForm((p) => ({ ...p, description: e.target.value }))}
              rows={3}
              placeholder="Detail paket / aturan (opsional)"
            />
          </label>

          <label className="admin-field admin-field-full">
            <span>Teks garansi</span>
            <input
              className="input"
              value={variantForm.guarantee_text}
              onChange={(e) => setVariantForm((p) => ({ ...p, guarantee_text: e.target.value }))}
              placeholder="All full garansi"
            />
          </label>

          <label className="admin-field admin-field-switch admin-field-full">
            <span>Wajib email pembeli (sebelum QRIS)</span>
            <input
              type="checkbox"
              checked={!!variantForm.requires_buyer_email}
              onChange={(e) =>
                setVariantForm((p) => ({ ...p, requires_buyer_email: e.target.checked }))
              }
            />
          </label>
        </div>
      </Modal>
    </>
  );
}
