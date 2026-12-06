import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ShoppingBag } from "lucide-react";
import { useLiveStats } from "../hooks/useLiveStats";
import NumberCounter from "./NumberCounter";
import { useDeviceCapability } from "../hooks/useIsMobile";
import HeroCatalogBackdrop from "./HeroCatalogBackdrop";
import { formatIDR } from "../lib/format";

/* Satu baris bukti sosial (menggantikan tiga chip kecil) */
function HeroTrustBar() {
  const { totalOrders, loading } = useLiveStats({
    intervalMs: 60000,
  });

  const orderCount = totalOrders != null ? Number(totalOrders) : null;

  return (
    <p className="hx-trust-line" role="region" aria-label="Bukti toko">
      {loading || orderCount == null ? (
        <span className="hx-trust-skeleton" aria-label="Memuat jumlah pesanan" />
      ) : (
        <strong>
          <NumberCounter value={orderCount} />+
        </strong>
      )}
      <span> pesanan sukses</span>
      <span className="hx-trust-sep" aria-hidden="true">·</span>
      <span>Bayar QRIS</span>
      <span className="hx-trust-sep" aria-hidden="true">·</span>
      <span>Admin 08.00–22.00 WIB</span>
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

function useHeroVisibility() {
  const [active, setActive] = useState(() => {
    if (typeof document === "undefined") return true;
    return !document.hidden;
  });

  useEffect(() => {
    if (active) return undefined;

    const handleVisible = () => {
      if (!document.hidden) {
        setActive(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [active]);

  return active;
}

function HeroHeadline({ active = true, reduced = false } = {}) {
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

export default function Hero({ products = [], loading = false }) {
  const caps = useDeviceCapability();
  const isMotionReduced = caps.isReducedMotion || caps.saveData || caps.lowMemory;
  const heroRef = useRef(null);
  const entranceActive = useHeroVisibility(heroRef);

  const offer = useMemo(() => buildHeroOffer(products), [products]);

  return (
    <section ref={heroRef} className="hx-hero hx-hero--choreographed" data-hero-active={entranceActive} data-hero-reduced={isMotionReduced} aria-label="Marketplace Hero">
      <HeroCatalogBackdrop />
      <div className="hx-hero-scrim" aria-hidden="true" />
      <Link to="/" className="hx-hero-logo" aria-label="Imzaqi Store">
        <img src="/icon.png" alt="Imzaqi Store" width="48" height="48" />
      </Link>
      <div className="container">
        <div className="hx-stage">
          <div className="hx-main">
            <HeroHeadline active={entranceActive} reduced={isMotionReduced} />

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

          <HeroTrustBar />
        </div>
      </div>
    </section>
  );
}