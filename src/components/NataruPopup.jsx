import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { fetchActiveFlashSales, fetchProducts, fetchSettings } from "../lib/api";
import { buildFlashOffers } from "../lib/flashOffers";
import { flashPackageLink, normalizePromotion, promotionDestination } from "../lib/storefrontPromotions";
import { useStorefrontOverlayBlocked } from "../hooks/useFunnelRoute";
import { useDialogA11y } from "../hooks/useDialogA11y";
import useOverlaySlot from "../hooks/useOverlaySlot";
import NataruPopupContent from "./NataruPopupContent";

const SUPPRESS_DATE_KEY = "imzaqi_nataru_suppress_date_v1";
const SESSION_DONE_KEY = "imzaqi_nataru_popup_done";
const today = () => new Date().toDateString();

function wasHandled() {
  try {
    return (
      sessionStorage.getItem(SESSION_DONE_KEY) === "true" ||
      localStorage.getItem(SUPPRESS_DATE_KEY) === today()
    );
  } catch {
    return false;
  }
}

export default function NataruPopup() {
  const navigate = useNavigate();
  const location = useLocation();
  const blocked = useStorefrontOverlayBlocked();
  const [config, setConfig] = useState(null);
  const [flashOffers, setFlashOffers] = useState([]);
  const [warmedUp, setWarmedUp] = useState(false);
  const [handled, setHandled] = useState(wasHandled);
  const modalRef = useRef(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchSettings({ useCache: true }).catch(() => ({})),
      fetchActiveFlashSales({ useCache: true }).catch(() => []),
      fetchProducts({ includeInactive: false, useCache: true }).catch(() => []),
    ]).then(([settings, sales, products]) => {
      if (!alive) return;
      const next = normalizePromotion("nataru_popup", settings?.nataru_popup);
      if (next.enabled) setConfig(next);
      setFlashOffers(buildFlashOffers(sales, products, Date.now()).slice(0, 4));
    });
    return () => {
      alive = false;
    };
  }, []);

  const eligible = Boolean(
    !blocked &&
      config?.enabled &&
      !handled &&
      !wasHandled() &&
      !(config?.show_on === "home" && location.pathname !== "/")
  );

  useEffect(() => {
    if (!eligible) {
      setWarmedUp(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setWarmedUp(true), 1200);
    return () => window.clearTimeout(timer);
  }, [eligible]);

  const open = useOverlaySlot("nataruPopup", { ready: eligible && warmedUp });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const close = () => {
    try {
      sessionStorage.setItem(SESSION_DONE_KEY, "true");
    } catch {}
    setHandled(true);
    window.dispatchEvent(new CustomEvent("imzaqi_nataru_popup_closed"));
  };

  const suppress = () => {
    try {
      localStorage.setItem(SUPPRESS_DATE_KEY, today());
    } catch {}
    close();
  };

  const go = () => {
    const destination = promotionDestination(config?.link || "/produk", null);
    close();
    if (/^https?:\/\//i.test(destination)) window.location.assign(destination);
    else navigate(destination);
  };

  const selectOffer = (offer) => {
    if (!offer?.product || !offer?.variant) return;
    close();
    navigate(flashPackageLink(offer.product.slug, offer.variant.id));
  };

  useDialogA11y({
    open: open && !blocked,
    containerRef: modalRef,
    onClose: close,
    initialFocusSelector: ".nataru-popup-close",
  });

  if (!open || blocked || !config) return null;

  return createPortal(
    <div className="nataru-popup-backdrop" onClick={close} role="presentation">
      <div
        className="nataru-popup-card"
        ref={modalRef}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nataru-popup-title"
      >
        <button
          type="button"
          className="nataru-popup-close"
          aria-label="Tutup pop-up Nataru"
          onClick={close}
        >
          <X size={18} />
        </button>
        <NataruPopupContent
          config={config}
          flashOffers={flashOffers}
          onSelectOffer={selectOffer}
          onNavigate={go}
          onSuppress={suppress}
          titleId="nataru-popup-title"
        />
      </div>
    </div>,
    document.body
  );
}
