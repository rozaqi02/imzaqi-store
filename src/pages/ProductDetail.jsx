import { enrichTestimonial, matchesReview, reviewLink } from "../lib/testimonials";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams, useLocation } from "react-router-dom";
import { productStructuredData } from "../lib/productStructuredData.mjs";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flame,
  ImageDown,
  Images,
  Info,
  LayoutGrid,
  Plus,
  Star,
  SlidersHorizontal,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  ThumbsUp,
  UserRound,
  Users,
  Bell,
  X,
  ZoomIn,
} from "lucide-react";

import { fetchProductBySlug, fetchActiveFlashSales, fetchTopSellingData, fetchTestimonials, peekStorefrontCatalog } from "../lib/api";
import { getCatalogProductsCache, saleDiscounts } from "../lib/catalogCache";
import { variantNeedsBuyerEmail } from "../lib/buyerDetails";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { asVariantList, formatGuaranteeLabel, formatIDR, formatTestimonialDate, getCatalogPriceRange, getProductIconTone, isKnownOutOfStock, normalizeProductRecord, packDisplayName } from "../lib/format";
import { usePageMeta } from "../hooks/usePageMeta";
import EmptyState from "../components/EmptyState";
import BannerGraphic from "../components/BannerGraphic";
import { isAcademicProduct } from "../lib/productCategories";
import { useAdaptiveMotion } from "../hooks/useAdaptiveMotion";
import { useDeviceCapability } from "../hooks/useIsMobile";
import { PHONE_LAYOUT_MEDIA } from "../lib/breakpoints";

function usePhoneViewport() {
  const [isPhone, setIsPhone] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia(PHONE_LAYOUT_MEDIA).matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia(PHONE_LAYOUT_MEDIA);
    const update = () => setIsPhone(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    if (typeof mq.addListener === "function") {
      mq.addListener(update);
      return () => mq.removeListener(update);
    }
    return undefined;
  }, []);

  return isPhone;
}
import VariantCompareModal from "../components/VariantCompareModal";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { warn } from "../lib/log";
import { fireConfetti } from "../components/Confetti";

// Live viewer & countdown removed (fake data - hurts trust)
import { spawnCartFlyParticle } from "../lib/cartFlyParticle";
import { getCatalogReturnPath } from "../hooks/useScrollMemory";
import { buildCatalogAdminWhatsAppUrl, buildSupportWhatsAppUrl, resolveCatalogLine, resolveProductCategory } from "../lib/productCategories";
import { commitViewTransition, runViewTransition } from "../lib/viewTransition";
import { trackFunnelEvent } from "../lib/funnelAnalytics";
import { ORDER_PROCESSING_NOTE } from "../lib/storefrontService";

function WhatsAppIcon({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2Zm5.82 14.01c-.25.7-1.43 1.33-2 1.42-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.69-.63-2.96-1.28-4.9-4.27-5.05-4.47-.15-.2-1.21-1.61-1.21-3.07s.76-2.18 1.03-2.48c.27-.3.6-.37.8-.37.2 0 .4.01.57.01.18.01.43-.07.67.51.25.6.85 2.08.92 2.23.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.17-.32.38-.45.51-.15.15-.31.31-.13.61.18.3.79 1.3 1.7 2.11 1.17 1.04 2.15 1.36 2.45 1.51.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.67-.15.28.1 1.75.83 2.05.98.3.15.5.23.58.35.08.13.08.73-.17 1.43Z" />
    </svg>
  );
}

