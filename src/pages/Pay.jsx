import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, Download, FileText, Gift, Info, Loader, Mail, Phone } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { useCart } from "../context/CartContext";
import { usePromo } from "../hooks/usePromo";
import { formatIDR, validateWhatsApp, toWhatsAppDigits } from "../lib/format";
import { fetchProducts, fetchSettings } from "../lib/api";
import { buildLiveCartItems } from "../lib/liveCartPricing";
import { STORE_WHATSAPP } from "../lib/productCategories";
import { getVisitorIdAsUUID } from "../lib/visitor";
import { makeOrderCode, CODE_DEFAULT } from "../lib/orderCode";
import { buildDynamicQrisImage } from "../lib/qris";
import CheckoutSteps from "../components/CheckoutSteps";
import BannerGraphic from "../components/BannerGraphic";
import { useToast } from "../context/ToastContext";
import { usePageMeta } from "../hooks/usePageMeta";
import WhatsAppInput from "../components/WhatsAppInput";
import { addOrderToHistory } from "../lib/orderHistory";
import { getReferralCode } from "../lib/referral";
import { warn } from "../lib/log";
import { QRISSkeleton, QRISZoomModal, OrderSuccessModal, ConfirmPaymentModal } from "./pay/components/PayModals";
import { loadBuyerDetails, saveBuyerDetails, variantNeedsBuyerEmail } from "../lib/buyerDetails";
import { trackFunnelEvent } from "../lib/funnelAnalytics";

const STRICT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STORAGE_KEY_BUYER_EMAIL = "imzaqi_last_buyer_email";
const STORAGE_KEY_NOTES = "imzaqi_last_notes";
const PRODUCT_NAME_MAX_LEN = 24;
const PRODUCT_NAME_TRIM_LEN = 21;

const QRIS_INITIAL = {
  url: "",
  loaded: false,
  notice: "",
  failed: false,
  mode: "idle",
};


function qrisReducer(state, action) {
  switch (action.type) {
    case "RESET":
      return { ...QRIS_INITIAL };
    case "FREE":
      return { ...state, mode: "free", loaded: true };
    case "DYNAMIC":
      return { ...state, url: action.url, notice: action.notice || "", mode: "dynamic", loaded: true, failed: false };
    case "FALLBACK":
      return { ...state, url: action.url, notice: action.notice || "", mode: "fallback", loaded: true, failed: false };
    case "LOADED":
      return { ...state, loaded: true, failed: false };
    case "FAILED":
      return { ...state, failed: true, loaded: true, mode: "fallback" };
    default:
      return state;
  }
}

function calcTotal(subtotal, percent) {
  const discount = Math.round((subtotal * (percent || 0)) / 100);
  return { discount, total: Math.max(0, subtotal - discount) };
}

function toFriendlyPayError(error, { hasNotes = false } = {}) {
  const raw = String(error?.message || error || "");

  if (hasNotes && /(notes|p_notes|function)/i.test(raw)) {
    return "Catatan order belum tersedia sekarang. Coba kirim tanpa catatan.";
  }

  if (/(stock|stok|insufficient|habis|out of stock)/i.test(raw)) {
    return "Stok berubah. Cek ulang keranjang, coba lagi.";
  }

  if (/promo/i.test(raw)) {
    return "Kode promo gak bisa dipakai buat order ini.";
  }

  if (/(subtotal mismatch|total mismatch|promo mismatch|harga terbaru berubah|mismatch)/i.test(raw)) {
    return "Harga atau promo berubah. Cek ulang keranjang, konfirmasi lagi.";
  }

  return "Order belum bisa diproses. Coba lagi nanti.";
}



