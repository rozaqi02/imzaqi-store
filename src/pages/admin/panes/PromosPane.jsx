import React from "react";
import { Check, Copy, Pencil, Plus, Search, Tags, Trash2 } from "lucide-react";
import Modal from "../../../components/Modal";
import ConfirmDialog from "../../../components/ConfirmDialog";
import { isPromoExpired } from "../../../lib/format";

export default function PromosPane({
  promos,
  settings,
  promoQuery,
  setPromoQuery,
  promoBulk,
  setPromoBulk,
  promoFormOpen,
  setPromoFormOpen,
  promoFormMode,
  promoForm,
  setPromoForm,
  promoDeleteTarget,
  setPromoDeleteTarget,
  copiedCode,
  onOpenCreatePromo,
  onOpenEditPromo,
  onSavePromoForm,
  onAddPromoBulk,
  onTogglePromo,
  onToggleHomePromo,
  onDeletePromo,
  onConfirmDeletePromo,
  onCopyPromoCode,
}) {
  const filteredPromos = (promos || []).filter((p) => {
    if (!promoQuery.trim()) return true;
    return p.code.toLowerCase().includes(promoQuery.trim().toLowerCase());
  });

  return (
    <>
      <div className="admin-panel admin-panel--fill admin-promosPanel admin-workspacePane">
        <div className="admin-panel-head admin-panel-head--split">
          <div>
            <div className="admin-panel-title">Kode Promo</div>
            <div className="admin-panel-sub">
              {promos.filter((p) => p.is_active && !isPromoExpired(p)).length} promo aktif
            </div>
          </div>
          <div className="admin-panel-headActions">
            <button className="btn btn-primary btn-sm" type="button" onClick={onOpenCreatePromo}>
              <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
              <span>Buat Promo</span>
            </button>
          </div>
        </div>

        <div className="admin-panel-body admin-panel-body--scroll">
          <div className="admin-stickyTools">
            <div className="admin-promo-search">
              <Search size={14} className="admin-promo-searchIcon" aria-hidden="true" />
              <input
                className="input admin-promo-searchInput"
                type="search"
                placeholder="Cari kode promo..."
                aria-label="Cari kode promo"
                value={promoQuery}
                onChange={(e) => setPromoQuery(e.target.value)}
              />
            </div>
            <div className="admin-inlineStats">
              <span>
                <strong>{promos.filter((p) => p.is_active && !isPromoExpired(p)).length}</strong> aktif
              </span>
              <span>
                <strong>{promos.filter((p) => isPromoExpired(p)).length}</strong> kedaluwarsa
              </span>
              <span>
                <strong>{promos.filter((p) => !p.is_active).length}</strong> nonaktif
              </span>
              <span>
                <strong>{promos.reduce((s, p) => s + (p.used_count || 0), 0)}</strong> dipakai
              </span>
            </div>
          </div>

          <details className="admin-promo-bulk">
            <summary className="admin-promo-bulkToggle">
              <Tags size={14} aria-hidden="true" />
              <span>Import massal</span>
              <span className="admin-promo-bulkHint">Format: KODE,persen — satu per baris</span>
            </summary>
            <div className="admin-promo-bulkBody">
              <textarea
                className="input admin-promo-bulkInput"
                rows={4}
                placeholder={"DISNEY10,10\nNETFLIX20,20\nGRATIS100,100"}
                value={promoBulk}
                onChange={(e) => setPromoBulk(e.target.value)}
                spellCheck={false}
              />
              <div className="admin-promo-bulkActions">
                <button
                  className="btn btn-sm btn-primary"
                  type="button"
                  onClick={onAddPromoBulk}
                  disabled={!promoBulk.trim()}
                >
                  <Plus size={13} strokeWidth={2.5} aria-hidden="true" />
                  <span>Simpan semua</span>
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  onClick={() => setPromoBulk("")}
                  disabled={!promoBulk.trim()}
                >
                  Bersihkan
                </button>
              </div>
              <p className="admin-promo-bulkNote">
                Kode yang sudah ada akan diperbarui otomatis. Kode baru akan dibuat aktif.
              </p>
            </div>
          </details>

          {filteredPromos.length === 0 ? (
            <div className="admin-emptyInline">
              {promos.length === 0
                ? 'Belum ada kode promo. Klik "Buat Promo" untuk mulai.'
                : "Kode promo tidak ditemukan."}
            </div>
          ) : (
            <div className="admin-promo-grid">
              {filteredPromos.map((p) => {
                const expired = isPromoExpired(p);
                const usedPct = p.max_uses
                  ? Math.min(100, ((p.used_count || 0) / p.max_uses) * 100)
                  : 0;
                const statusLabel = expired ? "Kedaluwarsa" : p.is_active ? "Aktif" : "Nonaktif";
                const statusClass = expired ? "expired" : p.is_active ? "active" : "off";
                const showOnHome = (settings?.home_promos?.codes || []).includes(p.code);

                return (
                  <div
                    key={p.code}
                    className={`admin-promo-card ${expired ? "is-expired" : ""} ${!p.is_active ? "is-off" : ""}`}
                  >
                    <div className="admin-promo-cardTop">
                      <div className="admin-promo-cardLeft">
                        <div className="admin-promo-cardCode">
                          <span>{p.code}</span>
                          <button
                            className="admin-promo-copyBtn"
                            type="button"
                            aria-label={`Salin kode promo ${p.code}`}
                            title="Salin kode"
                            onClick={() => onCopyPromoCode(p.code)}
                          >
                            {copiedCode === p.code ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                        <span className={`admin-promoBadge ${statusClass}`}>{statusLabel}</span>
                      </div>
                      <div className="admin-promo-cardDiscount">{p.percent}%</div>
                    </div>

                    <div className="admin-promo-cardMeta">
                      {p.expired_at ? (
                        <span className={expired ? "admin-promo-metaWarn" : ""}>
                          Exp:{" "}
                          {new Date(p.expired_at).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      ) : (
                        <span className="admin-promo-metaMuted">Tanpa batas waktu</span>
                      )}
                      {p.max_uses != null ? (
                        <span>
                          {p.used_count || 0}/{p.max_uses} dipakai
                        </span>
                      ) : (
                        <span className="admin-promo-metaMuted">Kuota tak terbatas</span>
                      )}
                    </div>

                    {p.max_uses != null ? (
                      <div className="admin-promo-quotaTrack">
                        <div
                          className={`admin-promo-quotaBar ${usedPct >= 90 ? "is-full" : ""}`}
                          style={{ width: `${usedPct}%` }}
                        />
                      </div>
                    ) : null}

                    <div className="admin-promo-cardActions">
                      <button
                        className="btn btn-sm btn-ghost admin-promo-editBtn"
                        type="button"
                        onClick={() => onOpenEditPromo(p)}
                      >
                        <Pencil size={13} aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        className={"btn btn-sm " + (p.is_active ? "btn-ghost" : "btn-primary")}
                        type="button"
                        onClick={() => onTogglePromo(p.code, !p.is_active)}
                      >
                        {p.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        className={"btn btn-sm " + (showOnHome ? "btn-primary" : "btn-ghost")}
                        type="button"
                        onClick={() => onToggleHomePromo(p.code)}
                        title={
                          showOnHome
                            ? "Sembunyikan kupon dari beranda dan label atas"
                            : "Tampilkan kupon di beranda dan label atas"
                        }
                      >
                        {showOnHome ? "Tampil di Home" : "Set ke Home"}
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        type="button"
                        aria-label={`Hapus kode promo ${p.code}`}
                        title={`Hapus promo ${p.code}`}
                        onClick={() => onDeletePromo(p.code)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Accessible Promo Form Modal */}
      <Modal
        open={promoFormOpen}
        title={promoFormMode === "edit" ? "Edit Promo" : "Buat Promo Baru"}
        size="sm"
        onClose={() => setPromoFormOpen(false)}
        footer={
          <div className="modal-actions modal-actions--fill">
            <button className="btn btn-ghost" type="button" onClick={() => setPromoFormOpen(false)}>
              Batal
            </button>
            <button className="btn btn-primary" type="button" onClick={onSavePromoForm}>
              {promoFormMode === "edit" ? "Simpan Perubahan" : "Buat Promo"}
            </button>
          </div>
        }
      >
        <div className="admin-form-grid admin-form-grid--modal">
          <label className="admin-field admin-field-full">
            <span>Kode Promo *</span>
            <input
              className="input"
              placeholder="Contoh: HEMAT20"
              value={promoForm.code}
              disabled={promoFormMode === "edit"}
              onChange={(e) =>
                setPromoForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
              }
              style={{ textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 800 }}
              autoFocus={promoFormMode !== "edit"}
            />
          </label>
          <label className="admin-field">
            <span>Diskon (%) *</span>
            <input
              className="input"
              type="number"
              min={1}
              max={100}
              placeholder="Contoh: 20"
              value={promoForm.percent}
              onChange={(e) => setPromoForm((f) => ({ ...f, percent: e.target.value }))}
            />
          </label>
          <label className="admin-field">
            <span>Kuota maks (opsional)</span>
            <input
              className="input"
              type="number"
              min={1}
              placeholder="Kosong = tak terbatas"
              value={promoForm.max_uses}
              onChange={(e) => setPromoForm((f) => ({ ...f, max_uses: e.target.value }))}
            />
          </label>
          <label className="admin-field admin-field-full">
            <span>Tanggal kedaluwarsa (opsional)</span>
            <input
              className="input"
              type="date"
              value={promoForm.expired_at}
              onChange={(e) => setPromoForm((f) => ({ ...f, expired_at: e.target.value }))}
            />
          </label>
        </div>

        {promoForm.code && promoForm.percent ? (
          <div className="admin-promo-preview" style={{ marginTop: 12 }}>
            <span className="admin-promo-previewLabel">Preview</span>
            <div className="admin-promo-previewCode">{promoForm.code}</div>
            <div className="admin-promo-previewMeta">
              Diskon {promoForm.percent}%
              {promoForm.expired_at
                ? ` · Exp ${new Date(`${promoForm.expired_at}T00:00:00`).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}`
                : ""}
              {promoForm.max_uses ? ` · Kuota ${promoForm.max_uses}` : ""}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Accessible Delete Promo Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(promoDeleteTarget)}
        title="Hapus Promo?"
        message={
          promoDeleteTarget
            ? `Kode promo "${promoDeleteTarget}" akan dihapus permanen. Pesanan yang sudah memakai kode ini tidak terpengaruh.`
            : ""
        }
        confirmLabel="Ya, Hapus"
        danger
        onConfirm={onConfirmDeletePromo}
        onCancel={() => setPromoDeleteTarget(null)}
      />
    </>
  );
}
