import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, Images, Search, X } from "lucide-react";

import Hero from "../components/Hero";

import SectionHead from "../components/SectionHead";
import ProductTile from "../components/ProductTile";
import { fetchProducts, fetchStorefrontSalesSummary, fetchLegacyOrderCount, fetchTopSellingData, fetchPromoCodes, fetchSettings, peekCachedProducts, fetchActiveFlashSales } from "../lib/api";
import EmptyState from "../components/EmptyState";
import { usePageMeta } from "../hooks/usePageMeta";
import { isAcademicProduct } from "../lib/productCategories";
import { isPromoExpired } from "../lib/format";
import { ORDER_PROCESSING_NOTE } from "../lib/storefrontService";

import { useToast } from "../context/ToastContext";
import { copyToClipboard } from "../utils/clipboard";
import { fireConfetti } from "../components/Confetti";
import { warn } from "../lib/log";

// Start products fetch as soon as Home module evaluates (eager in App bundle)
// so hero backdrop can paint as soon as the first response/cache lands.
if (typeof window !== "undefined") {
  void fetchProducts({ useCache: true, ttlMs: 60_000 }).catch(() => {});
}

const HOME_FAQ = [
  {
    id: "home-pay",
    category: "Bayar",
    question: "Gimana cara bayarnya?",
    answer: [
      "Pilih paket, isi kontak di checkout, lalu lanjut bayar.",
      "Bayar lewat QRIS dan konfirmasikan pembayaran untuk mendapatkan ID pesanan.",
    ],
  },
  {
    id: "home-after-pay",
    category: "Order",
    question: "Udah bayar, terus gimana?",
    answer: [
      "Simpen ID order yang muncul abis konfirmasi.",
      "Buka halaman Status, masukin ID buat pantau progres.",
    ],
  },
  {
    id: "home-support",
    category: "Bantuan",
    question: "Ada error, hubungi ke mana?",
    answer: [
      "Pencet tombol Hubungi Admin di halaman bayar atau status.",
      "Sertain ID order biar ceknya cepet diproses.",
    ],
  },
];

// Langkah cara kerja: 3 step visual dengan detail tambahan untuk accordion
const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Pilih & Cek",
    desc: "Pilih produk dan paket sesuai kebutuhanmu. Cek harga, durasi, dan garansi paket sebelum lanjut.",
    details: "Tipe akun (sharing atau private) dan durasi garansi mengikuti paket yang kamu pilih.",
  },
  {
    step: "02",
    title: "Bayar QRIS",
    desc: "Bayar dengan e-wallet atau m-banking yang mendukung QRIS, lalu konfirmasikan pembayaran.",
    details: "Mendukung GoPay, OVO, Dana, ShopeePay, LinkAja, BCA, Mandiri, BRI, dan semua aplikasi QRIS.",
  },
  {
    step: "03",
    title: "Simpan & Pantau",
    desc: "Simpan ID pesanan untuk cek progres langsung di halaman status.",
    details: ORDER_PROCESSING_NOTE,
  },
];

function HomeSectionHead(props) {
  return <SectionHead {...props} />;
}

