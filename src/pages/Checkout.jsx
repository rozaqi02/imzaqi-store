import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowLeft,
  BadgeCheck,
  Clock3,
  RefreshCw,
  ShieldCheck,
  TicketPercent,
  Mail,
  X,
  Trash2,
} from "lucide-react";
import { useCart } from "../context/CartContext";
import { usePromo } from "../hooks/usePromo";
import { formatIDR, getProductIconTone, validateWhatsApp } from "../lib/format";
import { checkStockAvailability } from "../lib/api";
import CheckoutSteps from "../components/CheckoutSteps";
import CheckoutExtrasPanel from "../components/CheckoutExtrasPanel";

import { markCheckoutVisited } from "../lib/cartReminder";
import EmptyState from "../components/EmptyState";
import { useToast } from "../context/ToastContext";
import { usePageMeta } from "../hooks/usePageMeta";
import { useAdaptiveMotion } from "../hooks/useAdaptiveMotion";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { useSwipeToDismiss } from "../hooks/useSwipeToDismiss";
import WhatsAppInput from "../components/WhatsAppInput";
import { loadBuyerDetails, saveBuyerDetails, variantNeedsBuyerEmail } from "../lib/buyerDetails";
import { trackFunnelEvent } from "../lib/funnelAnalytics";
import CartIcon from "../components/CartIcon";
import { ORDER_PROCESSING_ESTIMATE } from "../lib/storefrontService";

function calcTotal(subtotal, percent) {
  const discount = Math.round((subtotal * (percent || 0)) / 100);
  return { discount, total: Math.max(0, subtotal - discount) };
}

/* Unified Framer Motion Variants (Desktop & Mobile Unified Timing & Curves) */
const backdropVariants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.52, ease: [0.22, 1, 0.36, 1] } },
  exit:    { opacity: 0, transition: { duration: 0.44, ease: [0.32, 0.72, 0, 1] } },
};

const desktopDrawerVariants = {
  hidden:  { x: "104%", opacity: 0.72, scale: 0.992 },
  visible: {
    x: 0,
    opacity: 1,
    scale: 1,
    transition: {
      x: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
      opacity: { duration: 0.3, ease: "easeOut" },
      scale: { duration: 0.52, ease: [0.22, 1, 0.36, 1] },
    },
  },
  exit: {
    x: "104%",
    opacity: 0.68,
    scale: 0.994,
    transition: {
      x: { duration: 0.46, ease: [0.32, 0.72, 0, 1] },
      opacity: { duration: 0.34, ease: "easeIn" },
      scale: { duration: 0.38, ease: "easeInOut" },
    },
  },
};

const mobileBackdropVariants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] } },
  exit:    { opacity: 0, transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] } },
};

const mobileDrawerVariants = {
  hidden:  { y: "100%", opacity: 0.88 },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      y: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
      opacity: { duration: 0.16, ease: "easeOut" },
    },
  },
  exit: {
    y: "100%",
    opacity: 0.85,
    transition: {
      y: { duration: 0.2, ease: [0.32, 0.72, 0, 1] },
      opacity: { duration: 0.16, ease: "easeIn" },
    },
  },
};

