import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight, ChevronLeft, ChevronRight, ImageOff,
  Images, MessageSquareText, Search, Tag, X, ZoomIn,
  BadgeCheck,
} from "lucide-react";
import { fetchTestimonials, peekActiveTestimonials } from "../lib/api";
import { formatTestimonialDate } from "../lib/format";
import { getCatalogProductsCache } from "../lib/catalogCache";
import { BACKDROP_PRODUCTS } from "../data/backdropProducts";
import { PRODUCT_CATEGORIES } from "../lib/productCategories";
import { usePageMeta } from "../hooks/usePageMeta";
import { useDialogA11y } from "../hooks/useDialogA11y";
import { enrichTestimonial, matchesReview, groupReviews, reviewLink } from "../lib/testimonials";
import { warn } from "../lib/log";

function ReviewImage({ src, alt, eager = false, isViewer = false }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  return (
    <>
      {!loaded && !failed && (
        isViewer ? (
          <div className="reviews-viewerLoading" aria-hidden="true">
            <span className="reviews-viewerSpinner" />
            <small>Memuat gambar…</small>
          </div>
        ) : (
          <span className="reviews-imagePlaceholder" aria-hidden="true">
            <strong>imzaqi<span>.store</span></strong>
            <small>testimoni pelanggan</small>
          </span>
        )
      )}
      {failed ? (
        <span className="reviews-imageError"><ImageOff size={30} /><span>Gambar belum bisa ditampilkan</span></span>
      ) : (
        <img
          src={src}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          width="400"
          height="300"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </>
  );
}

export default function Testimonials() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategoryParam = String(searchParams.get("kategori") || "").trim().toLowerCase();
  const initialProductParam = String(searchParams.get("produk") || "").trim();
  const hasValidInitialCategory = !initialProductParam && !searchParams.has("produk_id") && (
    initialCategoryParam === "uncategorized" ||
    PRODUCT_CATEGORIES.some((cat) => cat.key === initialCategoryParam)
  );

  const [initial] = useState(peekActiveTestimonials);
  const [loading, setLoading] = useState(!initial);
  const [items, setItems] = useState(() => (initial || []).map(enrichTestimonial));
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const productId = searchParams.get("produk_id");
  const [q, setQ] = useState("");
  const clearProduct = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("kategori");
    next.delete("produk_id");
    next.delete("produk");
    setSearchParams(next, { replace: true });
  };
  const [categoryFilter, setCategoryFilter] = useState(
    hasValidInitialCategory ? initialCategoryParam : "all"
  );
  const products = getCatalogProductsCache() || BACKDROP_PRODUCTS;
  const [limit, setLimit] = useState(9);
  const [activeIdx, setActiveIdx] = useState(-1);
  const dialogRef = useRef(null);
  const closeViewer = useCallback(() => setActiveIdx(-1), []);

  usePageMeta({
    title: "Testimoni",
    description: "Lihat galeri pengalaman pelanggan Imzaqi Store per kategori paket produk sebelum memilih paketmu.",
  });

  useEffect(() => {
    if (initial && retry === 0) return;
    let alive = true;
    setLoading(true);
    setError("");
    fetchTestimonials({ useCache: retry === 0 })
      .then((data) => {
        if (alive) setItems(Array.isArray(data) ? data.map(enrichTestimonial) : []);
      })
      .catch((e) => {
        warn(e);
        if (alive) setError("Periksa koneksi internet, lalu coba muat kembali.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [initial, retry]);

  const scoped = useMemo(() => {
    if (!productId && !initialProductParam) return items;
    return items.filter(item => matchesReview(item, { id: productId, name: initialProductParam }));
  }, [items, productId, initialProductParam]);

  const categoryTabs = useMemo(() => {
    const counts = { uncategorized: 0 };
    for (const item of scoped) {
      if (item.category_key === "uncategorized") {
        counts.uncategorized += 1;
      } else {
        counts[item.category_key] = (counts[item.category_key] || 0) + 1;
      }
    }
    const activeCategories = PRODUCT_CATEGORIES
      .filter((cat) => (counts[cat.key] || 0) > 0)
      .map((cat) => ({
        key: cat.key,
        label: cat.label,
        icon: cat.icon,
        count: counts[cat.key],
      }));

    if (activeCategories.length === 0) return [];

    const tabs = [{ key: "all", label: "Semua", icon: null, count: scoped.length }, ...activeCategories];
    if (counts.uncategorized > 0) {
      tabs.push({ key: "uncategorized", label: "Umum", icon: Tag, count: counts.uncategorized });
    }
    return tabs;
  }, [scoped]);

  useEffect(() => {
    if (
      categoryFilter !== "all" &&
      categoryTabs.length > 0 &&
      !categoryTabs.some((tab) => tab.key === categoryFilter)
    ) {
      setCategoryFilter("all");
    }
  }, [categoryTabs, categoryFilter]);

  const filtered = useMemo(() => scoped.filter((item) => {
    if (categoryFilter !== "all" && item.category_key !== categoryFilter) return false;
    const searchable = `${item.product_name || ""} ${item.category_label || ""} ${item.customer_name || ""} ${item.caption || ""}`.toLowerCase();
    return !q.trim() || searchable.includes(q.trim().toLowerCase());
  }), [scoped, q, categoryFilter]);

  const hasSearchableMeta = useMemo(
    () => categoryTabs.length > 0 || items.some((item) => item.product_name || item.caption || item.customer_name),
    [categoryTabs.length, items]
  );

  const verifiedStories = useMemo(
    () => filtered.filter(item => !item.textOnly && item.is_verified && item.display_caption).slice(0, 3),
    [filtered]
  );

  const albums = useMemo(() => {
    if (productId || initialProductParam) return filtered.map(item => ({ item, count: 1 }));
    return groupReviews(filtered);
  }, [filtered, productId, initialProductParam]);
  const shown = albums.slice(0, limit);
  const active = activeIdx >= 0 ? filtered[activeIdx] : null;
  const resetFilters = () => {
    clearProduct();
    setQ("");
    setCategoryFilter("all");
  };

  useEffect(() => {
    if (productId || initialProductParam) {
      document.querySelector(".reviews-hero")?.scrollIntoView?.({ block: "start" });
    }
  }, [productId, initialProductParam]);

  useEffect(() => { setLimit(9); setActiveIdx(-1); }, [categoryFilter, q, initialProductParam, productId]);
  useDialogA11y({ open: Boolean(active), containerRef: dialogRef, onClose: closeViewer });
  useEffect(() => {
    if (!active) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event) {
      if (filtered.length > 1 && event.key === "ArrowLeft") {
        event.preventDefault();
        setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
      }
      if (filtered.length > 1 && event.key === "ArrowRight") {
        event.preventDefault();
        setActiveIdx((i) => (i + 1) % filtered.length);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [Boolean(active), filtered.length]);

  const activeHeadline = active
    ? (active.product_name || (active.category_label ? `Paket ${active.category_label}` : "") || active.display_caption || "Testimoni pelanggan")
    : "";
  const activeMetaParts = active
    ? [
        active.is_verified ? "Pembelian terverifikasi" : "",
        active.category_label && active.product_name ? active.category_label : "",
        active.rating ? `Rating ${active.rating}/5` : "",
        active.customer_name,
        formatTestimonialDate(active.purchased_at),
        !active.textOnly && active.display_caption && (active.product_name || active.category_label) ? active.display_caption : "",
      ].filter(Boolean)
    : [];

  return (
    <div className="reviews-page">
      <div className="reviews-wrap">
        <header className="reviews-hero">
          <div className="reviews-heroCopy">
            <div className="reviews-heroHeadRow">
              <h1>Testimoni Pelanggan</h1>
              <span className="reviews-result" role="status">
                {loading ? "Memuat galeri…" : error ? "Galeri belum tersedia" : `${filtered.length} testimoni`}
              </span>
            </div>
            <p>Pilih produk untuk membaca pengalaman pembeli.</p>
          </div>
          <img src="/mascots/sparkle_celebration.png" alt="" className="support-mascot" />
        </header>
        {(productId || initialProductParam) && (
          <button type="button" className="review-selection" onClick={resetFilters}>
            {initialProductParam || scoped[0]?.product_name || "Produk pilihan"} <X size={15} /> Semua produk
          </button>
        )}

        {verifiedStories.length ? (
          <section className="reviews-verifiedStories" aria-labelledby="verified-stories-title">
            <div className="reviews-sectionHead"><h2 id="verified-stories-title">Cerita singkat pelanggan</h2></div>
            <div className="reviews-storyGrid">
              {verifiedStories.map((item) => (
                <article key={item.id} className="reviews-storyCard">
                  <BadgeCheck size={18} />
                  <p>“{item.display_caption || item.caption.trim()}”</p>
                  <div>
                    <strong>{item.customer_name || "Pelanggan"}</strong>
                    <span>{item.product_name || item.category_label || "Pesanan Imzaqi Store"}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        <section className="reviews-gallery" aria-label="Galeri pengalaman pelanggan">
          <div className="reviews-tools">
            {(loading || hasSearchableMeta) ? (
              <div className="reviews-search">
                <Search size={20} />
                <input
                  type="search"
                  aria-label="Cari testimoni"
                  placeholder="Cari produk atau kategori…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                {q && (
                  <button type="button" onClick={() => setQ("")} aria-label="Hapus pencarian">
                    <X size={18} />
                  </button>
                )}
              </div>
            ) : (
              <p className="reviews-galleryHint">
                <ZoomIn size={19} /> Ketuk screenshot untuk melihat bukti transaksi lebih jelas.
              </p>
            )}

            {!productId && !initialProductParam && categoryTabs.length > 0 && (
              <div className="reviews-filters" role="group" aria-label="Filter kategori paket produk">
                {categoryTabs.map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <button
                      className="btn btn-ghost btn-sm"
                      key={cat.key}
                      type="button"
                      aria-pressed={categoryFilter === cat.key}
                      onClick={() => setCategoryFilter(cat.key)}
                    >
                      {Icon ? <Icon size={14} aria-hidden="true" /> : null}
                      <span>{cat.label}</span>
                      <span className="reviews-filterCount">{cat.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {loading ? (
            <div className="reviews-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="reviews-skeleton" />)}
            </div>
          ) : error ? (
            <div className="reviews-empty" role="alert">
              <ImageOff size={34} />
              <h3>Galeri belum bisa dimuat</h3>
              <p>{error}</p>
              <button className="reviews-button" type="button" onClick={() => setRetry((n) => n + 1)}>
                Coba lagi
              </button>
            </div>
          ) : !filtered.length ? (
            <div className="reviews-empty">
              <Images size={36} />
              <h3>{items.length ? "Testimoni belum ketemu" : "Testimoni pertama segera hadir"}</h3>
              <p>
                {items.length
                  ? "Coba pilih kategori lain atau reset filter untuk melihat semua testimoni."
                  : "Testimoni pelanggan akan ditampilkan di sini setelah ditambahkan."}
              </p>
              {items.length ? (
                <button className="reviews-button" type="button" onClick={resetFilters}>
                  Lihat semua testimoni
                </button>
              ) : (
                <Link className="reviews-button" to="/produk">
                  Jelajahi produk <ArrowUpRight size={17} />
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="reviews-grid">
                {shown.map(({ item, count }, idx) => {
                  const icon = item.textOnly && products.find(product => matchesReview(item, product))?.icon_url;
                  const CategoryIcon = item.category_meta?.icon || null;
                  const cardTitle =
                    item.product_name ||
                    (item.category_label ? `Paket ${item.category_label}` : "") ||
                    item.display_caption ||
                    "Testimoni pelanggan";
                  const subtitleParts = [
                    !item.textOnly && (item.product_name || item.category_label) ? item.display_caption : "",
                    item.customer_name,
                    formatTestimonialDate(item.purchased_at),
                  ].filter(Boolean);
                  const ariaLabel = `Buka testimoni ${idx + 1}${cardTitle !== "Testimoni pelanggan" ? `: ${cardTitle}` : ""}`;

                  return (
                    <article className={`review-album${item.textOnly ? " is-text" : ""}`} key={item.id}>
                      <button
                        className="reviews-card"
                        type="button"
                        onClick={() => setActiveIdx(filtered.indexOf(item))}
                        aria-label={ariaLabel}
                      >
                        {item.textOnly && (
                          <span className="phone-reviewHead">
                            <span className="phone-reviewIcon">
                              {icon ? <img src={icon} alt="" loading="lazy" /> : CategoryIcon ? <CategoryIcon /> : <MessageSquareText />}
                            </span>
                            <span><strong>{cardTitle}</strong><small>{item.category_label}</small></span>
                            {item.rating && <b>★ {item.rating}/5</b>}
                          </span>
                        )}
                        <span className="reviews-image">
                          {item.textOnly ? (
                            <span className="review-textOnly"><b>{item.rating} / 5 ★</b><span>{item.display_caption || "Penilaian pembeli"}</span></span>
                          ) : <ReviewImage
                            key={item.image_url}
                            eager={idx < 3}
                            src={item.image_url}
                            alt={cardTitle !== "Testimoni pelanggan" ? `Testimoni ${cardTitle}` : `Screenshot testimoni ${idx + 1}`}
                          />}
                          {!item.textOnly && <span className="reviews-zoom" aria-hidden="true"><ZoomIn size={17} /></span>}
                        </span>
                        <span className="reviews-cardCopy">
                          <span className="reviews-cardLabel">
                            <span className="reviews-cardBadge">
                              {item.is_verified ? <BadgeCheck size={14} aria-hidden="true" /> : CategoryIcon ? <CategoryIcon size={13} aria-hidden="true" /> : null}
                              <span>
                                {item.category_label
                                  ? `${item.category_label.toUpperCase()}${item.rating ? ` · ${item.rating}/5` : ""}`
                                  : item.is_verified
                                    ? `TERVERIFIKASI${item.rating ? ` · ${item.rating}/5` : ""}`
                                    : `TESTIMONI ${String(idx + 1).padStart(2, "0")}${item.rating ? ` · ${item.rating}/5` : ""}`}
                              </span>
                            </span>
                            <ArrowUpRight size={16} />
                          </span>
                          <strong>{cardTitle}</strong>
                          {subtitleParts.length ? <small>{subtitleParts.join(" · ")}</small> : null}
                        </span>
                      </button>
                      {count > 1 && (
                        <Link className="review-albumLink" to={reviewLink(item.product_id, item.product_name)}
                          onClick={() => { setQ(""); setCategoryFilter("all"); }}>
                          Lihat {count} testimoni <ArrowUpRight size={15} />
                        </Link>
                      )}
                    </article>
                  );
                })}
              </div>
              {shown.length < albums.length && (
                <div className="reviews-more">
                  <p>{shown.length} dari {albums.length} {albums.length === filtered.length ? "testimoni" : "album"}</p>
                  <button
                    className="reviews-button reviews-button--secondary"
                    type="button"
                    onClick={() => setLimit((n) => n + 9)}
                  >
                    Lihat lebih banyak
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        <section className="reviews-support">
          <div className="reviews-supportIcon"><MessageSquareText size={28} /></div>
          <div>
            <span className="reviews-eyebrow">MASIH PUNYA PERTANYAAN?</span>
            <h2>Kenali dulu. Pilih dengan yakin.</h2>
            <p>Cek panduan pembayaran, aktivasi, dan bantuan di pusat FAQ.</p>
          </div>
          <Link className="reviews-button reviews-button--secondary" to="/faq">
            Buka FAQ <ArrowUpRight size={18} />
          </Link>
        </section>
      </div>

      {active && createPortal(
        <div className="reviews-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeViewer(); }}>
          <div ref={dialogRef} className="reviews-lightbox" role="dialog" aria-modal="true" aria-labelledby="reviews-viewer-title">
            <div className="reviews-viewerHead">
              <div>
                <span className="reviews-eyebrow">GALERI PELANGGAN</span>
                <h2 id="reviews-viewer-title">Testimoni {activeIdx + 1} dari {filtered.length}</h2>
              </div>
              <button className="reviews-iconButton" type="button" onClick={closeViewer} aria-label="Tutup testimoni">
                <X size={21} />
              </button>
            </div>
            <div className="reviews-viewerImage">
              {active.textOnly ? (
                <div className="review-textOnly">{active.rating} / 5 ★<span>{active.display_caption || "Penilaian pembeli"}</span></div>
              ) : <ReviewImage
                key={active.image_url}
                src={active.image_url}
                alt={activeHeadline !== "Testimoni pelanggan" ? `Testimoni ${activeHeadline}` : "Screenshot testimoni pelanggan"}
                eager
                isViewer
              />}
            </div>
            <div className="reviews-viewerFoot">
              <div>
                <p>{activeHeadline}</p>
                {activeMetaParts.length > 0 ? (
                  <span className="reviews-verifiedMeta">
                    {active.is_verified ? <BadgeCheck size={14} /> : null}
                    {activeMetaParts.join(" · ")}
                  </span>
                ) : null}
              </div>
              {filtered.length > 1 && (
                <div className="reviews-viewerNav">
                  <button
                    className="reviews-iconButton"
                    type="button"
                    onClick={() => setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length)}
                    aria-label="Testimoni sebelumnya"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    className="reviews-iconButton"
                    type="button"
                    onClick={() => setActiveIdx((i) => (i + 1) % filtered.length)}
                    aria-label="Testimoni berikutnya"
                  >
                    <ChevronRight size={22} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