function HomeFaqItem({ item, open, onToggle }) {
  return (
    <article className={`faq-item home-faqItem${open ? " open" : ""}`}>
      <button
        type="button"
        className="faq-itemHead"
        aria-expanded={open}
        onClick={() => onToggle(item.id)}
      >
        <span className="faq-itemQuestion">
          <span className="faq-itemCategory">{item.category}</span>
          <span>{item.question}</span>
        </span>
        <ChevronDown size={17} aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s ease" }} />
      </button>

      <div className="faq-itemBodyWrap" aria-hidden={!open} hidden={!open}>
        <div className="faq-itemBody">
          {item.answer.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    </article>
  );
}

function HomeProductSkeleton({ rank = 3 }) {
  return (
    <div className={`home-tileSkeleton home-rankSkeleton home-rankItem--${rank}`} role="listitem" aria-hidden="true">
      <div className="home-tileSkeleton-top">
        <div className="home-tileSkeleton-icon" />
        <div className="home-tileSkeleton-textGroup">
          <div className="home-tileSkeleton-line w-72" />
          <div className="home-tileSkeleton-line w-50" />
        </div>
        <div className="home-tileSkeleton-price" />
      </div>
    </div>
  );
}

function readSeededProducts() {
  return peekCachedProducts({ ttlMs: 120_000 }) || [];
}

export default function Home() {
  // Seed from sync cache so hero catalog backdrop paints on first frame
  const [products, setProducts] = useState(readSeededProducts);
  const [loading, setLoading] = useState(() => readSeededProducts().length === 0);
  const [salesSummary, setSalesSummary] = useState(null);
  const [promos, setPromos] = useState([]);
  const [settings, setSettings] = useState(null);
  const [flashSaleMap, setFlashSaleMap] = useState(() => new Map());
  const [error, setError] = useState("");
  
  // Interactive States
  const [openFaqId, setOpenFaqId] = useState(HOME_FAQ[0]?.id || null);
  const [activeStep, setActiveStep] = useState(null);
  const [faqQuery, setFaqQuery] = useState("");
  const [copiedPromoCode, setCopiedPromoCode] = useState(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const toast = useToast();
  const nav = useNavigate();

  usePageMeta({
    title: "Beranda",
    description: "Pilih langganan aplikasi dan jasa akademik. Cek harga, stok, dan garansi sebelum membayar lewat QRIS.",
  });

  useEffect(() => {
    let alive = true;
    let salesPending = false;

    function refreshSalesSummary() {
      if (salesPending || document.visibilityState === "hidden") return;
      salesPending = true;
      fetchStorefrontSalesSummary()
        .catch(async () => {
          const [legacy, totalOrderCount] = await Promise.all([
            fetchTopSellingData(),
            fetchLegacyOrderCount().catch(() => null),
          ]);
          return { legacy, totalOrderCount };
        })
        .then((summary) => {
          if (alive) setSalesSummary(previous =>
            summary.legacy && previous?.topProducts ? previous : summary
          );
        })
        .catch(() => {})
        .finally(() => { salesPending = false; });
    }

    refreshSalesSummary();
    const salesTimer = window.setInterval(refreshSalesSummary, 60_000);
    document.addEventListener("visibilitychange", refreshSalesSummary);

    (async () => {
      try {
        // Fetch all initial storefront home data in one unified pass to prevent multiple layout shifts
        const [data, promoData, settingsData, flashSales] = await Promise.all([
          fetchProducts({ useCache: true, ttlMs: 60_000 }),
          fetchPromoCodes().catch(() => []),
          fetchSettings().catch(() => ({})),
          fetchActiveFlashSales({ useCache: true }).catch(() => []),
        ]);
        if (!alive) return;
        setSettings(settingsData || {});
        const nextFlash = new Map();
        (flashSales || []).forEach((sale) => {
          if (sale?.variant_id) nextFlash.set(sale.variant_id, sale.discount_percent);
        });
        setFlashSaleMap(nextFlash);

        const allowedCodes = settingsData?.home_promos?.codes || [];
        const activePromos = (promoData || [])
          .filter((p) => {
            if (!p.is_active) return false;
            if (!allowedCodes.includes(p.code)) return false;
            if (isPromoExpired(p)) return false;
            if (p.max_uses != null && p.used_count >= p.max_uses) return false;
            return true;
          })
          .slice(0, 3);
        setProducts(data || []);
        setPromos(activePromos);
        setLoading(false);
      } catch (e) {
        warn(e);
        if (alive) {
          setError("Gagal memuat produk.");
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
      window.clearInterval(salesTimer);
      document.removeEventListener("visibilitychange", refreshSalesSummary);
    };
  }, []);

  const { popularProducts, hasSalesRanking } = useMemo(() => {
    const eligible = products.filter((p) => p && p.is_active !== false && (p.product_variants || []).some((v) => v?.is_active !== false));
    // Use the original product ranking on installations without migration 0012.
    if (salesSummary?.legacy) {
      const { salesMap, topIds } = salesSummary.legacy;
      const order = new Map(topIds.map((id, index) => [id, index]));
      const bestSellers = eligible.map(product => ({
        product,
        sold: Math.max(Number(salesMap[product.id] || 0),
          product.product_variants.reduce((sum, v) => sum + Number(v?.sold_count || 0), 0)),
      })).filter(item => item.sold > 0)
        .sort((a, b) => b.sold - a.sold ||
          (order.get(a.product.id) ?? topIds.length) - (order.get(b.product.id) ?? topIds.length) ||
          (a.product.sort_order ?? 0) - (b.product.sort_order ?? 0))
        .slice(0, 5);
      if (bestSellers.length) return { popularProducts: bestSellers, hasSalesRanking: true };
    }
    const byId = new Map(eligible.map((product) => [product.id, product]));
    const ranked = (salesSummary?.topProducts || [])
      .filter(({ product_id, total_sold }) => byId.has(product_id) && Number(total_sold) > 0)
      .map(({ product_id, total_sold }) => ({ product: byId.get(product_id), sold: Number(total_sold) }));

    return ranked.length
      ? { popularProducts: ranked, hasSalesRanking: true }
      : { popularProducts: eligible.slice(0, 5).map((product) => ({ product, sold: 0 })), hasSalesRanking: false };
  }, [products, salesSummary]);

  /** All active academic / jasa akademik products for home section */
  const academicProducts = useMemo(() => {
    return (products || [])
      .filter(
        (p) =>
          p &&
          p.is_active !== false &&
          isAcademicProduct(p) &&
          (p.product_variants || []).some((v) => v?.is_active !== false)
      )
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }, [products]);

  const totalActiveProducts = useMemo(
    () => products.filter((p) => p && p.is_active !== false && (p?.product_variants || []).some((v) => v?.is_active !== false)).length,
    [products]
  );

  const handleCopyPromo = (code, e) => {
    copyToClipboard(code).then(
      () => {
        if (navigator.vibrate) navigator.vibrate(12);
        setCopiedPromoCode(code);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => {
          setCopiedPromoCode(null);
        }, 2000);
        toast.success("Kode berhasil disalin!", { title: code, duration: 2000 });
        if (e && e.clientX && e.clientY) {
          fireConfetti(e.clientX, e.clientY);
        }
      },
      () => toast.error("Gagal menyalin kupon.")
    );
  };

  return (
    <div className="page home-page">
      <div className="hx-heroZone">
        <Hero products={products} totalOrderCount={salesSummary?.totalOrderCount} />
      </div>

      <div className="home-body">
        {/* ── Produk Favorit ── */}
        <section
          className="home-section home-bestsellers"
          aria-label="Produk favorit"
        >
          <div className="container home-sectionInner">
            <div className="reveal" style={{ transitionDelay: "60ms" }}>
              <HomeSectionHead title={hasSalesRanking ? "Terlaris" : "Produk Pilihan"}
                sub={hasSalesRanking ? "Produk dengan jumlah penjualan tertinggi di Imzaqi Store." : undefined} />
            </div>

            <div
              className="product-grid-container home-popularList home-rankList list-mode"
              role="list"
              aria-label="Produk favorit"
            >
              {loading ? (
                <>
                  <HomeProductSkeleton rank={1} />
                  <HomeProductSkeleton rank={2} />
                  <HomeProductSkeleton rank={3} />
                  <HomeProductSkeleton rank={4} />
                  <HomeProductSkeleton rank={5} />
                </>
              ) : error ? (
                <div className="card pad">
                  <EmptyState icon="!" title="Gagal memuat" description={error} />
                </div>
              ) : popularProducts.length === 0 ? (
                <div className="card pad">
                  <EmptyState icon="-" title="Belum ada produk aktif" />
                </div>
              ) : (
                popularProducts.map(({ product, sold }, idx) => (
                  <ProductTile
                    key={product.id}
                    product={product}
                    rank={hasSalesRanking ? idx + 1 : undefined}
                    ranked={hasSalesRanking}
                    layout="list"
                    disableTilt={true}
                    disableFlip={true}
                    overrideSold={sold}
                    flashSaleMap={flashSaleMap}
                    eager={true}
                  />
                ))
              )}
            </div>

            <div className="home-sectionCta reveal" style={{ transitionDelay: `${80 + popularProducts.length * 70}ms` }}>
              <Link className="btn" to="/produk">
                {!loading && totalActiveProducts > 5
                  ? `Intip ${totalActiveProducts - 5} produk lainnya`
                  : "Lihat semua produk"}
              </Link>
            </div>
          </div>
        </section>

        {/* ── Jasa Akademik: semua produk line academic (tampil begitu data ada) ── */}
        {academicProducts.length > 0 ? (
          <section className="home-section home-academicSection" aria-label="Jasa Akademik">
            <div className="container home-sectionInner">
              <div className="reveal" style={{ transitionDelay: "50ms" }}>
                <HomeSectionHead
                  title="Jasa Akademik"
                  sub="Cek kemiripan, deteksi AI, parafrase manual, dan pengelolaan referensi."
                />
              </div>

              <div
                className="product-grid-container home-popularList home-academicList list-mode"
                role="list"
                aria-label="Semua jasa akademik"
              >
                {academicProducts.map((p) => (
                  <div key={p.id}>
                    <ProductTile
                      product={p}
                      layout="list"
                      disableTilt={true}
                      flashSaleMap={flashSaleMap}
                      disableFlip={true}
                      eager={true}
                    />
                  </div>
                ))}
              </div>

              <div
                className="home-sectionCta reveal"
                style={{ transitionDelay: `${70 + academicProducts.length * 50}ms` }}
              >
                <Link className="btn btn-ghost" to="/produk?cats=academic">
                  Lihat di katalog Jasa Akademik
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        {/* ── Kupon Promo: hanya tampil jika ada promo aktif ── */}
        {!loading && promos.length > 0 ? (
          <section
            className="home-section"
            aria-label="Kupon Promo"
          >
            <div className="container home-sectionInner">
              <div className="reveal" style={{ transitionDelay: "60ms" }}>
                <HomeSectionHead
                  title="Promo"
                  sub="Copy kodenya, tempel saat checkout. Kuota terbatas."
                />
              </div>

              <div className="home-promoGrid">
                {promos.map((promo, idx) => (
                  <button
                    type="button"
                    key={promo.code}
                    className="home-promoCard reveal reveal-scale"
                    style={{ transitionDelay: `${100 + idx * 100}ms` }}
                    onClick={(e) => handleCopyPromo(promo.code, e)}
                    aria-label={`Salin kode promo ${promo.code} untuk diskon ${promo.percent}%`}
                  >
                    <div className="home-promoCard-stub">
                      <span className="home-promoCard-percent">{promo.percent}%</span>
                      <span className="home-promoCard-off">OFF</span>
                    </div>
                    <div className="home-promoCard-divider">
                      <div className="home-promoCard-punch top" />
                      <div className="home-promoCard-line" />
                      <div className="home-promoCard-punch bottom" />
                    </div>
                    <div className="home-promoCard-body">
                      <span className="home-promoCard-code">
                        {copiedPromoCode === promo.code ? "Tersalin!" : promo.code}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* ── Cara Kerja ── */}
        <section
          className="home-section home-howSection"
          aria-label="Cara kerja"
        >
          <div className="container home-sectionInner">
            <div className="reveal reveal-left" style={{ transitionDelay: "60ms" }}>
              <HomeSectionHead title="Cara beli" />
            </div>
            <div className="home-howGrid">
              {HOW_IT_WORKS.map((step, i) => {
                const isOpen = activeStep === i;
                return (
                  <button
                    type="button"
                    key={step.step}
                    className={`home-howCard reveal reveal-scale${isOpen ? " is-expanded" : ""}`}
                    style={{ "--how-i": i, transitionDelay: `${100 + i * 110}ms` }}
                    onClick={() => setActiveStep(isOpen ? null : i)}
                    aria-expanded={isOpen}
                    aria-label={`Langkah ${step.step}: ${step.title}. ${isOpen ? "Tutup" : "Buka"} detail tambahan.`}
                  >
                    <div className="home-howCard-step" aria-hidden="true">{step.step}</div>
                    <div className="home-howCard-content">
                      <strong className="home-howCard-title">{step.title}</strong>
                      <p className="home-howCard-desc">{step.desc}</p>
                      
                      {/* Accordion Expansion details */}
                      <div className={`home-howCard-expandedWrap${isOpen ? " open" : ""}`} hidden={!isOpen}>
                        <div className="home-howCard-expandedContent">
                          <p>{step.details}</p>
                        </div>
                      </div>
                      <span className="home-howCard-toggleHint" aria-hidden="true">
                        <span>{isOpen ? "Tutup detail" : "Detail langkah"}</span>
                        <ChevronDown
                          size={14}
                          aria-hidden="true"
                          style={{
                            transform: isOpen ? "rotate(180deg)" : "none",
                            transition: "transform 0.2s ease",
                          }}
                        />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── Testimoni Pelanggan ── */}
        <section
          className="home-section home-testimoniSection"
          aria-label="Testimoni pelanggan"
        >
          <div className="container home-sectionInner">
            <div className="reveal" style={{ transitionDelay: "60ms" }}>
              <HomeSectionHead
                title="Testimoni"
                sub="Bukti transaksi asli dari pembeli di Imzaqi Store."
              />
            </div>

            <div className="home-sectionCta reveal" style={{ transitionDelay: "120ms" }}>
              <Link className="btn" to="/testimoni">
                <Images size={17} aria-hidden="true" />
                <span>Lihat Testimoni</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* ── FAQ Singkat ── */}
        <section
          className="home-section home-faqSection"
          aria-label="FAQ singkat"
        >
          <div className="container home-sectionInner">
            <div className="reveal" style={{ transitionDelay: "60ms" }}>
              <HomeSectionHead
                title="FAQ"
                sub="Jawaban cepat soal pembayaran, order, dan kendala akun."
              />
            </div>

            {/* FAQ Search Bar linking to about page */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (faqQuery.trim()) {
                  nav(`/faq?q=${encodeURIComponent(faqQuery.trim())}`);
                }
              }}
              className="home-faqSearchWrap reveal"
              style={{ transitionDelay: "80ms" }}
            >
              <div className="faq-searchWrap">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  className="input faq-searchInput"
                  placeholder="Cari: QRIS, ID order, promo…"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  aria-label="Cari FAQ"
                />
                {faqQuery ? (
                  <button
                    type="button"
                    className="faq-searchClear"
                    onClick={() => setFaqQuery("")}
                    aria-label="Hapus pencarian"
                  >
                    <X size={14} />
                  </button>
                ) : null}
              </div>
            </form>

            <div className="home-faqList">
              {HOME_FAQ.map((item, idx) => (
                <div key={item.id} className="reveal" style={{ transitionDelay: `${90 + idx * 70}ms` }}>
                  <HomeFaqItem
                    item={item}
                    open={openFaqId === item.id}
                    onToggle={(id) => setOpenFaqId((cur) => (cur === id ? null : id))}
                  />
                </div>
              ))}
            </div>

            <div className="home-sectionCta reveal" style={{ transitionDelay: `${90 + HOME_FAQ.length * 70}ms` }}>
              <Link className="btn btn-ghost" to="/faq">
                Baca FAQ Lengkap
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