export default function Checkout() {
  const nav = useNavigate();
  const location = useLocation();
  const backgroundLocation = location.state?.backgroundLocation;
  const isDrawerCheckout = Boolean(backgroundLocation);
  const cart = useCart();
  const { promo, apply, clear } = usePromo();
  const toast = useToast();
  const closeButtonRef = useRef(null);
  const drawerRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const motionMode = useAdaptiveMotion();
  const isMotionOff = motionMode === "off" || reduceMotion;

  const promoPercent = Number(promo?.percent || 0);
  const subtotal = cart.subtotal();
  const { discount, total } = calcTotal(subtotal, promoPercent);

  const [code, setCode] = useState(() => promo?.code || "");
  const [isVerifying, setIsVerifying] = useState(false);
  const [msg, setMsg] = useState("");
  const [closing, setClosing] = useState(false);
  const [stockWarnings, setStockWarnings] = useState({});
  const [customerWhatsApp, setCustomerWhatsApp] = useState(() => loadBuyerDetails().whatsapp);
  const [buyerEmail, setBuyerEmail] = useState(() => loadBuyerDetails().email);
  const [emailTouched, setEmailTouched] = useState(false);
  const [contactAttempted, setContactAttempted] = useState(false);
  const [isWaValid, setIsWaValid] = useState(() => validateWhatsApp(loadBuyerDetails().whatsapp).valid);
  const [isMobileSheet, setIsMobileSheet] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 720px)").matches : false
  );

  const drawerBodyRef = useRef(null);
  // A mobile keyboard can shrink the visual viewport without resizing the layout.
  useEffect(() => {
    if (!isMobileSheet) return;
    const viewport = window.visualViewport;
    const initialHeight = viewport?.height ?? window.innerHeight;
    let frame;
    function keepContactVisible() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const input = document.activeElement;
        const height = viewport?.height ?? window.innerHeight;
        const editing = input?.matches(".checkout-contactBlock input, .checkout-promo-card input, .checkout-item-controls input");
        const keyboard = editing && Math.max(initialHeight, window.innerHeight) - height > 120;
        document.body.classList.toggle("checkout-keyboard", Boolean(keyboard));
        if (!editing) return;
        const rect = input.getBoundingClientRect();
        const top = viewport?.offsetTop || 0;
        if (rect.bottom > top + height - 72 || rect.top < top + 60) {
          const delta = rect.top + rect.height / 2 - top - height / 2;
          (drawerBodyRef.current || window).scrollBy({ top: delta, behavior: "instant" });
        }
      });
    }
    const sources = [window, viewport].filter(Boolean);
    sources.forEach(target => target.addEventListener("resize", keepContactVisible));
    document.addEventListener("focusin", keepContactVisible);
    document.addEventListener("focusout", keepContactVisible);
    return () => {
      cancelAnimationFrame(frame);
      sources.forEach(target => target.removeEventListener("resize", keepContactVisible));
      document.removeEventListener("focusin", keepContactVisible);
      document.removeEventListener("focusout", keepContactVisible);
      document.body.classList.remove("checkout-keyboard");
    };
  }, [isMobileSheet]);

  const [promoStatus, setPromoStatus] = useState(null); // 'success' | 'error' | null
  const promoTimerRef = useRef(null);

  useEffect(() => () => window.clearTimeout(promoTimerRef.current), []);

  usePageMeta({
    title: "Checkout",
    description: "Cek order & total dulu sebelum bayar - biar gak salah.",
  });

  useEffect(() => {
    const next = promo?.code || "";
    setCode((prev) => (prev ? prev : next));
  }, [promo]);

  useEffect(() => {
    if (cart.items.length === 0) {
      setStockWarnings({});
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      checkStockAvailability(cart.items).then((result) => {
        if (!active) return;
        const warnings = {};
        result.outOfStock.forEach((item) => {
          warnings[item.variant_id] = { type: "out", available: 0 };
        });
        result.insufficient.forEach((item) => {
          warnings[item.variant_id] = { type: "insufficient", available: item.availableStock };
        });
        setStockWarnings(warnings);
      }).catch(() => {});
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cart.items]);

  useEffect(() => {
    markCheckoutVisited();
    if (!isDrawerCheckout) return undefined;

    document.documentElement.classList.add("checkout-open");
    document.body.classList.add("checkout-open");

    return () => {
      document.documentElement.classList.remove("checkout-open");
      document.body.classList.remove("checkout-open");
    };
  }, [isDrawerCheckout]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const media = window.matchMedia("(max-width: 720px)");
    const sync = (event) => setIsMobileSheet(event.matches);
    setIsMobileSheet(media.matches);

    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", sync);
      return () => media.removeEventListener("change", sync);
    }

    media.addListener(sync);
    return () => media.removeListener(sync);
  }, []);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  const itemCount = useMemo(() => cart.items.reduce((sum, item) => sum + Number(item.qty || 0), 0), [cart.items]);
  const hasStockIssue = useMemo(() => cart.items.some((item) => stockWarnings[item.variant_id]), [cart.items, stockWarnings]);
  const stockDisabledReason = hasStockIssue ? "Ada item yang stoknya abis atau kurang" : null;
  const requiresBuyerEmail = useMemo(
    () => cart.items.some((item) => variantNeedsBuyerEmail(item)),
    [cart.items]
  );
  const hasValidEmail = !requiresBuyerEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(buyerEmail || "").trim());
  const showEmailError = requiresBuyerEmail && !hasValidEmail && (emailTouched || contactAttempted);
  const showWaError = !isWaValid && contactAttempted;

  useEffect(() => {
    saveBuyerDetails({ whatsapp: customerWhatsApp, email: buyerEmail });
  }, [buyerEmail, customerWhatsApp]);

  const requestClose = useCallback(() => {
    setClosing((prev) => (prev ? prev : true));
  }, []);

  useDialogA11y({
    open: isDrawerCheckout,
    containerRef: drawerRef,
    onClose: requestClose,
    initialFocusSelector: ".checkout-drawerClose",
  });

  const drawerSwipe = useSwipeToDismiss({
    containerRef: drawerRef,
    onClose: requestClose,
    disabled: !isDrawerCheckout || !isMobileSheet || isMotionOff,
  });

  useEffect(() => {
    if (!isDrawerCheckout) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && event.target.tagName !== "INPUT" && event.target.tagName !== "TEXTAREA") {
        requestClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDrawerCheckout, requestClose]);

  useEffect(() => {
    if (!closing) return undefined;

    const timer = window.setTimeout(() => {
      if (backgroundLocation) {
        nav(-1);
        return;
      }

      nav("/", { replace: true });
    }, isMotionOff ? 100 : isMobileSheet ? 210 : 460);

    return () => window.clearTimeout(timer);
  }, [backgroundLocation, closing, isMobileSheet, isMotionOff, nav]);

  async function onApplyPromo() {
    const raw = String(code || "").trim();
    if (!raw) {
      const text = "Isi kode promonya dulu.";
      setMsg(text);
      toast.error(text);
      setPromoStatus("error");
      window.clearTimeout(promoTimerRef.current);
      promoTimerRef.current = window.setTimeout(() => setPromoStatus(null), 1500);
      return;
    }

    setMsg("");
    setIsVerifying(true);
    try {
      const result = await apply(raw);
      setMsg(result.message);
      if (result.ok) {
        toast.success(result.message);
        setPromoStatus("success");
      } else {
        toast.error(result.message);
        setPromoStatus("error");
      }
    } catch (e) {
      toast.error("Gagal cek kode promo. Coba lagi ya.");
    } finally {
      setIsVerifying(false);
      window.clearTimeout(promoTimerRef.current);
      promoTimerRef.current = window.setTimeout(() => setPromoStatus(null), 1500);
    }
  }



  function goPay() {
    setContactAttempted(true);
    if (cart.items.length === 0) {
      const text = "Keranjang masih kosong.";
      setMsg(text);
      toast.error(text);
      return;
    }

    if (hasStockIssue) {
      const text = "Ada item yang stoknya abis atau gak cukup. Hapus atau kurangi qty dulu.";
      setMsg(text);
      toast.error(text);
      return;
    }

    if (!isWaValid) {
      setMsg("");
      document.getElementById("whatsapp-input")?.focus();
      return;
    }

    if (!hasValidEmail) {
      setMsg("");
      document.getElementById("checkout-buyer-email")?.focus();
      return;
    }

    const buyerDetails = saveBuyerDetails({ whatsapp: customerWhatsApp, email: buyerEmail });
    trackFunnelEvent("begin_checkout", { metadata: { itemCount, total } });
    nav("/bayar", {
      state: {
        buyerDetails,
        ...(backgroundLocation ? { backgroundLocation } : {}),
      },
    });
  }

  function renderMobileTotal() {
    if (!cart.items.length || !isMobileSheet) return null;
    const bar = (
      <div className={`checkout-mobile-floating-bar ${isDrawerCheckout ? "checkout-mobile-floating-bar--drawer" : "phone-checkoutTotal"}`}>
        <div className="checkout-floating-bar-info">
          <span className="checkout-floating-bar-label">Total · {itemCount} item</span>
          {discount > 0 && <small>Hemat {formatIDR(discount)}</small>}
          <span className="checkout-floating-bar-price">{formatIDR(total)}</span>
          <span className="checkout-floating-bar-trust"><ShieldCheck size={12} aria-hidden="true" />QRIS aman</span>
        </div>
        <button type="button" className="btn btn-primary checkout-floating-bar-btn"
          aria-label={`Lanjut bayar ${formatIDR(total)}`} onClick={goPay}
          disabled={hasStockIssue} aria-describedby={stockDisabledReason ? "checkout-stock-reason" : undefined}>
          <span>Lanjut bayar</span><ArrowRight size={16} />
        </button>
        {stockDisabledReason && <span className="checkout-floating-bar-reason" id="checkout-stock-reason" role="status">{stockDisabledReason}</span>}
      </div>
    );
    return isDrawerCheckout ? bar : createPortal(bar, document.body);
  }

  function renderBuyerContact() {
    return (
      <div className="checkout-contactBlock">
        {isMobileSheet && <h2 className="phone-contactTitle">Kontak penerima</h2>}
        <WhatsAppInput
          value={customerWhatsApp}
          onChange={setCustomerWhatsApp}
          onValidChange={setIsWaValid}
          forceError={showWaError}
          compact
          rememberLast
          placeholder={isMobileSheet ? "0812-3456-7890" : undefined}
          label={isMobileSheet ? "WhatsApp" : "WhatsApp penerima"}
          helperText="Untuk menerima pesanan dan melacak statusnya."
        />
        {requiresBuyerEmail ? (
          <div className="checkout-emailField">
            <label htmlFor="checkout-buyer-email"><Mail size={14} /> Email aktivasi <span className="required" style={{ color: "#ef4444", fontWeight: "bold" }}>*</span> <span>(Wajib)</span></label>
            <input
              id="checkout-buyer-email"
              className="input"
              name="email"
               type="email"
               required
              inputMode="email"
              value={buyerEmail}
              onChange={(event) => setBuyerEmail(event.target.value)}
              onBlur={() => setEmailTouched(true)}
              placeholder="pembeli@email.com"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={showEmailError || undefined}
               aria-describedby={showEmailError ? "checkout-buyer-email-error checkout-email-help" : "checkout-email-help"}
             />
             <p id="checkout-email-help" className="hint">Untuk aktivasi paketmu.</p>
            {showEmailError ? (
              <div id="checkout-buyer-email-error" className="hint error-hint" role="alert">
                Masukkan email yang valid, contoh: nama@email.com
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  function renderPromoCard() {
    return (
      <div className="checkout-promo-card">
        <div className="checkout-promo-head">
          <div className="checkout-promo-title">
            <TicketPercent size={15} />
            <span>
              <strong>Kode promo</strong>
              <small>Masukkan kode sebelum bayar.</small>
            </span>
          </div>
          {promoPercent ? (
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => {
                clear();
                setCode("");
                setMsg("");
                toast.info("Promo di-reset.");
              }}
            >
              Hapus
            </button>
          ) : null}
        </div>

        <div className={`checkout-promo-controls ${promoStatus ? `promo-${promoStatus}` : ""}`}>
          <label htmlFor="checkout-promo-code" className="sr-only">
            Kode promo
          </label>
          <input
            id="checkout-promo-code"
            className="input"
            placeholder="CONTOH: HEMAT10"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            disabled={isVerifying}
            aria-describedby={msg ? "checkout-promo-message" : undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (!isVerifying) onApplyPromo();
              }
            }}
          />
          <button className="btn btn-sm" type="button" onClick={onApplyPromo} disabled={isVerifying}>
            {isVerifying ? "Mengecek..." : "Pakai kode"}
          </button>
        </div>

        {msg ? (
          <div
            id="checkout-promo-message"
            className={`checkout-promo-message ${promoPercent ? "ok" : ""}`}
            aria-live="polite"
            role="status"
          >
            {msg}
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="checkout-promo-saving" role="status">
            <BadgeCheck size={15} aria-hidden="true" />
            Kamu hemat {formatIDR(discount)} di pesanan ini.
          </div>
        ) : null}
      </div>
    );
  }

  function renderTrustSignals(compact = false) {
    return (
      <div className={`checkout-trustSignals${compact ? " is-compact" : ""}`} aria-label="Jaminan checkout">
        <span><ShieldCheck size={15} aria-hidden="true" />QRIS aman</span>
        <span><Clock3 size={15} aria-hidden="true" />Estimasi {ORDER_PROCESSING_ESTIMATE}</span>
        <span><RefreshCw size={15} aria-hidden="true" />Garansi sesuai paket</span>
      </div>
    );
  }

  function renderEmptyCheckout() {
    return (
      <div className="checkout-emptyConversion">
        {cart.hasBackup && cart.hasBackup() ? (
          <div className="checkout-restoreCard">
            <div className="checkout-restoreInfo">
              <strong>Ada pesanan tersimpan?</strong>
              <span>Pulihkan item dari checkout sebelumnya.</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-primary checkout-restoreBtn"
              onClick={() => {
                const restored = cart.restoreFromBackup();
                if (restored) {
                  toast.success("Keranjang sebelumnya berhasil dipulihkan!");
                }
              }}
            >
              <RefreshCw size={13} /> Pulihkan item
            </button>
          </div>
        ) : null}
        <EmptyState
          mascot="imzaqi_mascot"
          icon={<CartIcon size={30} strokeWidth={2.2} />}
          title="Keranjangmu masih kosong"
          description="Pilih paket yang pas, lalu lanjutkan pembayaran lewat QRIS."
          primaryAction={{ label: "Lihat produk populer", to: "/produk" }}
          secondaryAction={{ label: "Cek status", to: "/status" }}
        />
        <div className="checkout-quickPicks" aria-label="Produk yang paling dicari">
          <span>Paling dicari</span>
          <Link to="/produk/netflix">Netflix</Link>
          <Link to="/produk/canva">Canva</Link>
          <Link to="/produk/capcut">CapCut</Link>
        </div>
      </div>
    );
  }

  function renderSummary(extraClass = "") {
    return (
      <aside className={`card pad checkout-panel checkout-summary ${extraClass}`}>
        <div className="checkout-summaryBadge">{total === 0 && subtotal > 0 ? "GRATIS" : discount > 0 ? `${promoPercent}% hemat` : "Pembayaran aman"}</div>
        <div className="checkout-summaryLabel">Total pembayaran</div>
        <div className="checkout-summaryTotal">{formatIDR(total)}</div>

        <div className="checkout-summaryRows">
          <div className="checkout-summaryRow">
            <span>Subtotal</span>
            <b>{formatIDR(subtotal)}</b>
          </div>
          {discount > 0 ? (
            <div className="checkout-summaryRow checkout-summaryRow--saving">
              <span>Promo</span>
              <b>- {formatIDR(discount)}</b>
            </div>
          ) : null}
        </div>

        {renderTrustSignals(true)}

        <button className="btn btn-wide checkout-summaryBtn" type="button" aria-label={`Lanjut bayar ${formatIDR(total)}`} onClick={goPay} disabled={cart.items.length === 0 || hasStockIssue}>
          <span>Lanjut bayar</span>
          <ArrowRight size={16} />
        </button>

        <p className="checkout-summaryHint">Bayar instan via QRIS.</p>

        <Link className="checkout-summaryLink" to="/status">
          Punya ID order? Cek status
        </Link>
      </aside>
    );
  }

  // Shared drawer body content used by both mobile and desktop paths
  function renderDrawerContent() {
    return (
      <>
        <div
          className="checkout-drawerHandle"
          aria-hidden="true"
          style={isMobileSheet ? { touchAction: "none" } : undefined}
          {...(isMobileSheet ? drawerSwipe : {})}
        />
        <div
          className="checkout-drawerHead"
          style={isMobileSheet ? { touchAction: "none" } : undefined}
          {...(isMobileSheet ? drawerSwipe : {})}
        >
          <div className="checkout-drawerCopy">
            <h1 className="h1 checkout-drawerTitle">Pesananmu.</h1>
            <p className="checkout-drawerSub"><BadgeCheck size={14} aria-hidden="true" /><span>Tersimpan otomatis</span></p>
          </div>

          <button
            ref={closeButtonRef}
            className="checkout-drawerClose"
            type="button"
            onClick={requestClose}
            aria-label="Tutup checkout"
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        <div ref={drawerBodyRef} className="checkout-drawerBody">
          <div className="checkout-drawerSteps">
            <CheckoutSteps current="checkout" />
          </div>

          {cart.items.length > 0 && !isMobileSheet ? (
            <div className="checkout-summary-mobileWrap">{renderSummary("checkout-summary-mobile")}</div>
          ) : null}

          <div className="checkout-drawerGrid">
            <section className="card pad checkout-panel checkout-main">
              <div className="checkout-main-head">
                <div>
                  <h2 className="h3 checkout-main-title">
                    {cart.items.length === 0 ? "Belum ada pilihan" : "Daftar Paket"}
                  </h2>
                </div>
                {cart.items.length > 0 ? <span className="checkout-main-count">x{itemCount}</span> : null}
              </div>

              {cart.items.length === 0 ? (
                renderEmptyCheckout()
              ) : (
                <>
                  <div className="checkout-item-list">
                    {cart.items.map((item) => (
                      <CheckoutItemCard
                        key={item.variant_id}
                        item={item}
                        cart={cart}
                        toast={toast}
                        stockWarnings={stockWarnings}
                      />
                    ))}
                  </div>

                  {renderBuyerContact()}

                  <CheckoutExtrasPanel
                    defaultOpen={Boolean(promoPercent)}
                    promoSection={renderPromoCard()}
                  />
                </>
              )}
            </section>

            {cart.items.length > 0 ? renderSummary("checkout-summary-desktop") : null}
          </div>
        </div>

        {renderMobileTotal()}
      </>
    );
  }

  if (typeof document === "undefined") return null;

  if (!isDrawerCheckout) {
    // FULL-PAGE MODE (mobile + direct visits; desktop without overlay state)
    return (
      <div className="page checkout-page-full">
        <div className="container checkout-full-container">
          <div className="checkout-full-header">
            <button
              onClick={() => {
                if (typeof window !== "undefined" && window.history.state?.idx > 0) {
                  nav(-1);
                } else {
                  nav("/produk");
                }
              }}
              className="btn btn-ghost checkout-back-btn"
              aria-label="Kembali"
              type="button"
            >
              <ArrowLeft size={16} />
              <span>Kembali</span>
            </button>
            <div className="checkout-full-title-wrap hero-anim-wrap">
              <span className="checkout-full-kicker">Checkout</span>
              <h1 className="h1 checkout-full-title hero-anim-title">Pesananmu.</h1>
              <p className="checkout-full-sub hero-anim-sub">Periksa paket dan durasi sebelum lanjut bayar.</p>
            </div>
          </div>

          <div className="checkout-full-steps">
            <CheckoutSteps current="checkout" />
          </div>

          <div className={`checkout-full-grid${cart.items.length === 0 ? " is-empty" : ""}`}>
            <div className="checkout-full-main">
              {cart.items.length === 0 ? (
                <div className="card pad checkout-panel checkout-full-empty-card">
                  {renderEmptyCheckout()}
                </div>
              ) : (
                <div className="checkout-full-left-cards">
                  <section className="card pad checkout-panel checkout-full-items-panel">
                    <div className="checkout-main-head">
                      <div>
                        <h2 className="h3 checkout-main-title">Daftar Paket</h2>
                      </div>
                      <span className="checkout-main-count">x{itemCount}</span>
                    </div>

                    <div className="checkout-item-list">
                      {cart.items.map((item) => (
                        <CheckoutItemCard
                          key={item.variant_id}
                          item={item}
                          cart={cart}
                          toast={toast}
                          stockWarnings={stockWarnings}
                        />
                      ))}
                    </div>
                  </section>

                  <section className="card pad checkout-panel checkout-full-contact-panel">
                    {renderBuyerContact()}
                  </section>

                  <section className="card pad checkout-panel checkout-full-promo-panel">
                    <CheckoutExtrasPanel
                      defaultOpen={Boolean(promoPercent)}
                      promoSection={renderPromoCard()}
                    />
                  </section>
                </div>
              )}
            </div>

            {cart.items.length > 0 && (
              <aside className="checkout-full-side">
                {renderSummary("checkout-summary-full")}
              </aside>
            )}
          </div>
        </div>

        {renderMobileTotal()}
      </div>
    );
  }

  // UNIFIED PORTAL: framer-motion (Desktop & Mobile matching 1:1 physics, timing & curves)
  const drawerVariants = isMotionOff
    ? {
        hidden: { opacity: 0 },
        visible: { opacity: 1, transition: { duration: 0.1 } },
        exit: { opacity: 0, transition: { duration: 0.1 } },
      }
    : isMobileSheet
    ? mobileDrawerVariants
    : desktopDrawerVariants;

  const overlayVariants = isMotionOff
    ? {
        hidden: { opacity: 0 },
        visible: { opacity: 1, transition: { duration: 0.1 } },
        exit: { opacity: 0, transition: { duration: 0.1 } },
      }
    : isMobileSheet
    ? mobileBackdropVariants
    : backdropVariants;

  const drawerClass = isMobileSheet
    ? `checkout-drawer ${closing ? "checkout-mobile-closing" : "checkout-mobile-open"}`
    : `checkout-drawer ${closing ? "checkout-desktop-closing" : "checkout-desktop-open"}`;

  return createPortal(
    <div className="checkout-overlay" role="presentation">
      <motion.div
        className={`checkout-backdrop ${isMobileSheet ? "checkout-backdrop-mobile" : ""}`}
        variants={overlayVariants}
        initial="hidden"
        animate={closing ? "exit" : "visible"}
        onMouseDown={requestClose}
        aria-hidden="true"
      />

      <motion.div
        ref={drawerRef}
        className={drawerClass}
        variants={drawerVariants}
        initial="hidden"
        animate={closing ? "exit" : "visible"}
        onMouseDown={(event) => event.stopPropagation()}
        style={{
          willChange: "transform, opacity",
          transformOrigin: isMobileSheet ? "center bottom" : "right center",
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Checkout"
      >
        {renderDrawerContent()}
      </motion.div>
    </div>,
    document.body
  );
}

function CheckoutItemCard({ item, cart, toast, stockWarnings }) {
  const [pulseKind, setPulseKind] = useState(null);
  const pulseTimerRef = useRef(null);
  const removeTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (removeTimerRef.current) window.clearTimeout(removeTimerRef.current);
    },
    []
  );

  const triggerQtyPulse = useCallback(() => {
    setPulseKind("qty");
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setPulseKind(null), 380);
  }, []);

  const handleRemove = () => {
    if (pulseKind === "remove") return;
    setPulseKind("remove");
    if (removeTimerRef.current) window.clearTimeout(removeTimerRef.current);
    removeTimerRef.current = window.setTimeout(() => {
      cart.remove(item.variant_id);
      setPulseKind(null);
      toast.info(`${item.product_name} dihapus`, {
        title: "Keranjang",
         actionLabel: "Urungkan",
        duration: 6000,
        onAction: () =>
          cart.add(
            {
              id: item.variant_id,
              product_id: item.product_id,
              product_name: item.product_name,
              product_icon_url: item.product_icon_url || "",
              name: item.variant_name,
              duration_label: item.duration_label,
              price_idr: item.price_idr,
              description: item.description || "",
              guarantee_text: item.guarantee_text || "",
              category: item.category || undefined,
              catalog_line: item.catalog_line || undefined,
              stock: item.stock ?? null,
              requires_buyer_email: !!item.requires_buyer_email,
            },
            item.qty
          ),
      });
    }, 220);
  };

  const iconUrl = String(item?.product_icon_url || "").trim();

  return (
    <div
      className={`checkout-item-card${pulseKind === "qty" ? " is-qty-pulse" : ""}${pulseKind === "remove" ? " is-removing" : ""}`}
    >
      <div className="checkout-item-left">
        <div className="checkout-item-icon app-productIcon" data-brand-icon={getProductIconTone(item) || undefined}>
          {iconUrl ? (
            <img src={iconUrl} alt={`${item.product_name} icon`} loading="lazy" decoding="async" />
          ) : (
            <span className="app-productIconFallback">
              {String(item.product_name || "P").slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className="checkout-item-copy">
          <div className="checkout-item-name">{item.product_name}</div>
          <div className="checkout-item-meta">
            <span>{item.variant_name}</span>
            <span>{item.duration_label}</span>
          </div>
          {item.guarantee_text ? <div className="checkout-item-guarantee">{item.guarantee_text}</div> : null}
        </div>
      </div>

      <div className="checkout-item-controls">
        <div className="checkout-item-stepper">
          <button
            className="qty-btn"
            onClick={() => {
              cart.setQty(item.variant_id, item.qty - 1);
              triggerQtyPulse();
            }}
            aria-label={`Kurangi jumlah ${item.product_name}`}
            disabled={item.qty <= 1}
          >
            -
          </button>
          <input
            className={`qty${item.qty < 1 || item.qty > 99 ? " qty--invalid" : ""}`}
            type="number"
            min="1"
            max="99"
            value={item.qty}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val) && val >= 1 && val <= 99) {
                cart.setQty(item.variant_id, val);
                triggerQtyPulse();
              } else if (e.target.value === "") {
                cart.setQty(item.variant_id, 1);
                triggerQtyPulse();
              }
            }}
            aria-label={`Jumlah ${item.product_name}`}
            aria-invalid={item.qty < 1 || item.qty > 99}
          />
          <button
            className="qty-btn"
            onClick={() => {
              cart.setQty(item.variant_id, item.qty + 1);
              triggerQtyPulse();
            }}
            aria-label={`Tambah jumlah ${item.product_name}`}
            disabled={item.qty >= 99}
          >
            +
          </button>
        </div>

        <div className="checkout-item-price">
          <strong>{formatIDR((Number(item.price_idr) || 0) * (Number(item.qty) || 0))}</strong>
          {item.qty > 1 ? <small>{formatIDR(item.price_idr)} / item</small> : null}
        </div>

        <button
          className="checkout-item-remove"
          type="button"
          onClick={handleRemove}
          aria-label="Hapus item"
        >
          <Trash2 size={13} />
          <span>Hapus</span>
        </button>
      </div>
      {stockWarnings[item.variant_id] ? (
        <div
          role="alert"
          className={`checkout-stockWarn ${stockWarnings[item.variant_id].type}`}
        >
          <span className="checkout-stockWarn-text">
            {stockWarnings[item.variant_id].type === "out"
              ? "Stok abis nih - hapus dulu biar lanjut"
              : `Stok cuma ${stockWarnings[item.variant_id].available}, kamu pesan ${item.qty}`}
          </span>
          <div className="checkout-stockWarn-actions">
            {stockWarnings[item.variant_id].type === "insufficient" ? (
              <button
                type="button"
                className="btn btn-sm btn-ghost checkout-stockWarn-btn"
                onClick={() => {
                  cart.setQty(item.variant_id, stockWarnings[item.variant_id].available);
                  triggerQtyPulse();
                  toast.info(`Jumlah ${item.product_name} disesuaikan ke stok yang ada`);
                }}
              >
                Kurangi ke {stockWarnings[item.variant_id].available}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-sm btn-ghost checkout-stockWarn-btn"
              onClick={handleRemove}
            >
              Hapus item
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
