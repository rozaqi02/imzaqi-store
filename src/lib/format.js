export function asVariantList(value) {
  return Array.isArray(value) ? value : [];
}

export function normalizeProductRecord(product) {
  if (!product || typeof product !== "object") return product;
  return { ...product, product_variants: asVariantList(product.product_variants) };
}

export function formatIDR(n) {
  const value = Number(n || 0);
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0,
  }).format(value).replace(/\s/g, "");
}

export function isKnownOutOfStock(variant) {
  if (variant?.stock == null || variant?.stock === "") return false;
  const stock = Number(variant.stock);
  return Number.isFinite(stock) && stock <= 0;
}

export function getVariantEffectivePrice(variant, flashSaleMap) {
  const base = Number(variant?.price_idr || 0);
  if (!Number.isFinite(base) || base <= 0) return 0;
  const discount = Number(
    flashSaleMap instanceof Map ? flashSaleMap.get(variant?.id) : 0
  );
  if (discount > 0) return Math.round(base * (1 - discount / 100));
  return base;
}

export function getCatalogPriceRange(variants, flashSaleMap) {
  const list = asVariantList(variants);
  const active = list.filter((variant) => variant?.is_active !== false);
  const sellable = active.filter((variant) => !isKnownOutOfStock(variant));
  const pool = (sellable.length ? sellable : active)
    .map((variant) => getVariantEffectivePrice(variant, flashSaleMap))
    .filter((value) => Number.isFinite(value) && value > 0);
  return {
    minPrice: pool.length ? Math.min(...pool) : 0,
    maxPrice: pool.length ? Math.max(...pool) : 0,
    inStockCount: sellable.length,
  };
}

export function formatGuaranteeLabel(text) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  if (/garansi/i.test(raw)) return raw;
  return `Garansi ${raw}`;
}

