import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock, MessageCircle, QrCode, ShieldCheck, Zap } from "lucide-react";
import { usePageMeta } from "../hooks/usePageMeta";
import { STORE_WHATSAPP } from "../lib/productCategories";
import { ORDER_PROCESSING_ESTIMATE, ORDER_PROCESSING_NOTE, SUPPORT_HOURS } from "../lib/storefrontService";
import BannerGraphic from "../components/BannerGraphic";
import "../css/pages/About.css";

const PILLARS = [
  {
    icon: Zap,
    title: `Estimasi Proses ${ORDER_PROCESSING_ESTIMATE}`,
    desc: ORDER_PROCESSING_NOTE,
  },
  {
    icon: ShieldCheck,
    title: "Garansi Sesuai Paket",
    desc: "Cek masa aktif dan keterangan garansi pada paket sebelum memesan.",
  },
  {
    icon: QrCode,
    title: "Pembayaran dan Status Pesanan",
    desc: "Bayar lewat QRIS, konfirmasikan pembayaran, lalu simpan ID untuk melacak pesanan.",
  },
];

export default function About() {
  usePageMeta({
    title: "Tentang Toko",
    description: "Profil resmi imzaqi.store: komitmen harga pelajar, garansi transparan, dan alur pemesanan QRIS yang jelas.",
  });

  const waUrl = `https://wa.me/${STORE_WHATSAPP.app_premium}?text=${encodeURIComponent("Halo Admin imzaqi.store, saya ingin bertanya seputar produk dan garansi.")}`;

  return (
    <div className="about-page">
      <div className="container about-shell">
        <header className="about-hero">
          <div className="about-heroCopy">
            <h1 className="about-title">Tentang Imzaqi Store</h1>
            <p className="about-sub">
              Imzaqi Store menyediakan langganan aplikasi dan jasa akademik. Cek pilihan paket dan garansinya di katalog.
            </p>
            <div className="about-actions">
              <Link className="btn btn-primary" to="/produk">
                Lihat Katalog <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link className="btn btn-ghost" to="/faq">
                Baca FAQ & Garansi
              </Link>
            </div>
          </div>
          <BannerGraphic
            name="imzaqi_mascot_wave"
            alwaysVisible
            height={null}
            className="support-mascot about-heroMascot"
          />
        </header>

        <section className="about-grid" aria-label="Standar layanan">
          {PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="about-card">
                <div className="about-cardIcon" aria-hidden="true">
                  <Icon size={20} />
                </div>
                <h2>{item.title}</h2>
                <p>{item.desc}</p>
              </article>
            );
          })}
        </section>

        <section className="about-slaPanel" aria-label="Jam operasional dan kontak">
          <div className="about-slaCopy">
            <strong>Jam Operasional & Verifikasi Pembayaran</strong>
            <span>Pesanan di luar jam layanan diproses saat admin kembali bertugas.</span>
          </div>
          <div className="about-slaMeta">
            <span className="about-metaPill">
              <Clock size={14} aria-hidden="true" /> {SUPPORT_HOURS}
            </span>
            <a className="btn btn-ghost" href={waUrl} target="_blank" rel="noreferrer">
              <MessageCircle size={15} aria-hidden="true" /> Hubungi Admin
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
