import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Check, CheckCircle2, Copy, PackageSearch, ShieldCheck, X } from "lucide-react";
import { useDialogA11y } from "../../../hooks/useDialogA11y";
import { copyToClipboard } from "../../../utils/clipboard";
import { formatIDR } from "../../../lib/format";
import { fireConfetti } from "../../../components/Confetti";
import { STORE_WHATSAPP } from "../../../lib/productCategories";

const COPY_TIMEOUT_MS = 1800;

function WhatsAppIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35zM12.05 21.5h-.01a9.47 9.47 0 0 1-4.83-1.32l-.35-.2-3.58.94.96-3.49-.23-.36a9.46 9.46 0 0 1-1.45-5.04c0-5.23 4.26-9.49 9.5-9.49a9.43 9.43 0 0 1 6.71 2.78 9.42 9.42 0 0 1 2.77 6.71c0 5.24-4.26 9.49-9.49 9.49zM20.06 3.93A11.34 11.34 0 0 0 12.05.5C5.8.5.72 5.58.72 11.83c0 2 .52 3.95 1.51 5.67L.62 23.5l6.1-1.6a11.32 11.32 0 0 0 5.32 1.35h.01c6.25 0 11.33-5.08 11.33-11.33 0-3.03-1.18-5.87-3.32-8.01z" />
    </svg>
  );
}
const QRIS_EXPIRY_MS = 30 * 60 * 1000; // 30 menit

export function QRISSkeleton() {
  return (
    <div className="qris-skeleton" role="status" aria-label="Memuat QRIS">
      <div className="qris-skeletonBox" />
    </div>
  );
}

export function QRISZoomModal({ open, qrisUrl, onClose }) {
  const [phase, setPhase] = useState("entering");
  const zoomContentRef = useRef(null);

  useDialogA11y({
    open,
    containerRef: zoomContentRef,
    onClose,
    initialFocusSelector: ".pay-zoomClose",
  });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const f1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setPhase("open");
      });
    });
    return () => cancelAnimationFrame(f1);
  }, [open]);

  if (!open || !qrisUrl) return null;

  const handleClose = () => {
    setPhase("closing");
    setTimeout(onClose, 200);
  };

  return createPortal(
    <div 
      className={`pay-zoomOverlay pay-zoom-${phase}`} 
      onClick={handleClose}
      role="presentation"
    >
      <div 
        ref={zoomContentRef}
        className="pay-zoomContent" 
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="QRIS perbesar"
      >
        <button 
          className="pay-zoomClose" 
          type="button" 
          onClick={handleClose} 
          aria-label="Tutup perbesar"
        >
          <X size={22} />
        </button>
        <img src={qrisUrl} alt="QRIS Perbesar" className="pay-zoomImg" />
        <div className="pay-zoomTip">Ketuk di luar gambar untuk kembali</div>
      </div>
    </div>,
    document.body
  );
}

export function OrderSuccessModal({ open, orderCode, statusUrl, adminWaUrl, onClose, onCopied, isAcademicOrder = false }) {
  const [copied, setCopied] = useState(false);
  const modalRef = useRef(null);

  useDialogA11y({
    open,
    containerRef: modalRef,
    onClose,
    initialFocusSelector: ".pay-successClose",
  });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      fireConfetti(window.innerWidth / 2, window.innerHeight * 0.4);
    }
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  async function copyCode() {
    try {
      await copyToClipboard(orderCode);
      setCopied(true);
      setTimeout(() => setCopied(false), COPY_TIMEOUT_MS);
      onCopied?.();
    } catch {
      // Ignore clipboard failure.
    }
  }

  const academicWaUrl = `https://wa.me/${STORE_WHATSAPP.academic}?text=${encodeURIComponent(
    `Halo Admin Jasa Akademik, saya telah menyelesaikan pembayaran dengan ID Order: ${orderCode}`
  )}`;

  return createPortal(
    <div className="modal-backdrop pay-overlay" onMouseDown={onClose} role="presentation">
      <div
        ref={modalRef}
        className="modal pay-successModal pay-successModal--animate"
        role="dialog"
        aria-modal="true"
        aria-label="Order berhasil"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-head pay-successHead">
          <div className="pay-successTitleRow">
            <span className="pay-successTick" aria-hidden="true">
              <CheckCircle2 size={22} strokeWidth={2.4} />
            </span>
            <div>
              <div className="modal-title">Pembayaran terkirim</div>
              <div className="modal-sub">Admin cek paling lama 30 menit (layanan 08.00–22.00 WIB).</div>
            </div>
          </div>
          <button className="pay-successClose" type="button" onClick={onClose} aria-label="Tutup">
            <X size={16} strokeWidth={2.4} />
          </button>
        </div>

        <div className="modal-body">
          <div className="pay-successHero">
            <div className="pay-successKicker">ID order kamu</div>
            <div className="pay-successCodeRow">
              <div className="pay-successCode" style={{ whiteSpace: "nowrap" }}>{orderCode}</div>
              <button
                className={`pay-successCopy${copied ? " is-copied" : ""}`}
                type="button"
                onClick={copyCode}
                aria-label={copied ? "ID tersalin" : "Salin ID order"}
                title={copied ? "ID tersalin" : "Salin ID order"}
              >
                {copied ? <Check size={16} strokeWidth={2.6} aria-hidden="true" /> : <Copy size={16} strokeWidth={2.2} aria-hidden="true" />}
              </button>
            </div>
            <p className="pay-successLead">Simpan ID ini buat lacak pesananmu.</p>
          </div>

          <div className="pay-successActions">
            <a
              className="btn btn-wide btn-primary pay-successBtnPrimary"
              href={isAcademicOrder ? academicWaUrl : adminWaUrl}
              target="_blank"
              rel="noreferrer"
            >
              <WhatsAppIcon size={18} />
              <span>Hubungi Admin</span>
            </a>
            <Link className="btn btn-ghost pay-successBtnGhost" to={statusUrl}>
              <PackageSearch size={16} strokeWidth={2.2} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>Cek Status</span>
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function useModalCountUp(active, target, duration = 520) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) {
      setValue(0);
      return undefined;
    }

    const end = Number(target) || 0;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (reduce || !end) {
      setValue(end);
      return undefined;
    }

    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(end * eased));
      if (t < 1) requestAnimationFrame(tick);
    };

    const frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, target, duration]);

  return value;
}

