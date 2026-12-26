import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Eye, ShoppingBag } from "lucide-react";
import { useDeviceCapability } from "../hooks/useIsMobile";
import { usePresence } from "../context/PresenceContext";
import HeroCatalogBackdrop from "./HeroCatalogBackdrop";
import { formatIDR } from "../lib/format";
import { SUPPORT_HOURS } from "../lib/storefrontService";

/* Info user online real-time (Supabase Realtime Presence) dengan ikon mata berkedip */
function HeroOnlineBadge({ activeShoppers }) {
  const count = Math.max(1, Number(activeShoppers) || 1);
  return (
    <div className="hx-eyebrow-row">
      <span
        className="hx-live-badge"
        role="status"
        aria-live="polite"
        aria-label={`${count.toLocaleString("id-ID")} user sedang online`}
      >
        <span className="hx-live-eye" aria-hidden="true">
          <Eye size={15} strokeWidth={2.35} className="hx-live-eye-icon" />
        </span>
        <span className="hx-live-copy">
          <strong>{count.toLocaleString("id-ID")}</strong> sedang online
        </span>
      </span>
    </div>
  );
}

/* Satu baris bukti sosial (menggantikan tiga chip kecil) */
function HeroTrustBar({ totalOrderCount }) {
  const orderCount = Number(totalOrderCount);
  return (
    <p className="hx-trust-line" role="region" aria-label="Bukti toko">
      {Number.isSafeInteger(orderCount) && orderCount > 0 && (
        <>
          <span><strong>{orderCount.toLocaleString("id-ID")}</strong> pesanan selesai</span>
          <span className="hx-trust-sep" aria-hidden="true">·</span>
        </>
      )}
      <span>Bayar QRIS</span>
      <span className="hx-trust-sep" aria-hidden="true">·</span>
      <span>Admin {SUPPORT_HOURS}</span>
    </p>
  );
}

/* Patokan harga (minimal Rp5.000) + nama aplikasi terlaris, diambil dari data produk asli */
function buildHeroOffer(products) {
  const active = (products || []).filter(
    (p) => p && p.is_active !== false && (p.product_variants || []).some((v) => v?.is_active !== false)
  );
  if (!active.length) return null;
  const eligiblePrices = active
    .flatMap((p) => (p.product_variants || []).filter((v) => v?.is_active !== false))
    .map((v) => Number(v.price_idr))
    .filter((n) => Number.isFinite(n) && n >= 5000);
  const from = eligiblePrices.length ? Math.min(...eligiblePrices) : 5000;
  const sold = (p) => (p.product_variants || []).reduce((sum, v) => sum + Number(v?.sold_count || 0), 0);
  const names = [...active]
    .sort((a, b) => sold(b) - sold(a))
    .slice(0, 4)
    .map((p) => p.name);
  return { from, names, total: active.length };
}
/* Main Hero */
const HEADLINE_LINES = [
  ["Langganan", "premium"],
  ["gak", "harus", "mahal."],
];
const HEADLINE_ARIA_LABEL = HEADLINE_LINES.map((line) => line.join(" ")).join(" ");

function useHeroVisibility(heroRef) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (active) return;
    const headline = heroRef.current?.querySelector(".hx-headline");
    const bounds = headline?.getBoundingClientRect();
    let inView = !bounds || typeof IntersectionObserver === "undefined" ||
      (bounds.bottom > 0 && bounds.top < window.innerHeight);
    let frame;

    // Allow the initial pose to paint before starting the one-shot entrance.
    function schedule() {
      cancelAnimationFrame(frame);
      if (document.hidden || !inView) return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (!document.hidden && inView) setActive(true);
        });
      });
    }

    let observer;
    if (headline && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        schedule();
      });
      observer.observe(headline);
    }
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [active, heroRef]);

  return active;
}

function HeroHeadline({ reduced = false }) {
  // Line 1: "Langganan premium" (solid editorial tone)
  // Line 2: "gak harus mahal." (unified accent phrase, no alternating word-by-word colors)
  let wordIndex = 0;

  return (
    <h1
      className={`hx-headline hx-headline--kinetic${reduced ? " hx-headline--static" : " hx-headline--enter"}`}
      aria-label={HEADLINE_ARIA_LABEL}
    >
      {HEADLINE_LINES.map((lineWords, lineIndex) => {
        const isAccent = lineIndex === 1;
        return (
          <span className="hx-headline-line" aria-hidden="true" key={lineIndex}>
            {lineWords.map((word, pos) => {
              const index = wordIndex++;
              return (
                <span key={`${index}-${word}`}>
                  {pos > 0 ? " " : null}
                  <span className="hx-headline-mask">
                    <span
                      className={`hx-headline-word hx-word-${index}${isAccent ? " hx-headline-gradient" : ""}`}
                      style={{ "--w": index }}
                    >
                      {word}
                    </span>
                  </span>
                </span>
              );
            })}
          </span>
        );
      })}
    </h1>
  );
}

export default function Hero({ products = [], totalOrderCount = null }) {
  const caps = useDeviceCapability();
  const isMotionReduced = caps.isReducedMotion;
  const heroRef = useRef(null);
  const entranceActive = useHeroVisibility(heroRef);
  const { activeShoppers } = usePresence();

  const offer = useMemo(() => buildHeroOffer(products), [products]);

  return (
    <section ref={heroRef} className="hx-hero hx-hero--choreographed" data-hero-active={entranceActive} data-hero-reduced={isMotionReduced} aria-label="Marketplace Hero">
      <HeroCatalogBackdrop />
      <div className="hx-hero-scrim" aria-hidden="true" />
      <div className="container">
        <div className="hx-stage">
          <div className="hx-main">
            <HeroOnlineBadge activeShoppers={activeShoppers} />
            <HeroHeadline reduced={isMotionReduced} />

            {offer ? (
              <p className="hx-offer">
                Mulai <strong>{formatIDR(offer.from)}</strong>
                <span className="hx-offer-names"> · {offer.names.join(", ")} & {Math.max(0, offer.total - offer.names.length)}+ lainnya</span>
              </p>
            ) : null}

            <div className="hx-ctas-row">
              <Link className="hx-btn-primary" to="/produk">
                <ShoppingBag size={16} aria-hidden="true" />
                <span>Lihat Katalog</span>
                <ArrowUpRight size={16} aria-hidden="true" className="hx-btn-arrow" />
              </Link>
            </div>
          </div>

          <HeroTrustBar totalOrderCount={totalOrderCount} />
        </div>
      </div>
    </section>
  );
}