function normalizeInlineText(text) {
  return String(text || "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const EMOJI_PREFIX = /^[\s\u{2600}-\u{27BF}\u{FE00}-\u{FEFF}\u{1F000}-\u{1FAFF}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]*/u;

const CATEGORY_KEYWORDS = [
  { pattern: /benefit\s*:/i, label: "Benefit", icon: "benefit" },
  { pattern: /detail\s*:/i, label: "Detail", icon: "detail" },
  { pattern: /garansi\s*:/i, label: "Garansi", icon: "garansi" },
  { pattern: /catatan\s*:/i, label: "Catatan", icon: "catatan" },
  { pattern: /note\s*:/i, label: "Catatan", icon: "catatan" },
  { pattern: /info\s*:/i, label: "Info", icon: "detail" },
];

function parseDescriptionToSections(rawText) {
  const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  const tokens = text
    .replace(/^[-•]\s*/, "")
    .split(/\s+[-•]\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length <= 1) {
    return [{ label: null, icon: null, items: [text] }];
  }

  const sections = [];
  let currentSection = { label: null, icon: null, items: [] };

  for (const token of tokens) {
    let matched = false;
    const cleanToken = token.replace(EMOJI_PREFIX, "");
    for (const kw of CATEGORY_KEYWORDS) {
      if (kw.pattern.test(cleanToken)) {
        if (currentSection.items.length > 0 || currentSection.label) {
          sections.push(currentSection);
        }
        const remainder = cleanToken.replace(kw.pattern, "").trim();
        currentSection = { label: kw.label, icon: kw.icon, items: [] };
        if (remainder) currentSection.items.push(remainder);
        matched = true;
        break;
      }
    }
    if (!matched) {
      currentSection.items.push(token);
    }
  }

  if (currentSection.items.length > 0 || currentSection.label) {
    sections.push(currentSection);
  }

  return sections;
}

function VariantBenefitList({ rawText }) {
  const sections = parseDescriptionToSections(rawText);
  if (!sections.length) return null;

  // Tampilkan 2 poin penting langsung tanpa harus membuka akordeon
  const previewItems = [];
  for (const s of sections) {
    for (const it of s.items) {
      if (previewItems.length < 2 && it && it.trim()) {
        previewItems.push(it.trim());
      }
    }
    if (previewItems.length >= 2) break;
  }

  if (!previewItems.length) return null;

  return (
    <div className="pdx-packDetails">
      <ul className="pdx-packHighlights" aria-label="Highlight paket">
        {previewItems.map((item, i) => (
          <li key={i} className="pdx-packHighlightItem">
            <span>{normalizeInlineText(item)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RestockRequest({ product, variant, adminUrl }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [state, setState] = useState("idle");

  function submit(event) {
    event.preventDefault();
    let digits = phone.replace(/\D/g, "");
    if (digits.startsWith("08")) {
      digits = "628" + digits.slice(2);
    } else if (digits.startsWith("8")) {
      digits = "628" + digits.slice(1);
    }
    if (digits.length < 10) {
      setState("invalid");
      return;
    }

    const productLabel = product?.name ? `${product.name} - ` : "";
    const packLabel = [variant?.name, variant?.duration_label].filter(Boolean).join(" · ") || "produk";
    const msg = `Halo Admin Imzaqi Store, mohon kabari saat paket *${productLabel}${packLabel}* tersedia kembali (WhatsApp saya: ${digits}).`;
    const baseUrl = adminUrl ? adminUrl.split("?")[0] : "";
    const waLink = baseUrl
      ? `${baseUrl}?text=${encodeURIComponent(msg)}`
      : buildSupportWhatsAppUrl(msg, resolveCatalogLine(product));

    try {
      window.open(waLink, "_blank", "noopener,noreferrer");
    } catch {}
    setState("done");
    trackFunnelEvent("restock_request", { productId: variant?.product_id || product?.id, variantId: variant?.id });
  }

  if (state === "done") {
    return (
      <div className="pdx-restockDone">
        <Bell size={14} /> Permintaan restock diteruskan ke WhatsApp admin.
      </div>
    );
  }

  return (
    <div className="pdx-restock">
      <div className="pdx-restockActions">
        <button
          className="btn btn-sm pdx-restockBtn"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setOpen((value) => !value);
          }}
        >
          <Bell size={14} aria-hidden="true" />
          <span>Kabari saat tersedia</span>
        </button>
        {adminUrl ? (
          <a
            className="btn btn-sm btn-ghost pdx-restockAdminBtn"
            href={adminUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
          >
            Tanya admin
          </a>
        ) : null}
      </div>
      {open ? (
        <form onSubmit={submit} onClick={(event) => event.stopPropagation()}>
          <input
            className="input"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="WhatsApp 08xxxxxxxxxx"
            aria-label="WhatsApp untuk notifikasi restock"
          />
          <button className="btn btn-sm pdx-restockSubmitBtn" disabled={state === "loading"}>
            {state === "loading" ? "Menyimpan…" : "Ingatkan saya"}
          </button>
          {state === "invalid" ? (
            <small>Masukkan nomor WhatsApp yang valid.</small>
          ) : state === "error" ? (
            <small>Belum bisa disimpan. Coba lagi.</small>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

function getPricePerMonth(variant, price, includeSingle = false) {
  if (!variant || !price) return null;
  const text = `${variant.duration_label || ""} ${variant.name || ""}`;
  const monthMatch = text.match(/(\d+)\s*(?:bln|bulan|month)/i);
  if (monthMatch) {
    const months = parseInt(monthMatch[1], 10);
    if (months > 1 || (includeSingle && months === 1)) {
      return Math.round(price / months);
    }
  }
  const yearMatch = text.match(/(\d+)\s*(?:thn|tahun|year)/i);
  if (yearMatch) {
    const years = parseInt(yearMatch[1], 10);
    if (years >= 1) {
      return Math.round(price / (years * 12));
    }
  }
  return null;
}

function parseDurationDays(text) {
  const s = String(text || "").toLowerCase();
  const yearMatch = s.match(/(\d+)\s*(?:thn|tahun|year)/);
  if (yearMatch) return parseInt(yearMatch[1], 10) * 365;
  const monthMatch = s.match(/(\d+)\s*(?:bln|bulan|month)/);
  if (monthMatch) return parseInt(monthMatch[1], 10) * 30;
  const weekMatch = s.match(/(\d+)\s*(?:mgg|minggu|week)/);
  if (weekMatch) return parseInt(weekMatch[1], 10) * 7;
  const dayMatch = s.match(/(\d+)\s*(?:hr|hari|day)/);
  if (dayMatch) return parseInt(dayMatch[1], 10);
  return 0;
}

function getPricePerDay(variant, price) {
  if (!variant || !price || price <= 0) return null;
  const days = parseDurationDays(`${variant.duration_label || ""} ${variant.name || ""}`);
  if (!Number.isFinite(days) || days < 1 || days > 3660) return null;
  const raw = price / days;
  if (!Number.isFinite(raw) || raw < 50) return null;
  return raw >= 500 ? Math.round(raw / 100) * 100 : Math.round(raw / 50) * 50;
}

function pickRecommendedVariant(variants, flashSaleMap) {
  const source = variants.filter((variant) => !isKnownOutOfStock(variant));
  const target = source.length ? source : variants;
  if (!target.length) return null;

  return target
    .slice()
    .sort((a, b) => {
      const priceDiff = getVariantEffectivePrice(a, flashSaleMap) - getVariantEffectivePrice(b, flashSaleMap);
      if (priceDiff !== 0) return priceDiff;

      const dayDiff = parseDurationDays(b?.duration_label) - parseDurationDays(a?.duration_label);
      if (dayDiff !== 0) return dayDiff;

      return Number(b?.stock || 0) - Number(a?.stock || 0);
    })[0]?.id;
}

function pickTopSellerVariant(variants) {
  const source = variants.filter((variant) => !isKnownOutOfStock(variant));
  const target = source.length ? source : variants;
  if (!target.length) return null;
  const ranked = target
    .slice()
    .sort((a, b) => Number(b?.sold_count || 0) - Number(a?.sold_count || 0));
  if (Number(ranked[0]?.sold_count || 0) <= 0) return null;
  return ranked[0]?.id;
}

const VARIANT_SORTS = [
  { id: "reco", label: "Rekomendasi", icon: ThumbsUp },
  { id: "price_asc", label: "Termurah", icon: ArrowDown },
  { id: "popular", label: "Terlaris", icon: Flame },
];

const VARIANT_TAB_META = {
  semua: { label: "Semua", icon: LayoutGrid },
  bulanan: { label: "Bulanan", icon: Clock3 },
  tahunan: { label: "Tahunan", icon: Clock3 },
  lifetime: { label: "Lifetime", icon: ShieldCheck },
  sharing: { label: "Sharing", icon: Users },
  private: { label: "Private", icon: UserRound },
  family: { label: "Family", icon: Users },
  membership: { label: "Member", icon: ShoppingBag },
  topup: { label: "Topup", icon: ShoppingBag },
};

function getVariantEffectivePrice(variant, flashSaleMap) {
  const base = Number(variant?.price_idr);
  const price = Number.isFinite(base) ? base : Number.POSITIVE_INFINITY;
  const discount = Number(flashSaleMap?.get?.(variant?.id) || 0);
  if (discount > 0 && Number.isFinite(price) && price !== Number.POSITIVE_INFINITY) {
    return Math.round(price * (1 - discount / 100));
  }
  return price;
}

function classifyVariant(name) {
  const n = String(name || "").toLowerCase();
  if (/\b(sharing|share)\b/.test(n)) return "sharing";
  if (/\b(private|privat)\b/.test(n)) return "private";
  if (/\b(family|keluarga)\b/.test(n)) return "family";
  if (/\b(membership|member)\b/.test(n)) return "membership";
  if (/\b(topup|top up)\b/.test(n)) return "topup";
  if (/\b(lifetime|selamanya)\b/.test(n)) return "lifetime";
  if (/\b(bulanan|\d+\s*bulan)\b/.test(n)) return "bulanan";
  if (/\b(tahunan|\d+\s*tahun)\b/.test(n)) return "tahunan";
  return "lainnya";
}

function ProductDescription({ text }) {
  return (
    <div className="pdx-descBlock is-expanded">
      <p className="pdx-lead">
        {text}
      </p>
    </div>
  );
}

const PACK_BADGE_BUBBLE_MS = 6000;

function PackBadgeGraphic({ type }) {
  switch (type) {
    case "terlaris":
      return (
        <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" className="pdx-packBadgeSvg">
          <path
            d="M3.4 16.8h17.2l1.2-9.2-5.1 3.5L12 4.8 7.3 11.1 2.2 7.6l1.2 9.2Z"
            fill="#FFFFFF"
          />
          <rect x="4" y="18.2" width="16" height="2.4" rx="1.2" fill="#FFD24C" />
        </svg>
      );
    case "hemat":
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="pdx-packBadgeSvg">
          <path
            d="M11.6 3.2H5.8A2.6 2.6 0 0 0 3.2 5.8v5.8c0 .7.3 1.4.8 1.9l7.7 7.7a2.4 2.4 0 0 0 3.4 0l6.1-6.1a2.4 2.4 0 0 0 0-3.4L13.5 4a2.6 2.6 0 0 0-1.9-.8Z"
            fill="#FFFFFF"
          />
          <circle cx="8" cy="8" r="1.7" fill="#0284C7" />
          <path
            d="M11.6 15.8 16.2 11.2"
            stroke="#0284C7"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="11.9" cy="11.8" r="1.25" fill="#0284C7" />
          <circle cx="15.9" cy="15.2" r="1.25" fill="#0284C7" />
        </svg>
      );
    case "flash":
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="pdx-packBadgeSvg">
          <path
            d="M13.9 2.4 5.4 13.2h5.5l-1.3 8.4 9-10.8h-5.6l.9-8.4Z"
            fill="#17263C"
          />
        </svg>
      );
    case "garansi":
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="pdx-packBadgeSvg">
          <path
            d="M12 2.6 19.2 5.5v5.8c0 4.7-3 8.4-7.2 10.1-4.2-1.7-7.2-5.4-7.2-10.1V5.5L12 2.6Z"
            fill="#FFFFFF"
          />
          <path
            d="m12 7.2 1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4L12 7.2Z"
            fill="#FFBF36"
          />
        </svg>
      );
    case "stok_tipis":
      return (
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="pdx-packBadgeSvg">
          <path
            d="M6.8 3.6h10.4M6.8 20.4h10.4"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M8.4 4.2v2.4c0 1.8 1.5 3.3 3.6 4.6-2.1 1.3-3.6 2.8-3.6 4.6v4h7.2v-4c0-1.8-1.5-3.3-3.6-4.6 2.1-1.3 3.6-2.8 3.6-4.6V4.2H8.4Z"
            fill="#FFFFFF"
          />
          <path d="M9.7 18.6c0-1.3 1-2.2 2.3-2.8 1.3.6 2.3 1.5 2.3 2.8H9.7Z" fill="#E11D48" />
        </svg>
      );
    default:
      return null;
  }
}

function resolvePackBadge({ out, flashDiscount, isTopSeller, isRecommended, guaranteeLabel, stock }) {
  if (out) return null;
  if (flashDiscount && flashDiscount > 0) return { type: "flash", label: "Flash Sale" };
  if (isTopSeller) return { type: "terlaris", label: "Terlaris" };
  if (isRecommended) return { type: "hemat", label: "Paling Hemat" };
  if (guaranteeLabel && /penuh|full/i.test(guaranteeLabel)) return { type: "garansi", label: "Full Garansi" };
  if (Number.isFinite(stock) && stock > 0 && stock <= 3) return { type: "stok_tipis", label: "Stok Tipis" };
  return null;
}

const VariantCard = React.memo(({
  isPhone,
  product,
  variant,
  siblingVariants,
  checkingPrice,
  isRecommended,
  isTopSeller,
  isSelected,
  onSelect,
  flashDiscount,
  effectivePrice,
  descriptionBody,
  showBadgeBubble = false,
  onAdd,
  onBuy,
  adminUrl,
}) => {
  const stock = variant.stock == null || variant.stock === "" ? null : Number(variant.stock);
  const soldCount = Math.max(0, Number(variant.sold_count || 0));
  const out = isKnownOutOfStock(variant);
  const lowStock = !out && Number.isFinite(stock) && stock <= 5;

  const cardProps = {
    className: [
      "pdx-packCard",
      out ? "is-out" : "",
      isRecommended ? "is-recommended" : "",
      isSelected ? "is-selected" : "",
    ]
      .filter(Boolean)
      .join(" "),
    onClick: () => onSelect?.(variant.id),
  };

  const guaranteeLabel = formatGuaranteeLabel(variant.guarantee_text);
  const durationLabel = String(variant.duration_label || "").replace(/^durasi\s+/i, "").trim();
  const factItems = [
    durationLabel || null,
    guaranteeLabel || null,
    variant.requires_buyer_email ? "Perlu email" : null,
  ].filter(Boolean);

  const pricePerMonth = getPricePerMonth(variant, effectivePrice, false);
  const pricePerDay = getPricePerDay(variant, effectivePrice);
  if (isPhone) {
    const stockText = out ? "Stok habis" : !Number.isFinite(stock) ? "Tersedia" : `${lowStock ? "Sisa" : "Stok"} ${stock}`;
    const descSummary = String(descriptionBody || "").replace(/\s+/g, " ").trim();
    return (
      <article className={cardProps.className} id={`paket-${variant.id}`} tabIndex={-1}>
        <button type="button" className="phone-pack" aria-pressed={isSelected} onClick={cardProps.onClick}>
          <span className="phone-packChoice" aria-hidden="true">{isSelected && <Check size={15} />}</span>
          <span className="phone-packTitleRow">
            <strong className="phone-packTitle">{durationLabel || variant.name || "Paket"}</strong>
            {isTopSeller && !out ? (
              <span className="phone-packBadge">
                <Flame size={11} aria-hidden="true" />
                Terlaris
              </span>
            ) : null}
          </span>
          <strong className="phone-packAmount">{formatIDR(effectivePrice)}</strong>
          <span className="phone-packMeta">
            {durationLabel && variant.name && variant.name !== durationLabel ? <span className="phone-metaPart">{variant.name}</span> : null}
            {durationLabel && variant.name && variant.name !== durationLabel ? <span aria-hidden="true"> · </span> : null}
            <span className="phone-metaPart">{stockText}</span>
            {soldCount > 0 ? <><span aria-hidden="true"> · </span><span className="phone-metaPart">{soldCount} terjual</span></> : null}
          </span>
          {pricePerDay ? <span className="phone-packUnit">{formatIDR(pricePerDay)} / hari</span> : null}
          {guaranteeLabel ? <span className="phone-packWarranty">{guaranteeLabel}</span> : null}
          {variant.requires_buyer_email ? <span className="phone-packEmailHint">Perlu email pembeli</span> : null}
          {descSummary ? <span className="phone-packDesc">{descSummary}</span> : null}
          {flashDiscount > 0 && <span className="phone-deal"><s>{formatIDR(variant.price_idr)}</s> −{flashDiscount}%</span>}
        </button>
        {out && <RestockRequest product={product} variant={variant} adminUrl={adminUrl} />}
      </article>
    );
  }
  const packBadge = resolvePackBadge({
    out,
    flashDiscount,
    isTopSeller,
    isRecommended,
    guaranteeLabel,
    stock,
  });

  const cardChildren = (
    <>
      <div className="pdx-packHead">
        <div className="pdx-packHeadRow">
          <h3 className="pdx-packName">{packDisplayName(variant, siblingVariants)}</h3>
          <div className="pdx-packHeadControls">
            {packBadge && packBadge.type !== "terlaris" && packBadge.type !== "hemat" ? (
              <span className="pdx-packBadgeAnchor">
                {showBadgeBubble ? (
                  <span
                    className={`pdx-badgeBubble pdx-badgeBubble--${packBadge.type}`}
                    aria-hidden="true"
                  >
                    {packBadge.label}
                  </span>
                ) : null}
                <span
                  className={`pdx-packSignalBadge pdx-packSignalBadge--${packBadge.type}`}
                  title={packBadge.label}
                  aria-label={packBadge.label}
                >
                  <PackBadgeGraphic type={packBadge.type} />
                </span>
              </span>
            ) : null}
            <span className={`pdx-passRadio${isSelected ? " is-selected" : ""}`} aria-hidden="true">
              {isSelected ? <Check size={12} strokeWidth={3} /> : null}
            </span>
          </div>
        </div>

        {factItems.length ? (
          <p className="pdx-packFacts">
            {factItems.map((item, index) => (
              <span key={`${item}-${index}`} className={index === 0 && durationLabel ? "pdx-packDuration" : undefined}>{item}</span>
            ))}
          </p>
        ) : null}
      </div>

      <div className="pdx-packCommerce" aria-label="Ketersediaan dan penjualan varian">
        <span className={`pdx-packSignal pdx-packStock${out ? " is-out" : lowStock ? " is-low" : ""}`}>
          {out ? "Stok habis" : stock == null || !Number.isFinite(stock) ? "Tersedia" : lowStock ? `Sisa ${stock}` : `Stok ${stock}`}
        </span>
        <span className="pdx-packSignal pdx-packSold">
          {soldCount} terjual
        </span>
        {(isTopSeller || isRecommended) && !out && (
          <span className="pdx-packPick">{isTopSeller ? "Paling Laris" : "Paling hemat"}</span>
        )}
      </div>

      <VariantBenefitList
        rawText={descriptionBody}
      />

      <div className="pdx-packFooter">
        <div className="pdx-packPriceWrap">
          {flashDiscount ? (
            <>
              <div className="pdx-packPrice pdx-variantPrice--flash">
                {formatIDR(effectivePrice)}
              </div>
              <div className="pdx-variantOriginalRow">
                <div className="pdx-variantOriginalPrice">
                  {formatIDR(variant.price_idr)}
                </div>
                <span className="pdx-flashBadge" aria-label={`Diskon ${flashDiscount} persen`}>
                  −{flashDiscount}%
                </span>
              </div>
            </>
          ) : (
            <div className="pdx-packPrice">{formatIDR(variant.price_idr)}</div>
          )}
          {pricePerDay ? (
            <div className="pdx-pricePerDay">
              ≈ {formatIDR(pricePerDay)}/hr{pricePerMonth ? ` · ${formatIDR(pricePerMonth)}/bln` : ""}
            </div>
          ) : pricePerMonth ? (
            <div className="pdx-pricePerMonth">
              ({formatIDR(pricePerMonth)}/bln)
            </div>
          ) : null}
        </div>
        {out ? <RestockRequest product={product} variant={variant} adminUrl={adminUrl} /> : <div className="pdx-packActions">
          <button
            className={`btn btn-sm btn-ghost pdx-addBtn ${out ? "btn-disabled" : ""}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAdd(variant, 1, e);
            }}
            disabled={out || checkingPrice}
            aria-label={`Tambah ${packDisplayName(variant, siblingVariants)} ke keranjang`}
          >
            <span className="pdx-addCartGlyph" aria-hidden="true">
              <ShoppingCart size={18} />
              <Plus size={10} strokeWidth={3.2} className="pdx-addCartPlus" />
            </span>
          </button>
          <button
            className={`btn btn-sm pdx-buyNowBtn ${out ? "btn-disabled" : ""}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBuy(variant, 1, e);
            }}
            disabled={out || checkingPrice}
          >
            {checkingPrice ? "Memeriksa harga…" : out ? "Stok habis" : "Beli sekarang"}
          </button>
        </div>}
      </div>
    </>
  );

  return <article {...cardProps} id={`paket-${variant.id}`} tabIndex={-1}>{cardChildren}</article>;
});

VariantCard.displayName = "VariantCard";

function ProductInfoTabs({ productDescriptionText }) {
  const [activeInfoTab, setActiveInfoTab] = useState("description");

  return (
    <div className="pdx-infoTabsCard">
      <div className="pdx-infoTabsHeader" role="group" aria-label="Informasi produk">
        <button
          type="button"
          className={`pdx-infoTabBtn ${activeInfoTab === "description" ? "is-active" : ""}`}
          aria-pressed={activeInfoTab === "description"}
          onClick={() => setActiveInfoTab("description")}
        >
          <span className="pdx-infoTabLabel">Deskripsi</span>
        </button>
        <button
          type="button"
          className={`pdx-infoTabBtn ${activeInfoTab === "terms" ? "is-active" : ""}`}
          aria-pressed={activeInfoTab === "terms"}
          onClick={() => setActiveInfoTab("terms")}
        >
          <span className="pdx-infoTabLabel">Syarat &amp; Ketentuan</span>
        </button>
      </div>
      <div className="pdx-infoTabContent" role="region" aria-label={activeInfoTab === "description" ? "Deskripsi produk" : "Syarat dan ketentuan"}>
        {activeInfoTab === "description" ? (
          <ProductDescription text={productDescriptionText} />
        ) : (
          <ol className="pdx-termsList">
            <li>
              <span className="pdx-termNum">1</span>
              <span className="pdx-termText">Bayar lewat QRIS, konfirmasikan pembayaran, lalu simpan ID pesanan untuk mengecek status.</span>
            </li>
            <li>
              <span className="pdx-termNum">2</span>
              <span className="pdx-termText">{ORDER_PROCESSING_NOTE}</span>
            </li>
            <li>
              <span className="pdx-termNum">3</span>
              <span className="pdx-termText">Akun Sharing digunakan bersama. Ikuti batas pengguna dan aturan akses pada paket, serta gunakan data login yang diberikan.</span>
            </li>
            <li>
              <span className="pdx-termNum">4</span>
              <span className="pdx-termText">Paket Private menyediakan akun atau profil untuk satu pembeli. Cek jenis akses dan metode aktivasi pada paket.</span>
            </li>
            <li>
              <span className="pdx-termNum">5</span>
              <span className="pdx-termText">Masa dan cakupan garansi mengikuti keterangan pada paket. Laporkan kendala dalam 24 jam setelah ditemukan dan sertakan ID pesanan saat menghubungi admin.</span>
            </li>
          </ol>
        )}
      </div>
    </div>
  );
}

function ProductDetailSkeleton({ isPhone = false }) {
  return (
    <div
      className={`page detail-page detail-page-v3 pdx-skeletonPage${isPhone ? " is-phone" : ""}`}
      aria-busy="true"
      aria-live="polite"
      aria-label="Memuat detail produk"
    >
      <section className="section">
        <div className="container">
          <div className="pdx-layout">
            <div className="pdx-mainGrid pdx-skeletonGrid">
              <div className="pdx-leftCol">
                <header className="pdx-topCard pdx-billboard pdx-skeletonHero">
                  <div className="pdx-visual pdx-skeletonVisual">
                    <div className="pdx-visualIcon pdx-skeletonVisualIcon">
                      <div className="pdx-skel pdx-skelHeroIcon" />
                    </div>
                  </div>

                  <div className="pdx-copy pdx-skeletonCopy">
                    <div className="pdx-toolbar">
                      <div className="pdx-skel pdx-skelToolbarBtn" />
                      <div className="pdx-topActions">
                        <div className="pdx-skel pdx-skelToolbarIcon" />
                        <div className="pdx-skel pdx-skelToolbarIcon" />
                      </div>
                    </div>

                    <div className="pdx-skel pdx-skelTitle" />
                    <div className="pdx-skel pdx-skelRating" />

                    <div className="pdx-statsStrip pdx-skeletonStats">
                      <div className="pdx-skelHeroPriceRow">
                        <div className="pdx-skel pdx-skelPriceLabel" />
                        <div className="pdx-skel pdx-skelPriceBox" />
                      </div>
                      <div className="pdx-skeletonFacts">
                        <div className="pdx-skeletonFactsRow">
                          <div className="pdx-skel pdx-skelFact is-sm" />
                          <div className="pdx-skel pdx-skelFact is-md" />
                        </div>
                        <div className="pdx-skel pdx-skelFact is-lg" />
                      </div>
                      <div className="pdx-skel pdx-skelAdminBtn" />
                    </div>
                  </div>
                </header>

                <div className="pdx-infoTabsCard pdx-skeletonTabsCard">
                  <div className="pdx-skeletonTabNav">
                    <div className="pdx-skel pdx-skelTabBtn is-active" />
                    <div className="pdx-skel pdx-skelTabBtn" />
                  </div>
                  <div className="pdx-skeletonTabBody">
                    <div className="pdx-skel pdx-skelLine" style={{ width: "92%", height: 14 }} />
                    <div className="pdx-skel pdx-skelLine" style={{ width: "78%", height: 14, marginTop: 10 }} />
                    <div className="pdx-skel pdx-skelLine" style={{ width: "86%", height: 14, marginTop: 22 }} />
                    <div className="pdx-skel pdx-skelLine" style={{ width: "64%", height: 14, marginTop: 10 }} />
                  </div>
                </div>
              </div>

              <div className="pdx-rightCol">
                <section id="paket-tersedia" className="pdx-variantsSection pdx-skeletonVariants">
                  <div className="pdx-variantsHead">
                    <div className="pdx-variantsTitleRow">
                      <div className="pdx-skel pdx-skelSectionTitle" />
                      <div className="pdx-skeletonHeadActions">
                        <div className="pdx-skel pdx-skelSortBtn" />
                        <div className="pdx-skel pdx-skelCompareBtn" />
                      </div>
                    </div>
                  </div>

                  <div className="pdx-skeletonControls">
                    <div className="pdx-skeletonFilterRow">
                      <div className="pdx-skel pdx-skelFilterLabel" />
                      <div className="pdx-skel pdx-skelChip is-active" style={{ width: 108 }} />
                      <div className="pdx-skel pdx-skelChip" style={{ width: 82 }} />
                      <div className="pdx-skel pdx-skelChip" style={{ width: 74 }} />
                    </div>
                    <div className="pdx-skeletonFilterRow">
                      <div className="pdx-skel pdx-skelFilterLabel" />
                      <div className="pdx-skel pdx-skelChip is-active" style={{ width: 78 }} />
                      <div className="pdx-skel pdx-skelChip" style={{ width: 78 }} />
                      <div className="pdx-skel pdx-skelChip" style={{ width: 74 }} />
                    </div>
                  </div>

                  <div className="pdx-packList">
                    {[0, 1].map((idx) => (
                      <div
                        key={idx}
                        className={`pdx-packCard pdx-skeletonPackCard${idx === 0 ? " is-selected-skel" : ""}`}
                      >
                        <div className="pdx-skelPackDesktop">
                          <div className="pdx-skelPackHeadRow">
                            <div className="pdx-skel pdx-skelLine" style={{ width: idx === 0 ? "62%" : "50%", height: 20 }} />
                            <div className="pdx-skelPackHeadRight">
                              {idx === 0 ? <div className="pdx-skel pdx-skelPillBadge" /> : null}
                              <div className="pdx-skel pdx-skelRadio" />
                            </div>
                          </div>
                          <div className="pdx-skel pdx-skelLine" style={{ width: "36%", height: 13, marginTop: 8 }} />
                          <div className="pdx-skelPackMetaRow">
                            <div className="pdx-skel pdx-skelLine" style={{ width: 104, height: 13 }} />
                            {idx === 0 ? <div className="pdx-skel pdx-skelPillSm" /> : null}
                          </div>
                          <div className="pdx-skel pdx-skelLine" style={{ width: "90%", height: 13, marginTop: 12 }} />
                          <div className="pdx-skel pdx-skelLine" style={{ width: "44%", height: 13, marginTop: 7 }} />

                          <div className="pdx-skelPackFooter">
                            <div className="pdx-skelPackPriceCol">
                              <div className="pdx-skel pdx-skelLine" style={{ width: 108, height: 22 }} />
                              <div className="pdx-skel pdx-skelLine" style={{ width: 88, height: 13, marginTop: 6 }} />
                            </div>
                            <div className="pdx-skelPackBtns">
                              <div className="pdx-skel pdx-skelActionBtn pdx-skelActionBtn--cart" />
                              <div className="pdx-skel pdx-skelActionBtn pdx-skelActionBtn--buy" />
                            </div>
                          </div>
                        </div>

                        <div className="pdx-skelPackPhone">
                          <div className="pdx-skelPhoneTop">
                            <div className="pdx-skelPhoneTitleGroup">
                              <div className="pdx-skel pdx-skelPhoneRadio" />
                              <div className="pdx-skel pdx-skelLine" style={{ width: idx === 0 ? 74 : 92, height: 19 }} />
                              {idx === 0 ? <div className="pdx-skel pdx-skelPillSm" /> : null}
                            </div>
                            <div className="pdx-skel pdx-skelLine" style={{ width: 92, height: 21 }} />
                          </div>
                          <div className="pdx-skelPhoneMeta">
                            <div className="pdx-skel pdx-skelLine" style={{ width: "58%", height: 13 }} />
                            <div className="pdx-skel pdx-skelLine" style={{ width: 76, height: 13 }} />
                          </div>
                          <div className="pdx-skel pdx-skelLine" style={{ width: "34%", height: 13, marginTop: 8 }} />
                          <div className="pdx-skelPhoneDesc">
                            <div className="pdx-skel pdx-skelLine" style={{ width: "94%", height: 13 }} />
                            <div className="pdx-skel pdx-skelLine" style={{ width: "68%", height: 13, marginTop: 6 }} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="pdx-passDock pdx-skeletonDock" aria-hidden="true">
        <div className="pdx-passDockInner">
          <div className="pdx-skelDockInfo">
            <div className="pdx-skel pdx-skelLine" style={{ width: 84, height: 12 }} />
            <div className="pdx-skel pdx-skelLine" style={{ width: 102, height: 22, marginTop: 6 }} />
          </div>
          <div className="pdx-skelDockActions">
            <div className="pdx-skel pdx-skelDockCart" />
            <div className="pdx-skel pdx-skelDockBuy" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ProductDetail() {
  const { slug } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  const catalogBackTo = getCatalogReturnPath();
  const goBackToCatalog = useCallback(() => {
    const canPop = location.state?.fromCatalog && window.history.length > 1;
    runViewTransition(() => canPop ? nav(-1) : nav(catalogBackTo), {
      path: "/produk",
      slug,
      host: document,
      cardSelector: ".pdx-billboard",
      iconSelector: ".pdx-visualIcon",
      titleSelector: ".pdx-title",
      priceSelector: ".pdx-priceValue",
    });
  }, [catalogBackTo, location.state, nav, slug]);
  const toast = useToast();
  const cart = useCart();
  const caps = useDeviceCapability();

  const goCheckout = useCallback(() => {
    nav("/checkout", { state: { backgroundLocation: location } });
  }, [nav, location]);

  const reduceMotion = caps.isReducedMotion;
  const motionMode = useAdaptiveMotion();

  const isMotionOff = motionMode === "off" || reduceMotion;

  const [initial] = useState(() => {
    const { products, flashSales } = peekStorefrontCatalog();
    // Keep the selected card visible even after a long browsing session.
    // Expired snapshots or route preview state can be used immediately while prices refresh.
    const previewList = location.state?.fromCatalog ? getCatalogProductsCache() : null;
    const statePreview =
      location.state?.productPreview?.slug === slug ? location.state.productPreview : null;
    const found =
      (products || previewList)?.find(item => item.slug === slug && item.is_active !== false) ||
      statePreview;
    return {
      product: found ? normalizeProductRecord(found) : undefined,
      fresh: Boolean(products && flashSales),
      discounts: saleDiscounts(flashSales),
    };
  });
  const [loading, setLoading] = useState(!initial.product || !initial.fresh);
  const [product, setProduct] = useState(initial.product);
  const [error, setError] = useState("");
  const [flashSaleMap, setFlashSaleMap] = useState(initial.discounts);
  const [topSalesMap, setTopSalesMap] = useState({});
  const [activeTab, setActiveTab] = useState("semua");
  const [variantSort, setVariantSort] = useState("reco");
  const [compareOpen, setCompareOpen] = useState(false);
  const [showPackControls, setShowPackControls] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [mobileInfoOpen, setMobileInfoOpen] = useState(false);
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const [showBadgeBubbles, setShowBadgeBubbles] = useState(true);

  useEffect(() => {
    setShowBadgeBubbles(true);
    if (loading || !product) return undefined;
    const timer = window.setTimeout(() => {
      setShowBadgeBubbles(false);
    }, PACK_BADGE_BUBBLE_MS);
    return () => window.clearTimeout(timer);
  }, [slug, loading, product?.id]);
  const [downloadingPricelist, setDownloadingPricelist] = useState(false);
  const billboardRef = useRef(null);
  const isPhone = usePhoneViewport();

  useLayoutEffect(() => {
    if (product && billboardRef.current) {
      commitViewTransition(location.pathname);
    } else if (!loading && (error || !product)) {
      commitViewTransition(location.pathname, { force: true });
    }
  }, [product, loading, error, location.pathname]);
  const [testimonials, setTestimonials] = useState([]);
  const [previewTestimonialIdx, setPreviewTestimonialIdx] = useState(-1);
  const testimonialDialogRef = useRef(null);
  const closeTestimonialViewer = useCallback(() => setPreviewTestimonialIdx(-1), []);

  usePageMeta({
    title: product?.name ? `${product.name} | Detail Produk` : "Detail Produk",
    description: product?.description || "Pilih paket yang cocok, lanjut checkout.",
    ogImage: product?.icon_url || undefined,
  });

  // Shared with build-time metadata; replace the same script on SPA navigation.
  useEffect(() => {
    if (!product) return;
    const existing = document.getElementById("jsonld-product");
    if (existing) existing.remove();

    const activeVariants = asVariantList(product.product_variants).filter((v) => v?.is_active !== false);
    const range = getCatalogPriceRange(activeVariants, flashSaleMap);
    const minPrice = range.minPrice;
    const maxPrice = range.maxPrice;
    const totalStock = activeVariants.reduce((s, v) => s + Number(v.stock || 0), 0);

    const jsonld = productStructuredData(product, {
      min: minPrice, max: maxPrice, count: activeVariants.length, stock: totalStock,
    });

    const script = document.createElement("script");
    script.id = "jsonld-product";
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonld);
    document.head.appendChild(script);

    return () => { document.getElementById("jsonld-product")?.remove(); };
  }, [product, flashSaleMap]);

  useEffect(() => {
    let alive = true;

    // Sales statistics should never block the product or its purchasing controls.
    fetchTopSellingData().then(data => {
      if (alive) setTopSalesMap(data?.salesMap || {});
    }).catch(() => {});

    (async () => {
      try {
        const [data, flashSales] = await Promise.all([
          fetchProductBySlug(slug),
          fetchActiveFlashSales().catch(() => []),
        ]);
        if (!alive) return;
        setProduct(normalizeProductRecord(data));
        setFlashSaleMap(saleDiscounts(flashSales));
      } catch (fetchError) {
        warn(fetchError);
        if (!alive) return;
        setError("Produk tidak ditemukan atau gagal dimuat.");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [slug]);

  const variants = useMemo(
    () =>
      asVariantList(product?.product_variants)
        .slice()
        .filter((variant) => variant?.is_active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [product]
  );

  const categoryTabs = useMemo(() => {
    const tabs = new Set(variants.map((v) => classifyVariant(v.name)));
    const tabArr = [{ id: "semua", ...VARIANT_TAB_META.semua }];
    Object.entries(VARIANT_TAB_META).forEach(([id, meta]) => {
      if (id === "semua") return;
      if (tabs.has(id)) tabArr.push({ id, ...meta });
    });
    return tabArr;
  }, [variants]);

  const recommendedVariantId = useMemo(() => pickRecommendedVariant(variants, flashSaleMap), [variants, flashSaleMap]);
  const topSellerVariantId = useMemo(() => pickTopSellerVariant(variants), [variants]);

  const displayedVariants = useMemo(() => {
    const filtered =
      activeTab === "semua"
        ? variants.slice()
        : variants.filter((v) => classifyVariant(v.name) === activeTab);

    const inStockRank = (variant) => (isKnownOutOfStock(variant) ? 1 : 0);
    const byOrder = (a, b) => (a.sort_order || 0) - (b.sort_order || 0);

    return [...filtered].sort((a, b) => {
      if (variantSort === "price_asc") {
        const priceDiff =
          getVariantEffectivePrice(a, flashSaleMap) - getVariantEffectivePrice(b, flashSaleMap);
        if (priceDiff !== 0) return priceDiff;
        return byOrder(a, b);
      }

      if (variantSort === "popular") {
        const soldDiff = Number(b?.sold_count || 0) - Number(a?.sold_count || 0);
        if (soldDiff !== 0) return soldDiff;
        return (
          getVariantEffectivePrice(a, flashSaleMap) - getVariantEffectivePrice(b, flashSaleMap) ||
          byOrder(a, b)
        );
      }

      const stockDiff = inStockRank(a) - inStockRank(b);
      if (stockDiff !== 0) return stockDiff;
      if (topSellerVariantId) {
        if (a.id === topSellerVariantId) return -1;
        if (b.id === topSellerVariantId) return 1;
      }
      if (recommendedVariantId) {
        if (a.id === recommendedVariantId) return -1;
        if (b.id === recommendedVariantId) return 1;
      }
      return byOrder(a, b);
    });
  }, [variants, activeTab, variantSort, recommendedVariantId, topSellerVariantId, flashSaleMap]);

  const summary = useMemo(() => getCatalogPriceRange(variants, flashSaleMap), [variants, flashSaleMap]);

  const soldTotal = useMemo(() => {
    const allVars = asVariantList(product?.product_variants);
    const variantSold = allVars.reduce((sum, v) => sum + Math.max(0, Number(v?.sold_count || 0)), 0);
    const rpcSold = product?.id && topSalesMap && topSalesMap[product.id] != null
      ? Math.max(0, Number(topSalesMap[product.id] || 0))
      : 0;
    return Math.max(rpcSold, variantSold);
  }, [product, topSalesMap]);

  useEffect(() => {
    setActiveTab("semua");
    setVariantSort("reco");
    setShowPackControls(false);
    setMobileInfoOpen(false);
    setSoldOutOpen(false);
  }, [slug]);

  const requestedPackage = new URLSearchParams(location.search).get("paket");
  useEffect(() => {
    if (requestedPackage) {
      setActiveTab("semua");
      setSelectedVariantId(requestedPackage);
      const target = variants.find((v) => String(v.id) === String(requestedPackage));
      if (target && isKnownOutOfStock(target)) setSoldOutOpen(true);
    }
  }, [requestedPackage, location.key, variants]);

  useEffect(() => {
    if (!displayedVariants.length) {
      setSelectedVariantId(null);
      return;
    }
    setSelectedVariantId((current) => {
      if (current && displayedVariants.some((v) => String(v.id) === String(current))) {
        return current;
      }
      if (requestedPackage && displayedVariants.some((v) => String(v.id) === String(requestedPackage))) {
        return requestedPackage;
      }
      const preferred =
        displayedVariants.find((v) => v.id === topSellerVariantId && !isKnownOutOfStock(v)) ||
        displayedVariants.find((v) => v.id === recommendedVariantId && !isKnownOutOfStock(v)) ||
        displayedVariants.find((v) => !isKnownOutOfStock(v)) ||
        displayedVariants[0];
      return preferred?.id ?? null;
    });
  }, [displayedVariants, requestedPackage, topSellerVariantId, recommendedVariantId]);

  useEffect(() => {
    if (loading || !requestedPackage || !variants.some(v => String(v.id) === requestedPackage)) return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById(`paket-${requestedPackage}`);
      card?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, requestedPackage, location.key, variants]);

  const productCategory = useMemo(() => resolveProductCategory(product), [product]);
  const CategoryIcon = productCategory.icon;

  const activePass = displayedVariants.find((v) => String(v.id) === String(selectedVariantId)) || displayedVariants[0];
  const needsEmail = activePass && variantNeedsBuyerEmail({ ...activePass, product_name: product?.name });
  const hasPassDock = isPhone && displayedVariants.length > 0;
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.body.classList.toggle("has-pass-dock", hasPassDock);
    return () => document.body.classList.remove("has-pass-dock");
  }, [hasPassDock]);

  useEffect(() => {
    let alive = true;
    if (typeof fetchTestimonials !== "function") return undefined;
    fetchTestimonials()
      .then((rows) => {
        if (alive) setTestimonials(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const productTestimonials = useMemo(() => {
    if (!product || !Array.isArray(testimonials) || testimonials.length === 0) return [];
    return testimonials.map(enrichTestimonial).filter(item => item?.image_url && matchesReview(item, product));
  }, [product, testimonials]);

  const ratings = productTestimonials.filter((item) => item.rating > 0 && item.rating <= 5);
  const averageRating = ratings.length
    ? (ratings.reduce((sum, item) => sum + item.rating, 0) / ratings.length).toLocaleString("id-ID", { maximumFractionDigits: 1 })
    : null;
  const featuredReview = productTestimonials.find(item => !item.textOnly && item.is_verified && item.display_caption);
  const activeTestimonial =
    previewTestimonialIdx >= 0 ? productTestimonials[previewTestimonialIdx] || null : null;

  useEffect(() => {
    setPreviewTestimonialIdx(-1);
  }, [slug]);

  useDialogA11y({
    open: Boolean(activeTestimonial),
    containerRef: testimonialDialogRef,
    onClose: closeTestimonialViewer,
  });

  useEffect(() => {
    if (!activeTestimonial) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event) {
      if (productTestimonials.length > 1 && event.key === "ArrowLeft") {
        event.preventDefault();
        setPreviewTestimonialIdx(
          (i) => (i - 1 + productTestimonials.length) % productTestimonials.length
        );
      } else if (productTestimonials.length > 1 && event.key === "ArrowRight") {
        event.preventDefault();
        setPreviewTestimonialIdx((i) => (i + 1) % productTestimonials.length);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [Boolean(activeTestimonial), productTestimonials.length]);

  const guaranteePreview = useMemo(() => {
    const labels = [...new Set(variants.map((variant) => formatGuaranteeLabel(variant.guarantee_text)).filter(Boolean))];
    return labels.length === 1 ? labels[0] : "Garansi sesuai paket";
  }, [variants]);

  const productDescriptionText = useMemo(
    () => product?.description || "Pilih paket, checkout, selesai.",
    [product?.description]
  );

  const adminWhatsAppUrl = useMemo(() => {
    if (!product) return "";
    const pageUrl = typeof window === "undefined" ? "" : window.location.href;
    return buildCatalogAdminWhatsAppUrl(product, {
      minPriceLabel: summary.minPrice ? formatIDR(summary.minPrice) : "",
      pageUrl,
    });
  }, [product, summary.minPrice]);

  useEffect(() => {
    if (!product?.id) return;
    trackFunnelEvent("view_product", { productId: product.id, metadata: { slug: product.slug } });
  }, [product?.id, product?.slug]);

  function handleAdd(variant, qty = 1, event, checkout = false) {
    const hasStockLimit = variant?.stock != null && variant?.stock !== "" && !isNaN(Number(variant?.stock));
    const stock = hasStockLimit ? Number(variant.stock) : 999;
    const requestedQty = Math.max(1, Math.floor(Number(qty) || 1));
    const cartQty = cart.items
      .filter((item) => item.variant_id === variant?.id)
      .reduce((sum, item) => sum + Number(item.qty || 0), 0);

    if (hasStockLimit && (stock <= 0 || cartQty + requestedQty > stock)) {
      const message = stock > 0
        ? `Stok tersisa ${stock}. Kurangi jumlah di keranjang terlebih dahulu.`
        : "Produk ini lagi abis";
      toast.error(message, { title: variant.name, duration: 3000 });
      return false;
    }

    const flashDiscount = flashSaleMap.get(variant.id);
    const effectivePrice =
      flashDiscount && flashDiscount > 0
        ? Math.round(variant.price_idr * (1 - flashDiscount / 100))
        : variant.price_idr;

    const res = cart.add(
      {
        ...variant,
        price_idr: effectivePrice,
        product_id: product.id,
        product_name: product.name,
        product_icon_url: product.icon_url || "",
        category: product.category,
      },
      requestedQty
    );

    if (res && !res.success) {
      if (res.conflict) {
        toast.warning(res.message, {
          title: "Pesanan Harus Terpisah",
          duration: 5000,
        });
      } else if (res.message) {
        toast.error(res.message, { title: variant.name, duration: 3000 });
      }
      return false;
    }

    if (!checkout) toast.success(`${variant.name} · ${formatIDR(effectivePrice)}`, {
      title: "Masuk keranjang",
      duration: 3200,
      actionLabel: "Intip keranjang",
      onAction: goCheckout,
    });
    trackFunnelEvent("add_to_cart", { productId: product.id, variantId: variant.id, metadata: { qty: requestedQty, price: effectivePrice } });

    if (!checkout && event?.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (!caps.isMobile && !isMotionOff) {
        fireConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
        spawnCartFlyParticle(rect);
      }
      const btn = event.currentTarget;
      btn.classList.add("is-pressed");
      window.setTimeout(() => btn.classList.remove("is-pressed"), 180);
    }
    return true;
  }

  function handleBuyVariant(v, q = 1, e) {
    if (!v || !product) return;
    const isAlreadyInCart = (cart.items || []).some((it) => it.variant_id === v.id);
    if (isAlreadyInCart) {
      trackFunnelEvent("buy_now", { productId: product.id, variantId: v.id });
      nav("/checkout", { state: { backgroundLocation: location } });
    } else if (handleAdd(v, q, e, true)) {
      trackFunnelEvent("buy_now", { productId: product.id, variantId: v.id });
      nav("/checkout", { state: { backgroundLocation: location } });
    }
  }

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (!isPhone || !product?.name) {
      window.dispatchEvent(new CustomEvent("imzaqi:product-header-morph", { detail: { active: false } }));
      return undefined;
    }

    let lastActive = false;
    const syncMorph = () => {
      const el = billboardRef.current;
      const shouldMorph = el
        ? el.getBoundingClientRect().bottom < 126
        : window.scrollY > 190;
      if (shouldMorph !== lastActive) {
        lastActive = shouldMorph;
        window.dispatchEvent(
          new CustomEvent("imzaqi:product-header-morph", {
            detail: shouldMorph
              ? {
                  active: true,
                  name: product.name,
                  icon: product.icon_url || "",
                  onBack: goBackToCatalog,
                }
              : { active: false },
          })
        );
      }
    };

    syncMorph();
    window.addEventListener("scroll", syncMorph, { passive: true });
    window.addEventListener("resize", syncMorph, { passive: true });
    return () => {
      window.removeEventListener("scroll", syncMorph);
      window.removeEventListener("resize", syncMorph);
      window.dispatchEvent(new CustomEvent("imzaqi:product-header-morph", { detail: { active: false } }));
    };
  }, [isPhone, product?.name, product?.icon_url, goBackToCatalog]);

  async function handleDownloadPricelist() {
    if (!product || downloadingPricelist) return;
    setDownloadingPricelist(true);
    try {
      const { generatePricelistPng } = await import("../lib/pricelistImageGenerator");
      const activeTheme =
        typeof document !== "undefined"
          ? document.documentElement.getAttribute("data-theme") || "light"
          : "light";
      const { blob, filename } = await generatePricelistPng({
        product,
        variants,
        flashSaleMap,
        topSellerVariantId,
        categoryLabel: productCategory?.label || "",
        soldTotal,
        guaranteePreview,
        theme: activeTheme,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success("Siap kirim ke WhatsApp atau Story!", {
        title: "Pricelist PNG tersimpan",
        duration: 3200,
      });
    } catch (err) {
      warn("Download pricelist failed:", err);
      toast.error("Gagal membuat gambar pricelist. Coba lagi.", {
        title: product.name,
        duration: 3000,
      });
    } finally {
      setDownloadingPricelist(false);
    }
  }

  async function handleShare() {
    if (!product) return;
    const shareUrl = window.location.href;
    const minPrice = summary.minPrice ? ` - mulai ${formatIDR(summary.minPrice)}` : "";
    const waText = encodeURIComponent(
      `Cek ${product.name} di Imzaqi Store${minPrice}\n${shareUrl}`
    );
    const waShareUrl = `https://wa.me/?text=${waText}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: product.name,
          text: `Beli ${product.name} di Imzaqi Store`,
          url: shareUrl,
        });
      } else {
        window.open(waShareUrl, "_blank", "noopener,noreferrer");
      }
    } catch (e) {
      if (e?.name !== "AbortError") {
        window.open(waShareUrl, "_blank", "noopener,noreferrer");
      }
    }
  }

  if (loading && !product) {
    return <ProductDetailSkeleton isPhone={isPhone} />;
  }

  if (error || !product) {
    return (
      <div className="page detail-page detail-page-v3">
        <section className="section">
          <div className="container">
            <div className="card pad">
              <EmptyState
                mascot="imzaqi_mascot_sad"
                icon="?"
                title="Produk tidak ditemukan"
                description={error || "Produk gak tersedia."}
                primaryAction={{ label: "Balik ke katalog", onClick: goBackToCatalog }}
              />
            </div>
          </div>
        </section>
      </div>
    );
  }

  const icon = product.icon_url;
  const productActions = (
    <div className="pdx-billboardActions">
      {adminWhatsAppUrl ? (
        <a
          className="pdx-contactAdmin"
          href={adminWhatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsAppIcon size={16} />
          <span>Tanya Admin!</span>
        </a>
      ) : null}
      <button
        type="button"
        className={`pdx-mobileInfoBtn${mobileInfoOpen ? " is-open" : ""}`}
        onClick={() => setMobileInfoOpen((prev) => !prev)}
        aria-expanded={mobileInfoOpen}
        aria-controls="pdx-mobile-info-drawer"
      >
        <Info size={14} aria-hidden="true" />
        <span>Info &amp; S&amp;K</span>
        <ChevronDown size={14} className="pdx-mobileInfoChevron" aria-hidden="true" />
      </button>
    </div>
  );
  const productInfo = mobileInfoOpen ? (
    <div id="pdx-mobile-info-drawer" className="pdx-mobileInfoDrawer">
      <p className="pdx-mobileInfoDesc">{productDescriptionText}</p>
      <ol className="pdx-mobileTermsList">
        <li>Bayar via QRIS, konfirmasi pembayaran, lalu simpan ID pesanan.</li>
        <li>{ORDER_PROCESSING_NOTE}</li>
        <li>Paket Sharing digunakan bersama sesuai batas perangkat. Paket Private khusus 1 pembeli.</li>
        <li>Garansi sesuai paket. Laporkan kendala max 24 jam dengan ID pesanan ke admin.</li>
      </ol>
    </div>
  ) : null;

  return (
    <div className={`page detail-page detail-page-v3 pdx-contentLoaded${initial.product ? " pdx-fromCatalog" : ""}`}>
      <section className="section">
        <div className="container">
          <div className="pdx-layout">
            <div className="pdx-mainGrid">
              <div className="pdx-leftCol">
                <header ref={billboardRef} className="pdx-topCard pdx-billboard">
                  <div className="pdx-visual">
                    <div
                      className="pdx-visualIcon"
                      data-brand-icon={getProductIconTone(product) || undefined}
                    >
                      {icon ? (
                        <img src={icon} alt="" fetchPriority="high" decoding="async" />
                      ) : (
                        <span>{String(product.name || "P").slice(0, 1).toUpperCase()}</span>
                      )}
                    </div>
                  </div>

                  <div className="pdx-copy">
                    <div className="pdx-toolbar">
                      <button type="button" className="pdx-backLink" onClick={goBackToCatalog} aria-label="Kembali ke katalog">
                        <ChevronLeft size={18} strokeWidth={2.4} aria-hidden="true" />
                        <span>Katalog</span>
                      </button>

                      <div className="pdx-topActions">
                        <button
                          type="button"
                          className="pdx-iconBtn pdx-pricelistBtn"
                          onClick={handleDownloadPricelist}
                          disabled={downloadingPricelist || variants.length === 0}
                          title="Simpan gambar pricelist PNG"
                          aria-label="Simpan gambar pricelist PNG"
                        >
                          <ImageDown size={16} aria-hidden="true" />
                          <span className="pdx-pricelistBtnLabel">
                            {downloadingPricelist ? "Menyimpan…" : "Pricelist"}
                          </span>
                        </button>
                        <button type="button" className="pdx-iconBtn" onClick={handleShare} title="Bagikan" aria-label="Bagikan produk">
                          <Share2 size={16} />
                        </button>
                      </div>
                    </div>

                    <h1 className="pdx-title">
                      {product.name}
                    </h1>

                  {productTestimonials.length > 0 && (
                    <Link className="phone-rating" to={reviewLink(product.id, product.name)}>
                      <Star size={14} className="phone-ratingStar" fill="currentColor" aria-hidden="true" />
                      {averageRating ? <span>{averageRating} / 5 · </span> : null}
                      <span>{productTestimonials.length} testimoni</span>
                      <ChevronRight size={14} aria-hidden="true" />
                    </Link>
                  )}
                  <div className="pdx-statsStrip">
                    <div className="pdx-heroPrice">
                      <span className="pdx-priceLabel">Mulai dari</span>
                      <strong className="pdx-priceValue">
                        {summary.minPrice ? formatIDR(summary.minPrice) : "-"}
                      </strong>
                    </div>
                    <div className="pdx-statsChips">
                      <Link
                        to={`/produk?cats=${productCategory.key}`}
                        className="pdx-heroStat pdx-heroStat--category"
                        data-category={productCategory.key}
                        aria-label={`Lihat produk kategori ${productCategory.label}`}
                      >
                        <CategoryIcon size={13} aria-hidden="true" />
                        {productCategory.label}
                      </Link>
                      <span className="pdx-heroStat" hidden={isPhone && !soldTotal}>
                        <ShoppingBag size={13} />
                        {soldTotal} terjual
                      </span>
                      <span className="pdx-heroStat" title={guaranteePreview}>
                        {isAcademicProduct(product) ? (
                          <BannerGraphic
                            name="academic_grad"
                            alwaysVisible
                            height={20}
                            className="pdx-guaranteeMascot"
                          />
                        ) : (
                          <ShieldCheck size={15} className="pdx-guaranteeIcon" aria-hidden="true" />
                        )}
                        {guaranteePreview}
                        {needsEmail && " · Perlu email"}
                      </span>
                    </div>
                    {!isPhone && productActions}
                  </div>
                  </div>

                  {!isPhone && productInfo}
                </header>

                <ProductInfoTabs
                  productDescriptionText={productDescriptionText}
                />
              </div>

            <div className="pdx-rightCol">
              <section id="paket-tersedia" className="pdx-variantsSection">
                <div className="pdx-variantsHead">
                  <div className="pdx-variantsTitleRow">
                    <h2 className="pdx-sectionTitle">{isPhone ? "Pilih paket" : `Paket ${product.name}`}</h2>
                    {isPhone && variants.length > 3 && (
                      <button type="button" className={`phone-sort${activeTab !== "semua" || variantSort !== "reco" ? " is-active" : ""}`}
                        aria-label="Urutkan dan filter paket" aria-expanded={showPackControls} onClick={() => setShowPackControls(!showPackControls)}>
                        <SlidersHorizontal size={18} />
                      </button>
                    )}
                    {variants.length > 1 ? (
                      <button className="pdx-compareBtn" aria-label="Bandingkan paket" type="button" title="Bandingkan harga, durasi, dan garansi" onClick={() => setCompareOpen(true)}>
                        <ArrowLeftRight size={13} className="pdx-compareIcon" aria-hidden="true" />
                        <span className="pdx-compareLabel">Bandingkan<span> paket</span></span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {variants.length > 1 && (!isPhone || showPackControls) ? (
                  <div className="pdx-packControls" aria-label="Atur tampilan paket">
                    <div className="pdx-controlGroup" role="group" aria-label="Urutkan paket">
                      <span className="pdx-controlLabel">Urutkan</span>
                      {VARIANT_SORTS.map((sort) => {
                        const active = variantSort === sort.id;
                        const Icon = sort.icon;
                        return (
                          <button
                            key={sort.id}
                            type="button"
                            onClick={() => setVariantSort(sort.id)}
                            className={`pdx-filterChip ${active ? "is-active" : ""}`}
                            aria-pressed={active}
                          >
                            {active && Icon ? <Icon size={14} strokeWidth={2.2} aria-hidden="true" /> : null}
                            {sort.label}
                          </button>
                        );
                      })}
                    </div>
                    {categoryTabs.length > 2 ? (
                      <div className="pdx-controlGroup" role="group" aria-label="Jenis paket">
                        <span className="pdx-controlLabel">Jenis</span>
                        {categoryTabs.map((tab) => {
                          const active = activeTab === tab.id;
                          const Icon = tab.icon;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setActiveTab(tab.id)}
                              className={`pdx-filterChip ${active ? "is-active" : ""}`}
                              aria-pressed={active}
                            >
                              {active && Icon ? <Icon size={14} strokeWidth={2.2} aria-hidden="true" /> : null}
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="pdx-packList">
                  {displayedVariants.length === 0 ? (
                    <div className="pdx-emptyCard">
                      <EmptyState
                        mascot="imzaqi_mascot_sad"
                        icon="-"
                        title={variants.length === 0 ? "Belum ada paket" : "Tidak ada paket di kategori ini"}
                        description={
                          variants.length === 0
                            ? "Paket untuk produk ini belum tersedia."
                            : "Pilih kategori lain atau tampilkan semua paket."
                        }
                        primaryAction={
                          variants.length > 0
                            ? { label: "Lihat semua", onClick: () => setActiveTab("semua") }
                            : { label: "Kembali ke katalog", onClick: goBackToCatalog }
                        }
                      />
                    </div>
                  ) : (() => {
                    const renderPackCard = (variant) => {
                      const out = isKnownOutOfStock(variant);
                      const isRecommended = variant.id === recommendedVariantId || variant.id === topSellerVariantId;
                      const flashDiscount = flashSaleMap.get(variant.id);
                      const effectivePrice =
                        flashDiscount && flashDiscount > 0
                          ? Math.round(variant.price_idr * (1 - flashDiscount / 100))
                          : variant.price_idr;
                      const descriptionBody = String(
                        variant.description ||
                          (out
                            ? "Slot lagi abis. Cek lagi kalo stok udah kebuka."
                            : "Varian siap diproses abis pembayaran diverifikasi.")
                      ).trim();

                      return (
                        <VariantCard
                          isPhone={isPhone}
                          checkingPrice={loading}
                          key={variant.id}
                          product={product}
                          variant={variant}
                          siblingVariants={variants}
                          isRecommended={isRecommended}
                          isTopSeller={variant.id === topSellerVariantId}
                          isSelected={String(variant.id) === String(selectedVariantId)}
                          onSelect={setSelectedVariantId}
                          flashDiscount={flashDiscount}
                          effectivePrice={effectivePrice}
                          descriptionBody={descriptionBody}
                          showBadgeBubble={showBadgeBubbles}
                          onAdd={handleAdd}
                          onBuy={handleBuyVariant}
                          adminUrl={adminWhatsAppUrl}
                        />
                      );
                    };

                    const groupSoldOut = variantSort !== "price_asc";
                    const readyVariants = groupSoldOut
                      ? displayedVariants.filter((v) => !isKnownOutOfStock(v))
                      : displayedVariants;
                    const soldOutVariants = groupSoldOut
                      ? displayedVariants.filter((v) => isKnownOutOfStock(v))
                      : [];

                    if (!groupSoldOut || readyVariants.length === 0 || soldOutVariants.length === 0) {
                      return displayedVariants.map(renderPackCard);
                    }

                    return (
                      <>
                        {readyVariants.map(renderPackCard)}
                        <div className="pdx-soldOutGroup">
                          <button
                            type="button"
                            className={`pdx-soldOutToggle${soldOutOpen ? " is-open" : ""}`}
                            onClick={() => setSoldOutOpen((prev) => !prev)}
                            aria-expanded={soldOutOpen}
                            aria-controls="pdx-soldout-list"
                          >
                            <span className="pdx-soldOutLeft">
                              <span className="pdx-soldOutLabel">Stok habis</span>
                              <span className="pdx-soldOutCount">{soldOutVariants.length} paket</span>
                            </span>
                            <span className="pdx-soldOutRight">
                              <span>{soldOutOpen ? "Tutup" : "Lihat"}</span>
                              <ChevronDown size={15} className="pdx-soldOutChevron" aria-hidden="true" />
                            </span>
                          </button>
                          {soldOutOpen ? (
                            <div id="pdx-soldout-list" className="pdx-soldOutList">
                              {soldOutVariants.map(renderPackCard)}
                            </div>
                          ) : null}
                        </div>
                      </>
                    );
                  })()}
                </div>
                {isPhone && activePass && needsEmail && (
                  <div className="phone-packDetails">
                    <p>Email aktivasi diisi saat checkout.</p>
                  </div>
                )}
                {isPhone && <div className="phone-productInfo">{productActions}{productInfo}</div>}
              </section>
            </div>
          </div>

          <section className="pdx-variantsSection pdx-testimoniSection" aria-labelledby="pdx-testimoni-title">
            <div className="pdx-testimoniHead">
              <div className="pdx-testimoniCopy">
                <h2 id="pdx-testimoni-title" className="pdx-sectionTitle">Lihat Testimoni {product.name}</h2>
                <p className="pdx-testimoniDesc">
                  {productTestimonials.length > 0
                    ? "Ketuk untuk memperbesar dan melihat testimoni."
                    : `Belum ada testimoni khusus ${product.name}. Kamu tetap bisa cek testimoni produk lainnya.`}
                </p>
              </div>
            </div>

            {featuredReview && (
              <blockquote className="pdx-reviewQuote">“{featuredReview.display_caption}”
                <footer>{featuredReview.customer_name || "Pembeli terverifikasi"}</footer>
              </blockquote>
            )}
            {productTestimonials.length > 0 ? (
              <div className="pdx-testimoniGrid">
                {productTestimonials.slice(0, 4).map((item, idx) => {
                  const dateLabel = formatTestimonialDate(item.purchased_at);
                  return (
                    <button
                      key={item.id || idx}
                      type="button"
                      className="pdx-testimoniThumb"
                      onClick={() => setPreviewTestimonialIdx(idx)}
                      aria-label={`Perbesar testimoni ${product.name} ${idx + 1}${dateLabel ? ` (${dateLabel})` : ""}`}
                    >
                      {item.textOnly ? (
                        <span className="review-textOnly">{item.rating} / 5 ★<span>{item.display_caption || "Penilaian pembeli"}</span></span>
                      ) : <img
                        src={item.image_url}
                        alt={`Testimoni ${product.name}${dateLabel ? ` · ${dateLabel}` : ""}`}
                        loading="lazy"
                        decoding="async"
                      />}
                      <span className="pdx-testimoniThumbDate">
                        {dateLabel || "Lihat testimoni"} <ZoomIn size={16} aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="pdx-testimoniFoot">
              <Link className="btn pdx-testimoniCta" to={productTestimonials.length ? reviewLink(product.id, product.name) : "/testimoni"}>
                <Images size={16} aria-hidden="true" />
                <span>{productTestimonials.length ? `Lihat ${productTestimonials.length} testimoni ${product.name}` : "Lihat Testimoni Semua Produk"}</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </section>

    <VariantCompareModal
      open={compareOpen}
      variants={displayedVariants.length > 1 ? displayedVariants : variants}
      onSelect={(id) => {
        setCompareOpen(false);
        setSelectedVariantId(id);
        nav({ search: `?paket=${encodeURIComponent(id)}` }, { replace: true, state: location.state });
      }}
      flashSaleMap={flashSaleMap}
      onClose={() => setCompareOpen(false)}
    />

    {isPhone && typeof document !== "undefined" && (() => {
      if (!activePass) return null;
      const activeOut = isKnownOutOfStock(activePass);
      const activeDiscount = flashSaleMap.get(activePass.id);
      const activePrice =
        activeDiscount && activeDiscount > 0
          ? Math.round(activePass.price_idr * (1 - activeDiscount / 100))
          : activePass.price_idr;
      const activeName = packDisplayName(activePass, variants);
      return createPortal(
        <div className="pdx-passDock" role="region" aria-label="Beli paket terpilih">
          <div className="pdx-passDockInner">
            <div className="pdx-passDockInfo" aria-live="polite">
              <div className="pdx-passDockName" title={`${activeName} · ${product.name}`}>
                <span className="pdx-passDockProduct">Total · {activePass.duration_label || activeName}</span>
              </div>
              <div className="pdx-passDockPriceRow">
                <strong className="pdx-passDockPrice">{formatIDR(activePrice)}</strong>
                {activeDiscount ? (
                  <span className="pdx-flashBadge">−{activeDiscount}%</span>
                ) : null}
              </div>
            </div>

            {activeOut ? (
              <div className="pdx-passDockActions">
                {adminWhatsAppUrl ? (
                  <a
                    className="pdx-passDockAdmin"
                    href={adminWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <WhatsAppIcon size={15} />
                    <span>Tanya Admin</span>
                  </a>
                ) : (
                  <span className="pdx-passDockSoldOut">Stok habis</span>
                )}
              </div>
            ) : (
              <div className="pdx-passDockActions">
                <button
                  type="button"
                  className="pdx-passDockCart pdx-addBtn"
                  onClick={(e) => handleAdd(activePass, 1, e)}
                  disabled={loading}
                  aria-label={`Tambah ${activeName} ke keranjang`}
                >
                  <span className="pdx-addCartGlyph" aria-hidden="true">
                    <ShoppingCart size={18} />
                    <Plus size={10} strokeWidth={3.2} className="pdx-addCartPlus" />
                  </span>
                </button>
                <button
                  type="button"
                  className="pdx-passDockBuy pdx-buyNowBtn"
                  onClick={(e) => handleBuyVariant(activePass, 1, e)}
                  disabled={loading}
                >
                  <span>{loading ? "Memuat…" : "Beli sekarang"}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body
      );
    })()}

    {activeTestimonial && createPortal(
      <div
        className="reviews-backdrop"
        onMouseDown={(e) => { if (e.target === e.currentTarget) closeTestimonialViewer(); }}
      >
        <div
          ref={testimonialDialogRef}
          className="reviews-lightbox"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdx-testimoni-viewer-title"
        >
          <div className="reviews-viewerHead">
            <div>
              <span className="reviews-eyebrow">TESTIMONI PRODUK</span>
              <h2 id="pdx-testimoni-viewer-title">
                {product.name} · {previewTestimonialIdx + 1} dari {productTestimonials.length}
              </h2>
            </div>
            <button
              className="reviews-iconButton"
              type="button"
              onClick={closeTestimonialViewer}
              aria-label="Tutup testimoni"
            >
              <X size={21} />
            </button>
          </div>
          <div className="reviews-viewerImage">
            {activeTestimonial.textOnly ? (
              <div className="review-textOnly">{activeTestimonial.rating} / 5 ★<span>{activeTestimonial.display_caption || "Penilaian pembeli"}</span></div>
            ) : <img
              src={activeTestimonial.image_url}
              alt={`Testimoni penuh ${product.name}`}
            />}
          </div>
          <div className="reviews-viewerFoot">
            <div>
              <p>{product.name}</p>
              {!activeTestimonial.textOnly && activeTestimonial.display_caption && (
                <p>{activeTestimonial.display_caption}</p>
              )}
              {formatTestimonialDate(activeTestimonial.purchased_at) ? (
                <span className="reviews-verifiedMeta">
                  Dibeli {formatTestimonialDate(activeTestimonial.purchased_at)}
                </span>
              ) : null}
            </div>
            {productTestimonials.length > 1 ? (
              <div className="reviews-viewerNav">
                <button
                  className="reviews-iconButton"
                  type="button"
                  onClick={() =>
                    setPreviewTestimonialIdx(
                      (i) => (i - 1 + productTestimonials.length) % productTestimonials.length
                    )
                  }
                  aria-label="Testimoni sebelumnya"
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  className="reviews-iconButton"
                  type="button"
                  onClick={() =>
                    setPreviewTestimonialIdx((i) => (i + 1) % productTestimonials.length)
                  }
                  aria-label="Testimoni berikutnya"
                >
                  <ChevronRight size={22} />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>,
      document.body
    )}
  </div>
  );
}