export default function Pay() {
  const nav = useNavigate();
  const location = useLocation();
  const cart = useCart();
  const { promo, clear: clearPromo, revalidate } = usePromo();
  const toast = useToast();

  usePageMeta({
    title: "Bayar",
    description: "Bayar sesuai total, simpen ID order, terus pantau progress-nya.",
  });

  const [snapshot, setSnapshot] = useState(() => (Array.isArray(cart.items) ? cart.items : []));
  const [promoPercent, setPromoPercent] = useState(0);

  useEffect(() => {
    if (Array.isArray(cart.items) && cart.items.length > 0) setSnapshot(cart.items);
  }, [cart.items]);

  useEffect(() => {
    let alive = true;
    const code = String(promo?.code || "").trim();
    const stored = Number(promo?.percent || 0);
    if (!code || stored <= 0) {
      setPromoPercent(0);
      return undefined;
    }

    revalidate()
      .then((result) => {
        if (!alive) return;
        if (result?.ok && Number(result.percent) > 0) {
          setPromoPercent(Number(result.percent));
          return;
        }
        setPromoPercent(0);
        if (!result?.error && result?.message) {
          toast.info(result.message, { title: "Promo tidak berlaku" });
        }
      })
      .catch(() => {
        if (alive) setPromoPercent(0);
      });

    return () => {
      alive = false;
    };
    // Re-check once when Pay mounts with the session promo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (promo?.code && Number(promo?.percent) > 0) {
      setPromoPercent(Number(promo.percent));
    } else {
      setPromoPercent(0);
    }
  }, [promo]);

  useEffect(() => {
    let alive = true;
    if (!Array.isArray(cart.items) || cart.items.length === 0) return undefined;

    buildLiveCartItems(cart.items)
      .then((live) => {
        if (!alive) return;
        setSnapshot(live.items);
        cart.syncPrices?.(live.items);
      })
      .catch((err) => {
        warn("Live cart pricing failed:", err);
      });

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = snapshot;
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + (Number(item.price_idr) || 0) * (Number(item.qty) || 0), 0), [items]);
  const { discount, total } = useMemo(() => calcTotal(subtotal, promoPercent), [subtotal, promoPercent]);
  const itemCount = useMemo(() => items.reduce((sum, item) => sum + Number(item.qty || 0), 0), [items]);

  const isAcademicOrder = useMemo(() => {
    return items.some((item) => {
      if (item.category === "academic" || item.catalog_line === "academic") return true;
      const name = String(item.product_name || item.variant_name || item.name || "").toLowerCase();
      return /turnitin|parafrase|paraphrase|plagiasi|zerogpt|mendeley|skripsi|tesis|jurnal|akademik/.test(name);
    });
  }, [items]);

  const [settings, setSettings] = useState({ whatsapp: { number: STORE_WHATSAPP.app_premium }, qris: {}, qris_academic: {} });
  const waNumberRaw = isAcademicOrder
    ? STORE_WHATSAPP.academic
    : (settings?.whatsapp?.number || (typeof settings?.whatsapp === "string" ? settings.whatsapp : STORE_WHATSAPP.app_premium));
  const waNumber = toWhatsAppDigits(waNumberRaw) || STORE_WHATSAPP.app_premium;
  const qrisBaseFromSettings = String(settings?.qris?.base_payload || "").trim();
  const qrisBaseFromEnv = String(import.meta.env.VITE_QRIS_BASE || "").trim();
  const qrisBase = qrisBaseFromSettings || qrisBaseFromEnv;
  const fallbackQrisUrl = isAcademicOrder
    ? (String(settings?.qris_academic?.image_url || "").trim() || "/qris_academic.jpg")
    : (String(settings?.qris?.image_url || "").trim() || "/qris_payment.jpeg");

  const initialBuyerDetails = useMemo(
    () => location.state?.buyerDetails || loadBuyerDetails(),
    [location.state]
  );
  const [customerWhatsApp, setCustomerWhatsApp] = useState(() => initialBuyerDetails.whatsapp || "");
  const [isWaValid, setIsWaValid] = useState(() => validateWhatsApp(initialBuyerDetails.whatsapp).valid);
  const [buyerEmail, setBuyerEmail] = useState(() => {
    try { return initialBuyerDetails.email || localStorage.getItem(STORAGE_KEY_BUYER_EMAIL) || ""; } catch { return initialBuyerDetails.email || ""; }
  });
  const [notes, setNotes] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY_NOTES) || ""; } catch { return ""; }
  });
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [ok, setOk] = useState(false);
  const [orderCode, setOrderCode] = useState("");
  const [qris, dispatchQris] = useReducer(qrisReducer, QRIS_INITIAL);
  const [productIconLookup, setProductIconLookup] = useState({});
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const contactCardRef = useRef(null);
  const contactDetailsRef = useRef(null);
  const buyerEmailRef = useRef(null);
  const focusTimerRef = useRef(null);
  const qrisOpenedRef = useRef(false);
  const showPayCta = !ok && items.length > 0;

  // Cleanup focus timer saat unmount
  useEffect(() => () => { if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current); }, []);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_BUYER_EMAIL, buyerEmail); } catch (e) { warn("localStorage buyerEmail:", e); }
    saveBuyerDetails({ whatsapp: customerWhatsApp, email: buyerEmail });
  }, [buyerEmail, customerWhatsApp]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY_NOTES, notes); } catch (e) { warn("localStorage notes:", e); }
  }, [notes]);

  useEffect(() => {
    let active = true;
    fetchSettings()
      .then((result) => {
        if (!active) return;
        setSettings({
          whatsapp: typeof result.whatsapp === "string" ? { number: result.whatsapp } : (result.whatsapp || { number: STORE_WHATSAPP.app_premium }),
          qris: result.qris || {},
          qris_academic: result.qris_academic || {},
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;

    fetchProducts({ useCache: true })
      .then((rows) => {
        if (!active) return;

        const next = {};
        (rows || []).forEach((product) => {
          const url = String(product?.icon_url || "").trim();
          if (!url) return;

          if (product?.id) next[`id:${product.id}`] = url;

          const keyByName = String(product?.name || "").trim().toLowerCase();
          if (keyByName) next[`name:${keyByName}`] = url;
        });

        setProductIconLookup(next);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadQris() {
      dispatchQris({ type: "RESET" });

      // Free order (100% promo) - skip QRIS entirely
      if (total === 0) {
        dispatchQris({ type: "FREE" });
        return;
      }

      if (isAcademicOrder) {
        const academicBase = String(settings?.qris_academic?.base_payload || "").trim();
        if (academicBase) {
          try {
            const { dataUrl } = await buildDynamicQrisImage(academicBase, total);
            if (!active) return;
            dispatchQris({ type: "DYNAMIC", url: dataUrl, notice: "QRIS khusus Jasa Akademik (AGTA STORE)." });
            return;
          } catch (e) {
            // fallback below
          }
        }
        if (!active) return;
        dispatchQris({
          type: "FALLBACK",
          url: fallbackQrisUrl,
          notice: "QRIS khusus Jasa Akademik (AGTA_STORE, DIGITAL & KREATIF).",
        });
        return;
      }

      if (!qrisBase) {
        if (!active) return;
        dispatchQris({ type: "FALLBACK", url: fallbackQrisUrl });
        return;
      }

      try {
        const { dataUrl } = await buildDynamicQrisImage(qrisBase, total);
        if (!active) return;
        dispatchQris({ type: "DYNAMIC", url: dataUrl });
      } catch {
        if (!active) return;
        dispatchQris({ type: "FALLBACK", url: fallbackQrisUrl });
      }
    }

    loadQris();
    return () => {
      active = false;
    };
  }, [fallbackQrisUrl, qrisBase, total, isAcademicOrder, settings]);

  useEffect(() => {
    if (!qris.loaded || qrisOpenedRef.current) return;
    if (qris.mode === "dynamic" || qris.mode === "fallback") {
      qrisOpenedRef.current = true;
      trackFunnelEvent("qris_opened", {
        metadata: { mode: qris.mode, total },
      });
    }
  }, [qris.loaded, qris.mode, total]);

  useEffect(() => {
    if (!ok && !orderCode && items.length === 0) {
      const backgroundLocation = location.state?.backgroundLocation;
      nav("/checkout", {
        replace: true,
        ...(backgroundLocation ? { state: { backgroundLocation } } : {}),
      });
    }
  }, [items.length, location.state, nav, ok, orderCode]);

  const noteText = useMemo(() => {
    const parts = [];
    const trimmedEmail = String(buyerEmail || "").trim();
    const trimmedNotes = String(notes || "").trim();
    if (trimmedEmail) parts.push(`Email buyer: ${trimmedEmail}`);
    if (trimmedNotes) parts.push(trimmedNotes);
    const ref = getReferralCode();
    if (ref) parts.push(`Ref: ${ref}`);
    return parts.join("\n");
  }, [buyerEmail, notes]);
  const hasValidWhatsApp = Boolean(customerWhatsApp && isWaValid);
  const requiredBuyerEmailItems = useMemo(() => items.filter((item) => variantNeedsBuyerEmail(item)), [items]);
  const requiresBuyerEmailNote = requiredBuyerEmailItems.length > 0;
  const hasEmailInNotes = STRICT_EMAIL_REGEX.test(String(buyerEmail || "").trim());
  const missingBuyerEmailNote = requiresBuyerEmailNote && !hasEmailInNotes;
  const [contactOpen, setContactOpen] = useState(() => !hasValidWhatsApp || missingBuyerEmailNote);
  const [showSummary, setShowSummary] = useState(false);
  const [notesOpen, setNotesOpen] = useState(() => Boolean(notes));

  useEffect(() => {
    if (!hasValidWhatsApp || missingBuyerEmailNote) {
      setContactOpen(true);
      setShowSummary(true);
    }
  }, [hasValidWhatsApp, missingBuyerEmailNote]);
  const requiredEmailProductsText = useMemo(() => {
    const names = Array.from(
      new Set(
        requiredBuyerEmailItems
          .map((item) => String(item?.product_name || item?.variant_name || item?.name || "").trim())
          .filter(Boolean)
      )
    );
    if (!names.length) return "item ini";

    const compact = names.map((name) => (name.length > PRODUCT_NAME_MAX_LEN ? `${name.slice(0, PRODUCT_NAME_TRIM_LEN).trimEnd()}...` : name));
    if (compact.length === 1) return compact[0];
    if (compact.length === 2) return `${compact[0]} & ${compact[1]}`;
    return `${compact[0]} +${compact.length - 1} lainnya`;
  }, [requiredBuyerEmailItems]);

  const isFreeOrder = total === 0 && subtotal > 0;
  const buyerReady = hasValidWhatsApp && !missingBuyerEmailNote;
  const canShowQris = !isFreeOrder && items.length > 0;

  const isDynamicQris = qris.mode === "dynamic";
  const summaryItem = items[0];
  const summaryIcon = summaryItem && resolveItemIconUrl(summaryItem);
  const qrisFootText = !hasValidWhatsApp
    ? "Masukkan nomor WhatsApp di formulir kontak untuk konfirmasi pesanan."
    : missingBuyerEmailNote
      ? "Lengkapi email aktivasi untuk paket ini."
      : isDynamicQris
        ? "Cocokkan nominal sebelum membayar."
        : "Masukkan nominal ini saat membayar.";
  const qrisLockTitle = !hasValidWhatsApp
    ? "Masukkan WhatsApp"
    : missingBuyerEmailNote
      ? "Lengkapi Email Pembeli"
      : "Menyiapkan QRIS";
  const qrisLockDescription = !hasValidWhatsApp
    ? "Ketik nomor WhatsApp di formulir sebelah untuk menyelesaikan order."
    : missingBuyerEmailNote
      ? `Item ${requiredEmailProductsText} butuh email pembeli untuk aktivasi akun. Lengkapi email di atas ya.`
      : "Pastikan data pesanan sudah sesuai sebelum membayar.";

  const summaryText = useMemo(() => {
    const rows = items.map(
      (item) =>
        `- ${item.product_name} / ${item.variant_name} / ${item.duration_label} x${item.qty} = ${formatIDR((Number(item.price_idr) || 0) * (Number(item.qty) || 0))}`
    );
    rows.push(`Subtotal: ${formatIDR(subtotal)}`);
    rows.push(`Diskon: ${formatIDR(discount)}`);
    rows.push(`Total: ${formatIDR(total)}`);
    if (customerWhatsApp) rows.push(`WA: ${customerWhatsApp}`);
    if (noteText) rows.push(`Catatan: ${noteText}`);
    return rows.join("\n");
  }, [customerWhatsApp, discount, items, noteText, subtotal, total]);

  const adminWaUrl = useMemo(() => {
    const text = encodeURIComponent(
      `Halo Admin Imzaqi Store, saya sudah bayar.\n\nID Order: ${orderCode || "(menunggu)"}\nTotal: ${formatIDR(
        total
      )}\nItem: ${itemCount}\n\n${summaryText}\n\nMohon dicek dan diproses. Terima kasih.`
    );
    return `https://wa.me/${waNumber}?text=${text}`;
  }, [itemCount, orderCode, summaryText, total, waNumber]);

  const statusUrl = orderCode ? `/status?order=${encodeURIComponent(orderCode)}` : "/status";

  async function buildCanonicalOrderPayload() {
    const live = await buildLiveCartItems(items);
    const canonicalItems = live.items;

    const canonicalSubtotal = canonicalItems.reduce(
      (sum, item) => sum + Number(item.price_idr || 0) * Number(item.qty || 0),
      0
    );

    let canonicalPromoCode = null;
    let canonicalDiscountPercent = 0;
    const requestedPromo = String(promo?.code || "").trim().toUpperCase();

    if (requestedPromo) {
      const checked = await revalidate();
      if (checked?.ok && Number(checked.percent) > 0) {
        canonicalPromoCode = checked.code || requestedPromo;
        canonicalDiscountPercent = Number(checked.percent);
      }
    }

    const canonicalDiscount = Math.round((canonicalSubtotal * canonicalDiscountPercent) / 100);
    const canonicalTotal = Math.max(0, canonicalSubtotal - canonicalDiscount);

    return {
      items: canonicalItems,
      subtotal: canonicalSubtotal,
      discountPercent: canonicalDiscountPercent,
      total: canonicalTotal,
      promoCode: canonicalPromoCode,
    };
  }

  async function createOrderWithStock(nextCode, orderDraft) {
    const visitorId = getVisitorIdAsUUID();
    const payload = {
      p_visitor_id: visitorId,
      p_order_code: nextCode,
      p_items: orderDraft.items,
      p_promo_code: orderDraft.promoCode,
      p_subtotal_idr: orderDraft.subtotal,
      p_discount_percent: orderDraft.discountPercent,
      p_total_idr: orderDraft.total,
      p_payment_proof_url: null,
      p_customer_whatsapp: customerWhatsApp,
    };

    const trimmedBuyerEmail = String(buyerEmail || "").trim();
    const basePayload = noteText ? { ...payload, p_notes: noteText } : payload;
    const rpcPayload = trimmedBuyerEmail
      ? { ...basePayload, p_buyer_email: trimmedBuyerEmail }
      : basePayload;

    let res = await supabase.rpc("create_order_with_stock_check", rpcPayload);
    let usedBuyerEmailFallback = false;

    // Fallback: if database function has not been re-deployed with p_buyer_email yet,
    // retry with base payload so checkout never breaks
    if (res.error && trimmedBuyerEmail) {
      const errLower = String(res.error?.message || "").toLowerCase();
      if (
        errLower.includes("p_buyer_email") ||
        errLower.includes("parameter") ||
        errLower.includes("schema cache") ||
        errLower.includes("could not find")
      ) {
        usedBuyerEmailFallback = true;
        res = await supabase.rpc("create_order_with_stock_check", basePayload);
      }
    }

    const { data, error } = res;

    if (error) {
      const message = error?.message || String(error);
      if (noteText && (message.includes("notes") || message.includes("p_notes") || message.includes("function"))) {
        throw new Error("Fitur catatan belum aktif di database.");
      }
      throw error;
    }

    if (!data || data.length === 0) throw new Error("Gagal membuat order.");
    const created = data[0];

    // Best-effort direct update to orders.buyer_email only when RPC fell back to 10-arg overload
    if (created?.id && trimmedBuyerEmail && usedBuyerEmailFallback) {
      try {
        await supabase.from("orders").update({ buyer_email: trimmedBuyerEmail }).eq("id", created.id);
      } catch {}
    }

    return created;
  }

  async function onConfirmPaid() {
    setErrorText("");

    if (!customerWhatsApp || !isWaValid) {
      const text = "Isi WhatsApp yang valid.";
      setErrorText(text);
      toast.error(text);
      return;
    }
    if (missingBuyerEmailNote) {
      const text = "Paket ini memerlukan email aktivasi. Lengkapi kolom email pembeli terlebih dahulu.";
      setErrorText(text);
      toast.error(text);
      return;
    }

    setBusy(true);
    let loadingId = "";

    try {
      const canonicalOrder = await buildCanonicalOrderPayload();
      const hasPricingMismatch =
        Number(canonicalOrder.subtotal) !== Number(subtotal) ||
        Number(canonicalOrder.discountPercent) !== Number(promoPercent) ||
        Number(canonicalOrder.total) !== Number(total);

      if (hasPricingMismatch) {
        setSnapshot(canonicalOrder.items);
        if (!canonicalOrder.promoCode && promo?.code) {
          clearPromo();
        }

        const syncMessage = "Harga atau promo berubah. Data terbaru sudah disinkronkan, cek ulang lalu konfirmasi lagi.";
        setErrorText(syncMessage);
        toast.info(syncMessage, { duration: 4200 });
        return;
      }

      loadingId = toast.loading("Bikin ID order...");
      let createdOrder = null;
      let generatedCode = "";

      for (let index = 0; index < 5; index += 1) {
        generatedCode = makeOrderCode(CODE_DEFAULT);
        try {
          createdOrder = await createOrderWithStock(generatedCode, canonicalOrder);
          break;
        } catch (error) {
          if (error?.code === "23505") continue;
          throw error;
        }
      }

      if (!createdOrder) throw new Error("Gagal membuat ID order.");

      setOrderCode(generatedCode);
      setOk(true);
      setSnapshot(canonicalOrder.items);
      cart.backup(canonicalOrder.items);
      cart.clear();
      clearPromo();
      setNotes("");
      try {
        localStorage.removeItem(STORAGE_KEY_NOTES);
      } catch {}
      const firstItem = canonicalOrder.items?.[0];
      const otherCount = (canonicalOrder.items?.length || 1) - 1;
      const itemsSummary = firstItem
        ? `${firstItem.product_name || firstItem.name || "Produk"} · ${firstItem.variant_name || firstItem.duration_label || ""}${otherCount > 0 ? ` (+${otherCount} item lain)` : ""}`
        : "";
      const iconUrl = firstItem?.product_icon_url || firstItem?.icon_url || "";

      addOrderToHistory({
        order_code: generatedCode,
        created_at: new Date().toISOString(),
        total_idr: canonicalOrder.total,
        status: createdOrder.status || (hasPricingMismatch ? "paid_reported" : "pending"),
        phone_suffix: String(customerWhatsApp).replace(/\D/g, "").slice(-4),
        items_summary: itemsSummary,
        icon_url: iconUrl,
      });
      if (loadingId) toast.remove(loadingId);
      trackFunnelEvent("payment_reported", {
        orderCode: generatedCode,
        metadata: { total: canonicalOrder.total, promoCode: canonicalOrder.promoCode || null },
      });
    } catch (error) {
      const message = toFriendlyPayError(error, { hasNotes: Boolean(noteText) });
      warn("Gagal memproses order:", error);
      trackFunnelEvent("payment_failed", {
        metadata: { message: error?.message || message || "unknown" },
      });
      setErrorText(message);
      if (loadingId) toast.remove(loadingId);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function renderOrderSummaryContent() {
    return (
      <>
        <div className="pay-orderList">
          {items.map((item) => {
            const iconUrl = resolveItemIconUrl(item);

            return (
              <div key={item.variant_id} className="pay-orderItem">
                <div className="pay-orderItemMain">
                  <div className="pay-orderItemIcon app-productIcon">
                    {iconUrl ? (
                      <img src={iconUrl} alt={`${item.product_name} icon`} loading="lazy" decoding="async" />
                    ) : (
                      <span className="app-productIconFallback">
                        {String(item.product_name || "P")
                          .slice(0, 1)
                          .toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="pay-orderItemCopy">
                    <div className="pay-orderItemName">{item.product_name}</div>
                    <div className="pay-orderItemMeta">
                      {item.variant_name} / {item.duration_label} / x{item.qty}
                    </div>
                  </div>
                </div>
                <b>{formatIDR((Number(item.price_idr) || 0) * (Number(item.qty) || 0))}</b>
              </div>
            );
          })}
        </div>

        <div className="pay-orderRows">
          <div className="pay-orderRow">
            <span>Subtotal</span>
            <b>{formatIDR(subtotal)}</b>
          </div>
          {discount > 0 ? (
            <div className="pay-orderRow">
              <span>Promo</span>
              <b>- {formatIDR(discount)}</b>
            </div>
          ) : null}
          <div className="pay-orderRow strong">
            <span>Total</span>
            <b>{formatIDR(total)}</b>
          </div>
        </div>
      </>
    );
  }

  const canSubmit = !busy && hasValidWhatsApp && !missingBuyerEmailNote;

  const payCtaHint = !hasValidWhatsApp
    ? "Isi WhatsApp dulu"
    : missingBuyerEmailNote
      ? "Lengkapi email aktivasi"
      : null;

  function focusBlockingField() {
    setShowSummary(true);
    setContactOpen(true);
    if (contactDetailsRef.current) contactDetailsRef.current.open = true;
    if (!hasValidWhatsApp) {
      contactCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = window.setTimeout(() => {
        document.getElementById("whatsapp-input")?.focus({ preventScroll: true });
      }, 280);
      return;
    }

    if (missingBuyerEmailNote) {
      buyerEmailRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = window.setTimeout(() => {
        buyerEmailRef.current?.focus({ preventScroll: true });
      }, 280);
    }
  }

  function handlePayCtaClick() {
    if (canSubmit) {
      setShowConfirmModal(true);
      return;
    }
    if (!hasValidWhatsApp) {
      toast.error("Masukkan nomor WhatsApp yang valid dulu ya.");
    } else if (missingBuyerEmailNote) {
      toast.error("Lengkapi email pembeli untuk aktivasi akun.");
    }
    focusBlockingField();
  }

  function resolveItemIconUrl(item) {
    const direct = String(item?.product_icon_url || "").trim();
    if (direct) return direct;

    if (item?.product_id) {
      const byId = String(productIconLookup[`id:${item.product_id}`] || "").trim();
      if (byId) return byId;
    }

    const keyByName = String(item?.product_name || "").trim().toLowerCase();
    if (keyByName) {
      const byName = String(productIconLookup[`name:${keyByName}`] || "").trim();
      if (byName) return byName;
    }

    return "";
  }

  function renderPayConfirmButton(extraClass = "") {
    const klass = `btn btn-wide pay-confirmBtn${!canSubmit ? " is-locked" : ""}${extraClass ? ` ${extraClass}` : ""}`.trim();

    return (
      <button
        className={klass}
        disabled={busy}
        onClick={handlePayCtaClick}
        type="button"
        aria-disabled={!canSubmit || undefined}
      >
        {busy ? (
          <>
            <Loader className="spinner" size={16} /> Menyimpan
          </>
        ) : isFreeOrder ? (
          <>
            <Check size={16} /> Konfirmasi Order Gratis
          </>
        ) : (
          <>
            <Check size={16} /> Saya sudah bayar
          </>
        )}
      </button>
    );
  }

  function renderStageActions(extraClass = "") {
    const klass = `pay-stageActions ${extraClass}`.trim();

    return (
      <div className={klass}>
        {renderPayConfirmButton()}
        {isFreeOrder ? (
          <p className="pay-confirmNotice text-muted" style={{ fontSize: "12px", textAlign: "center", margin: "8px 0 0 0", opacity: 0.85, lineHeight: 1.4 }}>
            Order langsung diproses setelah konfirmasi.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="page pay-shell pay-page" data-summary={showSummary || !buyerReady ? "open" : "closed"}>
      <section className="section reveal pay-shell-hero">
        <div className="container pay-shell-top">
          <div className="pay-shell-copy hero-anim-wrap">
            <span className="pay-shell-kicker">Pembayaran QRIS</span>
            <h1 className="h1 pay-shell-title hero-anim-title">Bayar pesanan.</h1>
            <p className="pay-shell-sub hero-anim-sub">Scan QRIS lewat m-banking atau e-wallet.</p>
          </div>
          <BannerGraphic
            name={isFreeOrder ? "gift_box" : "qris_wallet"}
            alwaysVisible
            height={null}
            className="support-mascot pay-heroMascot"
          />
        </div>

        <div className="container pay-shell-steps">
          <CheckoutSteps current="pay" />
        </div>

        {items.length > 0 && buyerReady && (
          <div className="container phone-paySummary">
            {summaryIcon && <img src={summaryIcon} alt="" width="44" height="44" />}
            <div>
              <strong>{summaryItem.product_name} · {itemCount > 1 ? `${itemCount} item` : summaryItem.duration_label || summaryItem.variant_name || "1 item"}</strong>
              <span>{requiresBuyerEmailNote ? buyerEmail : `WhatsApp ${customerWhatsApp}`}</span>
            </div>
            <button type="button" aria-expanded={showSummary} aria-controls="order-summary pay-contact"
              onClick={() => setShowSummary(!showSummary)}>
              {showSummary ? "Tutup" : "Rincian"}
            </button>
          </div>
        )}
        {items.length > 0 ? (
          <div id="order-summary" className="container pay-order-mobileWrap">
            <details className="card pad pay-card pay-orderMobileCard">
              <summary className="pay-orderHead">
                <div>
                  <div className="pay-orderKicker">Ringkasan pesanan</div>
                  <div className="pay-orderTitle">
                    {items[0] ? `${items[0].product_name || "Produk"} (${itemCount} item)` : `${itemCount} item`} · {isFreeOrder ? "Gratis" : formatIDR(total)}
                  </div>
                </div>
                {promoPercent ? <span className="pay-orderPromo">{promo?.code}</span> : null}
              </summary>
              {renderOrderSummaryContent()}
            </details>
          </div>
        ) : null}

        <div className="container pay-shell-grid">
          <div className="pay-mainStack">
            <section id="pay-contact" ref={contactCardRef} className="card pad pay-card pay-contactCard">
              <details
                ref={contactDetailsRef}
                open={contactOpen}
                onToggle={(e) => setContactOpen(e.currentTarget.open)}
              >
                <summary className="pay-contactSummary">
                  <span><strong>Kontak pesanan</strong><span>{customerWhatsApp || "Lengkapi WhatsApp"}</span>{requiresBuyerEmailNote ? <span>{buyerEmail || "Lengkapi email aktivasi"}</span> : null}</span>
                  <span className="pay-contactEdit">{contactOpen ? (buyerReady ? "Selesai" : "Isi kontak") : "Ubah"}</span>
                </summary>
              <div className="pay-cardHead">
                <div>
                  <div className="pay-cardKicker">Tujuan pengiriman</div>
                  <h2 className="h3 pay-cardTitle">Nomor WhatsApp</h2>
                </div>
                <span className={`pay-statePill ${isFreeOrder ? "free" : hasValidWhatsApp ? "live" : ""}`}>
                  {isFreeOrder ? "Gratis" : hasValidWhatsApp ? "WA Valid" : "Wajib"}
                </span>
              </div>

              <WhatsAppInput
                value={customerWhatsApp}
                onChange={setCustomerWhatsApp}
                onValidChange={setIsWaValid}
                required
                rememberLast
                compact
                label="WhatsApp"
                helperText="Untuk pengiriman akun & update status."
                placeholder="08xxxxxxxxxx"
                className="pay-waField"
                disabled={busy}
              />

              {requiresBuyerEmailNote && (
                <div className="pay-emailPanel required">
                  <div className="pay-emailHead">
                    <div className="pay-emailLabelWrap">
                      <Mail size={14} aria-hidden="true" />
                      <label className="pay-emailLabel" htmlFor="pay-buyer-email">
                        Email pembeli
                      </label>
                    </div>
                    <span className={`pay-emailState ${missingBuyerEmailNote ? "warn" : "ok"}`}>
                      {missingBuyerEmailNote ? "Wajib diisi" : "Terisi"}
                    </span>
                  </div>

                  <input
                    ref={buyerEmailRef}
                    id="pay-buyer-email"
                    type="email"
                    className="input pay-emailInput"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="pembeli@email.com"
                    aria-invalid={missingBuyerEmailNote || undefined}
                    aria-describedby="pay-email-hint"
                    autoComplete="email"
                    inputMode="email"
                    disabled={busy}
                  />

                  <div id="pay-email-hint" className="pay-emailHintText">
                    {missingBuyerEmailNote
                      ? `${requiredEmailProductsText} butuh email pembeli buat aktivasi akun.`
                       : "Email ini digunakan untuk aktivasi paketmu."}
                  </div>
                </div>
              )}

              </details>
               <details className="pay-notePanel" open={notesOpen} onToggle={(e) => setNotesOpen(e.currentTarget.open)}>
                 <summary>Catatan tambahan <span>Opsional</span></summary>
                <div className="pay-noteHead">
                  <div className="pay-noteLabelWrap">
                    <FileText size={14} aria-hidden="true" />
                    <label className="pay-noteLabel" htmlFor="pay-notes">
                      Catatan tambahan
                    </label>
                  </div>
                  <span className="pay-noteState">Opsional</span>
                </div>

                <textarea
                  id="pay-notes"
                  className="input pay-noteInput"
                  rows={2}
                  maxLength={400}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: minta diproses malam ini."
                />

                <div className="pay-noteMetaRow">
                  <div className="pay-noteHintText">
                     Catatan untuk admin (opsional).
                  </div>
                  <div className="pay-noteMeta">{notes.length}/400</div>
                </div>
              </details>
            </section>

            <section className="card pad pay-card pay-stageCard reveal" style={{ transitionDelay: "160ms" }}>
              <div className="pay-stageHeading">
                <div className="pay-stageLabel">Total pembayaran</div>
                <div className="pay-stageTotal">{isFreeOrder ? "Gratis" : formatIDR(total)}</div>
                {canShowQris && !qris.failed && <div className="phone-qrHint">{qrisFootText}</div>}
              </div>
              <div className="pay-stageGrid">
                <div className="pay-stageMeta">
                  {isFreeOrder ? (
                    <div className="pay-stageHint">
                      Diskon 100%. Langsung konfirmasi pesanan.
                    </div>
                  ) : null}



                  <div className="pay-stageRows">
                    {discount > 0 ? (
                      <div className="pay-stageRow">
                        <span>Promo ({promo?.code || `${promoPercent}%`})</span>
                        <b>- {formatIDR(discount)}</b>
                      </div>
                    ) : null}
                  </div>

                  {errorText ? (
                    <div className="alert alert-error pay-stageAlert">
                      <Info size={18} /> {errorText}
                    </div>
                  ) : null}

                  {payCtaHint ? <div className="pay-stageMobileHint">{payCtaHint}</div> : null}

                  {showPayCta ? renderStageActions("pay-stageActionsMobile") : null}
                  {renderStageActions("pay-stageActionsDesktop")}
                </div>

                <div className="pay-stageVisual">
                  <div
                    className={`qris-wrap pay-qrisFrame ${canShowQris && !isFreeOrder ? "" : "is-locked"}`}
                  >
                    {isFreeOrder ? (
                      <div className="pay-freePanel">
                        <div className="pay-freePanelIcon" aria-hidden="true">
                          <Gift size={28} strokeWidth={1.8} />
                        </div>
                        <div className="pay-freePanelBadge">Promo 100%</div>
                        <strong className="pay-freePanelTitle">Order Gratis</strong>
                        <p className="pay-freePanelDesc">
                          Promo 100% sudah diterapkan ke order ini.<br />
                          Tidak perlu scan QRIS atau transfer apapun.
                        </p>
                        <div className="pay-freePanelChecks">
                          <div className="pay-freePanelCheck">
                            <Check size={12} strokeWidth={3} />
                            <span>Diskon {promo?.code} aktif</span>
                          </div>
                          <div className="pay-freePanelCheck">
                            <Check size={12} strokeWidth={3} />
                            <span>Total tagihan: Rp0</span>
                          </div>
                          <div className="pay-freePanelCheck">
                            <Check size={12} strokeWidth={3} />
                            <span>Konfirmasi pesanan</span>
                          </div>
                        </div>
                      </div>
                    ) : canShowQris ? (
                      <div className="pay-qrisBox">
                        {!qris.loaded && !qris.failed ? <QRISSkeleton /> : null}
                        {qris.url ? (
                          <div className="pay-qrisReticleFrame">
                            <span className="pay-reticleCorner pay-reticleCorner--tl" aria-hidden="true" />
                            <span className="pay-reticleCorner pay-reticleCorner--tr" aria-hidden="true" />
                            <span className="pay-reticleCorner pay-reticleCorner--bl" aria-hidden="true" />
                            <span className="pay-reticleCorner pay-reticleCorner--br" aria-hidden="true" />
                          <button
                            type="button"
                            className="pay-qrisZoomBtn"
                            aria-label="Perbesar QRIS pembayaran"
                            onClick={() => setIsZoomed(true)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setIsZoomed(true);
                              }
                            }}
                            style={{ display: qris.failed ? "none" : "block" }}
                          >
                            <img
                              src={qris.url}
                              alt="QRIS Pembayaran"
                              className="qris-img"
                              onLoad={() => dispatchQris({ type: "LOADED" })}
                              onError={(event) => {
                                event.target.style.display = "none";
                                dispatchQris({ type: "FAILED" });
                              }}
                            />
                          </button>
                        </div>
                        ) : null}

                        {!qris.failed && qris.url ? (
                          <div className="pay-qrisMobileActions">
                            <a
                              href={qris.url}
                              download="qris-pembayaran.png"
                              className="btn btn-primary btn-sm pay-qrisDownload"
                            >
                              <Download size={14} aria-hidden="true" />
                              <span>Simpan QRIS ke Galeri</span>
                            </a>
                            <p className="phone-qrGuide" role="note" aria-label="Panduan bayar dari HP yang sama">Di HP ini, buka aplikasi pembayaran dan pilih QRIS dari galeri.</p>
                            <div className="pay-qrisMobileGuide" role="note" aria-label="Panduan bayar dari HP yang sama">
                              <span className="pay-qrisGuideStep"><strong>1</strong> Unduh QR</span>
                              <span className="pay-qrisGuideSep" aria-hidden="true">→</span>
                              <span className="pay-qrisGuideStep"><strong>2</strong> Buka m-Banking / e-Wallet</span>
                              <span className="pay-qrisGuideSep" aria-hidden="true">→</span>
                              <span className="pay-qrisGuideStep"><strong>3</strong> Bayar dari Galeri</span>
                            </div>
                          </div>
                        ) : null}

                        {qris.failed ? (
                          <div className="hint subtle pay-qrisFailedHint">
                            <BannerGraphic name="imzaqi_mascot_sad" alwaysVisible height={44} className="pay-qrisFailedMascot" />
                            <span>Gagal memuat QRIS. Muat ulang halaman.</span>
                            <button
                              type="button"
                              className="btn btn-sm pay-qrisRefreshBtn"
                              onClick={() => window.location.reload()}
                            >
                              Coba Lagi
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div className="pay-qrisLocked">
                        <Phone size={24} />
                        <strong>{qrisLockTitle}</strong>
                        <p>{qrisLockDescription}</p>
                      </div>
                    )}
                  </div>

                  {isFreeOrder || qrisFootText ? (
                    <div className={`pay-stageFoot ${canShowQris && !isDynamicQris && !isFreeOrder ? "warning" : ""}`}>
                      {isFreeOrder ? "Promo 100% aktif - tidak ada pembayaran yang diperlukan." : qrisFootText}
                    </div>
                  ) : null}
                  {canShowQris && qris.notice && !isFreeOrder ? (
                    <div className={`hint subtle pay-stageNotice ${!isDynamicQris ? "is-warning" : ""}`}>{qris.notice}</div>
                  ) : null}
                </div>
              </div>
            </section>
          </div>

          {items.length > 0 ? (
            <aside className="card pad pay-card pay-orderDesktop reveal" style={{ transitionDelay: "120ms" }}>
              <div className="pay-orderHead">
                <div>
                  <div className="pay-orderKicker">Ringkasan pesanan</div>
                  <div className="pay-orderTitle">{itemCount} item</div>
                </div>
                {promoPercent ? <span className="pay-orderPromo">{promo?.code}</span> : null}
              </div>
              {renderOrderSummaryContent()}
            </aside>
          ) : null}
        </div>
      </section>

      <ConfirmPaymentModal
        open={showConfirmModal}
        total={total}
        items={items}
        isFree={isFreeOrder}
        onConfirm={() => {
          setShowConfirmModal(false);
          onConfirmPaid();
        }}
        onCancel={() => setShowConfirmModal(false)}
      />

      <OrderSuccessModal
        open={ok}
        isFree={isFreeOrder}
        orderCode={orderCode}
        statusUrl={statusUrl}
        adminWaUrl={adminWaUrl}
        isAcademicOrder={isAcademicOrder}
        onClose={() => nav(statusUrl)}
        onCopied={() => toast.success("ID pesanan disalin")}
      />

      <QRISZoomModal
        open={isZoomed}
        qrisUrl={qris.url}
        onClose={() => setIsZoomed(false)}
      />

    </div>
  );
}
