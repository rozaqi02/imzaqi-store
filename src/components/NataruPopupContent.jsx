import React, { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Copy, Gift, Zap } from "lucide-react";
import { copyToClipboard } from "../utils/clipboard";
import { flashPrice } from "../lib/flashOffers";
import { PROMOTION_DEFAULTS } from "../lib/storefrontPromotions";

function NataruFairyLights() {
  return (
    <svg
      className="nataru-lights"
      viewBox="0 0 400 44"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Draped dark holiday wire */}
      <path
        d="M-6,4 Q95,30 200,12 T406,6"
        stroke="#4f0d16"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Warm glowing festive bulbs */}
      <g>
        <circle cx="48" cy="17" r="9" fill="#ffca3a" opacity="0.28" />
        <rect x="45.5" y="10" width="5" height="4" rx="1" fill="#3a0a10" />
        <circle cx="48" cy="17" r="4.6" fill="#ffca3a" stroke="#fff7d6" strokeWidth="1.2" />

        <circle cx="106" cy="23" r="9" fill="#5ee7ef" opacity="0.28" />
        <rect x="103.5" y="16" width="5" height="4" rx="1" fill="#3a0a10" />
        <circle cx="106" cy="23" r="4.6" fill="#5ee7ef" stroke="#e9feff" strokeWidth="1.2" />

        <circle cx="164" cy="17" r="9" fill="#fffaf2" opacity="0.26" />
        <rect x="161.5" y="10" width="5" height="4" rx="1" fill="#3a0a10" />
        <circle cx="164" cy="17" r="4.4" fill="#fffaf2" stroke="#ffffff" strokeWidth="1.2" />

        <circle cx="228" cy="13" r="9" fill="#ffca3a" opacity="0.28" />
        <rect x="225.5" y="6" width="5" height="4" rx="1" fill="#3a0a10" />
        <circle cx="228" cy="13" r="4.6" fill="#ffca3a" stroke="#fff7d6" strokeWidth="1.2" />

        <circle cx="292" cy="19" r="9" fill="#ff8fab" opacity="0.28" />
        <rect x="289.5" y="12" width="5" height="4" rx="1" fill="#3a0a10" />
        <circle cx="292" cy="19" r="4.6" fill="#ff8fab" stroke="#fff0f4" strokeWidth="1.2" />

        <circle cx="352" cy="14" r="9" fill="#5ee7ef" opacity="0.28" />
        <rect x="349.5" y="7" width="5" height="4" rx="1" fill="#3a0a10" />
        <circle cx="352" cy="14" r="4.6" fill="#5ee7ef" stroke="#e9feff" strokeWidth="1.2" />
      </g>
    </svg>
  );
}

function NataruGiftIllustration() {
  return (
    <svg
      className="nataru-giftArt"
      viewBox="0 0 132 108"
      fill="none"
      aria-hidden="true"
    >
      {/* Soft snow shadow under gift */}
      <ellipse cx="66" cy="98" rx="44" ry="7" fill="#7c101e" opacity="0.34" />

      {/* Decorative festive stars & snow dots */}
      <circle cx="16" cy="40" r="3.2" fill="#fffaf2" opacity="0.85" />
      <circle cx="117" cy="52" r="2.6" fill="#ffca3a" opacity="0.95" />
      <path d="M112 22L114 27L119 29L114 31L112 36L110 31L105 29L110 27L112 22Z" fill="#ffca3a" />
      <path d="M22 66L23.6 70L27.5 71.5L23.6 73L22 77L20.4 73L16.5 71.5L20.4 70L22 66Z" fill="#fffaf2" opacity="0.9" />

      {/* Playfully tilted tactile 3D gift box (Imzaqi Disney+ Teal + Butter Gold Ribbon) */}
      <g transform="rotate(-4 66 64)">
        {/* Box bottom 3D ledge */}
        <rect x="30" y="48" width="72" height="48" rx="12" fill="#014d52" stroke="#182b33" strokeWidth="2.6" />
        {/* Box body */}
        <rect x="30" y="44" width="72" height="46" rx="12" fill="#0fa3ad" stroke="#182b33" strokeWidth="2.6" />
        {/* Vertical gold ribbon */}
        <rect x="59" y="44" width="14" height="46" fill="#ffca3a" stroke="#182b33" strokeWidth="2.4" />
        {/* Box lid */}
        <rect x="25" y="34" width="82" height="18" rx="7" fill="#18bcc7" stroke="#182b33" strokeWidth="2.6" />
        {/* Lid ribbon */}
        <rect x="59" y="34" width="14" height="18" fill="#ffd866" stroke="#182b33" strokeWidth="2.4" />
        {/* Specular highlight on box */}
        <path d="M37 56V76" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="3.5" strokeLinecap="round" />

        {/* Big chunky ribbon bow */}
        <path
          d="M66 34 C54 16 38 18 41 30 C43 36 56 35 66 34 Z"
          fill="#ffca3a"
          stroke="#182b33"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M66 34 C78 16 94 18 91 30 C89 36 76 35 66 34 Z"
          fill="#ffca3a"
          stroke="#182b33"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <circle cx="66" cy="34" r="6" fill="#ffb703" stroke="#182b33" strokeWidth="2.5" />

        {/* Cute Santa Hat perched on top-right corner of lid */}
        <g transform="translate(78 8) rotate(16)">
          <path
            d="M2 24 C4 8 18 2 28 11 C24 14 23 18 24 24 Z"
            fill="#e63946"
            stroke="#182b33"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <rect x="0" y="21" width="26" height="8" rx="4" fill="#fffaf2" stroke="#182b33" strokeWidth="2.3" />
          <circle cx="28" cy="11" r="4.5" fill="#fffaf2" stroke="#182b33" strokeWidth="2.2" />
        </g>
      </g>
    </svg>
  );
}

