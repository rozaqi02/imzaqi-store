import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronDown, Mail, MessageSquare, Tag } from "lucide-react";
import { getOrderStatusOptionsFor } from "../../../lib/orderStatus";
import { formatIDR } from "../../../lib/format";
import {
  StatusBadge,
  buildWhatsAppActionLink,
  WHATSAPP_ACTION_TEMPLATES,
  formatAdminDate,
  getOrderItemCount,
} from "../adminUtils";

function AdminWhatsAppQuickAction({ order }) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState(null);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);

  const updateMenuPosition = useCallback(() => {
    const el = wrapRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 248;
    const estimatedHeight = 310;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const left = Math.max(10, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 10));
    setMenuPos({
      left,
      top: openUpward ? Math.max(10, rect.top - estimatedHeight - 6) : rect.bottom + 6,
      openUpward,
    });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    updateMenuPosition();

    function handlePointerDown(e) {
      if (
        wrapRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    }
    function handleKeyDown(e) {
      if (e.key === "Escape") setOpen(false);
    }
    function handleViewportChange() {
      setOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [open, updateMenuPosition]);

  if (!order.customer_whatsapp) return null;

  const primaryType = (() => {
    if (order.status === "pending" || order.status === "pending_payment") return "payment_reminder";
    if (order.status === "paid_reported" || order.status === "processing") return "processing";
    if (order.status === "done") return "credentials";
    return "chat";
  })();

  const primaryLink = buildWhatsAppActionLink(order, primaryType);

  return (
    <div className="admin-waActionWrap" ref={wrapRef}>
      <a
        className="btn btn-ghost btn-sm admin-waActionBtn"
        href={primaryLink}
        target="_blank"
        rel="noreferrer"
        title="Buka template WhatsApp cepat sesuai status"
      >
        <MessageSquare size={14} aria-hidden="true" />
        <span>WA</span>
      </a>
      <button
        type="button"
        className="btn btn-ghost btn-sm admin-waActionToggle"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Pilih template WhatsApp"
        title="Pilih template pesan WhatsApp"
      >
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {open && menuPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              className="admin-waActionMenu"
              role="menu"
              style={{
                position: "fixed",
                top: menuPos.top,
                left: menuPos.left,
              }}
            >
              <div className="admin-waActionMenuHead">Aksi Cepat Pesan WA</div>
              {WHATSAPP_ACTION_TEMPLATES.map((tpl) => {
                const link = buildWhatsAppActionLink(order, tpl.id);
                return (
                  <a
                    key={tpl.id}
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="admin-waMenuItem"
                  >
                    <strong>{tpl.label}</strong>
                    <span>{tpl.desc}</span>
                  </a>
                );
              })}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

/**
 * Memoized order row - virtual list re-renders only rows that change.
 */
function AdminOrderListItem({
  order,
  isSelected,
  onToggleSelect,
  onStatusChange,
  onOpenDetail,
  onCopyStatusLink,
}) {
  const itemCount = getOrderItemCount(order);
  const statusOptions = getOrderStatusOptionsFor(order.status);

  const buyerEmail =
    order.buyer_email ||
    (() => {
      const m = String(order.notes || "").match(/Email buyer:\s*([^\s\n\r]+)/i);
      return m ? m[1] : null;
    })();

  return (
    <article className={`admin-orderListItem status-${order.status}${isSelected ? " is-selected" : ""}`}>
      <label className="admin-orderListCheckbox">
        <input
          type="checkbox"
          className="admin-orderCheck"
          checked={isSelected}
          aria-label={`Pilih pesanan ${order.order_code || order.id}`}
          onChange={(e) => onToggleSelect(order.id, e.target.checked)}
        />
      </label>

      <div className="admin-orderListMain">
        <div className="admin-orderListTop">
          <div className="admin-order-code">{order.order_code || order.id}</div>
          <StatusBadge status={order.status} />
          {order.late_payment_report ? (
            <span className="admin-riskBadge admin-riskBadge--danger" title="Pembeli lapor bayar melewati batas reservasi">
              <AlertTriangle size={11} aria-hidden="true" />
              Telat bayar
            </span>
          ) : null}
        </div>
        <div className="admin-order-sub">
          <span>{formatAdminDate(order.created_at)}</span>
          <span>· {itemCount} item</span>
          {order.customer_whatsapp ? <span>· {order.customer_whatsapp}</span> : null}
          {buyerEmail ? (
            <span className="admin-orderSubEmail">
              <Mail size={11} aria-hidden="true" />
              {buyerEmail}
            </span>
          ) : null}
        </div>
        <div className="admin-orderListBottom">
          <strong className="admin-orderTotal">{formatIDR(order.total_idr)}</strong>
          {order.promo_code ? (
            <span className="admin-orderTag">
              <Tag size={10} aria-hidden="true" />
              {order.promo_code}
            </span>
          ) : null}
          {order.referral_code ? (
            <span className="admin-orderTag admin-orderTag--muted">Ref: {order.referral_code}</span>
          ) : null}
        </div>
      </div>

      <div className="admin-orderListRight">
        <select
          className="input admin-select admin-orderInlineSelect"
          value={String(order.status || "pending")}
          aria-label={`Ubah status pesanan ${order.order_code || order.id}`}
          onChange={(e) => onStatusChange(order.id, e.target.value, order.status)}
        >
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="admin-orderRowActions">
          <AdminWhatsAppQuickAction order={order} />
          <button className="btn btn-sm" type="button" onClick={() => onOpenDetail(order.id)}>
            Detail
          </button>
          <button
            className="btn btn-ghost btn-sm admin-desktopOnly"
            type="button"
            onClick={() => onCopyStatusLink(order.order_code)}
            title="Salin link status"
          >
            Link
          </button>
        </div>
      </div>
    </article>
  );
}

export default React.memo(AdminOrderListItem);
