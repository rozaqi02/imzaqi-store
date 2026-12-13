import { useMemo, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Flame, Layers3, PackageCheck, ShoppingBag } from "lucide-react";
import { useTilt } from "../hooks/useTilt";
import { useIsMobile } from "../hooks/useIsMobile";
import { formatIDR, classifyStock, getProductIconTone, isKnownOutOfStock, formatCatalogPlanSummary, detectAccountTypes, getCatalogPriceRange } from "../lib/format";
import { ORDER_PROCESSING_ESTIMATE } from "../lib/storefrontService";
import { prefetchRoute } from "../lib/routePrefetch";
import { handleViewTransitionLinkClick } from "../lib/viewTransition";

function TrophyOneBadge() {
  return (
    <span className="home-rankTrophy" aria-hidden="true">
      <svg viewBox="0 0 44 44" width="44" height="44" fill="none">
        <defs>
          <linearGradient id="imzTrophyCup" x1="10" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="imzTrophyStem" x1="16" y1="28" x2="28" y2="39" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
        </defs>
        <path
          d="M13 10H8.5C7.12 10 6 11.12 6 12.5V15.5C6 18.26 8.24 20.5 11 20.5H13.5"
          stroke="#f59e0b"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M31 10H35.5C36.88 10 38 11.12 38 12.5V15.5C38 18.26 35.76 20.5 33 20.5H30.5"
          stroke="#f59e0b"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M12.5 7.5H31.5V17.5C31.5 23.02 27.25 27.5 22 27.5C16.75 27.5 12.5 23.02 12.5 17.5V7.5Z"
          fill="url(#imzTrophyCup)"
          stroke="#fef08a"
          strokeWidth="1.2"
        />
        <path d="M19.5 27.5H24.5V33H19.5V27.5Z" fill="url(#imzTrophyStem)" />
        <rect x="14" y="33" width="16" height="4.5" rx="2.25" fill="url(#imzTrophyStem)" stroke="#fde68a" strokeWidth="0.9" />
        <text
          x="22"
          y="20.2"
          textAnchor="middle"
          fill="#451a03"
          fontSize="11.5"
          fontWeight="900"
          fontFamily="var(--font-mono, monospace)"
        >
          #1
        </text>
      </svg>
    </span>
  );
}

