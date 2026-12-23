import React, { useMemo } from "react";
import { History, RefreshCw } from "lucide-react";
import StorefrontPromotionSettings from "../components/StorefrontPromotionSettings";
import { formatAdminDate, formatCompactNumber } from "../adminUtils";

export default function SettingsPane({
  settingsWhatsApp,
  setSettingsWhatsApp,
  settingsQrisBase,
  setSettingsQrisBase,
  settingsQrisImageUrl,
  setSettingsQrisImageUrl,
  saveWhatsApp,
  saveQrisSettings,
  settings,
  promotionDraftCache,
  products,
  flashSales,
  setSettings,
  handleSelectTab,
  lastSyncedAt,
  qrisModeLabel,
  qrisModeCopy,
  storePulse,
  analyticsSummary,
  auditLogs = [],
  auditLogsLoading = false,
  onRefreshAuditLogs,
}) {
  const isWaDirty = useMemo(
    () => String(settingsWhatsApp || "").trim() !== String(settings?.whatsapp?.number || "").trim(),
    [settingsWhatsApp, settings?.whatsapp?.number]
  );

  const isQrisDirty = useMemo(() => {
    const saved = settings?.qris || {};
    return (
      String(settingsQrisBase || "").trim() !== String(saved.base_payload || "").trim() ||
      String(settingsQrisImageUrl || "").trim() !== String(saved.image_url || "").trim()
    );
  }, [settingsQrisBase, settingsQrisImageUrl, settings?.qris]);

  return (
    <div className="admin-settingsGrid admin-workspaceScroll">
      <div className="admin-panel">
        {/* Section 1: Kontak & Pembayaran */}
        <div className="admin-panel-head admin-panel-head--split">
          <div>
            <div className="admin-panel-title">Kontak & Pembayaran QRIS</div>
            <div className="admin-panel-sub">Konfigurasi WhatsApp admin dan generator QRIS dinamis.</div>
          </div>
          {isWaDirty || isQrisDirty ? <span className="admin-dirtyBadge">Belum disimpan</span> : null}
        </div>

        <div className="admin-panel-body">
          <div className="admin-form-grid admin-form-grid--settings">
            <label className="admin-field admin-field-full">
              <span>WhatsApp Admin</span>
              <input
                className="input"
                value={settingsWhatsApp}
                placeholder="62813..."
                onChange={(e) => setSettingsWhatsApp(e.target.value)}
              />
              <div className="hint subtle">Format angka saja, contoh 62813…</div>
            </label>

            <label className="admin-field admin-field-full">
              <span>QRIS Base Payload</span>
              <textarea
                className="input admin-textarea"
                rows={4}
                value={settingsQrisBase}
                placeholder="000201..."
                onChange={(e) => setSettingsQrisBase(e.target.value)}
              />
              <div className="hint subtle">Dipakai generate QR dengan nominal otomatis.</div>
            </label>

            <label className="admin-field admin-field-full">
              <span>Fallback QR Image URL</span>
              <input
                className="input"
                value={settingsQrisImageUrl}
                placeholder="https://..."
                onChange={(e) => setSettingsQrisImageUrl(e.target.value)}
              />
              <div className="hint subtle">Opsional jika generator QR gagal.</div>
            </label>
          </div>

          <div className="admin-form-actions">
            <button
              className={`btn ${isWaDirty ? "btn-primary" : "btn-ghost"}`}
              type="button"
              onClick={() => saveWhatsApp(settingsWhatsApp)}
            >
              Simpan WhatsApp
            </button>
            <button
              className={`btn ${isQrisDirty ? "btn-primary" : "btn-ghost"}`}
              type="button"
              onClick={() => saveQrisSettings(settingsQrisBase, settingsQrisImageUrl)}
            >
              Simpan QRIS
            </button>
          </div>
        </div>

        <StorefrontPromotionSettings
          settings={settings}
          draftCache={promotionDraftCache}
          products={products}
          flashSales={flashSales}
          onSaved={(key, value) => setSettings((current) => ({ ...current, [key]: value }))}
          onManageFlashSales={() => handleSelectTab("flashsale")}
          onManageProducts={() => handleSelectTab("products")}
        />

        {/* Section 3: Catatan sistem */}
        <div className="admin-panel-head admin-panel-head--section">
          <div>
            <div className="admin-panel-title">Status Sistem</div>
            <div className="admin-panel-sub">Ringkasan sinkronisasi dan status pembayaran toko.</div>
          </div>
        </div>

        <div className="admin-panel-body">
          <div className="admin-miniGrid admin-miniGrid--3">
            <div className="admin-miniCard">
              <span>Sinkronisasi terakhir</span>
              <strong>{lastSyncedAt ? formatAdminDate(lastSyncedAt) : "-"}</strong>
              <small>Klik Sinkron di atas bila perlu muat ulang</small>
            </div>
            <div className="admin-miniCard">
              <span>QRIS</span>
              <strong>{qrisModeLabel}</strong>
              <small>{qrisModeCopy}</small>
            </div>
            <div className="admin-miniCard">
              <span>Traffic hari ini</span>
              <strong>{formatCompactNumber(storePulse?.today_views || 0)} views</strong>
              <small>
                {storePulse?.today_orders || analyticsSummary?.todayOrders || 0} pesanan masuk
              </small>
            </div>
          </div>
        </div>

        {/* Section 4: Riwayat Aktivitas Admin (admin_audit_logs) */}
        <div className="admin-panel-head admin-panel-head--split admin-panel-head--section">
          <div>
            <div className="admin-panel-title admin-titleWithIcon">
              <History size={15} aria-hidden="true" />
              <span>Riwayat Aktivitas Admin</span>
            </div>
            <div className="admin-panel-sub">Catatan perubahan penting dari tabel audit log.</div>
          </div>
          {onRefreshAuditLogs ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={auditLogsLoading}
              onClick={onRefreshAuditLogs}
            >
              <RefreshCw size={13} className={auditLogsLoading ? "adm-spin" : ""} aria-hidden="true" />
              <span>Muat ulang</span>
            </button>
          ) : null}
        </div>

        <div className="admin-panel-body admin-stack">
          {auditLogsLoading && auditLogs.length === 0 ? (
            <div className="admin-emptyInline">Memuat riwayat aktivitas...</div>
          ) : auditLogs.length > 0 ? (
            auditLogs.slice(0, 20).map((log) => (
              <div key={log.id} className="admin-rankItem compact">
                <div className="admin-rankCopy">
                  <strong>
                    {log.action} · <span className="admin-monoPath">{log.table_name}</span>
                  </strong>
                  <small>
                    {log.record_id ? `ID: ${log.record_id} · ` : ""}
                    {formatAdminDate(log.created_at)}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <div className="admin-emptyInline">
              Belum ada catatan aktivitas di tabel <code>admin_audit_logs</code>.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