export function packDisplayName(variant, siblings = []) {
  const name = String(variant?.name || "").trim();
  const duration = String(variant?.duration_label || "").replace(/^durasi\s+/i, "").trim();
  if (!name) return duration || "";
  if (!duration) return name;
  if (name.toLowerCase().includes(duration.toLowerCase())) return name;
  const nameHasSpan = /\b(bulan(?:an)?|tahun(?:an)?|hari|jam|hidup|lifetime)\b/i.test(name);
  const durationHasSpan = /bulan(?:an)?|tahun(?:an)?|hari|jam|hidup|lifetime/i.test(duration);
  if (nameHasSpan && durationHasSpan) return name;
  const duplicate = asVariantList(siblings).filter((item) => String(item?.name || "").trim() === name).length > 1;
  if (!duplicate) return name;
  return `${name} · ${duration}`;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

export function formatTestimonialDate(isoDate) {
  if (!isoDate) return null;
  try {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(d);
  } catch {
    return null;
  }
}

export function toDateInputValue(isoDate) {
  if (!isoDate) return "";
  const raw = String(isoDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return year && month && day ? `${year}-${month}-${day}` : "";
}

export function dateInputToIso(dateStr) {
  const raw = String(dateStr || "").trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T12:00:00Z`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

// Order Status Timeline
export function getTimeline(status) {
  const value = String(status || "pending");
  if (value === "cancelled") {
    return [
      { key: "pending", label: "Order masuk", active: true, done: true },
      { key: "cancelled", label: "Dibatalkan", active: true, done: false },
    ];
  }
  const pastPending = value !== "pending";
  const isPaidReported = value === "paid_reported";
  const isProcessing = value === "processing";
  const isDone = value === "done";
  return [
    { key: "pending", label: "Order masuk", active: true, done: pastPending },
    {
      key: "paid_reported",
      label: "Menunggu verifikasi",
      active: isPaidReported || isProcessing || isDone,
      done: isProcessing || isDone,
    },
    {
      key: "processing",
      label: "Diproses",
      active: isProcessing || isDone,
      done: isDone,
    },
    { key: "done", label: "Selesai", active: isDone, done: isDone },
  ];
}

// Stock Classification
export function classifyStock(stock) {
  const s = Number(stock ?? 0);
  if (s <= 0) return "out";
  if (s <= 5) return "low";
  return "ok";
}

export function getStockWarningState(orderedQty, availableStock) {
  const qty = Number(orderedQty || 0);
  const stock = Number(availableStock ?? 0);
  if (stock === 0) return "out";
  if (stock < qty) return "insufficient";
  return "ok";
}

// Analytics
export function calcConversionRate(totalOrders, totalViews) {
  const orders = Number(totalOrders || 0);
  const views = Number(totalViews || 0);
  if (views === 0) return 0;
  return (orders / views) * 100;
}

export function formatCohortDisplay(cohortReturn, totalVisitors) {
  const ret = Number(cohortReturn || 0);
  const total = Number(totalVisitors || 0);
  if (total === 0) return { value: ret, percent: null };
  return { value: ret, percent: (ret / total) * 100 };
}

export function calcRevenueForecast(dailyStats) {
  if (!Array.isArray(dailyStats) || dailyStats.length < 7) return null;
  const n = dailyStats.length;
  const xs = dailyStats.map((_, i) => i);
  const ys = dailyStats.map((d) => Number(d.revenueIdr || 0));
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = ys.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((acc, x, i) => acc + x * ys[i], 0);
  const sumX2 = xs.reduce((acc, x) => acc + x * x, 0);
  const denom = n * sumX2 - sumX * sumX;
  const m = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const b = (sumY - m * sumX) / n;
  let forecast7d = 0;
  for (let i = 1; i <= 7; i++) {
    forecast7d += Math.max(0, m * (n + i - 1) + b);
  }
  const trend = Math.abs(m) < 100 ? "stable" : m > 0 ? "up" : "down";
  return { forecast7d: Math.round(forecast7d), trend };
}

// Catalog
export function summarizeCatalogCopy(text) {
  const lines = String(text || "")
    .split(/\r?\n+/)
    .map((line) =>
      line
        .trim()
        .replace(/^[-*•#>\s]+/, "")
        .replace(/\bpc\s*admin(?:\s*send\s*mail)?\b/gi, "kirim detail ke admin")
        .replace(/\s{2,}/g, " ")
        .trim()
    )
    .filter(Boolean);

  const chosen =
    lines.find((line) => !/^(note|nb|catatan)\s*[:-]/i.test(line)) || lines[0];

  if (!chosen) return "Pilih paket lalu lanjut ke checkout.";
  const formatted = chosen.charAt(0).toUpperCase() + chosen.slice(1);
  return formatted.length > 58 ? `${formatted.slice(0, 55).trimEnd()}...` : formatted;
}

export function formatCatalogPlanSummary(variants) {
  const active = asVariantList(variants).filter((variant) => variant && variant.is_active !== false);
  const types = detectAccountTypes(active)
    .map(({ label }) => label)
    .filter((label) => ["Private", "Sharing", "Family"].includes(label));
  const labels = [...new Set(active.map((variant) => String(variant.duration_label || "").trim().toLowerCase()))]
    .filter((label) => label && label !== "-");

  if (types.length && labels.length !== 1) return types.join(" / ");

  const durations = new Map();
  for (const label of labels) {
    const match = label.match(/^(\d+) (hari|bulan|tahun)$/);
    const key = match ? match[2] : label;
    if (!durations.has(key)) durations.set(key, []);
    if (match) durations.get(key).push(Number(match[1]));
  }
  const timing = [...durations.entries()].map(([unit, values]) => (
    values.length ? `${values.sort((a, b) => a - b).join(", ")} ${unit}` : unit
  ));
  return [types.join(" / "), ...timing.slice(0, 2)].filter(Boolean).join(" · ");
}

// Promo
export function mapPromoResult(rpcValue) {
  const v = Number(rpcValue);
  if (v === -4) return { ok: false, message: "Terlalu banyak percobaan kode promo. Coba lagi nanti.", percent: 0 };
  if (v === -3) return { ok: false, message: "Kuota kode promo sudah habis.", percent: 0 };
  if (v === -2) return { ok: false, message: "Kamu sudah pernah menggunakan kode promo ini.", percent: 0 };
  if (v === -1) return { ok: false, message: "Kode promo sudah kedaluwarsa.", percent: 0 };
  if (v === 0)  return { ok: false, message: "Kode tidak valid atau tidak aktif.", percent: 0 };
  if (v > 0)   return { ok: true, message: `Berhasil! Diskon ${v}% diterapkan.`, percent: v };
  return { ok: false, message: "Kode tidak valid.", percent: 0 };
}

export function calcRemainingQuota(promo) {
  if (promo?.max_uses == null) return null;
  return Math.max(0, Number(promo.max_uses) - Number(promo.used_count || 0));
}

export function isPromoExpired(promo) {
  if (!promo?.expired_at) return false;
  const raw = String(promo.expired_at).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const endOfDay = new Date(`${raw}T23:59:59.999`);
    return endOfDay < new Date();
  }
  return new Date(promo.expired_at) < new Date();
}

const ACCOUNT_TYPE_KEYWORDS = [
  { keyword: "private", label: "Private", color: "var(--accent)" },
  { keyword: "sharing", label: "Sharing", color: "var(--text)" },
  { keyword: "family", label: "Family", color: "var(--text)" },
  { keyword: "premium", label: "Premium", color: "var(--accent)" },
  { keyword: "student", label: "Student", color: "var(--accent)" },
  { keyword: "basic", label: "Basic", color: "var(--muted)" },
];

export function detectAccountTypes(variants) {
  const found = [];
  if (!variants || !variants.length) return found;
  ACCOUNT_TYPE_KEYWORDS.forEach(({ keyword, label, color }) => {
    if (
      (variants || []).some((v) => {
        const text = `${v?.account_type || ""} ${v?.type || ""} ${v?.name || ""}`.toLowerCase();
        return text.includes(keyword);
      })
    ) {
      found.push({ label, color });
    }
  });
  return found;
}

// WhatsApp Utilities
export function formatWhatsAppNumber(value) {
  const clean = String(value || '').replace(/[^\d+]/g, '');
  if (clean.startsWith('+62')) {
    const rest = clean.slice(3).replace(/\D/g, '');
    let formatted = '+62';
    if (rest.length > 0) formatted += ' ' + rest.slice(0, 3);
    if (rest.length > 3) formatted += '-' + rest.slice(3, 7);
    if (rest.length > 7) formatted += '-' + rest.slice(7, 12);
    return formatted;
  } else if (clean.startsWith('62')) {
    const rest = clean.slice(2).replace(/\D/g, '');
    let formatted = '+62';
    if (rest.length > 0) formatted += ' ' + rest.slice(0, 3);
    if (rest.length > 3) formatted += '-' + rest.slice(3, 7);
    if (rest.length > 7) formatted += '-' + rest.slice(7, 12);
    return formatted;
  } else {
    const rest = clean.replace(/\D/g, '');
    let formatted = '';
    if (rest.length > 0) formatted += rest.slice(0, 4);
    if (rest.length > 4) formatted += '-' + rest.slice(4, 8);
    if (rest.length > 8) formatted += '-' + rest.slice(8, 13);
    return formatted;
  }
}

export function normalizeWhatsApp(value) {
  let clean = String(value || '').replace(/[^\d+]/g, '');
  if (clean.startsWith('0')) clean = '+62' + clean.slice(1);
  if (clean.startsWith('8')) clean = '+62' + clean;
  if (clean.startsWith('62') && !clean.startsWith('+62')) clean = '+' + clean;
  return clean;
}

export function toWhatsAppDigits(value) {
  let clean = String(value || '').replace(/\D/g, '');
  if (clean.startsWith('0')) clean = '62' + clean.slice(1);
  if (clean.startsWith('8')) clean = '62' + clean;
  return clean;
}

export function validateWhatsApp(value) {
  if (!value) return { valid: false, message: 'Nomor WhatsApp wajib diisi' };
  const normalized = normalizeWhatsApp(value);
  if (normalized.length < 12) return { valid: false, message: 'Nomor terlalu pendek' };
  if (normalized.length > 16) return { valid: false, message: 'Nomor terlalu panjang' };
  const rawClean = String(value).replace(/[^\d]/g, '');
  const isValid = /^(0|8)\d{8,13}$/.test(rawClean) || /^(\+?62)8\d{8,13}$/.test(normalized);
  if (!isValid) return { valid: false, message: 'Format: 08xxx atau +62xxx' };
  return { valid: true, message: '' };
}

export function getProductIconTone(itemOrUrl) {
  if (!itemOrUrl) return '';
  const haystack = typeof itemOrUrl === 'string'
    ? itemOrUrl
    : [
        itemOrUrl.slug,
        itemOrUrl.product_slug,
        itemOrUrl.productSlug,
        itemOrUrl.name,
        itemOrUrl.product_name,
        itemOrUrl.productName,
        itemOrUrl.icon_url,
        itemOrUrl.product_icon_url,
        itemOrUrl.productIconUrl,
      ]
        .filter(Boolean)
        .join(' ');
  return /youtube/i.test(haystack) ? 'youtube' : '';
}

