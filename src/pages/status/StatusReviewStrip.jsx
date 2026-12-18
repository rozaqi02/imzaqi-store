import { TEXT_REVIEW_IMAGE } from "../../lib/testimonials";
import React, { useState } from "react";
import { ArrowUpRight, Send, Star } from "lucide-react";
import { fireConfetti } from "../../components/Confetti";
import BannerGraphic from "../../components/BannerGraphic";
import { trackFunnelEvent } from "../../lib/funnelAnalytics";
import { supabase } from "../../lib/supabaseClient";
import { getSafeOrderItems } from "./statusHelpers";

const RATING_LABELS = {
  5: "Sangat Puas",
  4: "Puas & Lancar",
  3: "Cukup Baik",
  2: "Kurang Puas",
  1: "Perlu Peningkatan",
};

const QUICK_CHIPS = [
  "Akun Kilat",
  "Garansi Aman",
  "Admin Responsif",
  "Harga Pas",
  "Rekomen",
];

export default function StatusReviewStrip({ order, waUrl, toast }) {
  const products = getSafeOrderItems(order.items);
  const [productIndex, setProductIndex] = useState(0);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [reviewText, setReviewText] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const storageKey = "imzaqi_review_" + order.order_code;
  // Status keys this component by order code. Ignore legacy entries saved before insert.
  const [existingReview, setExistingReview] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return saved?.confirmed ? saved : null;
    } catch {
      return null;
    }
  });

  const activeStarCount = hoverRating || rating;

  function handleSelectStar(star) {
    setRating(star);
    setExpanded(true);
  }

  function handleAddChip(chip) {
    setReviewText((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.includes(chip)) return prev;
      return `${trimmed}, ${chip}`;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting || !rating) return;
    setSubmitting(true);
    setFailed(false);
    const item = products[productIndex];
    const reviewData = {
      rating,
      reviewText: reviewText.trim(),
      authorName: authorName.trim(),
      productName: item?.product_name || "",
      confirmed: true,
    };
    try {
      const { error } = await supabase.from("testimonials").insert([{
        image_url: TEXT_REVIEW_IMAGE,
        product_id: item?.product_id || null,
        product_name: reviewData.productName || null,
        customer_name: reviewData.authorName || null,
        caption: reviewData.reviewText || null,
        rating,
        is_active: false,
        is_verified: false,
      }]);
      if (error) throw error;
    } catch {
      setFailed(true);
      return;
    } finally {
      setSubmitting(false);
    }

    setExistingReview(reviewData);
    try {
      localStorage.setItem(storageKey, JSON.stringify(reviewData));
    } catch { /* The server already accepted this review. */ }
    toast?.success?.("Ulasan diterima dan menunggu moderasi.");
    trackFunnelEvent("order_reviewed", { orderCode: order.order_code, rating });
    fireConfetti();
  }

  function buildWaReviewUrl(rev) {
    if (!waUrl) return "";
    const msg = encodeURIComponent(
      `Halo Admin Imzaqi Store! Saya ingin memberikan ulasan untuk pesanan #${order.order_code}:\n\n` +
        `Rating: ${rev.rating}/5 (${RATING_LABELS[rev.rating] || "Puas"})\n` +
        (rev.reviewText ? `Ulasan: "${rev.reviewText}"\n` : "") +
        `Oleh: ${rev.authorName || "Anonim"}\n\n` +
        `Terima kasih banyak atas pelayanannya!`
    );
    const baseUrl = waUrl.split("?")[0];
    return `${baseUrl}?text=${msg}`;
  }

  if (existingReview) {
    const waShareUrl = buildWaReviewUrl(existingReview);
    return (
      <article className="st-card st-reviewStrip is-submitted">
        <div className="st-reviewCompactBar">
          <div className="st-reviewPromptLead">
            <BannerGraphic name="imzaqi_mascot_success" alwaysVisible height={44} className="st-reviewMascot" />
            <div className="st-reviewSubmittedSummary">
            <div
              className="st-reviewSubmittedStars"
              aria-label={`Rating ${existingReview.rating} dari 5 bintang`}
            >
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  size={16}
                  fill={star <= existingReview.rating ? "#f5a623" : "transparent"}
                  color={star <= existingReview.rating ? "#f5a623" : "var(--st-muted)"}
                  aria-hidden="true"
                />
              ))}
              <span className="st-reviewRatingBadge">{existingReview.rating}.0/5</span>
              <span className="st-reviewVerifiedPill">Menunggu moderasi</span>
            </div>
            <p className="st-reviewSubmittedLine">
              {[existingReview.productName, existingReview.reviewText, existingReview.authorName].filter(Boolean).join(" · ")}
            </p>
            </div>
          </div>

          {waShareUrl ? (
            <a
              className="btn btn-ghost btn-sm"
              href={waShareUrl}
              target="_blank"
              rel="noreferrer"
            >
              <span>Bagikan ke WA</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <article className="st-card st-reviewStrip">
      <div className="st-reviewCompactBar">
        <div className="st-reviewPromptLead">
          <BannerGraphic name="imzaqi_mascot_wave" alwaysVisible height={44} className="st-reviewMascot" />
          <div className="st-reviewPromptText">
            <strong>Beri rating pesananmu</strong>
            <span className="st-reviewRatingFeedback">{RATING_LABELS[activeStarCount]}</span>
          </div>
        </div>

        <div className="st-reviewBarControls">
          <div className="st-reviewStarsPicker" role="group" aria-label="Rating bintang">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                className={`st-reviewStarBtn${star <= activeStarCount ? " is-active" : ""}`}
                onClick={() => handleSelectStar(star)}
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                disabled={submitting}
                aria-pressed={rating === star}
                aria-label={`${star} bintang`}
              >
                <Star
                  size={20}
                  fill={star <= activeStarCount ? "#f5a623" : "transparent"}
                  color={star <= activeStarCount ? "#f5a623" : "var(--st-muted)"}
                />
              </button>
            ))}
          </div>

          {!expanded ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setExpanded(true)}
            >
              Tulis ulasan
            </button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <form onSubmit={handleSubmit} className="st-reviewForm">
          {products.length > 1 && (
            <label>Produk yang diulas
              <select className="input" value={productIndex} disabled={submitting}
                onChange={(e) => setProductIndex(Number(e.target.value))}>
                {products.map((item, i) => (
                  <option key={i} value={i}>{[item.product_name, item.variant_name].filter(Boolean).join(" · ")}</option>
                ))}
              </select>
            </label>
          )}
          <div className="st-reviewChipsRow" aria-label="Saran cepat">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                disabled={submitting}
                type="button"
                className="st-reviewChip"
                onClick={() => handleAddChip(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="st-reviewFieldsRow">
            <textarea
              className="input st-reviewTextarea"
              disabled={submitting}
              maxLength={600}
              rows={2}
              placeholder="Ceritakan pengalamanmu (opsional)..."
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
            />
            <input
              type="text"
              className="input st-reviewNameInput"
              disabled={submitting}
              maxLength={60}
              placeholder="Nama tampilan (opsional)"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
            />
          </div>

          <small>Ulasan dan nama tampilan bisa dipublikasikan setelah ditinjau. Jangan tulis email atau kata sandi.</small>
          {!rating && <small>Pilih jumlah bintang untuk mengirim.</small>}
          {failed && <p role="alert">Ulasan belum terkirim. Isianmu masih tersedia di sini.</p>}
          <div className="st-reviewSubmitRow">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setExpanded(false)}
              disabled={submitting}
            >
              Tutup
            </button>
            <button type="submit" className="btn btn-sm" disabled={submitting || !rating}>
              <Send size={14} aria-hidden="true" />
              <span>{submitting ? "Mengirim..." : failed ? "Coba lagi" : "Kirim Ulasan"}</span>
            </button>
          </div>
        </form>
      ) : null}
    </article>
  );
}
