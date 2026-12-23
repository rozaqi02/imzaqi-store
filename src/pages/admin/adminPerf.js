/**
 * Admin performance helpers - page sizes, select shapes, empty memo stubs.
 * Keep AdminDashboard lean; domain load flags live in the dashboard component.
 */

import { LIVE_ORDER_STATUSES } from "../../lib/orderStatus";

/** First page / load-more chunk - was 500 (too heavy). */
export const ORDERS_PAGE_SIZE = 40;

/** Supabase/PostgREST max single range batch size for full unlimited search pagination. */
export const ORDER_SEARCH_BATCH_SIZE = 1000;

/** Ambang stok menipis (selaras dengan storeInsights.js: 1–3 = tipis, 0 = habis). */
export const STOCK_LOW_MAX = 3;

export function isOutOfStock(stock) {
  if (stock == null || stock === "") return false;
  const n = Number(stock);
  return Number.isFinite(n) && n <= 0;
}

export function isThinStock(stock) {
  if (stock == null || stock === "") return false;
  const n = Number(stock);
  return Number.isFinite(n) && n > 0 && n <= STOCK_LOW_MAX;
}

export function isCriticalStock(stock) {
  return isOutOfStock(stock) || isThinStock(stock);
}

/** List row: includes notes/items + operational risk signals (late payment, referral). */
export const ORDER_SELECT_LIST =
  "id,order_code,created_at,status,items,subtotal_idr,discount_percent,total_idr,promo_code,customer_whatsapp,notes,admin_note,buyer_email,late_payment_report,verification_status,reservation_expires_at,payment_reported_at,referral_code";

/** Full row for detail drawer / notes / proof / verification metadata. */
export const ORDER_SELECT_DETAIL =
  "id,order_code,created_at,status,items,subtotal_idr,discount_percent,total_idr,promo_code,payment_proof_url,payment_reference,customer_whatsapp,notes,admin_note,buyer_email,late_payment_report,verification_status,reservation_expires_at,payment_reported_at,referral_code";

/** Fallback when newer columns are missing on older DBs. */
export const ORDER_SELECT_LIST_FALLBACK =
  "id,order_code,created_at,status,items,subtotal_idr,discount_percent,total_idr,promo_code,customer_whatsapp,buyer_email";

/** Short TTL for admin catalog (SWR-style session cache). */
export const ADMIN_PRODUCTS_CACHE_TTL_MS = 20_000;

/** Debounce window for "order baru" toasts under burst inserts. */
export const REALTIME_TOAST_DEBOUNCE_MS = 2_500;

export const EMPTY_ANALYTICS_SUMMARY = Object.freeze({
  revenueTotal: 0,
  revenueWindow: 0,
  todayRevenue: 0,
  todayOrders: 0,
  doneOrders: 0,
  pipelineValue: 0,
  discountTotal: 0,
  averageOrderValue: 0,
  trend: [],
  maxOrders: 1,
  maxRevenue: 1,
  statusMap: {},
  topProducts: [],
  categories: [],
  promoUsage: [],
  stockAlerts: [],
  conversionRatio: 0,
  activeProducts: 0,
  inactiveProducts: 0,
  activePromos: 0,
  activeTestimonials: 0,
});

export function liveStatusesArray() {
  return Array.from(LIVE_ORDER_STATUSES);
}

/**
 * Map UI order bucket → Supabase status filter.
 * null = no server filter (all).
 */
export function statusFilterForBucket(orderBucket) {
  if (!orderBucket || orderBucket === "all") return null;
  if (orderBucket === "attention") return { type: "in", values: liveStatusesArray() };
  if (orderBucket === "cancelled") return { type: "in", values: ["cancelled", "expired"] };
  return { type: "eq", value: orderBucket };
}
