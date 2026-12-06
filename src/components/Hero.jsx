import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { useLiveStats } from "../hooks/useLiveStats";
import NumberCounter from "./NumberCounter";
import { useDeviceCapability } from "../hooks/useIsMobile";
import HeroCatalogBackdrop from "./HeroCatalogBackdrop";

/* Trust Bar (Replaces generic 4-box dashboard cards with bespoke e-commerce proof) */
function HeroTrustBar({ activeProductCount, isProductsLoading = false }) {
  const { totalOrders, loading } = useLiveStats({
    intervalMs: 60000,
  });

  const orderCount = totalOrders != null ? Number(totalOrders) : null;
  const productCount = activeProductCount != null ? Number(activeProductCount) : null;

  return (
    <div className="hx-trust-bar" role="region" aria-label="Jaminan & Bukti Toko">
      <div className="hx-trust-item">
        <span className="hx-trust-badge" aria-hidden="true">
          <ShieldCheck size={15} className="hx-trust-icon" />
        </span>
        <span className="hx-trust-copy">
          <strong>
            {loading || orderCount == null ? (
              <span className="hx-trust-skeleton" aria-label="Memuat jumlah pesanan" />
            ) : (
              <>
                <NumberCounter value={orderCount} />+
              </>
            )}
          </strong>
          <span className="hx-trust-label">Pesanan Sukses</span>
        </span>
      </div>

      <div className="hx-trust-item">
        <span className="hx-trust-badge" aria-hidden="true">
          <PackageCheck size={15} className="hx-trust-icon" />
        </span>
        <span className="hx-trust-copy">
          <strong>
            {isProductsLoading || productCount == null ? (
              <span className="hx-trust-skeleton" aria-label="Memuat jumlah produk" />
            ) : (
              <>
                <NumberCounter value={productCount} />+
              </>
            )}
          </strong>
          <span className="hx-trust-label">Produk Tersedia</span>
        </span>
      </div>

      <div className="hx-trust-item hx-trust-item--wide">
        <span className="hx-trust-badge" aria-hidden="true">
          <CheckCircle2 size={15} className="hx-trust-icon" />
        </span>
        <span className="hx-trust-copy">
          <strong>Garansi Penuh</strong>
          <span className="hx-trust-label">&amp; Proses Cepat</span>
        </span>
      </div>
    </div>
  );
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

  const activeProductCount = useMemo(
    () =>
      (products || []).filter((p) =>
        p && p.is_active !== false && (p?.product_variants || []).some((v) => v?.is_active !== false)
      ).length,
    [products]
  );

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

            <div className="hx-ctas-row">
              <Link className="hx-btn-primary" to="/produk">
                <ShoppingBag size={16} aria-hidden="true" />
                <span>Lihat Katalog</span>
                <ArrowUpRight size={16} aria-hidden="true" className="hx-btn-arrow" />
              </Link>
              <Link className="hx-btn-secondary" to="/status">
                <PackageCheck size={16} aria-hidden="true" />
                <span>Cek Pesananmu</span>
              </Link>
            </div>
          </div>

          <HeroTrustBar
            activeProductCount={activeProductCount}
            isProductsLoading={loading || (!products || products.length === 0)}
          />
        </div>
      </div>
    </section>
  );
}