export default function ProductTile({ product, rank, ranked = false, layout = "list", disableTilt = true, disableFlip = false, overrideSold = null, flashSaleMap = null, eager = false }) {
  const navigate = useNavigate();
  const tiltRef = useTilt({ max: 6, scale: 1.008 });
  const isGrid = layout === "grid";
  // Flip card dinonaktifkan: semua info tampil langsung di depan
  const useFlipCard = false;
  const prefetchedRef = useRef(false);

  const prefetchDetail = useCallback(() => {
    if (!product?.slug) return;
    prefetchRoute(`/produk/${product.slug}`);
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;
    import("../pages/ProductDetail").catch(() => {});
  }, [product?.slug]);

  const summary = useMemo(() => {
    const allVariants = product?.product_variants || [];
    const activeVariants = allVariants.filter((v) => v?.is_active !== false);
    const range = getCatalogPriceRange(activeVariants, flashSaleMap);

    const hasExplicitStock = activeVariants.some((v) => v?.stock != null && v?.stock !== "");
    const stock = hasExplicitStock
      ? activeVariants.reduce((sum, item) => sum + Number(item?.stock || 0), 0)
      : null;
    const isOutOfStock = activeVariants.length > 0 && activeVariants.every((v) => isKnownOutOfStock(v));
    const fallbackSold = allVariants.reduce((sum, item) => sum + Number(item?.sold_count || 0), 0);
    const sold = overrideSold != null ? overrideSold : fallbackSold;

    const startingPrice = range.minPrice;

    return {
      minPrice: startingPrice,
      variantsCount: activeVariants.length,
      stock,
      hasExplicitStock,
      isOutOfStock,
      sold,
      summaryCopy: formatCatalogPlanSummary(activeVariants),
    };
  }, [product, overrideSold, flashSaleMap]);

  const brandColor = useMemo(() => {
    const name = String(product?.name || "").toLowerCase();
    if (name.includes("netflix")) return "rgba(229, 9, 20, 0.4)";
    if (name.includes("canva")) return "rgba(0, 196, 204, 0.4)";
    if (name.includes("spotify")) return "rgba(29, 185, 84, 0.4)";
    if (name.includes("youtube")) return "rgba(255, 0, 0, 0.4)";
    if (name.includes("chatgpt")) return "rgba(16, 163, 127, 0.4)";
    if (name.includes("capcut")) return "rgba(0, 0, 0, 0.3)";
    if (name.includes("disney")) return "rgba(17, 60, 207, 0.4)";
    if (name.includes("prime")) return "rgba(0, 168, 225, 0.4)";
    return "rgba(255, 255, 255, 0.1)";
  }, [product?.name]);

  const accountTypes = useMemo(() => detectAccountTypes(product?.product_variants), [product]);

  if (!product) return null;

  const stock = Number(summary.stock || 0);
  const sold = Number(summary.sold || 0);
  const displayPrice = summary.minPrice ? formatIDR(summary.minPrice) : "-";
  const productName = product?.name || "produk";

  const frontContent = (
    <>
      <div className="product-tile-top">
        {ranked && rank ? (
          <div className="home-rankSlot">
            {rank === 1 ? (
              <TrophyOneBadge />
            ) : (
              <span className="home-rankNum" aria-hidden="true">#{rank}</span>
            )}
          </div>
        ) : null}

        <div className="product-tile-iconWrap" style={{ "--brand-color": brandColor }}>
          <div
            className="product-tile-icon"
            data-brand-icon={getProductIconTone(product) || undefined}
            aria-hidden="true"
          >
            {product?.icon_url ? (
              <img
                src={product.icon_url}
                alt=""
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                fetchPriority={eager ? "high" : "low"}
                width="48"
                height="48"
              />
            ) : (
              <div className="product-tile-fallback">{String(product?.name || "P").slice(0, 1).toUpperCase()}</div>
            )}
          </div>
        </div>

        <div className="product-tile-main">
          <div className="product-tile-name" title={product?.name || undefined}>
            <span className="product-tile-nameText">{product?.name || "-"}</span>
            {!ranked && rank === 1 ? (
              <span className="product-tile-rankBadge product-tile-rankBadge--1">
                <Flame size={12} aria-hidden="true" />
                <span>Terlaris</span>
              </span>
            ) : !ranked && rank && rank <= 4 ? (
              <span className={`product-tile-rankBadge product-tile-rankBadge--${rank}`}>
                <span>#{rank}</span>
              </span>
            ) : null}
          </div>
          {!ranked ? (
            <div className="product-tile-desc" title={summary.summaryCopy || undefined}>{summary.summaryCopy}</div>
          ) : (
            <div className="home-rankSold">{sold} terjual</div>
          )}
        </div>

        <div className="product-tile-arrow" aria-hidden="true">
          <ArrowUpRight size={18} aria-hidden="true" />
        </div>
      </div>

      <div className="product-tile-bottom" aria-label="Ringkasan produk">
        {!ranked ? (
          <div className="product-tile-pills" aria-label="Info singkat">
            <span className="product-tile-pill" title="Jumlah varian aktif">
              <Layers3 size={14} aria-hidden="true" />
              <span>{summary.variantsCount || 0} varian</span>
            </span>
            <span
              className="product-tile-pill"
              title={summary.isOutOfStock ? "Stok habis" : summary.hasExplicitStock ? "Total stok aktif" : "Status stok"}
            >
              <PackageCheck size={14} aria-hidden="true" />
              <span>{summary.isOutOfStock ? "Habis" : summary.hasExplicitStock ? `${summary.stock} stok` : "Tersedia"}</span>
            </span>
            {sold > 0 && (
              <span className="product-tile-pill home-popularSold" title={`${sold} item terjual`}>
                <ShoppingBag size={14} aria-hidden="true" />
                <span>{sold} terjual</span>
              </span>
            )}
            {accountTypes.map((t) => (
              <span key={t.label} className="product-typeBadge" style={{ "--type-color": t.color }}>
                {t.label}
              </span>
            ))}
            <span className="product-tile-pill home-deliveryPill" title="Estimasi proses pesanan">
              <span>{ORDER_PROCESSING_ESTIMATE}</span>
            </span>
            {summary.isOutOfStock ? (
              <span className="product-lowStockBadge out">Habis</span>
            ) : summary.hasExplicitStock && summary.stock > 0 && summary.stock <= 3 ? (
              <span className="product-lowStockBadge">Sisa {summary.stock} akun</span>
            ) : null}
          </div>
        ) : null}

        <div className="product-tile-price" aria-label="Harga mulai">
          <span className="product-tile-pricePrefix" style={{ fontSize: "12px", fontWeight: "normal", opacity: 0.8, marginRight: "4px" }}>Mulai</span>
          {displayPrice}
        </div>
      </div>
    </>
  );

  return (
    <div
      className={`product-tile product-tile--${isGrid ? "grid" : "list"}${ranked && rank ? ` home-rankItem home-rankItem--${rank}` : ""}${useFlipCard ? " product-tile--flippable" : ""}`}
      role="listitem"
    >
      {ranked && rank === 1 ? <span className="home-rankSweep" aria-hidden="true" /> : null}
      <Link
        to={`/produk/${product?.slug || ""}`}
        className="product-tile-link"
        aria-label={`Buka detail ${productName}`}
        onMouseEnter={prefetchDetail}
        onFocus={prefetchDetail}
        onTouchStart={prefetchDetail}
        onClick={(event) => {
          handleViewTransitionLinkClick(event, navigate, `/produk/${product?.slug || ""}`, {
            slug: product?.slug,
            iconSelector: ".product-tile-icon",
            titleSelector: ".product-tile-nameText",
          });
        }}
      >
        <div ref={disableTilt ? null : tiltRef} className="product-tile-tiltWrap">
          {useFlipCard ? (
            <>
              <div className="product-tile-face product-tile-front">
                {frontContent}
              </div>
              <div className="product-tile-face product-tile-back" aria-hidden="true">
                <div className="product-tile-back-inner">
                  <div className="product-tile-back-icon" style={{ "--brand-color": brandColor }}>
                    {product?.icon_url ? (
                      <img src={product.icon_url} alt="" loading="lazy" width="48" height="48" />
                    ) : (
                      <div className="product-tile-fallback">{String(product?.name || "P").slice(0, 1).toUpperCase()}</div>
                    )}
                  </div>
                  <div className="product-tile-back-name">{product?.name}</div>
                  <div className="product-tile-back-price"><span style={{ fontSize: "12px", fontWeight: "normal", opacity: 0.8, marginRight: "4px" }}>Mulai</span>{displayPrice}</div>
                  <div className="product-tile-back-stats">
                    <span><PackageCheck size={12} aria-hidden="true" />&nbsp;{stock} stok</span>
                    <span><ShoppingBag size={12} aria-hidden="true" />&nbsp;{sold} terjual</span>
                  </div>
                  <span className="product-tile-back-cta">Lihat detail</span>
                </div>
              </div>
            </>
          ) : (
            frontContent
          )}
        </div>
      </Link>
    </div>
  );
}
