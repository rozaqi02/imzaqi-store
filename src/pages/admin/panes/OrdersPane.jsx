import React from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Star,
  Wallet,
  Zap,
} from "lucide-react";
import EmptyState from "../../../components/EmptyState";
import Modal from "../../../components/Modal";
import VirtualList from "../components/VirtualList";
import AdminOrderListItem from "../components/AdminOrderListItem";
import { getOrderStatusOptionsFor, prettyOrderStatus } from "../../../lib/orderStatus";
import { formatIDR, getTimeline } from "../../../lib/format";
import { buildAdminOrderAlertUrl } from "../../../lib/adminNotify";
import { ORDERS_PAGE_SIZE } from "../adminPerf";
import {
  buildWhatsAppActionLink,
  formatAdminDateTime,
  getOrderDiscountAmount,
  getOrderItemCount,
  getSafeOrderItems,
} from "../adminUtils";

export default function OrdersPane({
  orders,
  allKnownOrders,
  filteredOrders,
  orderStats,
  orderQuery,
  setOrderQuery,
  orderBucket,
  setOrderBucket,
  orderCatalogFilter,
  setOrderCatalogFilter,
  orderToolsOpen,
  setOrderToolsOpen,
  orderSearchingServer,
  isSearchingOrders,
  ordersHasMore,
  ordersLoadingMore,
  exportDateFrom,
  setExportDateFrom,
  exportDateTo,
  setExportDateTo,
  selectedOrderIds,
  setSelectedOrderIds,
  activeOrder,
  activeOrderWhatsApp,
  activeOrderBuyerEmail,
  setActiveOrderId,
  adminNoteDrafts,
  setAdminNoteDrafts,
  waNumber,
  onRefreshOrders,
  onLoadMoreOrders,
  onExportCSV,
  onBulkUpdateStatus,
  onRequestOrderStatusChange,
  onUpdateOrderStatus,
  onSaveOrderAdminNote,
  onCopyStatusLink,
  onCopyCustomerPhone,
  onCopyBuyerEmail,
  buildCustomerWaUrl,
}) {
  const activeStatusOptions = activeOrder ? getOrderStatusOptionsFor(activeOrder.status) : [];

  return (
    <>
      <div className="admin-panel admin-panel--fill admin-ordersPanel admin-workspacePane">
        <div className="admin-panel-head admin-panel-head--split admin-ordersHead">
          <div>
            <div className="admin-panel-title">Daftar Pesanan</div>
            <div className="admin-panel-sub">
              {orderBucket === "attention"
                ? `${orderStats.live} pesanan perlu diproses`
                : `${orderStats.total} total pesanan`}
              {orderStats.latePayment > 0 ? ` · ${orderStats.latePayment} telat lapor bayar` : ""}
              {orderSearchingServer ? (
                <span className="admin-orderSearchHint"> · Mencari semua pesanan...</span>
              ) : null}
            </div>
          </div>
          <div className="admin-panel-headActions">
            <button
              className="btn btn-ghost btn-sm"
              onClick={onRefreshOrders}
              type="button"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Muat ulang</span>
            </button>
            <button
              className="btn btn-sm btn-primary admin-desktopOnly"
              type="button"
              onClick={onExportCSV}
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="admin-panel-body admin-panel-body--scroll admin-ordersBody">
          <div className="admin-orderToolbar admin-orderToolbar--sticky">
            <input
              className="input"
              type="search"
              value={orderQuery}
              onChange={(e) => setOrderQuery(e.target.value)}
              placeholder="Cari kode / WA / item / catatan / tanggal..."
              aria-label="Cari pesanan"
              autoComplete="off"
            />

            <div className="admin-orderFilterBar" aria-label="Filter pesanan">
              <div className="admin-chipRow admin-chipRow--scroll" role="group" aria-label="Filter status pesanan">
                <button
                  type="button"
                  aria-pressed={orderBucket === "all"}
                  className={`admin-chip ${orderBucket === "all" ? "active" : ""}`}
                  onClick={() => setOrderBucket("all")}
                >
                  Semua Status
                </button>
                <button
                  type="button"
                  aria-pressed={orderBucket === "attention"}
                  className={`admin-chip ${orderBucket === "attention" ? "active" : ""}`}
                  onClick={() => setOrderBucket("attention")}
                >
                  Perlu Aksi {orderStats.live > 0 ? `(${orderStats.live})` : ""}
                </button>
                <button
                  type="button"
                  aria-pressed={orderBucket === "paid_reported"}
                  className={`admin-chip ${orderBucket === "paid_reported" ? "active" : ""}`}
                  onClick={() => setOrderBucket("paid_reported")}
                >
                  Cek Pembayaran ({orderStats.paidReported})
                </button>
                <button
                  type="button"
                  aria-pressed={orderBucket === "done"}
                  className={`admin-chip ${orderBucket === "done" ? "active" : ""}`}
                  onClick={() => setOrderBucket("done")}
                >
                  Selesai
                </button>
                <button
                  type="button"
                  aria-pressed={orderBucket === "cancelled"}
                  className={`admin-chip ${orderBucket === "cancelled" ? "active" : ""}`}
                  onClick={() => setOrderBucket("cancelled")}
                >
                  Batal
                </button>

                <span className="admin-chipDivider" aria-hidden="true" />

                <button
                  type="button"
                  aria-pressed={orderCatalogFilter === "all"}
                  className={`admin-chip ${orderCatalogFilter === "all" ? "active" : ""}`}
                  onClick={() => setOrderCatalogFilter("all")}
                >
                  Semua Katalog
                </button>
                <button
                  type="button"
                  aria-pressed={orderCatalogFilter === "app_premium"}
                  className={`admin-chip ${orderCatalogFilter === "app_premium" ? "active" : ""}`}
                  onClick={() =>
                    setOrderCatalogFilter((prev) => (prev === "app_premium" ? "all" : "app_premium"))
                  }
                >
                  App Premium
                </button>
                <button
                  type="button"
                  aria-pressed={orderCatalogFilter === "academic"}
                  className={`admin-chip ${orderCatalogFilter === "academic" ? "active" : ""}`}
                  onClick={() =>
                    setOrderCatalogFilter((prev) => (prev === "academic" ? "all" : "academic"))
                  }
                >
                  Jasa Akademik
                </button>
              </div>
            </div>

            <div className="admin-orderToolbarFoot">
              <div className="admin-inlineStats admin-orderQuickStats">
                <span>
                  <strong>{new Intl.NumberFormat("id-ID").format(orderStats.total)}</strong> total
                </span>
                <span className={orderStats.live > 0 ? "is-warn" : ""}>
                  <strong>{new Intl.NumberFormat("id-ID").format(orderStats.live)}</strong> perlu aksi
                </span>
                <span>
                  <strong>{new Intl.NumberFormat("id-ID").format(orderStats.done)}</strong> selesai
                </span>
              </div>

              <button
                type="button"
                className="admin-toolsToggle"
                aria-expanded={orderToolsOpen}
                onClick={() => setOrderToolsOpen((v) => !v)}
              >
                {orderToolsOpen ? "Sembunyikan export" : "Export & rentang tanggal"}
              </button>
            </div>

            <div className={`admin-orderToolsExtra${orderToolsOpen ? " is-open" : ""}`}>
              <div className="admin-exportDates">
                <label>
                  <span>Dari</span>
                  <input
                    className="input"
                    type="date"
                    value={exportDateFrom}
                    onChange={(e) => setExportDateFrom(e.target.value)}
                  />
                </label>
                <label>
                  <span>Sampai</span>
                  <input
                    className="input"
                    type="date"
                    value={exportDateTo}
                    onChange={(e) => setExportDateTo(e.target.value)}
                  />
                </label>
              </div>
              <button className="btn btn-sm btn-primary" type="button" onClick={onExportCSV}>
                Export CSV
              </button>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="admin-emptyWrap">
              <EmptyState
                icon="ORD"
                title={
                  orderSearchingServer
                    ? "Mencari di seluruh pesanan..."
                    : orderBucket === "attention"
                      ? "Tidak ada pesanan yang perlu aksi"
                      : "Pesanan tidak ditemukan"
                }
                description={
                  orderSearchingServer
                    ? "Sedang memeriksa riwayat pesanan tanpa batas halaman."
                    : isSearchingOrders && (orderBucket !== "all" || orderCatalogFilter !== "all")
                      ? "Tidak ada hasil pada filter aktif. Coba cari di semua status & katalog."
                      : orderBucket === "attention"
                        ? "Semua antrean bersih. Buka filter Semua Status untuk melihat riwayat."
                        : "Coba ubah filter atau kata kunci pencarian."
                }
                primaryAction={
                  isSearchingOrders && (orderBucket !== "all" || orderCatalogFilter !== "all")
                    ? {
                        label: "Cari di semua status & katalog",
                        onClick: () => {
                          setOrderBucket("all");
                          setOrderCatalogFilter("all");
                        },
                      }
                    : orderBucket === "attention"
                      ? { label: "Lihat semua pesanan", onClick: () => setOrderBucket("all") }
                      : undefined
                }
              />
            </div>
          ) : (
            <>
              {selectedOrderIds.size > 0 ? (
                <div className="admin-bulkBar admin-bulkBar--sticky">
                  <span className="admin-bulkCount">{selectedOrderIds.size} dipilih</span>
                  <div className="admin-bulkActions">
                    <button
                      className="btn btn-sm btn-primary"
                      type="button"
                      onClick={() => onBulkUpdateStatus("done")}
                    >
                      Tandai Selesai
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      type="button"
                      onClick={() => onBulkUpdateStatus("cancelled")}
                    >
                      Batalkan
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() => setSelectedOrderIds(new Set())}
                    >
                      Bersihkan
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="admin-bulkSelectAll">
                <label className="admin-checkLabel">
                  <input
                    type="checkbox"
                    checked={
                      filteredOrders.length > 0 &&
                      filteredOrders.every((o) => selectedOrderIds.has(o.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedOrderIds(new Set(filteredOrders.map((o) => o.id)));
                      } else {
                        setSelectedOrderIds(new Set());
                      }
                    }}
                  />
                  <span>Pilih semua ({filteredOrders.length})</span>
                </label>
              </div>

              {filteredOrders.length > 200 ? (
                <VirtualList
                  className="admin-ordersList admin-ordersList--dense admin-ordersList--virtual"
                  items={filteredOrders}
                  estimateHeight={108}
                  overscan={6}
                  getKey={(o) => o.id}
                  renderItem={(o) => (
                    <AdminOrderListItem
                      order={o}
                      isSelected={selectedOrderIds.has(o.id)}
                      onToggleSelect={(id, checked) => {
                        setSelectedOrderIds((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(id);
                          else next.delete(id);
                          return next;
                        });
                      }}
                      onStatusChange={onRequestOrderStatusChange}
                      onOpenDetail={setActiveOrderId}
                      onCopyStatusLink={onCopyStatusLink}
                    />
                  )}
                />
              ) : (
                <div className="admin-ordersList admin-ordersList--dense">
                  {filteredOrders.map((o) => (
                    <AdminOrderListItem
                      key={o.id}
                      order={o}
                      isSelected={selectedOrderIds.has(o.id)}
                      onToggleSelect={(id, checked) => {
                        setSelectedOrderIds((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(id);
                          else next.delete(id);
                          return next;
                        });
                      }}
                      onStatusChange={onRequestOrderStatusChange}
                      onOpenDetail={setActiveOrderId}
                      onCopyStatusLink={onCopyStatusLink}
                    />
                  ))}
                </div>
              )}

              {(isSearchingOrders || ordersHasMore) ? (
                <div className="admin-ordersFooter">
                  <div className="admin-capBanner" role="status">
                    {isSearchingOrders
                      ? orderSearchingServer
                        ? `Sedang mencari di seluruh database pesanan (${allKnownOrders.length} diperiksa)...`
                        : `Menampilkan ${filteredOrders.length} hasil pencarian dari seluruh database (${allKnownOrders.length} pesanan).`
                      : `Menampilkan ${orders.length} pesanan terbaru. Masih ada pesanan lebih lama di database.`}
                  </div>
                  {!isSearchingOrders && ordersHasMore ? (
                    <button
                      className="btn btn-ghost btn-sm admin-ordersLoadMoreBtn"
                      type="button"
                      disabled={ordersLoadingMore}
                      onClick={onLoadMoreOrders}
                    >
                      {ordersLoadingMore ? "Memuat..." : `Muat ${ORDERS_PAGE_SIZE} pesanan lama`}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* ── Modal Detail Pesanan (1 kontrol status, tanpa duplikat) ── */}
      <Modal
        open={!!activeOrder}
        title={activeOrder ? `Detail Pesanan ${activeOrder.order_code || activeOrder.id}` : "Detail Pesanan"}
        onClose={() => setActiveOrderId("")}
        footer={
          <div className="modal-actions">
            <button className="btn btn-ghost" type="button" onClick={() => setActiveOrderId("")}>
              Tutup
            </button>
            {activeOrder ? (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => onSaveOrderAdminNote(activeOrder.id)}
              >
                Simpan catatan
              </button>
            ) : null}
          </div>
        }
      >
        {activeOrder ? (
          <div className="admin-orderBodyModern admin-orderBodyModal">
            {activeOrder.late_payment_report ? (
              <div className="admin-alert is-error" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  <strong>Lapor bayar terlambat:</strong> Pembeli melaporkan pembayaran setelah batas waktu reservasi stok berakhir. Verifikasi mutasi sebelum memproses.
                </span>
              </div>
            ) : null}

            {/* Status Timeline */}
            <div className="admin-orderTimeline">
              {getTimeline(activeOrder.status).map((step, index, arr) => (
                <div key={step.key} className="admin-timelineRow">
                  <div className={`admin-timelineDot ${step.done ? "is-done" : step.active ? "is-active" : ""}`}>
                    {step.done ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
                  </div>
                  <div className="admin-timelineLabel">
                    <strong>{step.label}</strong>
                    <small>{step.done ? "Selesai" : step.active ? "Aktif" : "Menunggu"}</small>
                  </div>
                  {index < arr.length - 1 ? <div className="admin-timelineLine" /> : null}
                </div>
              ))}
            </div>

            {/* Single primary status control & quick actions */}
            <div className="admin-orderQuickActions">
              <select
                className="input admin-select admin-orderInlineSelect"
                value={String(activeOrder.status || "pending")}
                aria-label={`Ubah status pesanan ${activeOrder.order_code || activeOrder.id}`}
                onChange={(e) =>
                  onRequestOrderStatusChange(activeOrder.id, e.target.value, activeOrder.status)
                }
              >
                {activeStatusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {String(activeOrder.status || "pending") !== "done" &&
              String(activeOrder.status || "pending") !== "cancelled" ? (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => onUpdateOrderStatus(activeOrder.id, "done")}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>Tandai Selesai</span>
                </button>
              ) : null}
              {String(activeOrder.status || "pending") !== "cancelled" ? (
                <button
                  className="btn btn-danger"
                  type="button"
                  onClick={() => onRequestOrderStatusChange(activeOrder.id, "cancelled", activeOrder.status)}
                >
                  Batalkan
                </button>
              ) : null}
              {buildCustomerWaUrl(activeOrder) ? (
                <a
                  className="btn btn-ghost"
                  href={buildCustomerWaUrl(activeOrder)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Kirim Notif WA
                </a>
              ) : (
                <button className="btn btn-ghost" type="button" disabled title="Nomor WA tidak tersedia">
                  Kirim Notif WA
                </button>
              )}
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() => onCopyStatusLink(activeOrder.order_code)}
              >
                Salin link status
              </button>
              {buildAdminOrderAlertUrl(waNumber, activeOrder) ? (
                <a
                  className="btn btn-ghost"
                  href={buildAdminOrderAlertUrl(waNumber, activeOrder)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Template alert WA
                </a>
              ) : null}
            </div>

            <div className="admin-orderMetaGrid">
              <div className="admin-orderMetaCard">
                <span>Waktu pesanan</span>
                <strong>{formatAdminDateTime(activeOrder.created_at)}</strong>
                <small>
                  {activeOrder.payment_reported_at
                    ? `Lapor bayar: ${formatAdminDateTime(activeOrder.payment_reported_at)}`
                    : "Waktu Indonesia Barat (WIB)"}
                </small>
              </div>

              <div className="admin-orderMetaCard">
                <span>Kontak pelanggan</span>
                <div className="admin-orderMetaValueRow">
                  <strong>{activeOrder.customer_whatsapp || "-"}</strong>
                  {activeOrder.customer_whatsapp ? (
                    <button
                      className="btn btn-ghost btn-sm admin-copyPhoneBtn"
                      type="button"
                      onClick={() => onCopyCustomerPhone(activeOrder.customer_whatsapp)}
                      title="Salin nomor WhatsApp"
                    >
                      <Copy size={13} aria-hidden="true" />
                      <span>Salin</span>
                    </button>
                  ) : null}
                </div>
                {activeOrderWhatsApp ? (
                  <a href={activeOrderWhatsApp} target="_blank" rel="noreferrer">
                    Chat WhatsApp
                  </a>
                ) : (
                  <small>Tidak ada nomor WA</small>
                )}
              </div>

              {activeOrderBuyerEmail ? (
                <div className="admin-orderMetaCard">
                  <span>Email pembeli (aktivasi)</span>
                  <div className="admin-orderMetaValueRow">
                    <strong style={{ wordBreak: "break-all" }}>{activeOrderBuyerEmail}</strong>
                    <button
                      className="btn btn-ghost btn-sm admin-copyPhoneBtn"
                      type="button"
                      onClick={() => onCopyBuyerEmail(activeOrderBuyerEmail)}
                      title="Salin email pembeli"
                    >
                      <Copy size={13} aria-hidden="true" />
                      <span>Salin</span>
                    </button>
                  </div>
                  <a href={`mailto:${activeOrderBuyerEmail}`} target="_blank" rel="noreferrer">
                    Kirim Email
                  </a>
                </div>
              ) : null}

              <div className="admin-orderMetaCard">
                <span>Verifikasi & Atribusi</span>
                <strong>
                  {prettyOrderStatus(activeOrder.status)}
                  {activeOrder.verification_status ? ` · ${activeOrder.verification_status}` : ""}
                </strong>
                <small>
                  {activeOrder.promo_code ? `Promo ${activeOrder.promo_code}` : "Tanpa promo"}
                  {activeOrder.referral_code ? ` · Ref: ${activeOrder.referral_code}` : ""}
                  {activeOrder.payment_reference ? ` · Ref bayar: ${activeOrder.payment_reference}` : ""}
                </small>
              </div>
            </div>

            <div className="admin-orderItemsSection">
              <div className="admin-orderItemsHead">
                <strong>Produk dipesan</strong>
                <span>{getOrderItemCount(activeOrder)} item</span>
              </div>
              <div className="admin-order-items">
                {getSafeOrderItems(activeOrder).map((it, idx) => (
                  <div key={`${activeOrder.id}-${idx}`} className="admin-order-item">
                    <div>
                      <b>{it.product_name || "Produk"}</b>
                      <div className="admin-order-itemMeta">
                        {[it.variant_name, it.duration_label].filter(Boolean).join(" · ") || "Tanpa varian"}
                      </div>
                    </div>
                    <div className="admin-order-itemPrice">
                      <strong>{it.qty || 1}×</strong>
                      <span>{formatIDR(it.price_idr)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="admin-order-pricing">
              <div className="admin-order-priceRow">
                <span>Subtotal</span>
                <b>{formatIDR(activeOrder.subtotal_idr)}</b>
              </div>
              <div className="admin-order-priceRow">
                <span>Diskon {activeOrder.discount_percent ? `(${activeOrder.discount_percent}%)` : ""}</span>
                <b>- {formatIDR(getOrderDiscountAmount(activeOrder))}</b>
              </div>
              <div className="admin-order-priceRow total">
                <span>Total bayar</span>
                <b>{formatIDR(activeOrder.total_idr)}</b>
              </div>
            </div>

            <div className={"admin-order-notes" + (activeOrder.notes ? "" : " empty")}>
              <div className="admin-order-notesTitle">Catatan pelanggan</div>
              <div>{activeOrder.notes || "Tidak ada catatan tambahan."}</div>
            </div>

            <div className="admin-order-adminNote">
              <div className="admin-order-notesTitle">Catatan admin (tampil di halaman status pembeli)</div>
              <textarea
                className="input admin-textarea"
                rows={3}
                value={adminNoteDrafts[activeOrder.id] || ""}
                onChange={(e) =>
                  setAdminNoteDrafts((prev) => ({ ...prev, [activeOrder.id]: e.target.value }))
                }
                placeholder="Tulis detail/kredensial akun atau instruksi penting yang akan dilihat pembeli di halaman status."
              />
              <div className="admin-order-adminActions">
                {activeOrder.payment_proof_url ? (
                  <a
                    className="admin-proof"
                    href={activeOrder.payment_proof_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Lihat bukti bayar
                  </a>
                ) : (
                  <span className="muted" style={{ fontSize: 13 }}>
                    Tanpa bukti bayar
                  </span>
                )}
              </div>

              <div className="admin-order-waQuickActions">
                <div className="admin-order-notesTitle">Aksi Cepat Kirim WhatsApp</div>
                <div className="admin-waQuickBtns">
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      const link = buildWhatsAppActionLink(
                        activeOrder,
                        "credentials",
                        adminNoteDrafts[activeOrder.id]
                      );
                      if (link) window.open(link, "_blank");
                    }}
                    disabled={!activeOrder.customer_whatsapp}
                  >
                    <KeyRound size={13} aria-hidden="true" />
                    <span>Kirim Akun Ready</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      const link = buildWhatsAppActionLink(activeOrder, "processing");
                      if (link) window.open(link, "_blank");
                    }}
                    disabled={!activeOrder.customer_whatsapp}
                  >
                    <Zap size={13} aria-hidden="true" />
                    <span>Sedang Diproses</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      const link = buildWhatsAppActionLink(activeOrder, "payment_reminder");
                      if (link) window.open(link, "_blank");
                    }}
                    disabled={!activeOrder.customer_whatsapp}
                  >
                    <Wallet size={13} aria-hidden="true" />
                    <span>Tagihan Bayar</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      const link = buildWhatsAppActionLink(activeOrder, "review_request");
                      if (link) window.open(link, "_blank");
                    }}
                    disabled={!activeOrder.customer_whatsapp}
                  >
                    <Star size={13} aria-hidden="true" />
                    <span>Minta Ulasan</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      const link = buildWhatsAppActionLink(
                        activeOrder,
                        "warranty",
                        adminNoteDrafts[activeOrder.id]
                      );
                      if (link) window.open(link, "_blank");
                    }}
                    disabled={!activeOrder.customer_whatsapp}
                  >
                    <ShieldCheck size={13} aria-hidden="true" />
                    <span>Respon Garansi</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