export const MAX_NATARU_FLASH_OFFERS = 10;

export function getNataruFlashLayout(count) {
  const n = Math.max(0, Number(count) || 0);
  if (n >= 7) return "dense";
  if (n >= 4) return "grid";
  return "stack";
}

export default function NataruPopupContent({
  config = {},
  flashOffers = [],
  onSelectOffer,
  onNavigate,
  onSuppress,
  titleId = "nataru-popup-title",
  preview = false,
}) {
  const [copied, setCopied] = useState(false);
  const defaults = PROMOTION_DEFAULTS.nataru_popup;
  const badge = String(config.badge || defaults.badge).trim();
  const title = String(config.title || defaults.title).trim();
  const description = String(config.description || defaults.description).trim();
  const buttonText = String(config.button_text || defaults.button_text).trim();
  const promoCode = String(config.promo_code || "").trim();
  const allOffers = Array.isArray(flashOffers) ? flashOffers : [];
  const visibleOffers = allOffers.slice(0, MAX_NATARU_FLASH_OFFERS);
  const flashLayout = getNataruFlashLayout(visibleOffers.length);

  async function handleCopy() {
    if (!promoCode || preview) return;
    try {
      await copyToClipboard(promoCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <div
      className={`nataru-popup-content nataru-popup-content--${flashLayout}${preview ? " is-preview" : ""}`}
      data-flash-layout={flashLayout}
      data-flash-count={visibleOffers.length}
    >
      <div className="nataru-candyTop" aria-hidden="true" />

      <div className="nataru-popup-hero">
        <NataruFairyLights />
        <NataruGiftIllustration />
        {badge ? <span className="nataru-popup-badge">{badge}</span> : null}
        <svg
          className="nataru-snowWave"
          viewBox="0 0 400 28"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0,18 C36,4 82,22 132,12 C182,2 224,22 280,10 C328,0 368,16 400,10 L400,28 L0,28 Z"
            fill="currentColor"
          />
        </svg>
      </div>

      <div className="nataru-popup-body">
        <h2 id={titleId} className="nataru-popup-title">{title}</h2>
        <p className="nataru-popup-desc">{description}</p>

        {visibleOffers.length > 0 ? (
          <div className="nataru-flashWrap" aria-label="Produk Flash Sale Nataru">
            <div className="nataru-flashHead">
              <span className="nataru-flashPill">
                <Zap size={11} fill="currentColor" aria-hidden="true" />
                Flash Sale Aktif
              </span>
              <span className="nataru-flashCount">
                {allOffers.length > MAX_NATARU_FLASH_OFFERS
                  ? `${visibleOffers.length} dari ${allOffers.length} promo`
                  : `${visibleOffers.length} promo`}
              </span>
            </div>
            <div className="nataru-flashList">
              {visibleOffers.map((offer) => {
                const variantLabel = [offer.variant?.name, offer.variant?.duration_label]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <button
                    key={offer.id || `${offer.product?.id}-${offer.variant?.id}`}
                    type="button"
                    className="nataru-flashItem"
                    onClick={preview ? (e) => e.preventDefault() : () => onSelectOffer?.(offer)}
                    tabIndex={preview ? -1 : undefined}
                    aria-label={`Lihat Flash Sale ${offer.product?.name || "Produk"} ${variantLabel}`}
                  >
                    <span className="nataru-flashThumb" aria-hidden="true">
                      {offer.product?.icon_url ? (
                        <img src={offer.product.icon_url} alt="" decoding="async" />
                      ) : (
                        <span>{String(offer.product?.name || "P").slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    <span className="nataru-flashInfo">
                      <strong>{offer.product?.name}</strong>
                      {variantLabel ? <small>{variantLabel}</small> : null}
                    </span>
                    <span className="nataru-flashPricing">
                      <span className="nataru-flashTopPrice">
                        <del>{flashPrice(offer.originalPrice)}</del>
                        <em>−{offer.discountPercent}%</em>
                      </span>
                      <strong>{flashPrice(offer.discountedPrice)}</strong>
                    </span>
                    <ArrowUpRight size={15} className="nataru-flashArrow" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {promoCode ? (
          <div className="nataru-ticket">
            <div className="nataru-ticketLeft">
              <span className="nataru-ticketLabel">
                <Gift size={12} aria-hidden="true" />
                Kode Voucher Nataru
              </span>
              <strong className="nataru-ticketCode">{promoCode}</strong>
            </div>
            <button
              type="button"
              className={`nataru-ticketCopyBtn${copied ? " is-copied" : ""}`}
              onClick={handleCopy}
              tabIndex={preview ? -1 : undefined}
              aria-label={copied ? `Kode ${promoCode} tersalin` : `Salin kode promo ${promoCode}`}
            >
              {copied ? <Check size={14} strokeWidth={2.8} aria-hidden="true" /> : <Copy size={14} strokeWidth={2.4} aria-hidden="true" />}
              <span>{copied ? "Tersalin!" : "Salin"}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="nataru-popup-actions">
        <button
          type="button"
          className="nataru-popup-btnPrimary"
          onClick={preview ? (e) => e.preventDefault() : onNavigate}
          tabIndex={preview ? -1 : undefined}
        >
          <span>{buttonText}</span>
          <ArrowRight size={17} strokeWidth={2.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="nataru-popup-btnMuted"
          onClick={preview ? (e) => e.preventDefault() : onSuppress}
          tabIndex={preview ? -1 : undefined}
        >
          Jangan tampilkan hari ini
        </button>
      </div>
    </div>
  );
}
