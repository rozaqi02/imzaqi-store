import { supabase } from "./supabaseClient";
import { orderStatusCsvLabel } from "./orderStatus";
import { normalizeProductRecord } from "./format";
import { getCatalogProductsCache, setCatalogProductsCache } from "./catalogCache";

const PUBLIC_CACHE_PREFIX = "imzaqi-public-cache:";
const publicCacheMemory = new Map();
/** In-flight product list fetches - prevents duplicate network on warm + Home mount */
const productsInflight = new Map();

// Header, catalog and promotional overlays often request the same public data
// within one frame. Explicit refreshes must still bypass pending cache reads.
const pendingReads = new Map();
function sharedRead(key, useCache, load) {
  if (!useCache) return load();
  if (!pendingReads.has(key)) {
    pendingReads.set(key, load().finally(() => pendingReads.delete(key)));
  }
  return pendingReads.get(key);
}

function safeStorage() {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function readPublicCache(key, ttlMs) {
  const now = Date.now();
  const memoryEntry = publicCacheMemory.get(key);
  if (memoryEntry && now - memoryEntry.at < ttlMs) return memoryEntry.data;

  const storage = safeStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(`${PUBLIC_CACHE_PREFIX}${key}`);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || now - Number(parsed.at || 0) >= ttlMs) return null;

    publicCacheMemory.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

function writePublicCache(key, data) {
  const entry = { at: Date.now(), data };
  publicCacheMemory.set(key, entry);

  const storage = safeStorage();
  if (!storage) return;

  try {
    storage.setItem(`${PUBLIC_CACHE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {}
}

export function clearPublicCache(key) {
  publicCacheMemory.delete(key);

  const storage = safeStorage();
  if (!storage) return;

  try {
    storage.removeItem(`${PUBLIC_CACHE_PREFIX}${key}`);
  } catch {}
}

export function invalidateTestimonialsCache() {
  clearPublicCache("testimonials:active");
  clearPublicCache("testimonials:all");
}

/** Drop product list / detail session caches after admin catalog writes. */
export function invalidateProductCaches() {
  const prefixes = ["products:", "product:"];
  for (const key of [...publicCacheMemory.keys()]) {
    if (prefixes.some((p) => key.startsWith(p))) publicCacheMemory.delete(key);
  }

  const storage = safeStorage();
  if (!storage) return;
  try {
    const toRemove = [];
    for (let i = 0; i < storage.length; i += 1) {
      const fullKey = storage.key(i);
      if (!fullKey || !fullKey.startsWith(PUBLIC_CACHE_PREFIX)) continue;
      const logical = fullKey.slice(PUBLIC_CACHE_PREFIX.length);
      if (prefixes.some((p) => logical.startsWith(p))) toRemove.push(fullKey);
    }
    toRemove.forEach((k) => storage.removeItem(k));
  } catch {}

  try {
    setCatalogProductsCache(null);
  } catch {}
}

function buildProductsSelect({ includeCategory = true, includeTimestamps = true, includeRestock = false } = {}) {
  const productFields = [
    "id",
    "slug",
    "name",
    "description",
    "icon_url",
    includeCategory ? "category" : null,
    "is_active",
    "sort_order",
    includeTimestamps ? "created_at" : null,
    includeTimestamps ? "updated_at" : null,
  ]
    .filter(Boolean)
    .join(",");

  const variantFields = [
    "id",
    "product_id",
    "name",
    "duration_label",
    "description",
    "price_idr",
    "guarantee_text",
    "is_active",
    "sort_order",
    "stock",
    "sold_count",
    "requires_buyer_email",
    includeRestock ? "restocked_at" : null,
    includeTimestamps ? "created_at" : null,
    includeTimestamps ? "updated_at" : null,
  ]
    .filter(Boolean)
    .join(",");

  return `${productFields},product_variants(${variantFields})`;
}

function normalizeProductsList(list) {
  return (Array.isArray(list) ? list : []).map((item) => normalizeProductRecord(item));
}

/**
 * Sync peek for first paint (hero backdrop, home shells).
 * Checks in-memory catalog cache, then session public cache.
 * @param {object} [opts]
 * @param {boolean} [opts.includeInactive=false]
 * @param {number} [opts.ttlMs=120000] generous TTL so revisit paints instantly
 * @returns {Array|null}
 */
export function peekCachedProducts({ includeInactive = false, ttlMs = 120000 } = {}) {
  if (!includeInactive) {
    const mem = getCatalogProductsCache();
    if (Array.isArray(mem) && mem.length) return mem;
  }
  const cacheKey = `products:v4:${includeInactive ? "all" : "active"}`;
  const cached = readPublicCache(cacheKey, ttlMs);
  if (cached) {
    const list = normalizeProductsList(cached);
    if (!includeInactive && list.length) setCatalogProductsCache(list);
    return list;
  }
  return null;
}

/**
 * @param {object} opts
 * @param {boolean} [opts.includeInactive=false]
 * @param {boolean} [opts.useCache] default: true for storefront (active-only); pass true + short ttlMs for admin SWR
 * @param {number} [opts.ttlMs=45000]
 */
export async function fetchProducts({ includeInactive = false, useCache = !includeInactive, ttlMs = 45000 } = {}) {
  const cacheKey = `products:v4:${includeInactive ? "all" : "active"}`;
  const cached = useCache ? readPublicCache(cacheKey, ttlMs) : null;
  if (cached) {
    const list = normalizeProductsList(cached);
    if (!includeInactive) setCatalogProductsCache(list);
    return list;
  }

  if (useCache && productsInflight.has(cacheKey)) {
    return productsInflight.get(cacheKey);
  }

  const request = (async () => {
    const attempts = [
      { includeCategory: true, includeTimestamps: true, includeRestock: true },
      { includeCategory: true, includeTimestamps: true },
      { includeCategory: false, includeTimestamps: true, includeRestock: true },
      { includeCategory: false, includeTimestamps: true },
      { includeCategory: true, includeTimestamps: false },
      { includeCategory: false, includeTimestamps: false },
    ];

    let data;
    let error;
    for (const attempt of attempts) {
      let q = supabase
        .from("products")
        .select(buildProductsSelect(attempt))
        .order("sort_order", { ascending: true })
        .order("sort_order", { foreignTable: "product_variants", ascending: true });

      if (!includeInactive) q = q.eq("is_active", true);

      // eslint-disable-next-line no-await-in-loop
      const res = await q;
      data = res.data;
      error = res.error;

      if (!error) break;

      const message = String(error?.message || "").toLowerCase();
      const schemaMismatch =
        message.includes("does not exist") ||
        message.includes("could not find") ||
        message.includes("unknown column") ||
        message.includes("category") ||
        message.includes("created_at") ||
        message.includes("updated_at");

      if (!schemaMismatch) break;
    }

    if (error) throw error;
    const result = normalizeProductsList(data || []);
    if (useCache) {
      writePublicCache(cacheKey, result);
      if (!includeInactive) setCatalogProductsCache(result);
    }
    return result;
  })();

  if (useCache) {
    productsInflight.set(cacheKey, request);
    try {
      return await request;
    } finally {
      productsInflight.delete(cacheKey);
    }
  }

  return request;
}

export async function fetchProductBySlug(slug, { includeInactive = false, useCache = !includeInactive, ttlMs = 45000 } = {}) {
  const cacheKey = `product:v3:${includeInactive ? "all" : "active"}:${slug}`;
  const cached = useCache ? readPublicCache(cacheKey, ttlMs) : null;
  if (cached) return normalizeProductRecord(cached);

  const attempts = [
    { includeCategory: true, includeTimestamps: true },
    { includeCategory: false, includeTimestamps: true },
    { includeCategory: true, includeTimestamps: false },
    { includeCategory: false, includeTimestamps: false },
  ];

  let data;
  let error;
  for (const attempt of attempts) {
    let q = supabase
      .from("products")
      .select(buildProductsSelect(attempt))
      .eq("slug", slug);

    if (!includeInactive) q = q.eq("is_active", true);

    q = q.order("sort_order", { foreignTable: "product_variants", ascending: true }).single();

    // eslint-disable-next-line no-await-in-loop
    const res = await q;
    data = res.data;
    error = res.error;

    if (!error) break;

    const message = String(error?.message || "").toLowerCase();
    const schemaMismatch =
      message.includes("does not exist") ||
      message.includes("could not find") ||
      message.includes("unknown column") ||
      message.includes("category") ||
      message.includes("created_at") ||
      message.includes("updated_at");

    if (!schemaMismatch) break;
  }

  if (error) throw error;
  const normalized = normalizeProductRecord(data);
  if (useCache && normalized) writePublicCache(cacheKey, normalized);
  return normalized;
}

export function peekActiveTestimonials() {
  return readPublicCache("testimonials:active", 45000);
}

export async function fetchTestimonials({ includeInactive = false, useCache = !includeInactive, ttlMs = 45000 } = {}) {
  const cacheKey = `testimonials:${includeInactive ? "all" : "active"}`;
  const cached = useCache ? readPublicCache(cacheKey, ttlMs) : null;
  if (cached) return cached;

  let q = supabase.from("testimonials").select("*")
    .order("sort_order", { ascending: true }).order("created_at", { ascending: false });
  if (!includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw error;
  const result = data || [];
  if (useCache) writePublicCache(cacheKey, result);
  return result;
}

export async function fetchSettings({ useCache = true, ttlMs = 30000 } = {}) {
  const cacheKey = "settings";
  const cached = useCache ? readPublicCache(cacheKey, ttlMs) : null;
  if (cached) return cached;

  return sharedRead(cacheKey, useCache, async () => {
    const { data, error } = await supabase.from("site_settings").select("key,value");
    if (error) throw error;
    const map = {};
    (data || []).forEach(r => { map[r.key] = r.value; });
    if (useCache) writePublicCache(cacheKey, map);
    return map;
  });
}

export async function upsertSetting(key, value) {
  const { error } = await supabase
    .from("site_settings")
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw error;
  clearPublicCache("settings");
}

export async function fetchPromoCodes() {
  const { data, error } = await supabase.from("promo_codes").select("code,percent,is_active,updated_at,expired_at,max_uses,used_count").order("updated_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchStorefrontSalesSummary() {
  const cacheKey = "storefront-sales-summary";
  const cached = readPublicCache(cacheKey, 30_000);
  if (cached) return cached;

  const { data, error } = await supabase.rpc("get_storefront_sales_summary");
  if (error) throw error;
  const summary = {
    totalOrderCount: data?.total_orders ?? null,
    topProducts: Array.isArray(data?.top_products) ? data.top_products : [],
  };
  writePublicCache(cacheKey, summary);
  return summary;
}

// Before migration 0012, the public counter excludes cancelled and expired orders.
export async function fetchLegacyOrderCount() {
  const { data, error } = await supabase.rpc("get_public_stats");
  return error ? null : data?.total_orders ?? null;
}

export async function fetchTopSellingData({ useCache = true, ttlMs = 30000 } = {}) {
  const cacheKey = "top-products-full-v3";
  const cached = useCache ? readPublicCache(cacheKey, ttlMs) : null;
  if (cached) return cached;

  const salesMap = {};
  const topIds = [];

  try {
    const { data: rpcData } = await supabase.rpc("get_top_products");
    (rpcData || []).forEach((x) => {
      const id = x.product_id || x.id;
      if (id) {
        topIds.push(id);
        salesMap[id] = Number(x.total_sold ?? x.sold ?? x.sold_count ?? 0);
      }
    });
  } catch {}

  const result = { topIds, salesMap };
  if (useCache) writePublicCache(cacheKey, result);
  return result;
}

export async function fetchTopSellingIds(options) {
  const { topIds } = await fetchTopSellingData(options);
  return topIds;
}

// New: Check stock availability for cart items
export async function checkStockAvailability(cartItems) {
  // Filter out items dengan variant_id null agar tidak crash di .in() query
  const validItems = cartItems.filter(item => item.variant_id != null);
  if (!validItems.length) return { isAvailable: true, outOfStock: [], insufficient: [], stockMap: {} };

  const variantIds = validItems.map(item => item.variant_id);
  
  const { data, error } = await supabase
    .from("product_variants")
    .select("id, name, stock, is_active")
    .in("id", variantIds);
  
  if (error) throw error;
  
  const stockMap = {};
  (data || []).forEach(variant => {
    stockMap[variant.id] = {
      name: variant.name,
      stock: variant.stock,
      is_active: variant.is_active
    };
  });
  
  const outOfStock = [];
  const insufficient = [];
  
  // Cek validItems saja - item dengan variant_id null dianggap valid (free item)
  validItems.forEach(item => {
    const variantStock = stockMap[item.variant_id];
    if (!variantStock || variantStock.is_active === false) {
      outOfStock.push(item);
    } else if (variantStock.stock != null && variantStock.stock !== "") {
      const stockNum = Number(variantStock.stock);
      if (Number.isFinite(stockNum) && stockNum <= 0) {
        outOfStock.push(item);
      } else if (Number.isFinite(stockNum) && stockNum < item.qty) {
        insufficient.push({
          ...item,
          availableStock: stockNum
        });
      }
    }
  });
  
  return {
    isAvailable: outOfStock.length === 0 && insufficient.length === 0,
    outOfStock,
    insufficient,
    stockMap
  };
}

// New: Update variant stock manually (for admin)
export async function updateVariantStock(variantId, newStock) {
  const { error } = await supabase
    .from("product_variants")
    .update({ stock: newStock, updated_at: new Date().toISOString() })
    .eq("id", variantId);
  
  if (error) throw error;
}

// Analytics: daily stats (dari tabel daily_stats)
export async function fetchDailyStats({ days = 30 } = {}) {
  const { data, error } = await supabase.rpc("get_daily_stats", { p_days: days });
  if (error) throw error;
  return (data || []).map((row) => ({
    date: row.stat_date,
    uniqueViews: Number(row.unique_views || 0),
    totalOrders: Number(row.total_orders || 0),
    revenueIdr: Number(row.revenue_idr || 0),
  }));
}

// Analytics: visitor stats (new vs returning)
export async function fetchVisitorStats({ days = 30 } = {}) {
  const { data, error } = await supabase.rpc("get_visitor_stats", { p_days: days });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    totalVisitors: Number(row?.total_visitors || 0),
    returningVisitors: Number(row?.returning_visitors || 0),
    newVisitors: Number(row?.new_visitors || 0),
  };
}

// Analytics: top pages
// Web Vitals are stored in page_views with path `/__vitals/{metric}` (see webVitalsReporter).
// Exclude those synthetic paths so the admin "Halaman Terpopuler" only shows real routes.
export async function fetchTopPages({ days = 30, limit = 10 } = {}) {
  // Request extra rows so after filtering vitals we can still fill `limit`.
  const fetchLimit = Math.max(limit * 3, 30);
  const { data, error } = await supabase.rpc("get_top_pages", {
    p_days: days,
    p_limit: fetchLimit,
  });
  if (error) throw error;
  return (data || [])
    .map((row) => ({
      path: row.path,
      viewCount: Number(row.view_count || 0),
    }))
    .filter((row) => {
      const path = String(row.path || "");
      return path && !path.startsWith("/__vitals");
    })
    .slice(0, limit);
}

// Track page view ke tabel page_views
export async function trackPageView({ visitorId, path, referrer } = {}) {
  if (!visitorId) return;
  const { error } = await supabase.from("page_views").insert({
    visitor_id: visitorId,
    path: path || null,
    referrer: referrer || null,
  });
  if (error) throw error;
}

// CSV Export helpers
export function csvEscapeValue(value) {
  const str = value == null ? "" : String(value);
  if (str.includes(";") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function formatCSVDate(dateStr) {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const pad = (num) => String(num).padStart(2, "0");
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    const seconds = pad(d.getSeconds());
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  } catch (e) {
    return dateStr;
  }
}

export function buildOrdersCSV(orders) {
  const headers = [
    "Kode Pesanan",
    "Tanggal Pembuatan",
    "Status",
    "WhatsApp Pelanggan",
    "Email Buyer",
    "Subtotal (IDR)",
    "Diskon (%)",
    "Total Bayar (IDR)",
    "Kode Promo",
    "Item Pesanan",
    "Catatan Pelanggan",
    "Catatan Admin"
  ];
  
  const rows = (orders || []).map((o) => {
    const itemsSummary = Array.isArray(o.items)
      ? o.items.map((it) => {
          const details = [it.variant_name, it.duration_label].filter(Boolean).join(" - ");
          return details 
            ? `${it.product_name || ""} (${details}) x${it.qty || 1}`
            : `${it.product_name || ""} x${it.qty || 1}`;
        }).join(" | ")
      : "";

    const statusLabel = orderStatusCsvLabel(o.status);
    const formattedDate = formatCSVDate(o.created_at);
    
    const formattedWhatsapp = o.customer_whatsapp 
      ? (o.customer_whatsapp.startsWith("0") || o.customer_whatsapp.startsWith("+") ? `'${o.customer_whatsapp}` : o.customer_whatsapp)
      : "";

    const buyerEmail =
      o.buyer_email ||
      (() => {
        const m = String(o.notes || "").match(/Email buyer:\s*([^\s\n\r]+)/i);
        return m ? m[1] : "";
      })();

    return [
      o.order_code,
      formattedDate,
      statusLabel,
      formattedWhatsapp,
      buyerEmail,
      o.subtotal_idr,
      o.discount_percent || 0,
      o.total_idr,
      o.promo_code || "",
      itemsSummary,
      o.notes || "",
      o.admin_note || "",
    ].map(csvEscapeValue).join(";");
  });
  
  return [headers.join(";"), ...rows].join("\n");
}

export function downloadCSV(csvString, filename) {
  const blob = new Blob(["\uFEFF" + csvString], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Analytics: cohort return (visitors who came back)
export async function fetchCohortReturn({ days = 7 } = {}) {
  try {
    const { data, error } = await supabase.rpc("get_cohort_return", { p_days: days });
    if (error) throw error;
    return Number(data || 0);
  } catch {
    return 0;
  }
}


// Catalog and detail select the same product and variant fields. Use the
// existing public cache lifetimes, never the unbounded in-memory preview.
export function peekStorefrontCatalog() {
  return {
    products: readPublicCache("products:v4:active", 45000),
    flashSales: readPublicCache("flash-sales:active", 30000),
  };
}

// Flash Sales

export async function fetchActiveFlashSales({ useCache = true, ttlMs = 30000 } = {}) {
  const cacheKey = "flash-sales:active";
  const cached = useCache ? readPublicCache(cacheKey, ttlMs) : null;
  if (cached) return cached;

  return sharedRead(cacheKey, useCache, async () => {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("flash_sales")
      .select("id,variant_id,discount_percent,starts_at,ends_at,is_active,created_at")
      .eq("is_active", true)
      .lte("starts_at", now)
      .gte("ends_at", now)
      .order("created_at", { ascending: false });

    if (error) throw error;
    const result = data || [];
    if (useCache) writePublicCache(cacheKey, result);
    return result;
  });
}

export async function fetchAllFlashSales() {
  const { data, error } = await supabase
    .from("flash_sales")
    .select("id,variant_id,discount_percent,starts_at,ends_at,is_active,created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function createFlashSale({ variant_id, discount_percent, starts_at, ends_at }) {
  const { data, error } = await supabase
    .from("flash_sales")
    .insert({ variant_id, discount_percent, starts_at, ends_at, is_active: true })
    .select("id")
    .single();

  if (error) throw error;
  clearPublicCache("flash-sales:active");
  return data;
}

export async function updateFlashSale(id, patch) {
  const { error } = await supabase
    .from("flash_sales")
    .update({ ...patch })
    .eq("id", id);

  if (error) throw error;
  clearPublicCache("flash-sales:active");
}

export async function deleteFlashSale(id) {
  const { error } = await supabase
    .from("flash_sales")
    .delete()
    .eq("id", id);

  if (error) throw error;
  clearPublicCache("flash-sales:active");
}