export function ConfirmPaymentModal({ open, onConfirm, onCancel, total, items, isFree }) {
  const modalRef = useRef(null);
  const animatedTotal = useModalCountUp(open && !isFree, total);

  useDialogA11y({
    open,
    containerRef: modalRef,
    onClose: onCancel,
    initialFocusSelector: ".pay-confirmPrimaryBtn",
  });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const itemCount = (items || []).reduce((sum, item) => sum + Number(item.qty || 0), 0);

  const declarationTitle = isFree
    ? "Konfirmasi order promo 100%"
    : "Sudah transfer sesuai nominal";
  const declarationDesc = isFree
    ? "Order gratis tanpa transfer. Admin akan langsung menyiapkan akun kamu."
    : `Pembayaran ${formatIDR(total)} sudah selesai via m-banking / e-wallet. Admin akan mengecek pembayaran dan memproses pesanan dalam 5 sampai 30 menit.`;

  return createPortal(
    <div className="modal-backdrop pay-overlay pay-confirmOverlay" onMouseDown={onCancel} role="presentation">
      <div
        ref={modalRef}
        className="pay-confirmModal pay-confirmModal--animate"
        role="dialog"
        aria-modal="true"
        aria-label="Konfirmasi Pembayaran"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pay-sheetGrabBar" aria-hidden="true" />

        <div className="pay-confirmModalHeader">
          <div className="pay-confirmModalHeaderIcon">
            {isFree ? (
              <CheckCircle2 size={18} strokeWidth={2.4} />
            ) : (
              <ShieldCheck size={18} strokeWidth={2.4} />
            )}
          </div>
          <div className="pay-confirmModalHeaderCopy">
            <div className="pay-confirmModalTitle">{isFree ? "Konfirm Order Gratis" : "Konfirmasi Pembayaran"}</div>
            <div className="pay-confirmModalSub">
              Siap dikonfirmasi · ID order akan dibuat
            </div>
          </div>
          <button className="pay-confirmCloseBtn" type="button" onClick={onCancel} aria-label="Tutup">
            <X size={16} strokeWidth={2.4} />
          </button>
        </div>

        <div className="pay-confirmModalBody">
          <aside className="pay-confirmAside" aria-label="Ringkasan pembayaran">
            <div className="pay-confirmTotalCard pay-confirmTotalCard--pulse">
              <div className="pay-confirmTotalLabel">{isFree ? "Total setelah promo" : "Total tagihan"}</div>
              <div className="pay-confirmTotalAmount">
                {isFree ? "Gratis" : formatIDR(animatedTotal)}
              </div>
              <div className="pay-confirmTotalMeta">
                <span>{itemCount} item</span>
                {isFree ? (
                  <span className="pay-confirmTotalBadge is-promo">Promo 100%</span>
                ) : null}
              </div>
            </div>
          </aside>

          <div className="pay-confirmMain">
            <div className="pay-confirmDeclarationTextOnly" aria-label="Pernyataan Konfirmasi">
              <strong className="pay-confirmDeclarationTitle">{declarationTitle}</strong>
              <span className="pay-confirmDeclarationDesc">{declarationDesc}</span>
            </div>

            <div className="pay-confirmActionsNew">
              <button
                className="pay-confirmPrimaryBtn is-ready"
                type="button"
                onClick={onConfirm}
              >
                <Check size={16} strokeWidth={2.5} />
                {isFree ? "Konfirmasi Order" : "Saya Sudah Bayar"}
              </button>
              <button className="pay-confirmSecondaryBtn" type="button" onClick={onCancel}>
                Cek lagi
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function useQrisTimer(active) {
  const TOTAL_MS = QRIS_EXPIRY_MS;
  const [remaining, setRemaining] = useState(TOTAL_MS);
  const startRef = useRef(null);

  useEffect(() => {
    if (!active) {
      setRemaining(TOTAL_MS);
      startRef.current = null;
      return;
    }
    startRef.current = Date.now();
    setRemaining(TOTAL_MS);

    const id = setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const left = Math.max(0, TOTAL_MS - elapsed);
      setRemaining(left);
      if (left === 0) clearInterval(id);
    }, 1000);

    return () => clearInterval(id);
  }, [active, TOTAL_MS]);

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  const expired = remaining === 0;
  const urgent = remaining <= 5 * 60 * 1000 && remaining > 0;
  const label = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  const reset = useCallback(() => {
    startRef.current = Date.now();
    setRemaining(TOTAL_MS);
  }, [TOTAL_MS]);

  return { label, expired, urgent, remaining, reset };
}
