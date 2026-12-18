import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ChevronDown,
  ClipboardList,
  MessageCircle,
  PackageSearch,
  Search,
  ShieldCheck,
  ArrowUpRight,
  X,
} from "lucide-react";
import { fetchSettings } from "../lib/api";
import { toWhatsAppDigits } from "../lib/format";
import { STORE_WHATSAPP } from "../lib/productCategories";
import { usePageMeta } from "../hooks/usePageMeta";
import { ORDER_PROCESSING_ESTIMATE, SUPPORT_HOURS } from "../lib/storefrontService";

const FAQ_ITEMS = [
  {
    id: "qris-how",
    category: "payment",
    question: "Gimana cara bayarnya?",
    answer: [
      "Pilih paket, isi kontak di checkout, lalu lanjut ke QRIS.",
      "Bayar sesuai total, tekan Saya sudah bayar, lalu simpan ID pesanan setelah konfirmasi berhasil.",
    ],
    tags: ["qris", "bayar", "payment", "scan"],
  },
  {
    id: "qris-locked",
    category: "payment",
    question: "QRIS-nya kok gak muncul?",
    answer: [
      "Biasanya karena kontak belum valid atau email aktivasi belum lengkap.",
      "Lengkapi WhatsApp dan email aktivasi jika paket memerlukannya. QRIS akan tampil setelah kontak valid.",
    ],
    tags: ["qris", "locked", "email", "catatan"],
  },
  {
    id: "promo",
    category: "payment",
    question: "Pakai promo, total auto kepotong?",
    answer: [
      "Ya. Masukkan kode di checkout untuk melihat potongan dan total akhirnya.",
      "Jika promo tidak berlaku, periksa pesannya sebelum melanjutkan pembayaran.",
    ],
    tags: ["promo", "diskon", "checkout"],
  },
  {
    id: "after-pay",
    category: "order",
    question: "Udah bayar, terus gimana?",
    answer: [
      "Setelah pembayaran berhasil di aplikasi bank atau e-wallet, tekan Saya sudah bayar dan selesaikan konfirmasi.",
      "Simpan ID pesanan yang muncul. Konfirmasi ini belum berarti pembayaran terverifikasi; admin akan memeriksanya sebelum memproses pesanan.",
    ],
    tags: ["id order", "status", "setelah bayar", "qris"],
  },
  {
    id: "id-format",
    category: "order",
    question: "Format ID order kayak gimana?",
    answer: [
      "ID pesanan terdiri dari awalan IMZ- dan 8 karakter, misalnya IMZ-ABCD1234.",
      "Salin ID dari konfirmasi pesanan, lalu tempel di halaman Cek status.",
    ],
    tags: ["format", "id", "imz"],
  },
  {
    id: "status-not-found",
    category: "order",
    question: "ID order gak ditemukan, kenapa?",
    answer: [
      "Pastikan gak ada salah ketik, apalagi huruf & angka yang mirip.",
      "Kalo tetep gak nemu, kirim ID ke admin buat dicek manual.",
    ],
    tags: ["not found", "status", "cek order"],
  },
  {
    id: "variant-diff",
    category: "product",
    question: "Bedanya produk sama varian apa?",
    answer: [
      "Produk itu layanan utama (Netflix, Canva, dll).",
      "Varian itu paket detailnya: durasi, jenis akun, harga, garansi, & stok.",
    ],
    tags: ["produk", "varian", "paket"],
  },
  {
    id: "stock-update",
    category: "product",
    question: "Stok di website real-time gak?",
    answer: [
      "Stok diperiksa kembali ketika pesanan dibuat. Angka di katalog dapat berubah saat pembeli lain memesan.",
      "Jika paket habis, pilih paket lain atau tanyakan jadwal stok ke admin.",
    ],
    tags: ["stok", "real-time", "checkout"],
  },
  {
    id: "warranty-policy",
    category: "support",
    question: "Garansi berlaku seperti apa?",
    answer: [
      "Cek masa dan cakupan garansi pada paket yang dipilih.",
      "Laporkan kendala maksimal 24 jam setelah ditemukan, sertakan ID order, dan jangan mengubah data login untuk akun sharing.",
    ],
    tags: ["garansi", "replace", "kendala", "24 jam", "syarat", "kebijakan"],
  },
  {
    id: "buyer-email",
    category: "account",
    question: "Kenapa beberapa varian wajib isi email?",
    answer: [
      "Beberapa layanan menggunakan emailmu untuk aktivasi atau undangan paket.",
      "Isi kolom Email aktivasi di checkout jika paket memerlukannya. Kamu dapat memeriksanya lagi sebelum bayar.",
    ],
    tags: ["email buyer", "aktivasi", "requires_buyer_email", "privasi", "keamanan"],
  },
  {
    id: "notes-usage",
    category: "account",
    question: "Catatan pembeli dipakai buat apa?",
    answer: [
      "Gunakan untuk permintaan atau informasi tambahan yang relevan dengan pesanan.",
      "Email aktivasi tetap diisi di kolom email, bukan di catatan.",
    ],
    tags: ["catatan", "notes", "buyer"],
  },
  {
    id: "support-channel",
    category: "support",
    question: "Ada kendala, hubungi ke mana?",
    answer: [
      "Pencet tombol Hubungi Admin di halaman bayar atau status.",
      "Sertain ID order biar ceknya cepet diproses.",
    ],
    tags: ["admin", "wa", "support", "kendala"],
  },
];

