import React, { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Eye,
  MapPin,
  MessageSquare,
  Package,
  RefreshCw,
  Tag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { CANONICAL_ORDER_STATUS_OPTIONS } from "../../../lib/orderStatus";
import { formatIDR } from "../../../lib/format";
import {
  buildRenewalWhatsAppLink,
  formatCompactNumber,
  formatPercent,
  formatRelativeDaysUntil,
  prettyCategory,
} from "../adminUtils";

const ANALYTICS_WINDOWS = [
  { value: "7d", label: "7 hari" },
  { value: "30d", label: "30 hari" },
];

const FUNNEL_LABELS = {
  view_product: "Lihat produk",
  add_to_cart: "Keranjang",
  begin_checkout: "Checkout",
  qris_opened: "Buka QRIS",
  payment_reported: "Lapor bayar",
  order_completed: "Selesai",
};

function clampPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

export default function OverviewPane({
  analyticsWindow,
  setAnalyticsWindow,
  analyticsLoading,
  analyticsSummary,
  orderStats,
  storePulse,
  visitorStats,
  cohortReturn,
  topPages,
  funnelSummary,
  funnelUnavailable,
  funnelSignals,
  expiringSubscriptions,
  onMarkRenewalReminded,
  onSelectOrderBucket,
  onOpenCriticalStock,
  onQuickRestock,
  onSelectTab,
}) {
  const [trendMode, setTrendMode] = useState("sales"); // "sales" | "views"
  const [catalogView, setCatalogView] = useState("products"); // "products" | "categories"
  const days = analyticsWindow === "30d" ? 30 : 7;

  const restockByVariantMap = React.useMemo(() => {
    const map = new Map();
    for (const row of funnelSignals?.restockByVariant || []) {
      if (row?.variant_id) map.set(row.variant_id, Number(row.requests || 0));
    }
    return map;
  }, [funnelSignals]);

  const unremindedRenewals = (expiringSubscriptions || []).filter((s) => !s.renewal_reminded_at).length;
  const maxViews = Math.max(1, ...(analyticsSummary.trend || []).map((p) => Number(p.views || 0)));

  return (
    <div className="admin-overview admin-workspaceScroll">
      {/* ── Blok 1: Strip Aksi Cepat Operasional (Warna Semantik) ── */}
      <div className="admin-actionShortcuts" aria-label="Antrean aksi cepat">
        <button
          type="button"
          className={`admin-actionShortcut${
            orderStats.latePayment > 0
              ? " is-danger"
              : orderStats.paidReported > 0
                ? " is-warn"
                : ""
          }`}
          onClick={() => onSelectOrderBucket("paid_reported")}
        >
          <span className="admin-actionShortcutIcon" aria-hidden="true">
            <Wallet size={16} />
          </span>
          <strong className="admin-actionShortcutCount">{orderStats.paidReported}</strong>
          <span className="admin-actionShortcutLabel">
            Cek Pembayaran
            {orderStats.latePayment > 0 ? (
              <em className="admin-shortcutSub is-danger"> · {orderStats.latePayment} telat bayar</em>
            ) : null}
          </span>
        </button>

        <button
          type="button"
          className={`admin-actionShortcut${orderStats.live > 0 ? " is-accent" : ""}`}
          onClick={() => onSelectOrderBucket("attention")}
        >
          <span className="admin-actionShortcutIcon" aria-hidden="true">
            <ClipboardList size={16} />
          </span>
          <strong className="admin-actionShortcutCount">{orderStats.live}</strong>
          <span className="admin-actionShortcutLabel">Pesanan Perlu Diproses</span>
        </button>

        <button
          type="button"
          className={`admin-actionShortcut${
            analyticsSummary.outOfStockCount > 0
              ? " is-danger"
              : analyticsSummary.stockAlertTotal > 0
                ? " is-warn"
                : ""
          }`}
          onClick={onOpenCriticalStock}
        >
          <span className="admin-actionShortcutIcon" aria-hidden="true">
            <AlertTriangle size={16} />
          </span>
          <strong className="admin-actionShortcutCount">{analyticsSummary.stockAlertTotal}</strong>
          <span className="admin-actionShortcutLabel">
            Stok Kritis
            {analyticsSummary.stockAlertTotal > 0 ? (
              <em className="admin-shortcutSub">
                {" "}
                ({analyticsSummary.outOfStockCount} habis · {analyticsSummary.lowStockCount} tipis)
              </em>
            ) : null}
          </span>
        </button>

        <button
          type="button"
          className={`admin-actionShortcut${unremindedRenewals > 0 ? " is-warn" : ""}`}
          onClick={() => {
            const el = document.getElementById("admin-renewal-queue");
            el?.scrollIntoView?.({ behavior: "smooth", block: "start" });
          }}
        >
          <span className="admin-actionShortcutIcon" aria-hidden="true">
            <CalendarClock size={16} />
          </span>
          <strong className="admin-actionShortcutCount">{expiringSubscriptions.length}</strong>
          <span className="admin-actionShortcutLabel">
            Renewal H-3
            {unremindedRenewals > 0 ? (
              <em className="admin-shortcutSub"> ({unremindedRenewals} belum di-chat)</em>
            ) : null}
          </span>
        </button>
      </div>

      {/* ── Blok 2: Periode & 4 KPI Bisnis Akurat ── */}
      <div className="admin-period">
        <div>
          <h2 className="admin-sectionHeading">Performa Toko ({days} Hari Terakhir)</h2>
          <p className="admin-sectionSub">
            Seluruh metrik di bawah dihitung konsisten untuk rentang {days} hari.
          </p>
        </div>
        <div className="admin-chipRow" role="group" aria-label="Pilih rentang waktu">
          {ANALYTICS_WINDOWS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={analyticsWindow === option.value}
              className={`admin-chip ${analyticsWindow === option.value ? "active" : ""}`}
              onClick={() => setAnalyticsWindow(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="admin-kpiStrip">
        <div className="admin-kpiCard">
          <div className="admin-kpiTop">
            <span className="admin-kpiLabel">Omzet ({days} Hari)</span>
            <span className="admin-kpiIcon is-emerald" aria-hidden="true">
              <Wallet size={16} />
            </span>
          </div>
          <strong className="admin-kpiValue">{formatIDR(analyticsSummary.revenueWindow)}</strong>
          <span className="admin-kpiSub">
            Hari ini {formatIDR(analyticsSummary.todayRevenue)} · {analyticsSummary.todayOrders} pesanan masuk
          </span>
        </div>

        <div className="admin-kpiCard">
          <div className="admin-kpiTop">
            <span className="admin-kpiLabel">Laba Bersih ({days} Hari)</span>
            <span className="admin-kpiIcon is-emerald" aria-hidden="true">
              <TrendingUp size={16} />
            </span>
          </div>
          <strong className="admin-kpiValue">
            {analyticsSummary.profitAvailable
              ? formatIDR(analyticsSummary.profitWindow)
              : formatIDR(analyticsSummary.revenueWindow)}
          </strong>
          <span className="admin-kpiSub">
            {analyticsSummary.costWindow > 0
              ? `Margin ${formatPercent(analyticsSummary.marginPercent, 1)} · HPP ${formatIDR(analyticsSummary.costWindow)}`
              : "Isi HPP di varian Produk untuk hitung margin"}
          </span>
        </div>

        <div className="admin-kpiCard">
          <div className="admin-kpiTop">
            <span className="admin-kpiLabel">Rata-rata Pesanan</span>
            <span className="admin-kpiIcon is-neutral" aria-hidden="true">
              <ClipboardList size={16} />
            </span>
          </div>
          <strong className="admin-kpiValue">{formatIDR(analyticsSummary.averageOrderValue)}</strong>
          <span className="admin-kpiSub">
            {analyticsSummary.doneOrdersWindow} selesai dalam {days} hari
          </span>
        </div>

        <div className="admin-kpiCard">
          <div className="admin-kpiTop">
            <span className="admin-kpiLabel">Konversi Pengunjung</span>
            <span className="admin-kpiIcon is-neutral" aria-hidden="true">
              <Eye size={16} />
            </span>
          </div>
          <strong className="admin-kpiValue">
            {formatPercent(analyticsSummary.conversionRatio, 1)}
          </strong>
          <span className="admin-kpiSub">
            {analyticsSummary.ordersWindow} pesanan / {formatCompactNumber(visitorStats.totalVisitors || storePulse.today_views)} pengunjung unik
          </span>
        </div>
      </div>

      {/* ── Blok 3: 1 Grafik Tren Harian Terpadu (Dengan Legenda Warna Jelas) ── */}
      <div className="admin-panel">
        <div className="admin-panel-head admin-panel-head--split">
          <div>
            <div className="admin-panel-title">Tren Harian ({days} Hari)</div>
            <div className="admin-panel-sub">
              Perbandingan harian {trendMode === "sales" ? "omzet selesai dan jumlah pesanan" : "pengunjung unik dan omzet selesai"}.
            </div>
          </div>
          <div className="admin-panel-headActions">
            <div className="admin-chartLegend" aria-label="Legenda grafik">
              <span className="admin-legendItem">
                <span className="admin-legendSwatch is-secondary" aria-hidden="true" />
                {trendMode === "sales" ? "Pesanan" : "Unique Views"}
              </span>
              <span className="admin-legendItem">
                <span className="admin-legendSwatch is-primary" aria-hidden="true" />
                Omzet
              </span>
            </div>
            <div className="admin-chipRow" role="group" aria-label="Mode grafik tren">
              <button
                type="button"
                aria-pressed={trendMode === "sales"}
                className={`admin-chip admin-chip--sm ${trendMode === "sales" ? "active" : ""}`}
                onClick={() => setTrendMode("sales")}
              >
                Pesanan
              </button>
              <button
                type="button"
                aria-pressed={trendMode === "views"}
                className={`admin-chip admin-chip--sm ${trendMode === "views" ? "active" : ""}`}
                onClick={() => setTrendMode("views")}
              >
                Views
              </button>
            </div>
          </div>
        </div>

        <div className="admin-panel-body">
          {analyticsSummary.trend.length ? (
            <div className="admin-chartList">
              {analyticsSummary.trend.map((point) => {
                const secondaryVal = trendMode === "sales" ? point.orders : point.views;
                const secondaryMax = trendMode === "sales" ? analyticsSummary.maxOrders : maxViews;
                const secondaryText =
                  trendMode === "sales" ? `${point.orders} pesanan` : `${point.views} views`;
                return (
                  <div key={point.key} className="admin-chartRow">
                    <div className="admin-chartLabel">
                      <strong>{point.label}</strong>
                      <small>{secondaryText}</small>
                    </div>
                    <div className="admin-chartBars">
                      <div className="admin-chartTrack">
                        <span
                          className="admin-chartBar is-secondary"
                          style={{ width: `${clampPercent((secondaryVal / secondaryMax) * 100)}%` }}
                          title={secondaryText}
                        />
                      </div>
                      <div className="admin-chartTrack">
                        <span
                          className="admin-chartBar is-primary"
                          style={{ width: `${clampPercent((point.revenue / analyticsSummary.maxRevenue) * 100)}%` }}
                          title={`Omzet: ${formatIDR(point.revenue)}`}
                        />
                      </div>
                    </div>
                    <div className="admin-chartValue">
                      <strong>{formatIDR(point.revenue)}</strong>
                      <small>
                        {trendMode === "sales" ? `${point.views} views` : `${point.orders} pesanan`}
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="admin-emptyInline">
              {analyticsLoading ? "Memuat tren harian..." : "Belum ada transaksi pada periode ini."}
            </div>
          )}
        </div>
      </div>

      {/* ── Blok 4: Antrean Operasional (Peringatan Stok + Renewal H-3) ── */}
      <div className="admin-overviewGrid">
        <div className="admin-panel">
          <div className="admin-panel-head admin-panel-head--split">
            <div>
              <div className="admin-panel-title">Peringatan Stok</div>
              <div className="admin-panel-sub">
                {analyticsSummary.stockAlertTotal > 0
                  ? `${analyticsSummary.outOfStockCount} habis · ${analyticsSummary.lowStockCount} menipis (<= 3)`
                  : "Semua stok varian aman"}
                {funnelSignals?.restockTotal > 0
                  ? ` · ${funnelSignals.restockTotal} permintaan restock`
                  : ""}
              </div>
            </div>
            {analyticsSummary.stockAlertTotal > 0 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenCriticalStock}>
                Lihat semua
              </button>
            ) : null}
          </div>
          <div className="admin-panel-body admin-stack">
            {analyticsSummary.stockAlerts.length ? (
              analyticsSummary.stockAlerts.map((variant) => {
                const stockNum = Number(variant.stock || 0);
                const isOut = stockNum <= 0;
                const reqCount = restockByVariantMap.get(variant.id) || 0;
                return (
                  <div key={variant.id} className="admin-alertItem">
                    <div className="admin-alertItemMain">
                      <strong>
                        {variant.product_name ? `${variant.product_name} · ` : ""}
                        {variant.name}
                      </strong>
                      <small>
                        {variant.duration_label || "Tanpa durasi"}
                        {reqCount > 0 ? ` · ${reqCount} minta restock` : ""}
                      </small>
                    </div>
                    <div className="admin-alertItemActions">
                      <span className={`admin-stockBadge ${isOut ? "is-out" : "is-low"}`}>
                        {isOut ? "Habis" : `Sisa ${stockNum}`}
                      </span>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        onClick={() => onQuickRestock(variant)}
                      >
                        Restock
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="admin-emptyInline">
                Tidak ada varian yang habis atau menipis. Kondisi katalog aman.
              </div>
            )}
          </div>
        </div>

        <div className="admin-panel" id="admin-renewal-queue">
          <div className="admin-panel-head admin-panel-head--split">
            <div>
              <div className="admin-panel-title">Pengingat Perpanjangan (H-3)</div>
              <div className="admin-panel-sub">
                Langganan yang segera berakhir — follow-up via WA untuk repeat order.
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onSelectTab("products")}
              title="Atur masa aktif (hari) pada tiap varian produk"
            >
              Atur durasi
            </button>
          </div>
          <div className="admin-panel-body admin-stack">
            {expiringSubscriptions.length ? (
              expiringSubscriptions.slice(0, 8).map((sub) => {
                const waLink = buildRenewalWhatsAppLink(sub);
                const reminded = Boolean(sub.renewal_reminded_at);
                return (
                  <div key={sub.order_item_id} className="admin-alertItem">
                    <div className="admin-alertItemMain">
                      <strong>
                        {sub.product_name || "Produk"} · {sub.variant_name || "Paket"}
                      </strong>
                      <small>
                        {sub.order_code || "-"} · {formatRelativeDaysUntil(sub.expires_at)}
                        {sub.customer_whatsapp ? ` · ${sub.customer_whatsapp}` : ""}
                      </small>
                    </div>
                    <div className="admin-alertItemActions">
                      {reminded ? (
                        <span className="admin-stockBadge is-ok">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          Diingatkan
                        </span>
                      ) : null}
                      {waLink ? (
                        <a
                          className="btn btn-sm btn-primary"
                          href={waLink}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => onMarkRenewalReminded?.(sub.order_item_id)}
                        >
                          <MessageSquare size={13} aria-hidden="true" />
                          <span>{reminded ? "Chat Lagi" : "Ingatkan WA"}</span>
                        </a>
                      ) : (
                        <span className="admin-emptyChip">Tanpa WA</span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="admin-emptyInline">
                Belum ada langganan yang akan berakhir dalam 3 hari. Isi kolom <strong>Masa aktif (hari)</strong> di edit paket Produk untuk mengaktifkan pelacakan otomatis.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Blok 5: Performa Katalog & Funnel Belanja + Status Kanonik ── */}
      <div className="admin-overviewGrid">
        <div className="admin-panel">
          <div className="admin-panel-head admin-panel-head--split">
            <div>
              <div className="admin-panel-title">Performa Katalog ({days} Hari)</div>
              <div className="admin-panel-sub">
                Berdasarkan pesanan selesai periode {days} hari.
              </div>
            </div>
            <div className="admin-chipRow" role="group" aria-label="Pilih tampilan katalog">
              <button
                type="button"
                aria-pressed={catalogView === "products"}
                className={`admin-chip admin-chip--sm ${catalogView === "products" ? "active" : ""}`}
                onClick={() => setCatalogView("products")}
              >
                Produk
              </button>
              <button
                type="button"
                aria-pressed={catalogView === "categories"}
                className={`admin-chip admin-chip--sm ${catalogView === "categories" ? "active" : ""}`}
                onClick={() => setCatalogView("categories")}
              >
                Kategori
              </button>
            </div>
          </div>

          <div className="admin-panel-body admin-stack">
            {catalogView === "products" ? (
              analyticsSummary.topProducts.length ? (
                analyticsSummary.topProducts.map((item, index) => (
                  <div key={`${item.name}-${index}`} className="admin-rankItem">
                    <div className="admin-rankIndex">#{index + 1}</div>
                    <div className="admin-rankCopy">
                      <strong>{item.name}</strong>
                      <small>
                        {new Intl.NumberFormat("id-ID").format(item.quantity)} terjual
                        {Number(item.profit || 0) > 0 && Number(item.profit) < Number(item.revenue)
                          ? ` · Laba ${formatIDR(item.profit)}`
                          : ""}
                      </small>
                    </div>
                    <div className="admin-rankMeta">{formatIDR(item.revenue)}</div>
                  </div>
                ))
              ) : (
                <div className="admin-emptyInline">
                  Belum ada pesanan selesai pada rentang {days} hari ini.
                </div>
              )
            ) : analyticsSummary.categories.length ? (
              analyticsSummary.categories.map((item, index) => (
                <div key={`${item.category}-${index}`} className="admin-rankItem compact">
                  <div className="admin-rankIndex">
                    <Package size={13} aria-hidden="true" />
                  </div>
                  <div className="admin-rankCopy">
                    <strong>{prettyCategory(item.category)}</strong>
                    <small>{new Intl.NumberFormat("id-ID").format(item.quantity)} item terjual</small>
                  </div>
                  <div className="admin-rankMeta">{formatIDR(item.revenue)}</div>
                </div>
              ))
            ) : (
              <div className="admin-emptyInline">Belum ada distribusi kategori pada periode ini.</div>
            )}
          </div>
        </div>

        <div className="admin-panel">
          <div className="admin-panel-head admin-panel-head--split">
            <div>
              <div className="admin-panel-title">Status Pesanan & Funnel ({days} Hari)</div>
              <div className="admin-panel-sub">
                Distribusi 5 status aktif & konversi sesi belanja.
              </div>
            </div>
            {funnelSignals?.paymentFailed > 0 ? (
              <span className="admin-riskBadge admin-riskBadge--danger">
                {funnelSignals.paymentFailed} gagal bayar
              </span>
            ) : null}
          </div>

          <div className="admin-panel-body admin-stack">
            <div className="admin-statusGrid">
              {CANONICAL_ORDER_STATUS_OPTIONS.map((option) => {
                const count = Number(orderStats.byStatus?.[option.value] || 0);
                const statusTotal = Math.max(1, orderStats.total || 0);
                const ratio = (count / statusTotal) * 100;
                return (
                  <div key={option.value} className="admin-statusMetric">
                    <div className="admin-statusMetricTop">
                      <span>{option.label}</span>
                      <strong>{count}</strong>
                    </div>
                    <div className="admin-progress">
                      <span
                        className={`is-tone-${option.value}`}
                        style={{ width: `${clampPercent(ratio)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="admin-dividerSoft" />

            {Array.isArray(funnelSummary.steps) && funnelSummary.steps.length ? (
              <div className="admin-miniGrid admin-miniGrid--3">
                {funnelSummary.steps.map((step, index) => (
                  <div className="admin-miniCard" key={step.event_name}>
                    <span>{FUNNEL_LABELS[step.event_name] || step.event_name}</span>
                    <strong>{Number(step.sessions || 0).toLocaleString("id-ID")}</strong>
                    <small>
                      {index === 0
                        ? "Sesi unik"
                        : `${Number(step.rate_from_previous || 0).toFixed(0)}% lanjut`}
                    </small>
                  </div>
                ))}
              </div>
            ) : (
              <div className="admin-emptyInline">
                {funnelUnavailable
                  ? "Analitik funnel belum aktif di server. Data akan muncul otomatis setelah pelacakan sesi tersedia."
                  : "Funnel mulai terisi setelah pengunjung membuka produk dan checkout."}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Blok 6: Analitik Lanjutan (Lipat agar Mobile Tetap Ringkas) ── */}
      <details className="admin-panel admin-collapsiblePanel">
        <summary className="admin-collapsibleSummary">
          <div>
            <div className="admin-panel-title">Analitik Pengunjung, Halaman & Promo ({days} Hari)</div>
            <div className="admin-panel-sub">
              {visitorStats.totalVisitors.toLocaleString("id-ID")} pengunjung unik ·{" "}
              {topPages.length} halaman terpopuler · {analyticsSummary.promoUsage.length} promo terpakai
            </div>
          </div>
          <span className="admin-collapsibleIcon" aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </summary>

        <div className="admin-collapsibleBody">
          <div className="admin-overviewGrid">
            <div className="admin-subPanel">
              <div className="admin-subPanelTitle">
                <Users size={15} aria-hidden="true" />
                <span>Pengunjung ({days} Hari)</span>
              </div>
              <div className="admin-miniGrid">
                <div className="admin-miniCard">
                  <span>Total unik</span>
                  <strong>{visitorStats.totalVisitors.toLocaleString("id-ID")}</strong>
                  <small>Dalam {days} hari</small>
                </div>
                <div className="admin-miniCard">
                  <span>Baru</span>
                  <strong>{visitorStats.newVisitors.toLocaleString("id-ID")}</strong>
                  <small>Kunjungan pertama</small>
                </div>
                <div className="admin-miniCard">
                  <span>Pengunjung lama</span>
                  <strong>{visitorStats.returningVisitors.toLocaleString("id-ID")}</strong>
                  <small>Sudah pernah berkunjung sebelumnya</small>
                </div>
                <div className="admin-miniCard">
                  <span>Kembali di hari lain</span>
                  <strong>{Number(cohortReturn || 0).toLocaleString("id-ID")}</strong>
                  <small>
                    {visitorStats.totalVisitors
                      ? `${((Number(cohortReturn || 0) / visitorStats.totalVisitors) * 100).toFixed(1)}% dalam ${days} hari`
                      : "Belum ada data"}
                  </small>
                </div>
              </div>
            </div>

            <div className="admin-subPanel">
              <div className="admin-subPanelTitle">
                <Tag size={15} aria-hidden="true" />
                <span>Promo Terpakai ({days} Hari)</span>
              </div>
              <div className="admin-stack">
                {analyticsSummary.promoUsage.length ? (
                  analyticsSummary.promoUsage.map((item) => (
                    <div key={item.code} className="admin-rankItem compact">
                      <div className="admin-rankCopy">
                        <strong>{item.code}</strong>
                        <small>{item.orders} pesanan selesai</small>
                      </div>
                      <div className="admin-rankMeta">{formatIDR(item.revenue)}</div>
                    </div>
                  ))
                ) : (
                  <div className="admin-emptyInline">Belum ada promo dipakai pada periode ini.</div>
                )}
              </div>
            </div>

            <div className="admin-subPanel admin-subPanel--wide">
              <div className="admin-subPanelTitle">
                <MapPin size={15} aria-hidden="true" />
                <span>Halaman Terpopuler ({days} Hari)</span>
              </div>
              <div className="admin-stack">
                {topPages.length ? (() => {
                  const maxCount = Math.max(1, ...topPages.map((p) => p.viewCount));
                  return topPages.slice(0, 8).map((page, index) => (
                    <div key={page.path} className="admin-rankItem">
                      <div className="admin-rankIndex">#{index + 1}</div>
                      <div className="admin-rankCopy" style={{ flex: 1 }}>
                        <strong className="admin-monoPath">{page.path}</strong>
                        <div className="admin-chartTrack" style={{ marginTop: 4 }}>
                          <span
                            className="admin-chartBar is-primary"
                            style={{ width: `${clampPercent((page.viewCount / maxCount) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="admin-rankMeta">
                        {page.viewCount.toLocaleString("id-ID")} views
                      </div>
                    </div>
                  ));
                })() : (
                  <div className="admin-emptyInline">Belum ada data kunjungan halaman.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}
