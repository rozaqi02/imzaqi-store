import { flashPackageLink } from "../lib/storefrontPromotions";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight, Clock3, PackageCheck, Zap } from "lucide-react";
import { fetchActiveFlashSales } from "../lib/api";
import { warn } from "../lib/log";
import { buildFlashOffers, flashCountdown, flashPrice } from "../lib/flashOffers";
import { getProductIconTone } from "../lib/format";

function ProductLogo({ product }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [product?.icon_url]);
  return product?.icon_url && !failed ? (
    <img src={product.icon_url} alt="" decoding="async" onError={() => setFailed(true)} />
  ) : <span aria-hidden="true">{String(product?.name || "P").slice(0, 1).toUpperCase()}</span>;
}

function formatCompactCountdown(units) {
  const short = { hari: "h", jam: "j", menit: "m", detik: "d" };
  return units
    .slice(0, 3)
    .map(u => `${u.value}${short[u.label] || u.label}`)
    .join(" ");
}

export default function FlashSaleBanner({ products = [], compact = false, initialSales }) {
  const titleId = useId();
  const offerId = useId();
  const railRef = useRef(null);
  const [sales, setSales] = useState(() => initialSales || []);
  const [now, setNow] = useState(Date.now);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    let alive = true;
    let pending = false;
    async function refresh(useCache) {
      if (pending) return;
      pending = true;
      try {
        const result = await fetchActiveFlashSales({ useCache });
        if (alive) { setSales(result); setNow(Date.now()); }
      } catch (error) {
        if (alive) warn("Flash sale load failed:", error);
      } finally { pending = false; }
    }
    refresh(true);
    const poll = setInterval(() => {
      if (document.visibilityState !== "hidden") refresh(false);
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState !== "hidden") refresh(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (!sales.length) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [sales.length]);

  const offers = useMemo(() => buildFlashOffers(sales, products, now), [sales, products, now]);
  const selectedIndex = Math.max(0, offers.findIndex(offer => offer.id === selectedId));
  const offer = offers[selectedIndex];

  // Move only the horizontal rail; keep the page and keyboard focus in place.
  useEffect(() => {
    const rail = railRef.current;
    const active = rail?.querySelector('[data-selected="true"]');
    if (!active) return;
    const left = active.offsetLeft - rail.offsetLeft;
    if (left < rail.scrollLeft) rail.scrollLeft = left;
    else if (left + active.offsetWidth > rail.scrollLeft + rail.clientWidth) {
      rail.scrollLeft = left + active.offsetWidth - rail.clientWidth;
    }
  }, [offer?.id, offers.length]);

  if (!offer) return null;
  const units = flashCountdown(offer.endsAt, now);
  const chooseAdjacent = direction => setSelectedId(offers[(selectedIndex + direction + offers.length) % offers.length].id);

  if (compact) return (
    <section className="fss-strip fss-ticketPass" aria-labelledby={titleId}>
      <span className="fss-notch fss-notch--left" aria-hidden="true" />
      <span className="fss-notch fss-notch--right" aria-hidden="true" />
      <div className="fss-main">
        <div
          className="fss-icon"
          data-brand-icon={getProductIconTone(offer.product) || undefined}
          key={`${offer.product.id}-${offer.product.icon_url}`}
          aria-hidden="true"
        >
          <ProductLogo product={offer.product} />
        </div>
        <div className="fss-copy">
          <div className="fss-meta">
            <span className="fss-label">
              <Zap size={12} fill="currentColor" aria-hidden="true" />
              Flash Sale
            </span>
            <span className="fss-dot" aria-hidden="true">·</span>
            <span className="fss-timer" role="timer" aria-live="off" aria-label={`Berakhir dalam ${units.map(u => `${u.value} ${u.label}`).join(" ")}`}>
              <Clock3 size={12} aria-hidden="true" />
              {formatCompactCountdown(units)}
            </span>
            {offer.stock != null && offer.stock > 0 ? (
              <>
                <span className="fss-dot" aria-hidden="true">·</span>
                <span className="fss-stock">Sisa {offer.stock}</span>
              </>
            ) : null}
          </div>
          <div className="fss-titleRow">
            <h2 id={titleId} className="fss-title">{offer.product.name}</h2>
            {offer.variant.duration_label ? (
              <span className="fss-duration">{offer.variant.duration_label}</span>
            ) : null}
          </div>
          <p className="fss-variant" title={offer.variant.name}>{offer.variant.name}</p>
        </div>
      </div>

      <div className="fss-deal">
        <div className="fss-priceBox">
          <div className="fss-priceTop">
            <del className="fss-priceOld">{flashPrice(offer.originalPrice)}</del>
            <span className="fss-discount">−{offer.discountPercent}%</span>
          </div>
          <strong className="fss-priceNow">{flashPrice(offer.discountedPrice)}</strong>
          <span className="fss-saving">Hemat {flashPrice(offer.saving)}</span>
        </div>

        <div className="fss-actions">
          <Link
            className="fss-cta"
            to={flashPackageLink(offer.product.slug, offer.variant.id)}
            aria-label={`Lihat paket ${offer.product.name}, ${offer.variant.name}`}
          >
            Lihat paket <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          {offers.length > 1 ? (
            <button
              type="button"
              className="fss-next"
              onClick={() => chooseAdjacent(1)}
              aria-label="Promo flash sale berikutnya"
            >
              {selectedIndex + 1}/{offers.length} <ChevronRight size={13} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );

  return (
    <section className="flash-drop" aria-labelledby={titleId}>
      <div className="fsd-campaign">
        <div className="fsd-eyebrow"><Zap size={13} fill="currentColor" aria-hidden="true" /> Flash Sale</div>
        <h2 id={titleId} className="fsd-headline">Penawaran Kilat.<br /><em>Waktu terbatas.</em></h2>
        <p className="fsd-intro">Paket andalanmu dengan penawaran harga lebih hemat.</p>
        <div className="fsd-clock">
          <span className="fsd-clockLabel"><Clock3 size={13} aria-hidden="true" /> Berakhir dalam:</span>
          <div className="fsd-digits" role="timer" aria-live="off" aria-label={units.map(unit => `${unit.value} ${unit.label}`).join(" ")}>
            {units.map(unit => <span className="fsd-unit" key={unit.label}>
              <strong>{String(unit.value).padStart(2, "0")}</strong><small>{unit.label}</small>
            </span>)}
          </div>
        </div>
      </div>

      <div className="fsd-ticket" id={offerId}>
        <div className="fsd-offer">
          <div className="fsd-art" aria-hidden="true">
            <div className="fsd-logo" data-brand-icon={getProductIconTone(offer.product) || undefined} key={`${offer.product.id}-${offer.product.icon_url}`}><ProductLogo product={offer.product} /></div>
            <div className="fsd-seal"><small>DISKON</small><strong>{offer.discountPercent}<span>%</span></strong></div>
          </div>
          <div className="fsd-details">
            <h3>{offer.product.name}</h3>
            <p className="fsd-package">{offer.variant.name}{offer.variant.duration_label ? <span>{offer.variant.duration_label}</span> : null}</p>
            <div className="fsd-price"><del>{flashPrice(offer.originalPrice)}</del><strong>{flashPrice(offer.discountedPrice)}</strong></div>
            <span className="fsd-saving">Hemat {flashPrice(offer.saving)}</span>
          </div>
        </div>
        <div className="fsd-ticketBottom">
          <span className="fsd-stock"><PackageCheck size={14} aria-hidden="true" />{offer.stock == null ? "Paket tersedia" : `Stok ${offer.stock}`}</span>
          <Link className="btn btn-primary btn-sm fsd-cta" to={flashPackageLink(offer.product.slug, offer.variant.id)} aria-label={`Lihat paket ${offer.product.name}, ${offer.variant.name}`}>
            Lihat paket <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {offers.length > 1 ? <div className="fsd-switcher">
        <div className="fsd-switchLabel"><span>PILIH PROMO</span><div className="fsd-arrows">
          <button className="btn btn-ghost btn-icon" type="button" onClick={() => chooseAdjacent(-1)} aria-label="Promo sebelumnya" aria-controls={offerId}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button className="btn btn-ghost btn-icon" type="button" onClick={() => chooseAdjacent(1)} aria-label="Promo berikutnya" aria-controls={offerId}><ChevronRight size={16} aria-hidden="true" /></button>
        </div></div>
        <div className="fsd-rail" ref={railRef} role="group" aria-label="Pilihan promo flash sale">
          {offers.map(item => <button type="button" className="btn btn-ghost fsd-choice" key={item.id} data-selected={item.id === offer.id}
            aria-pressed={item.id === offer.id} aria-controls={offerId} onClick={() => setSelectedId(item.id)}>
            <span className="fsd-choiceLogo" data-brand-icon={getProductIconTone(item.product) || undefined}><ProductLogo product={item.product} /></span>
            <span className="fsd-choiceCopy"><strong>{item.product.name}</strong><small>{[item.variant.name, item.variant.duration_label].filter(Boolean).join(" · ")}</small></span>
            <span className="fsd-choiceDiscount">−{item.discountPercent}%</span>
          </button>)}
        </div>
      </div> : null}
    </section>
  );
}