const FAQ_CATEGORIES = [
  { key: "all", label: "Semua" },
  { key: "payment", label: "Bayar" },
  { key: "order", label: "Order & Status" },
  { key: "product", label: "Produk & Varian" },
  { key: "account", label: "Akun & Aktivasi" },
  { key: "support", label: "Bantuan" },
];

const CATEGORY_LABELS = Object.fromEntries(
  FAQ_CATEGORIES.filter((item) => item.key !== "all").map((item) => [item.key, item.label])
);

const QUICK_HELP = [
  ["qris-locked", "QRIS tidak muncul"],
  ["after-pay", "Sudah bayar"],
  ["status-not-found", "ID tidak ketemu"],
  ["buyer-email", "Email aktivasi"],
  ["warranty-policy", "Garansi"],
];

function faqMatches(item, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  const blob = [item.question, ...item.answer, ...(item.tags || [])].join(" ").toLowerCase();
  return blob.includes(q);
}

function FaqItem({ item, open, onToggle, idPrefix = "faq" }) {
  const questionId = `${idPrefix}-question-${item.id}`;
  const answerId = `${idPrefix}-answer-${item.id}`;

  return (
    <article className={`help-item${open ? " open" : ""}`}>
      <button
        type="button"
        className="help-itemHead"
        id={questionId}
        aria-controls={answerId}
        aria-expanded={open}
        onClick={() => onToggle(item.id)}
      >
        <span className="help-itemQuestion">
          <span className="help-itemTitle">{item.question}</span>
        </span>
        <span className="help-itemChevron" aria-hidden="true">
          <ChevronDown size={17} />
        </span>
      </button>

      <div id={answerId} className="help-itemBodyWrap" hidden={!open} role="region" aria-labelledby={questionId}>
        <div className="help-itemBody">
          {item.answer.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    </article>
  );
}

export default function FaqPageContent() {
  usePageMeta({
    title: "Bantuan",
    description: "Jawaban cepet soal bayar, order, varian, & aktivasi - biar gak bingung.",
  });

  const [waNumber, setWaNumber] = useState(STORE_WHATSAPP.app_premium);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState("all");
  const [openId, setOpenId] = useState("");

  useEffect(() => {
    const q = searchParams.get("q") || "";
    setQuery(q);
  }, [searchParams]);

  const handleQueryChange = (val) => {
    setQuery(val);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (val) {
          next.set("q", val);
        } else {
          next.delete("q");
        }
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    let active = true;
    fetchSettings()
      .then((result) => {
        if (!active) return;
        const raw = String(result?.whatsapp?.number || (typeof result?.whatsapp === "string" ? result.whatsapp : "")).trim();
        const next = toWhatsAppDigits(raw);
        if (next) setWaNumber(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const categoryCounts = useMemo(() => {
    const counts = { all: FAQ_ITEMS.length };
    FAQ_ITEMS.forEach((item) => {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });
    return counts;
  }, []);

  const filteredFaq = useMemo(() => {
    return FAQ_ITEMS.filter((item) => {
      const matchCategory = activeCategory === "all" || item.category === activeCategory;
      const matchQuery = faqMatches(item, query);
      return matchCategory && matchQuery;
    });
  }, [activeCategory, query]);

  useEffect(() => {
    if (!openId) return;
    const exists = filteredFaq.some((item) => item.id === openId);
    if (!exists) setOpenId("");
  }, [filteredFaq, openId]);

  const handleToggle = (id) => {
    setOpenId((prev) => (prev === id ? "" : id));
  };

  const waUrl = useMemo(() => {
    const context = query.trim() ? ` Saya tadi mencari: “${query.trim()}”.` : "";
    const message = encodeURIComponent(`Halo Admin Imzaqi Store, saya mau tanya terkait order/produk.${context}`);
    return `https://wa.me/${waNumber}?text=${message}`;
  }, [waNumber, query]);

  return (
    <div className="help-page">
      <div className="help-wrap">
        <header className="help-hero">
          <div className="help-heroCopy">
            <div className="help-heading">
              <div><h1>Pusat Bantuan</h1><p>Ada kendala dengan pesananmu?</p></div>
              <img className="support-mascot" alt="" src="/mascots/headset_support.png" />
            </div>
            <div className="help-search">
              <Search size={19} aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder="Cari topik bantuan…"
                aria-label="Cari FAQ"
                type="search"
              />
              {query ? (
                <button
                  type="button"
                  className="help-searchClear"
                  onClick={() => handleQueryChange("")}
                  aria-label="Hapus pencarian"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>
            <div className="help-shortcuts" role="group" aria-label="Buka jawaban cepat">
              {QUICK_HELP.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={openId === id}
                  onClick={() => {
                    handleQueryChange("");
                    setActiveCategory("all");
                    setOpenId(id);
                    requestAnimationFrame(() => {
                      const target = document.getElementById("faq-question-" + id);
                      target?.focus({ preventScroll: true });
                      target?.scrollIntoView?.({ block: "center" });
                    });
                  }}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </header>

        <div className="help-workspace">
          <aside className="help-sidebar">
            <div className="help-categories" role="group" aria-label="Filter kategori FAQ">
              {FAQ_CATEGORIES.map((category) => (
                <button
                  className="help-catBtn"
                  key={category.key}
                  type="button"
                  aria-pressed={category.key === activeCategory}
                  onClick={() => setActiveCategory(category.key)}
                >
                  <span className="help-catLabel">{category.label}</span>{" "}
                  <span className="help-count">{categoryCounts[category.key] || 0}</span>
                </button>
              ))}
            </div>
            <Link className="help-orderLink" to="/status">
              <span className="help-orderLinkIcon" aria-hidden="true">
                <ClipboardList size={18} />
              </span>
              <span className="help-orderLinkCopy">
                <strong>Sudah punya order?</strong>
                <small>Pantau status pesananmu</small>
              </span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </aside>

          <section className="help-answers" aria-labelledby="help-results-title">
            <div className="help-listHead">
              <h2 id="help-results-title">
                {query.trim()
                  ? "Hasil pencarian"
                  : activeCategory === "all"
                    ? "Pertanyaan umum"
                    : CATEGORY_LABELS[activeCategory]}
              </h2>
              <span className={query.trim() ? "help-resultCount" : "sr-only"} role="status">
                {filteredFaq.length} pertanyaan
              </span>
            </div>

            {filteredFaq.length ? (
              <div className="help-list">
                {filteredFaq.map((item) => (
                  <FaqItem key={item.id} item={item} open={item.id === openId} onToggle={handleToggle} />
                ))}
              </div>
            ) : (
              <div className="help-empty">
                <span className="help-emptyIcon" aria-hidden="true">
                  <PackageSearch size={30} />
                </span>
                <h3>Jawabannya belum ketemu</h3>
                <p>Coba kata kunci lain atau kirim pencarian ini ke admin.</p>
                <div className="help-emptyActions">
                  <button
                    className="help-button"
                    type="button"
                    onClick={() => {
                      handleQueryChange("");
                      setActiveCategory("all");
                    }}
                  >
                    Lihat semua pertanyaan
                  </button>
                  <a className="help-button help-button--secondary" href={waUrl} target="_blank" rel="noreferrer">
                    Tanya admin
                  </a>
                </div>
              </div>
            )}
          </section>
        </div>

        <section className="help-support" aria-labelledby="help-support-title">
          <div className="help-supportMain">
            <div className="help-supportIcon" aria-hidden="true">
              <ShieldCheck size={26} />
            </div>
            <div className="help-supportCopy">
              <h2 id="help-support-title">Butuh bantuan lanjut?</h2>
              <p>{SUPPORT_HOURS} · Estimasi proses {ORDER_PROCESSING_ESTIMATE}</p>
              <p>
                Sertakan ID pesanan dan ceritakan kendalamu. Jangan bagikan password atau kode OTP.
              </p>
            </div>
          </div>
          <a className="help-button help-supportBtn" href={waUrl} target="_blank" rel="noreferrer">
            <MessageCircle size={17} aria-hidden="true" />
            <span>Chat admin</span>
          </a>
        </section>
      </div>
    </div>
  );
}
