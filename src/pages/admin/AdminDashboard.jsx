import React, {
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { X } from "lucide-react";

import ConfirmDialog from "../../components/ConfirmDialog";
import { checkAdminAccess } from "../../lib/adminAuth";
import { isFunnelBackendAvailable } from "../../lib/funnelAnalytics";
import {
  LIVE_ORDER_STATUSES,
  ORDER_STATUS_OPTIONS,
  prettyOrderStatus,
} from "../../lib/orderStatus";
import { AdminSidebar, AdminTopbar, AdminMobileNav } from "./components/AdminNav";
import OverviewPane from "./panes/OverviewPane";
import OrdersPane from "./panes/OrdersPane";
import ProductsPane from "./panes/ProductsPane";
import PromosPane from "./panes/PromosPane";
import TestimonialsPane from "./panes/TestimonialsPane";
import SettingsPane from "./panes/SettingsPane";
import MarketingPane from "./panes/MarketingPane";
import FlashSalePane from "./panes/FlashSalePane";
import { autoReleaseExpiredOrders } from "../../lib/orderExpiry";
import {
  ADMIN_PRODUCTS_CACHE_TTL_MS,
  ORDERS_PAGE_SIZE,
  ORDER_SEARCH_BATCH_SIZE,
  ORDER_SELECT_DETAIL,
  ORDER_SELECT_LIST,
  ORDER_SELECT_LIST_FALLBACK,
  REALTIME_TOAST_DEBOUNCE_MS,
  isCriticalStock,
  isOutOfStock,
  isThinStock,
  statusFilterForBucket,
} from "./adminPerf";
import {
  fetchAllOrdersForSearch,
  mergeOrdersById,
  orderMatchesAdminQuery,
  patchOrderInList,
} from "./adminOrderSearch";
import { ADMIN_TABS, ADMIN_TAB_ICONS, resolveValidAdminTab } from "./adminTabs";
import "../../css/pages/AdminUnified.css";

import { supabase } from "../../lib/supabaseClient";
import {
  fetchProducts,
  invalidateProductCaches,
  fetchPromoCodes,
  fetchSettings,
  fetchTestimonials,
  upsertSetting,
  fetchDailyStats,
  fetchVisitorStats,
  fetchTopPages,
  fetchCohortReturn,
  buildOrdersCSV,
  downloadCSV,
  fetchAllFlashSales,
  createFlashSale,
  updateFlashSale,
  deleteFlashSale,
  invalidateTestimonialsCache,
  fetchProfitSummary,
  fetchExpiringSubscriptions,
  markRenewalReminded,
  fetchVariantCosts,
  upsertVariantCost,
  fetchAdminAuditLogs,
  fetchAdminOrderCounts,
  fetchAdminCatalogSales,
  fetchFunnelSignals,
} from "../../lib/api";
import { formatIDR, slugify } from "../../lib/format";
import { usePageMeta } from "../../hooks/usePageMeta";
import { useToast } from "../../context/ToastContext";
import { copyToClipboard } from "../../utils/clipboard";
import { compressImage } from "../../utils/imageCompress";
import { playOrderAlertChime } from "../../utils/audioChime";
import { warn } from "../../lib/log";
import {
  notifyAdminNewOrder,
  requestAdminNotificationPermission,
} from "../../lib/adminNotify";
import {
  buildWhatsAppLink,
  formatAdminDate,
  formatDayLabel,
  getSafeOrderItems,
  normalizeWhatsApp,
  prettyCategory,
  toDateKeyWIB,
} from "./adminUtils";

const ALLOWED_CATEGORIES = new Set([
  "streaming",
  "music",
  "tools",
  "ai",
  "design",
  "learning",
  "academic",
  "other",
]);
const VALID_ORDER_BUCKETS = new Set(["all", "attention", "paid_reported", "done", "cancelled"]);
const BUCKET_ICONS = "product-icons";
const BUCKET_TESTIMONIALS = "testimonials";

const TABS_NEED_PRODUCTS = new Set([
  "overview",
  "products",
  "flashsale",
  "orders",
  "marketing",
  "testimonials",
  "settings",
]);
const TABS_NEED_FLASHSALE = new Set(["overview", "flashsale", "settings"]);
const TABS_NEED_ORDERS = new Set(["orders"]);

function isMissingOrderColumnError(error) {
  return /(notes|admin_note|payment_proof|reservation_expires_at|payment_reference|verification_status|late_payment_report|payment_reported_at|referral_code|does not exist|column|schema|42703)/i.test(
    String(error?.message || error?.code || "")
  );
}

const PROMO_FORM_EMPTY = { code: "", percent: "", expired_at: "", max_uses: "" };

export default function AdminDashboard() {
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const tab = resolveValidAdminTab(searchParams.get("tab"));
  const urlBucket = searchParams.get("bucket");
  const initialBucket = VALID_ORDER_BUCKETS.has(urlBucket) ? urlBucket : "all";

  usePageMeta({
    title: "Admin Dashboard",
    description: "Kelola pesanan, katalog produk, promo, testimoni, dan performa toko.",
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("imzaqi_admin_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("imzaqi_admin_sidebar_collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [msgIsError, setMsgIsError] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState("");
  const [adminEmail, setAdminEmail] = useState("");

  // Domain state
  const [products, setProducts] = useState([]);
  const [variantCosts, setVariantCosts] = useState({});
  const [orders, setOrders] = useState([]);
  const [adminNoteDrafts, setAdminNoteDrafts] = useState({});
  const [promos, setPromos] = useState([]);
  const [testimonials, setTestimonials] = useState([]);
  const [flashSales, setFlashSales] = useState([]);
  const [settings, setSettings] = useState({});
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLogsLoading, setAuditLogsLoading] = useState(false);

  // Analytics & business intelligence state (isolated from paginated Orders tab!)
  const [storePulse, setStorePulse] = useState({
    total_views: 0,
    today_views: 0,
    total_orders: 0,
    today_orders: 0,
  });
  const [analyticsWindow, setAnalyticsWindow] = useState("7d");
  const [dailyStats, setDailyStats] = useState([]);
  const [profitSummary, setProfitSummary] = useState(null);
  const [catalogSales, setCatalogSales] = useState({
    days: 7,
    topProducts: [],
    categories: [],
    promoUsage: [],
    source: "empty",
  });
  const [visitorStats, setVisitorStats] = useState({
    totalVisitors: 0,
    returningVisitors: 0,
    newVisitors: 0,
  });
  const [topPages, setTopPages] = useState([]);
  const [cohortReturn, setCohortReturn] = useState(0);
  const [funnelSummary, setFunnelSummary] = useState({ days: 7, steps: [] });
  const [funnelUnavailable, setFunnelUnavailable] = useState(false);
  const [funnelSignals, setFunnelSignals] = useState({
    days: 7,
    paymentFailed: 0,
    restockTotal: 0,
    restockByVariant: [],
  });
  const [expiringSubscriptions, setExpiringSubscriptions] = useState([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Orders UI state
  const [selectedOrderIds, setSelectedOrderIds] = useState(new Set());
  const [orderQuery, setOrderQuery] = useState("");
  const [orderBucket, setOrderBucketState] = useState(initialBucket);
  const [orderCatalogFilter, setOrderCatalogFilter] = useState("all");
  const [orderToolsOpen, setOrderToolsOpen] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState("");
  const [exportDateFrom, setExportDateFrom] = useState("");
  const [exportDateTo, setExportDateTo] = useState("");
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersLoadingMore, setOrdersLoadingMore] = useState(false);
  const [orderSearchingServer, setOrderSearchingServer] = useState(false);
  const [searchOrdersCorpus, setSearchOrdersCorpus] = useState(null);
  const [orderDbStats, setOrderDbStats] = useState({
    total: 0,
    live: 0,
    done: 0,
    cancelled: 0,
    paidReported: 0,
    latePayment: 0,
    byStatus: {},
    loaded: false,
  });

  // Products UI state
  const [visibleProductsCount, setVisibleProductsCount] = useState(20);
  const [productQuery, setProductQuery] = useState("");
  const [productStockFilter, setProductStockFilter] = useState("all");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [productForm, setProductForm] = useState(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    category: "streaming",
    description: "",
    icon_url: "",
    is_active: true,
  });
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [variantMode, setVariantMode] = useState("create");
  const [variantForm, setVariantForm] = useState({
    id: "",
    product_id: "",
    name: "",
    duration_label: "",
    duration_days: "",
    description: "",
    price_idr: 0,
    cost_idr: "",
    guarantee_text: "All full garansi",
    stock: 10,
    is_active: true,
    requires_buyer_email: false,
    sort_order: 100,
  });

  // Promos UI state
  const [promoBulk, setPromoBulk] = useState("");
  const [promoFormOpen, setPromoFormOpen] = useState(false);
  const [promoFormMode, setPromoFormMode] = useState("create");
  const [promoForm, setPromoForm] = useState(PROMO_FORM_EMPTY);
  const [promoQuery, setPromoQuery] = useState("");
  const [copiedCode, setCopiedCode] = useState("");
  const [promoDeleteTarget, setPromoDeleteTarget] = useState(null);

  // Settings UI state
  const [settingsWhatsApp, setSettingsWhatsApp] = useState("");
  const [settingsQrisBase, setSettingsQrisBase] = useState("");
  const [settingsQrisImageUrl, setSettingsQrisImageUrl] = useState("");
  const promotionDraftCache = useRef({});

  // Notifications & Dialog
  const [newOrderCount, setNewOrderCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem("imzaqi_admin_sound");
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const [confirmDialog, setConfirmDialog] = useState(null);

  // Domain load cache flags
  const loadedRef = useRef({
    settings: false,
    products: false,
    variantCosts: false,
    orders: false,
    analytics: false,
    promos: false,
    flashsale: false,
    testimonials: false,
    auditLogs: false,
  });
  const ordersBucketRef = useRef(orderBucket);
  const analyticsWindowLoadedRef = useRef(null);
  const realtimeToastAtRef = useRef(0);
  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  const deferredProductQuery = useDeferredValue(productQuery);
  const deferredOrderQuery = useDeferredValue(orderQuery);

  // Sync bucket state when URL changes via Back/Forward
  useEffect(() => {
    if (tab === "orders" && urlBucket && VALID_ORDER_BUCKETS.has(urlBucket) && urlBucket !== orderBucket) {
      setOrderBucketState(urlBucket);
    }
  }, [tab, urlBucket, orderBucket]);

  const setOrderBucket = useCallback(
    (nextBucket) => {
      const safe = VALID_ORDER_BUCKETS.has(nextBucket) ? nextBucket : "all";
      setOrderBucketState(safe);
      if (tab === "orders") {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set("tab", "orders");
            if (safe === "all") next.delete("bucket");
            else next.set("bucket", safe);
            return next;
          },
          { replace: true }
        );
      }
    },
    [setSearchParams, tab]
  );

  const navigateToTab = useCallback(
    (nextTabId, { bucket } = {}) => {
      const validTab = resolveValidAdminTab(nextTabId);
      if (validTab === "orders") setNewOrderCount(0);
      if (bucket && VALID_ORDER_BUCKETS.has(bucket)) {
        setOrderBucketState(bucket);
      }
      startTransition(() => {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          if (validTab === "overview") next.delete("tab");
          else next.set("tab", validTab);
          if (validTab === "orders" && bucket && bucket !== "all") {
            next.set("bucket", bucket);
          } else if (validTab !== "orders") {
            next.delete("bucket");
          }
          return next;
        });
      });
    },
    [setSearchParams]
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("imzaqi_admin_sound", next ? "1" : "0");
      } catch {}
      if (next) playOrderAlertChime();
      return next;
    });
  }, []);

  const syncOrderPatch = useCallback((orderId, patch) => {
    setOrders((prev) => patchOrderInList(prev || [], orderId, patch));
    if (ordersRef.current) {
      ordersRef.current = patchOrderInList(ordersRef.current, orderId, patch);
    }
    setSearchOrdersCorpus((prev) =>
      Array.isArray(prev) ? patchOrderInList(prev, orderId, patch) : prev
    );
  }, []);

  // Auth guard + admin body class
  useEffect(() => {
    checkAdminAccess().then((result) => {
      if (!result.ok) {
        nav(result.reason === "not_admin" ? "/admin?error=not_admin" : "/admin");
        return;
      }
      setAdminEmail(String(result.user?.email || ""));
    });
  }, [nav]);

  useEffect(() => {
    document.body.classList.add("is-admin");
    return () => document.body.classList.remove("is-admin");
  }, []);

  useEffect(() => {
    requestAdminNotificationPermission().catch(() => {});
  }, []);

  const waNumber = settings?.whatsapp?.number || "";
  const savedQrisBase = String(settings?.qris?.base_payload || "").trim();
  const envQrisBase = String(import.meta.env.VITE_QRIS_BASE || "").trim();
  const qrisModeLabel = savedQrisBase || envQrisBase ? "Auto aktif" : "Fallback statis";
  const qrisModeCopy = savedQrisBase
    ? "Base QR tersimpan di database."
    : envQrisBase
      ? "Base QR mengikuti env build."
      : "Base QR kosong. Checkout memakai QR statis.";

  useEffect(() => {
    setSettingsWhatsApp(waNumber);
  }, [waNumber]);

  useEffect(() => {
    const qris = settings?.qris || {};
    setSettingsQrisBase(String(qris.base_payload || ""));
    setSettingsQrisImageUrl(String(qris.image_url || ""));
  }, [settings?.qris]);

  function openConfirm({
    title,
    message,
    confirmLabel,
    danger,
    prompt = false,
    promptDefault = "",
    promptLabel = "Nilai",
    onConfirm,
  }) {
    setConfirmDialog({
      title,
      message,
      confirmLabel,
      danger,
      prompt,
      promptDefault,
      promptLabel,
      onConfirm: (value) => {
        setConfirmDialog(null);
        onConfirm(value);
      },
      onCancel: () => setConfirmDialog(null),
    });
  }

  async function logout() {
    await supabase.auth.signOut();
    nav("/admin");
  }

  // ── Data Fetchers ──
  async function fetchOrdersPage(offset = 0, { bucket = orderBucket, detail = false } = {}) {
    const end = offset + ORDERS_PAGE_SIZE - 1;
    const selectFull = detail ? ORDER_SELECT_DETAIL : ORDER_SELECT_LIST;
    const statusFilter = statusFilterForBucket(bucket);

    const applyStatus = (q) => {
      if (!statusFilter) return q;
      if (statusFilter.type === "in") return q.in("status", statusFilter.values);
      return q.eq("status", statusFilter.value);
    };

    let { data, error } = await applyStatus(
      supabase
        .from("orders")
        .select(selectFull)
        .order("created_at", { ascending: false })
        .range(offset, end)
    );

    if (error && isMissingOrderColumnError(error)) {
      ({ data, error } = await applyStatus(
        supabase
          .from("orders")
          .select(ORDER_SELECT_LIST_FALLBACK)
          .order("created_at", { ascending: false })
          .range(offset, end)
      ));
    }

    if (error) throw error;
    const rows = data || [];
    return { rows, hasMore: rows.length === ORDERS_PAGE_SIZE };
  }

  async function fetchOrderDetail(orderId) {
    if (!orderId) return null;
    let { data, error } = await supabase
      .from("orders")
      .select(ORDER_SELECT_DETAIL)
      .eq("id", orderId)
      .maybeSingle();
    if (error && isMissingOrderColumnError(error)) {
      ({ data, error } = await supabase
        .from("orders")
        .select(ORDER_SELECT_LIST_FALLBACK)
        .eq("id", orderId)
        .maybeSingle());
    }
    if (error) throw error;
    return data;
  }

  async function fetchOrderDbStats() {
    try {
      const next = await fetchAdminOrderCounts(ORDER_STATUS_OPTIONS.map((o) => o.value));
      setOrderDbStats(next);
      return next;
    } catch (error) {
      warn("Gagal memuat orderDbStats", error);
      return null;
    }
  }

  async function fetchStorePulse() {
    try {
      const { data: stats, error } = await supabase.rpc("get_public_stats");
      if (!error && stats) {
        return {
          total_views: Number(stats.total_views || 0),
          today_views: Number(stats.today_views || 0),
          total_orders: Number(stats.total_orders || 0),
          today_orders: Number(stats.today_orders || 0),
        };
      }
    } catch (error) {
      warn("Gagal memuat get_public_stats", error);
    }

    try {
      const { data, error } = await supabase
        .from("site_stats")
        .select("total_views,today_views,last_date")
        .maybeSingle();
      if (!error && data) {
        return {
          total_views: Number(data.total_views || 0),
          today_views: Number(data.today_views || 0),
          total_orders: 0,
          today_orders: 0,
        };
      }
    } catch (error) {
      warn("Gagal memuat site_stats", error);
    }

    return { total_views: 0, today_views: 0, total_orders: 0, today_orders: 0 };
  }

  async function loadOrdersAndPulse({ append = false, bucket = orderBucket } = {}) {
    const offset = append ? ordersRef.current?.length || 0 : 0;
    const [{ rows, hasMore }, nextPulse] = await Promise.all([
      fetchOrdersPage(offset, { bucket }),
      fetchStorePulse(),
      append ? Promise.resolve(null) : fetchOrderDbStats(),
    ]);
    setOrders((prev) => (append ? [...(prev || []), ...rows] : rows));
    setOrdersHasMore(hasMore);
    setStorePulse(nextPulse);
    setLastSyncedAt(new Date().toISOString());
    loadedRef.current.orders = true;
    ordersBucketRef.current = bucket;
    return append ? [...(ordersRef.current || []), ...rows] : rows;
  }

  async function loadMoreOrders() {
    if (ordersLoadingMore || !ordersHasMore) return;
    setOrdersLoadingMore(true);
    try {
      await loadOrdersAndPulse({ append: true, bucket: orderBucket });
      toast.success("Pesanan lama dimuat", { duration: 1400 });
    } catch (e) {
      toast.error("Gagal memuat pesanan lama");
      setMsg(e?.message || String(e));
      setMsgIsError(true);
    } finally {
      setOrdersLoadingMore(false);
    }
  }

  async function refreshProducts({ force = false } = {}) {
    const [nextProducts, nextCosts] = await Promise.all([
      fetchProducts({
        includeInactive: true,
        useCache: !force,
        ttlMs: ADMIN_PRODUCTS_CACHE_TTL_MS,
      }),
      loadedRef.current.variantCosts && !force
        ? Promise.resolve(variantCosts)
        : fetchVariantCosts(),
    ]);
    setProducts(nextProducts);
    setVariantCosts(nextCosts || {});
    loadedRef.current.products = true;
    loadedRef.current.variantCosts = true;
    return nextProducts;
  }

  async function refreshOrders({ force = false, resetSearch = false } = {}) {
    if (resetSearch) setSearchOrdersCorpus(null);
    if (!force && loadedRef.current.orders && ordersBucketRef.current === orderBucket) {
      return ordersRef.current;
    }
    autoReleaseExpiredOrders().catch(() => {});
    return loadOrdersAndPulse({ append: false, bucket: orderBucket });
  }

  async function refreshAuditLogs() {
    setAuditLogsLoading(true);
    try {
      const rows = await fetchAdminAuditLogs({ limit: 40 });
      setAuditLogs(rows);
      loadedRef.current.auditLogs = true;
    } finally {
      setAuditLogsLoading(false);
    }
  }

  async function refreshAnalytics(days) {
    setAnalyticsLoading(true);
    try {
      const [
        dailyResult,
        profitResult,
        catalogSalesResult,
        visitorResult,
        pagesResult,
        cohortResult,
        funnelResult,
        funnelSignalsResult,
        expiringResult,
        pulseResult,
      ] = await Promise.allSettled([
        fetchDailyStats({ days }),
        fetchProfitSummary({ days }),
        fetchAdminCatalogSales({ days }),
        fetchVisitorStats({ days }),
        fetchTopPages({ days, limit: 10 }),
        fetchCohortReturn({ days }), // Synced to the same window as visitorStats!
        isFunnelBackendAvailable()
          ? supabase.rpc("get_funnel_summary", { p_days: days })
          : Promise.resolve({ data: null, error: null, skipped: true }),
        fetchFunnelSignals({ days }),
        fetchExpiringSubscriptions({ withinDays: 3 }),
        fetchStorePulse(),
      ]);

      if (dailyResult.status === "fulfilled") setDailyStats(dailyResult.value);
      if (profitResult.status === "fulfilled") setProfitSummary(profitResult.value);
      if (catalogSalesResult.status === "fulfilled") setCatalogSales(catalogSalesResult.value);
      if (visitorResult.status === "fulfilled") setVisitorStats(visitorResult.value);
      if (pagesResult.status === "fulfilled") setTopPages(pagesResult.value);
      if (cohortResult.status === "fulfilled") setCohortReturn(cohortResult.value);
      if (funnelSignalsResult.status === "fulfilled") setFunnelSignals(funnelSignalsResult.value);
      if (expiringResult.status === "fulfilled") setExpiringSubscriptions(expiringResult.value);
      if (pulseResult.status === "fulfilled") setStorePulse(pulseResult.value);

      if (funnelResult.status === "fulfilled" && funnelResult.value?.skipped) {
        setFunnelUnavailable(true);
      } else if (funnelResult.status === "fulfilled" && !funnelResult.value?.error) {
        setFunnelSummary(funnelResult.value.data || { days, steps: [] });
        setFunnelUnavailable(false);
      } else {
        setFunnelUnavailable(true);
      }

      loadedRef.current.analytics = true;
      analyticsWindowLoadedRef.current = days === 30 ? "30d" : "7d";
    } catch (e) {
      warn("Gagal memuat analitik:", e);
    } finally {
      setAnalyticsLoading(false);
    }
  }

  async function ensureTabData(tabId, { force = false } = {}) {
    const tasks = [];

    if (!loadedRef.current.settings || force) {
      tasks.push(
        fetchSettings({ useCache: !force, ttlMs: 30_000 }).then((s) => {
          setSettings(s);
          loadedRef.current.settings = true;
        })
      );
    }

    if (TABS_NEED_PRODUCTS.has(tabId) && (!loadedRef.current.products || force)) {
      tasks.push(refreshProducts({ force }));
    }

    if (TABS_NEED_ORDERS.has(tabId) && (!loadedRef.current.orders || force || ordersBucketRef.current !== orderBucket)) {
      tasks.push(refreshOrders({ force: force || ordersBucketRef.current !== orderBucket }));
    } else if (!orderDbStats.loaded || force) {
      tasks.push(fetchOrderDbStats());
    }

    if (tabId === "overview" && (!loadedRef.current.analytics || force)) {
      const days = analyticsWindow === "30d" ? 30 : 7;
      tasks.push(refreshAnalytics(days));
    }

    if (tabId === "promos" && (!loadedRef.current.promos || force)) {
      tasks.push(
        fetchPromoCodes().then((pr) => {
          setPromos(pr);
          loadedRef.current.promos = true;
        })
      );
    }

    if (TABS_NEED_FLASHSALE.has(tabId) && (!loadedRef.current.flashsale || force)) {
      tasks.push(
        fetchAllFlashSales()
          .catch(() => [])
          .then((fs) => {
            setFlashSales(fs);
            loadedRef.current.flashsale = true;
          })
      );
    }

    // Load testimonials on testimonials tab OR lazily on overview for moderation badge
    if ((tabId === "testimonials" || tabId === "overview") && (!loadedRef.current.testimonials || force)) {
      tasks.push(
        fetchTestimonials({ includeInactive: true, useCache: !force, ttlMs: ADMIN_PRODUCTS_CACHE_TTL_MS })
          .then((t) => {
            setTestimonials(t);
            loadedRef.current.testimonials = true;
          })
          .catch(() => {})
      );
    }

    if (tabId === "settings" && (!loadedRef.current.auditLogs || force)) {
      tasks.push(refreshAuditLogs());
    }

    if (tasks.length) {
      await Promise.all(tasks);
      setLastSyncedAt(new Date().toISOString());
    }
  }

  async function refreshAll() {
    setMsg("");
    setMsgIsError(false);
    const tid = toast.loading("Menyelaraskan dashboard...");
    try {
      setLoading(true);
      loadedRef.current = {
        settings: false,
        products: false,
        variantCosts: false,
        orders: false,
        analytics: false,
        promos: false,
        flashsale: false,
        testimonials: false,
        auditLogs: false,
      };
      invalidateProductCaches();
      await ensureTabData(tab, { force: true });
      toast.remove(tid);
      toast.success("Dashboard diperbarui", { duration: 1500 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal memuat data admin");
      setMsg(e?.message || String(e));
      setMsgIsError(true);
    } finally {
      setLoading(false);
    }
  }

  // Bootstrap + lazy tab data
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const isCold = !loadedRef.current.settings && !lastSyncedAt;
      if (isCold) setLoading(true);
      try {
        await ensureTabData(tab);
      } catch (e) {
        if (!cancelled) {
          if (isCold) {
            toast.error("Gagal memuat data admin");
            setMsg(e?.message || String(e));
            setMsgIsError(true);
          } else {
            warn("ensureTabData:", e);
          }
        }
      } finally {
        if (!cancelled && isCold) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Server-side re-query when order status bucket changes
  useEffect(() => {
    if (!loadedRef.current.orders) return;
    if (ordersBucketRef.current === orderBucket) return;
    let cancelled = false;
    (async () => {
      try {
        setOrdersLoadingMore(true);
        await loadOrdersAndPulse({ append: false, bucket: orderBucket });
      } catch (e) {
        if (!cancelled) {
          toast.error("Gagal filter pesanan");
          warn(e);
        }
      } finally {
        if (!cancelled) setOrdersLoadingMore(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderBucket]);

  // Re-fetch analytics when period toggle changes
  useEffect(() => {
    if (tab !== "overview") return;
    if (!loadedRef.current.analytics) return;
    if (analyticsWindowLoadedRef.current === analyticsWindow) return;
    refreshAnalytics(analyticsWindow === "30d" ? 30 : 7);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyticsWindow, tab]);

  // Full-DB search corpus loader
  useEffect(() => {
    const q = String(deferredOrderQuery || "").trim();
    if (!q || searchOrdersCorpus !== null) return;

    let active = true;
    const timer = setTimeout(async () => {
      setOrderSearchingServer(true);
      try {
        const allRows = await fetchAllOrdersForSearch({
          batchSize: ORDER_SEARCH_BATCH_SIZE,
          isCancelled: () => !active,
          onBatch: (accumulated) => {
            if (active) setSearchOrdersCorpus(accumulated);
          },
          fetchBatch: async (from, to) => {
            let { data, error } = await supabase
              .from("orders")
              .select(ORDER_SELECT_LIST)
              .order("created_at", { ascending: false })
              .range(from, to);

            if (error && isMissingOrderColumnError(error)) {
              ({ data, error } = await supabase
                .from("orders")
                .select(ORDER_SELECT_LIST_FALLBACK)
                .order("created_at", { ascending: false })
                .range(from, to));
            }
            if (error) throw error;
            return data || [];
          },
        });
        if (active) setSearchOrdersCorpus(allRows);
      } catch (err) {
        warn("Gagal pencarian penuh pesanan:", err);
      } finally {
        if (active) setOrderSearchingServer(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [deferredOrderQuery, searchOrdersCorpus]);

  const allKnownOrders = useMemo(
    () => (Array.isArray(searchOrdersCorpus) ? mergeOrdersById(orders, searchOrdersCorpus) : orders || []),
    [orders, searchOrdersCorpus]
  );

  // Hydrate detail fields when opening an order modal
  useEffect(() => {
    if (!activeOrderId) return;
    const existing = allKnownOrders.find((o) => o.id === activeOrderId);
    if (existing?.payment_proof_url !== undefined && existing?.notes !== undefined) return;
    let cancelled = false;
    fetchOrderDetail(activeOrderId)
      .then((row) => {
        if (cancelled || !row) return;
        syncOrderPatch(row.id, row);
      })
      .catch((e) => warn("fetchOrderDetail:", e));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrderId]);

  useEffect(() => {
    if (!selectedProductId) return;
    if (!products?.length || !products.some((p) => p.id === selectedProductId)) {
      setSelectedProductId("");
    }
  }, [products, selectedProductId]);

  useEffect(() => {
    setAdminNoteDrafts((prev) => {
      const next = { ...(prev || {}) };
      allKnownOrders.forEach((order) => {
        const serverNote = String(order.admin_note || "");
        const draft = prev?.[order.id];
        next[order.id] = draft === undefined || draft === serverNote ? serverNote : draft;
      });
      return next;
    });
  }, [allKnownOrders]);

  // Realtime subscription for orders
  useEffect(() => {
    const channel = supabase
      .channel("admin-orders-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "orders" },
        (payload) => {
          const newOrder = payload.new;
          if (!newOrder?.id) return;
          if (loadedRef.current.orders) {
            setOrders((prev) =>
              (prev || []).some((o) => o.id === newOrder.id) ? prev : [newOrder, ...(prev || [])]
            );
          }
          setSearchOrdersCorpus((prev) =>
            !Array.isArray(prev) || prev.some((o) => o.id === newOrder.id)
              ? prev
              : [newOrder, ...prev]
          );
          setNewOrderCount((prev) => prev + 1);
          setStorePulse((prev) => ({
            ...prev,
            today_orders: Number(prev.today_orders || 0) + 1,
            total_orders: Number(prev.total_orders || 0) + 1,
          }));
          setOrderDbStats((prev) => {
            if (!prev.loaded) return prev;
            const status = String(newOrder.status || "pending");
            const byStatus = {
              ...prev.byStatus,
              [status]: Number(prev.byStatus[status] || 0) + 1,
            };
            const liveDelta = LIVE_ORDER_STATUSES.has(status) ? 1 : 0;
            return {
              ...prev,
              total: prev.total + 1,
              live: prev.live + liveDelta,
              done: status === "done" ? prev.done + 1 : prev.done,
              cancelled:
                status === "cancelled" || status === "expired"
                  ? prev.cancelled + 1
                  : prev.cancelled,
              paidReported: status === "paid_reported" ? prev.paidReported + 1 : prev.paidReported,
              byStatus,
            };
          });
          if (soundEnabledRef.current) playOrderAlertChime();
          notifyAdminNewOrder(newOrder, waNumber);
          const now = Date.now();
          if (now - realtimeToastAtRef.current >= REALTIME_TOAST_DEBOUNCE_MS) {
            realtimeToastAtRef.current = now;
            toast.success(`Pesanan baru: ${newOrder.order_code || "-"}`, { duration: 4000 });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders" },
        (payload) => {
          const updated = payload.new;
          if (!updated?.id || !loadedRef.current.orders) return;
          syncOrderPatch(updated.id, updated);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waNumber]);

  // ── Derived Catalog & Stock Data (accurate, with product_name!) ──
  const allVariantsWithProduct = useMemo(() => {
    return (products || []).flatMap((product) =>
      (product.product_variants || []).map((v) => ({
        ...v,
        product_name: product.name || "Produk",
        product_category: product.category || "other",
      }))
    );
  }, [products]);

  const allVariants = useMemo(
    () => (products || []).flatMap((product) => product.product_variants || []),
    [products]
  );

  const criticalStockProductIds = useMemo(() => {
    const ids = new Set();
    for (const product of products || []) {
      if ((product.product_variants || []).some((v) => v?.is_active && isCriticalStock(v?.stock))) {
        ids.add(product.id);
      }
    }
    return ids;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = String(deferredProductQuery || "").trim().toLowerCase();
    let list = products || [];
    if (productStockFilter === "low") {
      list = list.filter((p) => criticalStockProductIds.has(p.id));
    }
    if (!q) return list;
    return list.filter((p) => {
      const name = String(p.name || "").toLowerCase();
      const slug = String(p.slug || "").toLowerCase();
      return name.includes(q) || slug.includes(q);
    });
  }, [criticalStockProductIds, deferredProductQuery, productStockFilter, products]);

  const selectedProduct = useMemo(
    () => (products || []).find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const selectedVariants = useMemo(
    () =>
      (selectedProduct?.product_variants || [])
        .slice()
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [selectedProduct]
  );

  useEffect(() => {
    if (!selectedProduct) {
      setProductForm(null);
      return;
    }
    setProductForm({
      id: selectedProduct.id,
      name: selectedProduct.name || "",
      slug: selectedProduct.slug || "",
      category: selectedProduct.category || "other",
      description: selectedProduct.description || "",
      icon_url: selectedProduct.icon_url || "",
      is_active: !!selectedProduct.is_active,
      sort_order: Number.isFinite(selectedProduct.sort_order) ? selectedProduct.sort_order : 100,
    });
  }, [selectedProduct]);

  const nextProductSortOrder = useMemo(() => {
    const highest = (products || []).reduce((max, item) => {
      const value = Number(item?.sort_order);
      return Number.isFinite(value) ? Math.max(max, value) : max;
    }, 0);
    return highest + 10;
  }, [products]);

  const nextVariantSortOrder = useMemo(() => {
    const highest = (selectedVariants || []).reduce((max, item) => {
      const value = Number(item?.sort_order);
      return Number.isFinite(value) ? Math.max(max, value) : max;
    }, 0);
    return highest + 10;
  }, [selectedVariants]);

  const flashVariantOptions = useMemo(
    () =>
      (products || []).flatMap((product) =>
        (product.product_variants || [])
          .filter((variant) => variant.is_active)
          .map((variant) => ({
            value: variant.id,
            label: product.name,
            icon: product.icon_url,
            description: [variant.name, variant.duration_label].filter(Boolean).join(" · "),
            meta: formatIDR(variant.price_idr),
            searchText: String(variant.price_idr),
            status:
              variant.stock == null || variant.stock === ""
                ? "Stok belum diisi"
                : Number(variant.stock) <= 0
                  ? "Stok habis"
                  : `Stok ${variant.stock}`,
            statusTone: variant.stock != null && Number(variant.stock) <= 0 ? "muted" : "",
          }))
      ),
    [products]
  );

  // ── 100% Accurate Windowed Analytics Summary (Zero 40-row pagination / bucket drift!) ──
  const analyticsDays = analyticsWindow === "30d" ? 30 : 7;

  const analyticsSummary = useMemo(() => {
    const activeCriticalVariants = allVariantsWithProduct
      .filter((v) => v?.is_active && isCriticalStock(v?.stock))
      .sort((a, b) => Number(a?.stock || 0) - Number(b?.stock || 0));

    const outOfStockCount = activeCriticalVariants.filter((v) => isOutOfStock(v?.stock)).length;
    const lowStockCount = activeCriticalVariants.filter((v) => isThinStock(v?.stock)).length;
    const stockAlertTotal = activeCriticalVariants.length;

    const now = new Date();
    const todayKey = toDateKeyWIB(now);

    const trendMap = new Map();
    for (let offset = analyticsDays - 1; offset >= 0; offset -= 1) {
      const day = new Date(now);
      day.setDate(day.getDate() - offset);
      const key = toDateKeyWIB(day);
      trendMap.set(key, { key, label: formatDayLabel(day), orders: 0, revenue: 0, views: 0 });
    }

    const dailyRows = Array.isArray(dailyStats) ? dailyStats : [];
    let ordersWindow = 0;
    let revenueFromDaily = 0;
    let todayRevenue = 0;
    let todayOrders = Number(storePulse.today_orders || 0);

    dailyRows.forEach((row) => {
      const key = toDateKeyWIB(row.date);
      const rev = Number(row.revenueIdr || 0);
      const ord = Number(row.totalOrders || 0);
      const vw = Number(row.uniqueViews || 0);
      ordersWindow += ord;
      revenueFromDaily += rev;
      if (key === todayKey) {
        todayRevenue = Math.max(todayRevenue, rev);
        todayOrders = Math.max(todayOrders, ord);
      }
      if (trendMap.has(key)) {
        const point = trendMap.get(key);
        point.orders = ord;
        point.revenue = rev;
        point.views = vw;
      }
    });

    // Profit & done orders strictly within the same window from get_profit_summary
    const profitRows = Array.isArray(profitSummary) ? profitSummary : null;
    const profitAvailable = Boolean(profitRows && profitRows.length > 0);
    let revenueFromProfit = 0;
    let costWindow = 0;
    let profitWindow = 0;
    let doneOrdersWindow = 0;

    if (profitAvailable) {
      profitRows.forEach((row) => {
        const key = toDateKeyWIB(row.date);
        const rev = Number(row.revenueIdr || 0);
        revenueFromProfit += rev;
        costWindow += Number(row.costIdr || 0);
        profitWindow += Number(row.profitIdr || 0);
        doneOrdersWindow += Number(row.doneOrders || 0);
        if (key === todayKey) {
          todayRevenue = Math.max(todayRevenue, rev);
        }
      });
    }

    const revenueWindow = profitAvailable ? revenueFromProfit : revenueFromDaily;
    const marginPercent =
      revenueWindow > 0 && costWindow > 0 ? ((revenueWindow - costWindow) / revenueWindow) * 100 : 0;

    // Accurate windowed AOV: revenue in window / done orders in SAME window
    const effectiveDoneCount = profitAvailable ? doneOrdersWindow : ordersWindow;
    const averageOrderValue = effectiveDoneCount > 0 ? revenueWindow / effectiveDoneCount : 0;

    // Accurate windowed Conversion: orders in window / unique visitors in SAME window
    const visitorsDenominator = Number(visitorStats.totalVisitors || 0);
    const conversionRatio =
      visitorsDenominator > 0 ? Math.min(100, (ordersWindow / visitorsDenominator) * 100) : 0;

    // Windowed Top Products, Categories & Promo Usage from order_items RPC (not paginated orders!)
    const productCatById = new Map((products || []).map((p) => [p.id, p.category || "other"]));
    let categories = Array.isArray(catalogSales.categories) ? catalogSales.categories : [];
    if (!categories.length && Array.isArray(catalogSales.topProducts) && catalogSales.topProducts.length) {
      const catAcc = new Map();
      for (const tp of catalogSales.topProducts) {
        const catKey = tp.product_id ? productCatById.get(tp.product_id) || "other" : "other";
        const prev = catAcc.get(catKey) || { category: catKey, quantity: 0, revenue: 0 };
        prev.quantity += Number(tp.quantity || 0);
        prev.revenue += Number(tp.revenue || 0);
        catAcc.set(catKey, prev);
      }
      categories = Array.from(catAcc.values()).sort((a, b) => b.revenue - a.revenue);
    }

    const trend = Array.from(trendMap.values());
    const maxOrders = Math.max(1, ...trend.map((p) => p.orders));
    const maxRevenue = Math.max(1, ...trend.map((p) => p.revenue));

    return {
      revenueWindow,
      costWindow,
      profitWindow,
      profitAvailable,
      marginPercent,
      todayRevenue,
      todayOrders,
      ordersWindow,
      doneOrdersWindow: effectiveDoneCount,
      averageOrderValue,
      conversionRatio,
      trend,
      maxOrders,
      maxRevenue,
      topProducts: Array.isArray(catalogSales.topProducts) ? catalogSales.topProducts : [],
      categories,
      promoUsage: Array.isArray(catalogSales.promoUsage) ? catalogSales.promoUsage : [],
      stockAlerts: activeCriticalVariants.slice(0, 8),
      stockAlertTotal,
      outOfStockCount,
      lowStockCount,
      activeTestimonials: (testimonials || []).filter((t) => t.is_active).length,
      pendingTestimonials: (testimonials || []).filter((t) => !t.is_active).length,
    };
  }, [
    allVariantsWithProduct,
    analyticsDays,
    catalogSales,
    dailyStats,
    products,
    profitSummary,
    storePulse.today_orders,
    testimonials,
    visitorStats.totalVisitors,
  ]);

  const orderStats = useMemo(() => {
    if (orderDbStats.loaded) {
      return {
        total: orderDbStats.total,
        live: orderDbStats.live,
        done: orderDbStats.done,
        cancelled: orderDbStats.cancelled,
        paidReported: orderDbStats.paidReported,
        latePayment: orderDbStats.latePayment || 0,
        byStatus: orderDbStats.byStatus || {},
      };
    }
    const byStatus = {};
    let latePayment = 0;
    for (const order of orders || []) {
      const key = String(order.status || "pending");
      byStatus[key] = (byStatus[key] || 0) + 1;
      if (order.late_payment_report && LIVE_ORDER_STATUSES.has(key)) latePayment += 1;
    }
    return {
      total: orders.length,
      live: orders.filter((o) => LIVE_ORDER_STATUSES.has(String(o.status || "pending"))).length,
      done: byStatus.done || 0,
      cancelled: (byStatus.cancelled || 0) + (byStatus.expired || 0),
      paidReported: byStatus.paid_reported || 0,
      latePayment,
      byStatus,
    };
  }, [orderDbStats, orders]);

  // ── Orders Filtering ──
  const productCategoryById = useMemo(() => {
    const map = new Map();
    for (const p of products || []) {
      if (p?.id) map.set(p.id, String(p.category || "other").toLowerCase());
    }
    return map;
  }, [products]);

  const isAcademicOrderItem = useCallback(
    (item) => {
      if (!item) return false;
      const catFromProduct = item.product_id ? productCategoryById.get(item.product_id) : null;
      if (catFromProduct === "academic") return true;
      const name = String(item.product_name || item.variant_name || "").toLowerCase();
      return /turnitin|parafrase|paraphrase|plagiasi|zerogpt|mendeley|jasa\s*akademik|cek\s*ai|skripsi|tesis/.test(
        name
      );
    },
    [productCategoryById]
  );

  const isSearchingOrders = Boolean(String(deferredOrderQuery || "").trim());

  const filteredOrders = useMemo(() => {
    const query = String(deferredOrderQuery || "").trim();
    const pool = query ? allKnownOrders : orders || [];

    return pool.filter((order) => {
      const status = String(order?.status || "pending");
      const matchesBucket =
        orderBucket === "all"
          ? true
          : orderBucket === "attention"
            ? LIVE_ORDER_STATUSES.has(status)
            : orderBucket === "cancelled"
              ? status === "cancelled" || status === "expired"
              : status === orderBucket;
      if (!matchesBucket) return false;

      if (orderCatalogFilter === "academic") {
        if (!getSafeOrderItems(order).some(isAcademicOrderItem)) return false;
      } else if (orderCatalogFilter === "app_premium") {
        const items = getSafeOrderItems(order);
        if (items.length && !items.some((item) => !isAcademicOrderItem(item))) return false;
      }

      if (!query) return true;
      return orderMatchesAdminQuery(order, query);
    });
  }, [
    allKnownOrders,
    deferredOrderQuery,
    isAcademicOrderItem,
    orderBucket,
    orderCatalogFilter,
    orders,
  ]);

  const activeOrder = useMemo(
    () => allKnownOrders.find((o) => o.id === activeOrderId) || null,
    [activeOrderId, allKnownOrders]
  );

  useEffect(() => {
    if (!activeOrderId) return;
    if (!allKnownOrders.some((o) => o.id === activeOrderId)) setActiveOrderId("");
  }, [activeOrderId, allKnownOrders]);

  const activeOrderWhatsApp = activeOrder ? buildWhatsAppLink(activeOrder.customer_whatsapp) : "";
  const activeOrderBuyerEmail = useMemo(() => {
    if (!activeOrder) return "";
    if (activeOrder.buyer_email && String(activeOrder.buyer_email).trim()) {
      return String(activeOrder.buyer_email).trim();
    }
    const match = String(activeOrder.notes || "").match(/Email buyer:\s*([^\s\n\r]+)/i);
    if (match?.[1]) return match[1].trim();
    const rawMatch = String(activeOrder.notes || "").match(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
    );
    return rawMatch ? rawMatch[0].trim() : "";
  }, [activeOrder]);

  // ── Storage Upload Helper ──
  async function uploadToBucket(bucket, rawFile, folder) {
    const isIcon = folder === "icons" || String(bucket || "").includes("icon");
    const file = await compressImage(rawFile, {
      maxWidth: isIcon ? 512 : 1280,
      maxHeight: isIcon ? 512 : 1280,
      quality: isIcon ? 0.88 : 0.82,
    });
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const safeExt = ["jpg", "jpeg", "png", "webp"].includes(ext) ? ext : "jpg";
    const path = `${folder}/${Date.now()}-${Math.random().toString(16).slice(2)}.${safeExt}`;

    const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: "3600",
      upsert: false,
    });
    if (upErr) throw upErr;

    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  }

  // ── Quick Actions from Overview ──
  function openLowStockProducts() {
    setProductStockFilter("low");
    setProductQuery("");
    setVisibleProductsCount(80);
    const firstCritical = (products || []).find((p) => criticalStockProductIds.has(p.id));
    setSelectedProductId(firstCritical?.id || "");
    navigateToTab("products");
  }

  function handleQuickRestock(variant) {
    openConfirm({
      title: "Update stok",
      message: `Stok baru untuk "${variant.product_name ? `${variant.product_name} · ` : ""}${variant.name}":`,
      prompt: true,
      promptDefault: String(Math.max(1, Number(variant.stock || 0))),
      promptLabel: "Jumlah stok baru",
      confirmLabel: "Simpan",
      onConfirm: (newStock) => {
        const n = Number(newStock);
        if (!Number.isFinite(n) || n < 0) {
          toast.error("Stok tidak valid");
          return;
        }
        const tid = toast.loading("Memperbarui stok...");
        supabase
          .from("product_variants")
          .update({ stock: n, restocked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", variant.id)
          .then(({ error }) => {
            toast.remove(tid);
            if (error) {
              toast.error("Gagal update stok");
              return;
            }
            toast.success(`Stok ${variant.name} → ${n}`);
            invalidateProductCaches();
            refreshProducts({ force: true });
          });
      },
    });
  }

  async function handleMarkRenewalReminded(orderItemId) {
    try {
      const ts = await markRenewalReminded(orderItemId);
      setExpiringSubscriptions((prev) =>
        (prev || []).map((item) =>
          item.order_item_id === orderItemId ? { ...item, renewal_reminded_at: ts } : item
        )
      );
      toast.success("Ditandai sudah diingatkan", { duration: 1500 });
    } catch (e) {
      warn("markRenewalReminded:", e);
    }
  }

  // ── Product & Variant Actions ──
  function makeUniqueProductSlug(name) {
    const base = slugify(name) || `produk-${Date.now().toString(36)}`;
    const taken = new Set((products || []).map((p) => String(p?.slug || "").toLowerCase()));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
  }

  function openCreateProduct() {
    setNewProduct({ name: "", category: "streaming", description: "", icon_url: "", is_active: true });
    setProductModalOpen(true);
  }

  async function uploadNewProductIcon(file) {
    if (!file) return;
    const tid = toast.loading("Mengupload ikon...");
    try {
      const url = await uploadToBucket(BUCKET_ICONS, file, "icons");
      setNewProduct((p) => ({ ...p, icon_url: url }));
      toast.remove(tid);
      toast.success("Ikon siap", { duration: 1200 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal upload ikon");
      warn("uploadNewProductIcon:", e);
      setMsg("Upload ikon gagal. Periksa izin bucket penyimpanan.");
      setMsgIsError(true);
    }
  }

  async function createProduct() {
    const name = String(newProduct.name || "").trim();
    if (!name) {
      toast.error("Nama produk wajib diisi");
      return;
    }
    const slug = makeUniqueProductSlug(name);
    const rawCat = String(newProduct.category || "other").trim().toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : "other";
    const tid = toast.loading("Membuat produk...");
    setMsg("");
    try {
      const { data, error } = await supabase
        .from("products")
        .insert({
          name,
          slug,
          category,
          description: String(newProduct.description || "").trim(),
          icon_url: String(newProduct.icon_url || "").trim() || null,
          is_active: true,
          sort_order: nextProductSortOrder,
        })
        .select("id,category,name")
        .single();
      if (error) throw error;
      if (!data?.id) throw new Error("Produk gagal dibuat. Periksa izin akun admin.");

      invalidateProductCaches();
      await refreshProducts({ force: true });
      setSelectedProductId(data.id);
      setProductModalOpen(false);
      toast.remove(tid);
      toast.success(`Produk "${name}" dibuat. Lanjut tambahkan paketnya.`, { duration: 2200 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal membuat produk");
      warn("createProduct:", e);
      setMsg(e?.message || "Gagal membuat produk.");
      setMsgIsError(true);
    }
  }

  async function saveProduct() {
    if (!productForm?.id) return;
    const rawFormCat = String(productForm.category || "other").trim().toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawFormCat) ? rawFormCat : "other";
    const payload = {
      name: String(productForm.name || "").trim(),
      slug: String(productForm.slug || "").trim() || slugify(productForm.name),
      category,
      description: String(productForm.description || ""),
      icon_url: productForm.icon_url ? String(productForm.icon_url) : null,
      is_active: true,
      sort_order: Number.isFinite(Number(productForm.sort_order))
        ? Number(productForm.sort_order)
        : Number(selectedProduct?.sort_order || 100),
      updated_at: new Date().toISOString(),
    };
    if (!payload.name) {
      toast.error("Nama produk wajib diisi");
      return;
    }

    const tid = toast.loading("Menyimpan produk...");
    setMsg("");
    try {
      let { data, error } = await supabase
        .from("products")
        .update(payload)
        .eq("id", productForm.id)
        .select("id,category,name,slug")
        .maybeSingle();

      if (error && /updated_at|PGRST204|42703/i.test(`${error.message || ""} ${error.code || ""}`)) {
        const { updated_at: _drop, ...withoutTs } = payload;
        ({ data, error } = await supabase
          .from("products")
          .update(withoutTs)
          .eq("id", productForm.id)
          .select("id,category,name,slug")
          .maybeSingle());
      }
      if (error) throw error;
      if (!data?.id) throw new Error("Perubahan tidak tersimpan. Pastikan sesi login admin masih aktif.");

      invalidateProductCaches();
      await refreshProducts({ force: true });
      setProductForm((prev) => (prev ? { ...prev, category: data.category || category } : prev));
      toast.remove(tid);
      toast.success(`Produk disimpan · ${prettyCategory(data.category)}`, { duration: 1600 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan produk");
      warn("saveProduct:", e);
      setMsg(e?.message || "Gagal menyimpan perubahan produk.");
      setMsgIsError(true);
    }
  }

  function deleteProduct(id) {
    if (!id) return;
    openConfirm({
      title: "Hapus produk",
      message: "Hapus produk ini beserta seluruh variannya?",
      confirmLabel: "Ya, hapus",
      danger: true,
      onConfirm: async () => {
        const tid = toast.loading("Menghapus produk...");
        setMsg("");
        try {
          const { data: vars } = await supabase.from("product_variants").select("id").eq("product_id", id);
          const varIds = (vars || []).map((v) => v.id);
          if (varIds.length > 0) {
            await supabase.from("flash_sales").delete().in("variant_id", varIds);
          }
          const { error: vErr } = await supabase.from("product_variants").delete().eq("product_id", id);
          if (vErr) throw vErr;
          const { error: pErr } = await supabase.from("products").delete().eq("id", id);
          if (pErr) throw pErr;

          invalidateProductCaches();
          await refreshProducts({ force: true });
          toast.remove(tid);
          toast.success("Produk dihapus", { duration: 1400 });
        } catch (e) {
          toast.remove(tid);
          const errText = String(e?.message || e || "");
          if (e?.code === "23503" || errText.includes("foreign key")) {
            // Truthful guidance matching DB CHECK (is_active = true)
            toast.error("Produk punya riwayat pesanan sehingga tidak bisa dihapus permanen. Setel stok varian ke 0 agar tidak bisa dibeli.");
          } else {
            toast.error("Gagal menghapus produk");
          }
          warn("deleteProduct:", e);
        }
      },
    });
  }

  async function uploadProductIcon(file) {
    if (!selectedProduct || !file) return;
    const tid = toast.loading("Upload ikon...");
    try {
      const url = await uploadToBucket(BUCKET_ICONS, file, "icons");
      const { error } = await supabase
        .from("products")
        .update({ icon_url: url, updated_at: new Date().toISOString() })
        .eq("id", selectedProduct.id);
      if (error) throw error;
      setProductForm((p) => (p ? { ...p, icon_url: url } : p));
      invalidateProductCaches();
      await refreshProducts({ force: true });
      toast.remove(tid);
      toast.success("Ikon diperbarui", { duration: 1400 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal upload ikon");
      warn("uploadProductIcon:", e);
    }
  }

  function openCreateVariant() {
    if (!selectedProduct) return;
    setVariantMode("create");
    setVariantForm({
      id: "",
      product_id: selectedProduct.id,
      name: "",
      duration_label: "1 bulan",
      duration_days: "30",
      description: "",
      price_idr: "",
      cost_idr: "",
      guarantee_text: "All full garansi",
      stock: 10,
      is_active: true,
      requires_buyer_email: false,
      sort_order: nextVariantSortOrder,
    });
    setVariantModalOpen(true);
  }

  function openEditVariant(v) {
    setVariantMode("edit");
    setVariantForm({
      id: v.id,
      product_id: v.product_id,
      name: v.name || "",
      duration_label: v.duration_label || "",
      duration_days: v.duration_days != null ? String(v.duration_days) : "",
      description: v.description || "",
      price_idr: Number(v.price_idr || 0),
      cost_idr: variantCosts?.[v.id] != null ? String(variantCosts[v.id]) : "",
      guarantee_text: v.guarantee_text || "",
      stock: Number(v.stock || 0),
      is_active: !!v.is_active,
      requires_buyer_email: !!v.requires_buyer_email,
      sort_order: Number(v.sort_order || 100),
    });
    setVariantModalOpen(true);
  }

  async function saveVariant() {
    if (!variantForm?.product_id) return;
    const activeVariantSort = Number(variantForm.sort_order);
    const fallbackSortOrder = variantMode === "create" ? nextVariantSortOrder : 100;
    const name = String(variantForm.name || "").trim();
    const duration = String(variantForm.duration_label || "").trim() || name || "1 bulan";
    const parsedDays =
      variantForm.duration_days !== "" && variantForm.duration_days != null
        ? Math.floor(Number(variantForm.duration_days))
        : null;

    if (parsedDays !== null && (!Number.isFinite(parsedDays) || parsedDays <= 0)) {
      toast.error("Masa aktif (hari) harus lebih dari 0");
      return;
    }

    const payload = {
      product_id: variantForm.product_id,
      name: name || duration,
      duration_label: duration,
      duration_days: parsedDays,
      description: String(variantForm.description || ""),
      price_idr: Number(variantForm.price_idr || 0),
      guarantee_text: String(variantForm.guarantee_text || "All full garansi"),
      stock: Number(variantForm.stock || 0),
      is_active: true,
      requires_buyer_email: !!variantForm.requires_buyer_email,
      sort_order: Number.isFinite(activeVariantSort) ? activeVariantSort : fallbackSortOrder,
      updated_at: new Date().toISOString(),
    };

    if (!payload.name) {
      toast.error("Nama paket wajib diisi");
      return;
    }
    if (variantForm.price_idr === "" || variantForm.price_idr == null || Number.isNaN(Number(variantForm.price_idr))) {
      toast.error("Harga jual wajib diisi");
      return;
    }
    if (payload.price_idr < 0) {
      toast.error("Harga tidak boleh negatif");
      return;
    }

    const existingVariants = selectedProduct?.product_variants || [];
    const isDuplicate = existingVariants.some((v) => {
      if (variantMode === "edit" && v.id === variantForm.id) return false;
      return (
        String(v.name || "").trim().toLowerCase() === payload.name.toLowerCase() &&
        String(v.duration_label || "").trim().toLowerCase() === payload.duration_label.toLowerCase()
      );
    });
    if (isDuplicate) {
      toast.error("Varian dengan nama dan durasi ini sudah ada untuk produk ini.");
      return;
    }

    const tid = toast.loading(variantMode === "edit" ? "Menyimpan paket..." : "Menambah paket...");
    try {
      let savedId = variantForm.id;
      const runSave = async (body) => {
        if (variantMode === "edit") {
          return supabase
            .from("product_variants")
            .update(body)
            .eq("id", variantForm.id)
            .select("id")
            .maybeSingle();
        }
        return supabase
          .from("product_variants")
          .insert({ ...body, created_at: new Date().toISOString() })
          .select("id")
          .maybeSingle();
      };

      let { data, error } = await runSave(payload);
      if (error && /duration_days|PGRST204|42703/i.test(`${error.message || ""} ${error.code || ""}`)) {
        const { duration_days: _drop, ...withoutDays } = payload;
        ({ data, error } = await runSave(withoutDays));
      }
      if (error) throw error;
      if (!data?.id) throw new Error("Paket gagal disimpan.");
      savedId = data.id;

      // Persist HPP / cost_idr into variant_costs if provided
      if (savedId && variantForm.cost_idr !== "" && variantForm.cost_idr != null) {
        const parsedCost = Number(variantForm.cost_idr);
        if (Number.isFinite(parsedCost) && parsedCost >= 0) {
          await upsertVariantCost(savedId, parsedCost).catch((err) => warn("upsertVariantCost:", err));
        }
      }

      invalidateProductCaches();
      await refreshProducts({ force: true });
      setVariantModalOpen(false);
      toast.remove(tid);
      toast.success(variantMode === "edit" ? "Paket diperbarui" : "Paket ditambahkan", { duration: 1400 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan paket");
      warn("saveVariant:", e);
    }
  }

  function deleteVariant(id) {
    if (!id) return;
    openConfirm({
      title: "Hapus varian",
      message: "Hapus paket/varian ini?",
      confirmLabel: "Ya, hapus",
      danger: true,
      onConfirm: async () => {
        const tid = toast.loading("Menghapus varian...");
        try {
          await supabase.from("flash_sales").delete().eq("variant_id", id);
          const { error } = await supabase.from("product_variants").delete().eq("id", id);
          if (error) throw error;
          invalidateProductCaches();
          await refreshProducts({ force: true });
          toast.remove(tid);
          toast.success("Varian dihapus", { duration: 1400 });
        } catch (e) {
          toast.remove(tid);
          const errText = String(e?.message || e || "");
          if (e?.code === "23503" || errText.includes("foreign key")) {
            toast.error("Paket ini punya riwayat pesanan sehingga tidak bisa dihapus permanen. Setel stok ke 0.");
          } else {
            toast.error("Gagal menghapus varian");
          }
          warn("deleteVariant:", e);
        }
      },
    });
  }

  // ── Orders Actions ──
  function requestOrderStatusChange(orderId, nextStatus, currentStatus) {
    if (String(nextStatus) === String(currentStatus || "pending")) return;
    const isFromCancelled = currentStatus === "cancelled";
    openConfirm({
      title: "Ubah status pesanan",
      message: isFromCancelled
        ? `Pesanan ini sebelumnya Dibatalkan. Ubah status ke "${prettyOrderStatus(nextStatus)}"? Stok produk akan disesuaikan kembali.`
        : `Ubah status pesanan ke "${prettyOrderStatus(nextStatus)}"?`,
      confirmLabel: "Ya, ubah",
      danger: nextStatus === "cancelled",
      onConfirm: () => updateOrderStatus(orderId, nextStatus),
    });
  }

  function getOrdersForExport() {
    let list = filteredOrders;
    if (exportDateFrom) {
      const from = new Date(`${exportDateFrom}T00:00:00`).getTime();
      list = list.filter((order) => new Date(order.created_at).getTime() >= from);
    }
    if (exportDateTo) {
      const to = new Date(`${exportDateTo}T23:59:59`).getTime();
      list = list.filter((order) => new Date(order.created_at).getTime() <= to);
    }
    return list;
  }

  async function handleExportCSV() {
    const tid = toast.loading("Menyiapkan CSV...");
    try {
      let query = supabase
        .from("orders")
        .select(ORDER_SELECT_DETAIL)
        .order("created_at", { ascending: false });
      if (exportDateFrom) query = query.gte("created_at", `${exportDateFrom}T00:00:00`);
      if (exportDateTo) query = query.lte("created_at", `${exportDateTo}T23:59:59.999`);
      const { data, error } = await query;
      const exportList = !error && Array.isArray(data) && data.length > 0 ? data : getOrdersForExport();
      if (!exportList.length) {
        toast.remove(tid);
        toast.error("Tidak ada pesanan untuk diekspor");
        return;
      }
      const today = new Date().toLocaleDateString("en-CA");
      const rangeSuffix = exportDateFrom || exportDateTo ? `-${exportDateFrom || "start"}_${exportDateTo || "end"}` : "";
      downloadCSV(buildOrdersCSV(exportList), `orders-${today}${rangeSuffix}.csv`);
      toast.remove(tid);
      toast.success(`${exportList.length} pesanan diekspor`);
    } catch {
      toast.remove(tid);
      const fallbackList = getOrdersForExport();
      if (!fallbackList.length) {
        toast.error("Tidak ada pesanan untuk diekspor");
        return;
      }
      const today = new Date().toLocaleDateString("en-CA");
      downloadCSV(buildOrdersCSV(fallbackList), `orders-${today}.csv`);
      toast.success(`${fallbackList.length} pesanan diekspor`);
    }
  }

  function buildCustomerWaUrl(order) {
    const digits = normalizeWhatsApp(order?.customer_whatsapp || "");
    if (!digits) return "";
    const statusLabel = prettyOrderStatus(order?.status);
    const text = encodeURIComponent(
      `Halo kak,\n\nUpdate pesanan kamu:\n\nID Pesanan: ${order?.order_code || "-"}\nStatus: ${statusLabel}\nTotal: ${formatIDR(order?.total_idr || 0)}\n\nTerima kasih sudah berbelanja di Imzaqi Store.`
    );
    return `https://wa.me/${digits}?text=${text}`;
  }

  function bulkUpdateStatus(newStatus) {
    const ids = Array.from(selectedOrderIds);
    if (!ids.length) return;
    const label = newStatus === "done" ? "selesai" : "dibatalkan";
    openConfirm({
      title: "Konfirmasi aksi massal",
      message: `Tandai ${ids.length} pesanan sebagai ${label}?`,
      confirmLabel: "Ya, lanjutkan",
      danger: newStatus === "cancelled",
      onConfirm: async () => {
        const tid = toast.loading(`Memperbarui ${ids.length} pesanan...`);
        let succeededIds = [];
        let failedIds = [];
        if (newStatus === "cancelled") {
          const results = await Promise.allSettled(
            ids.map((id) => supabase.rpc("cancel_order_with_stock_restore", { p_order_id: id }))
          );
          results.forEach((r, idx) => {
            if (r.status === "fulfilled" && !r.value?.error) succeededIds.push(ids[idx]);
            else failedIds.push(ids[idx]);
          });
          invalidateProductCaches();
          await refreshProducts({ force: true });
        } else {
          const { error } = await supabase.from("orders").update({ status: newStatus }).in("id", ids);
          if (error) failedIds = ids;
          else succeededIds = ids;
        }
        toast.remove(tid);
        succeededIds.forEach((id) => syncOrderPatch(id, { status: newStatus }));
        if (failedIds.length === 0) {
          toast.success(`${succeededIds.length} pesanan diperbarui`);
          setSelectedOrderIds(new Set());
        } else {
          toast.error(`${succeededIds.length} berhasil, ${failedIds.length} gagal`);
          setSelectedOrderIds(new Set(failedIds));
        }
        await refreshOrders({ force: true });
      },
    });
  }

  async function updateOrderStatus(orderId, status) {
    const tid = toast.loading("Memperbarui status...");
    setMsg("");
    try {
      const orderToUpdate = allKnownOrders.find((o) => o.id === orderId);
      const customerWa = orderToUpdate?.customer_whatsapp || "";
      syncOrderPatch(orderId, { status });

      if (status === "cancelled") {
        let extra = "";
        const { data: cancelState } = await supabase
          .from("orders")
          .select("inventory_released_at")
          .eq("id", orderId)
          .maybeSingle();

        if (cancelState?.inventory_released_at) {
          const { error } = await supabase.from("orders").update({ status: "cancelled" }).eq("id", orderId);
          if (error) {
            await refreshOrders({ force: true });
            throw error;
          }
          await refreshOrders({ force: true });
        } else {
          const { data, error } = await supabase.rpc("cancel_order_with_stock_restore", {
            p_order_id: orderId,
          });
          if (error) {
            await refreshOrders({ force: true });
            throw error;
          }
          const result = data || {};
          extra = result.restored_stock
            ? ` (stok +${result.restored_stock}${result.restored_promo ? ", promo dikembalikan" : ""})`
            : "";
          invalidateProductCaches();
          await Promise.all([refreshOrders({ force: true }), refreshProducts({ force: true })]);
        }
        toast.remove(tid);

        if (customerWa) {
          const waDigits = normalizeWhatsApp(customerWa);
          const text = encodeURIComponent(
            `Halo kak,\n\nPesanan kamu dengan ID ${orderToUpdate?.order_code || "-"} telah dibatalkan.\n\nTotal: ${formatIDR(orderToUpdate?.total_idr || 0)}\n\nJika ada pertanyaan, silakan hubungi admin.\n\nTerima kasih.`
          );
          toast.success(`Pesanan dibatalkan${extra}`, {
            actionLabel: "Kirim WA",
            onAction: () => window.open(`https://wa.me/${waDigits}?text=${text}`, "_blank"),
            duration: 6000,
          });
        } else {
          toast.success(`Pesanan dibatalkan${extra}`, { duration: 2400 });
        }
      } else {
        const isFromCancelled = orderToUpdate?.status === "cancelled";
        const { error } = await supabase.from("orders").update({ status }).eq("id", orderId);
        if (error) {
          await refreshOrders({ force: true });
          throw error;
        }
        if (isFromCancelled) {
          invalidateProductCaches();
          await Promise.all([refreshOrders({ force: true }), refreshProducts({ force: true })]);
        } else {
          await refreshOrders({ force: true });
        }
        toast.remove(tid);

        const statusLabel = prettyOrderStatus(status);
        if (customerWa) {
          const waDigits = normalizeWhatsApp(customerWa);
          const text = encodeURIComponent(
            `Halo kak,\n\nUpdate pesanan kamu:\n\nID Pesanan: ${orderToUpdate?.order_code || "-"}\nStatus: ${statusLabel}\nTotal: ${formatIDR(orderToUpdate?.total_idr || 0)}\n\nTerima kasih sudah berbelanja di Imzaqi Store.`
          );
          toast.success(`Status diperbarui ke ${statusLabel}`, {
            actionLabel: "Kirim WA",
            onAction: () => window.open(`https://wa.me/${waDigits}?text=${text}`, "_blank"),
            duration: 6000,
          });
        } else {
          toast.success(`Status diperbarui ke ${statusLabel}`, { duration: 1400 });
        }
      }
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal memperbarui status pesanan");
      warn("updateOrderStatus:", e);
    }
  }

  async function saveOrderAdminNote(orderId) {
    const tid = toast.loading("Menyimpan catatan...");
    try {
      const admin_note = String(adminNoteDrafts[orderId] || "").trim() || null;
      syncOrderPatch(orderId, { admin_note });
      const { error } = await supabase.from("orders").update({ admin_note }).eq("id", orderId);
      if (error) throw error;
      await refreshOrders({ force: true });
      toast.remove(tid);
      toast.success("Catatan admin disimpan", { duration: 1200 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan catatan admin");
      warn("saveOrderAdminNote:", e);
    }
  }

  async function copyStatusLink(orderCode) {
    try {
      await copyToClipboard(`${window.location.origin}/status?order=${encodeURIComponent(orderCode)}`);
      toast.success("Link status disalin");
    } catch {
      toast.error("Gagal menyalin link");
    }
  }

  async function copyCustomerPhone(phone) {
    const raw = String(phone || "").trim();
    if (!raw) return toast.error("Nomor WA kosong");
    try {
      await copyToClipboard(raw);
      toast.success("Nomor WA disalin");
    } catch {
      toast.error("Gagal menyalin nomor");
    }
  }

  async function copyBuyerEmail(email) {
    const raw = String(email || "").trim();
    if (!raw) return toast.error("Email pembeli kosong");
    try {
      await copyToClipboard(raw);
      toast.success("Email pembeli disalin");
    } catch {
      toast.error("Gagal menyalin email");
    }
  }

  // ── Promo Actions ──
  async function addPromoBulk() {
    const lines = String(promoBulk || "")
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return toast.error("Isi kode promo dulu");

    const rows = [];
    for (const line of lines) {
      const [codeRaw, percentRaw] = line.includes(";") ? line.split(";") : line.split(",");
      const code = String(codeRaw || "").trim().toUpperCase();
      const percent = Math.floor(Number(String(percentRaw || "").trim()));
      if (!code || !Number.isFinite(percent) || percent < 1 || percent > 100) continue;
      rows.push({ code, percent, is_active: true, updated_at: new Date().toISOString() });
    }
    if (!rows.length) return toast.error("Format salah. Contoh: DISNEY10,10");

    const tid = toast.loading("Menyimpan promo...");
    try {
      const { error } = await supabase.from("promo_codes").upsert(rows, { onConflict: "code" });
      if (error) throw error;
      setPromos(await fetchPromoCodes());
      setPromoBulk("");
      toast.remove(tid);
      toast.success("Promo tersimpan", { duration: 1400 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan promo");
      warn("addPromoBulk:", e);
    }
  }

  async function togglePromo(code, is_active) {
    const tid = toast.loading("Memperbarui promo...");
    try {
      const { error } = await supabase
        .from("promo_codes")
        .update({ is_active: !!is_active, updated_at: new Date().toISOString() })
        .eq("code", code);
      if (error) throw error;
      setPromos(await fetchPromoCodes());
      toast.remove(tid);
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal memperbarui promo");
      warn("togglePromo:", e);
    }
  }

  async function savePromoForm() {
    const code = String(promoForm.code || "").trim().toUpperCase();
    const percent = Number(promoForm.percent);
    if (!code) return toast.error("Kode promo wajib diisi");
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
      return toast.error("Diskon harus antara 1% hingga 100%");
    }

    const existingPromo = promoFormMode === "edit" ? promos.find((p) => p.code === code) : null;
    const rawExpired = String(promoForm.expired_at || "").trim();
    const expiredAtIso = rawExpired
      ? /^\d{4}-\d{2}-\d{2}$/.test(rawExpired)
        ? `${rawExpired}T23:59:59+07:00`
        : rawExpired
      : null;

    const row = {
      code,
      percent,
      is_active: promoFormMode === "edit" && existingPromo ? !!existingPromo.is_active : true,
      updated_at: new Date().toISOString(),
      expired_at: expiredAtIso,
      max_uses:
        promoForm.max_uses !== "" && promoForm.max_uses != null
          ? Number(promoForm.max_uses)
          : null,
    };

    const tid = toast.loading(promoFormMode === "edit" ? "Menyimpan perubahan..." : "Membuat promo...");
    try {
      const { error } = await supabase.from("promo_codes").upsert([row], { onConflict: "code" });
      if (error) throw error;
      setPromos(await fetchPromoCodes());
      setPromoFormOpen(false);
      setPromoForm(PROMO_FORM_EMPTY);
      toast.remove(tid);
      toast.success(promoFormMode === "edit" ? "Promo diperbarui" : "Promo dibuat", { duration: 1400 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan promo");
      warn("savePromoForm:", e);
    }
  }

  async function toggleHomePromo(code) {
    const visibleCodes = settings?.home_promos?.codes || [];
    const nextCodes = visibleCodes.includes(code)
      ? visibleCodes.filter((c) => c !== code)
      : [...visibleCodes, code];
    const tid = toast.loading("Memperbarui tampilan Beranda...");
    try {
      await upsertSetting("home_promos", { codes: nextCodes });
      setSettings((prev) => ({ ...prev, home_promos: { codes: nextCodes } }));
      toast.remove(tid);
      toast.success("Kupon beranda diperbarui");
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan pengaturan");
      warn("toggleHomePromo:", e);
    }
  }

  async function confirmDeletePromo() {
    const code = promoDeleteTarget;
    setPromoDeleteTarget(null);
    if (!code) return;
    const tid = toast.loading("Menghapus promo...");
    try {
      await supabase.from("promo_claims").delete().eq("code", code);
      const { error } = await supabase.from("promo_codes").delete().eq("code", code);
      if (error) throw error;
      setPromos(await fetchPromoCodes());
      toast.remove(tid);
      toast.success("Promo dihapus", { duration: 1400 });
    } catch (e) {
      toast.remove(tid);
      const errText = String(e?.message || e || "");
      if (e?.code === "23503" || errText.includes("foreign key")) {
        toast.error("Kode promo memiliki riwayat klaim/pesanan. Nonaktifkan status promo saja.");
      } else {
        toast.error("Gagal menghapus promo");
      }
      warn("confirmDeletePromo:", e);
    }
  }

  // ── Testimonials Actions ──
  function isMissingTestimonialColumnError(error) {
    return /(product_id|category|product_name|purchased_at|does not exist|could not find|schema|42703)/i.test(
      String(error?.message || error?.code || "")
    );
  }

  async function addTestimonials(submission) {
    if (submission?.preventDefault) submission.preventDefault();
    const isFormEvent = Boolean(submission?.target?.elements);
    const files = isFormEvent
      ? Array.from(submission.target.elements.files?.files || [])
      : Array.from(submission?.files || []);
    const productId = isFormEvent
      ? String(submission.target.elements.product_id?.value || "").trim()
      : String(submission?.productId || "").trim();
    const productName = isFormEvent
      ? String(submission.target.elements.product_name?.value || "").trim()
      : String(submission?.productName || "").trim();
    const category = isFormEvent
      ? String(submission.target.elements.category?.value || "").trim()
      : String(submission?.category || "").trim();
    const rawPurchasedAt = isFormEvent
      ? String(submission.target.elements.purchased_at?.value || "").trim()
      : String(submission?.purchasedAt || "").trim();
    const purchasedAt = /^\d{4}-\d{2}-\d{2}$/.test(rawPurchasedAt)
      ? `${rawPurchasedAt}T12:00:00.000Z`
      : rawPurchasedAt || null;

    if (!files.length) {
      toast.error("Pilih minimal 1 gambar");
      return false;
    }

    const matchedProduct = productId
      ? (products || []).find((item) => String(item?.id) === productId)
      : null;
    const resolvedProductName = productName || matchedProduct?.name || null;
    const resolvedCategory =
      category || (matchedProduct ? String(matchedProduct.category || "").trim() || null : null);

    const tid = toast.loading("Mengupload testimoni...");
    try {
      const urls = [];
      for (const f of files) {
        const t = (f.type || "").toLowerCase();
        if (!(t.includes("jpeg") || t.includes("jpg") || t.includes("png") || t.includes("webp"))) {
          throw new Error("Format harus .jpeg/.jpg/.png/.webp");
        }
        urls.push(await uploadToBucket(BUCKET_TESTIMONIALS, f, "testimonials"));
      }
      const payload = urls.map((u) => ({
        image_url: u,
        ...submission.review,
        product_id: productId || null,
        product_name: resolvedProductName || null,
        category: resolvedCategory || null,
        purchased_at: purchasedAt,
        is_active: true,
        sort_order: 100,
      }));
      let { error } = await supabase.from("testimonials").insert(payload);
      if (error && isMissingTestimonialColumnError(error)) {
        ({ error } = await supabase.from("testimonials").insert(
          urls.map((u) => ({
            image_url: u,
            ...submission.review,
            product_name: resolvedProductName || null,
            purchased_at: purchasedAt,
            is_active: true,
            sort_order: 100,
          }))
        ));
      }
      if (error) throw error;
      invalidateTestimonialsCache();
      setTestimonials(await fetchTestimonials({ includeInactive: true }));
      if (isFormEvent) submission.target.reset();
      toast.remove(tid);
      toast.success("Testimoni ditambahkan", { duration: 1400 });
      return true;
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal upload testimoni");
      warn("addTestimonials:", e);
      return false;
    }
  }

  async function updateTestimonial(id, patch) {
    const tid = toast.loading("Memperbarui testimoni...");
    try {
      let { error } = await supabase.from("testimonials").update(patch).eq("id", id);
      if (error && isMissingTestimonialColumnError(error)) {
        const fallbackPatch = {};
        for (const key of ["is_active", "product_name", "purchased_at", "caption", "rating", "is_verified"]) {
          if (key in patch) fallbackPatch[key] = patch[key];
        }
        if (Object.keys(fallbackPatch).length) {
          ({ error } = await supabase.from("testimonials").update(fallbackPatch).eq("id", id));
        }
      }
      if (error) throw error;
      invalidateTestimonialsCache();
      setTestimonials(await fetchTestimonials({ includeInactive: true }));
      toast.remove(tid);
      toast.success("Testimoni diperbarui", { duration: 1200 });
      return true;
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal memperbarui testimoni");
      warn("updateTestimonial:", e);
      return false;
    }
  }

  function deleteTestimonial(id) {
    if (!id) return;
    openConfirm({
      title: "Hapus testimoni",
      message: "Hapus testimoni ini permanen?",
      confirmLabel: "Ya, hapus",
      danger: true,
      onConfirm: async () => {
        const tid = toast.loading("Menghapus...");
        try {
          const { error } = await supabase.from("testimonials").delete().eq("id", id);
          if (error) throw error;
          invalidateTestimonialsCache();
          setTestimonials(await fetchTestimonials({ includeInactive: true }));
          toast.remove(tid);
          toast.success("Testimoni dihapus", { duration: 1200 });
        } catch (e) {
          toast.remove(tid);
          toast.error("Gagal menghapus testimoni");
          warn("deleteTestimonial:", e);
        }
      },
    });
  }

  // ── Settings Actions ──
  async function saveWhatsApp(number) {
    const n = String(number || "").trim();
    const tid = toast.loading("Menyimpan WhatsApp...");
    try {
      await upsertSetting("whatsapp", { number: n });
      setSettings(await fetchSettings());
      setSettingsWhatsApp(n);
      toast.remove(tid);
      toast.success("WhatsApp disimpan", { duration: 1200 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan WhatsApp");
      warn("saveWhatsApp:", e);
    }
  }

  async function saveQrisSettings(basePayload, imageUrl) {
    const nextQris = {
      ...(settings?.qris && typeof settings.qris === "object" ? settings.qris : {}),
      base_payload: String(basePayload || "").trim(),
      image_url: String(imageUrl || "").trim(),
    };
    const tid = toast.loading("Menyimpan QRIS...");
    try {
      await upsertSetting("qris", nextQris);
      setSettings(await fetchSettings());
      toast.remove(tid);
      toast.success("QRIS disimpan", { duration: 1200 });
    } catch (e) {
      toast.remove(tid);
      toast.error("Gagal menyimpan QRIS");
      warn("saveQrisSettings:", e);
    }
  }

  // ── Shell Chrome Computations ──
  const activeTab = ADMIN_TABS.find((item) => item.id === tab) || ADMIN_TABS[0];
  const liveFlashCount = flashSales.filter((fs) => {
    const now = new Date();
    return fs.is_active && new Date(fs.ends_at) >= now && new Date(fs.starts_at) <= now;
  }).length;
  const flashSaleEndingSoon = flashSales.some((fs) => {
    const diff = new Date(fs.ends_at) - new Date();
    return fs.is_active && diff > 0 && diff < 2 * 60 * 60 * 1000;
  });
  const syncCopy = loading
    ? "Menyelaraskan..."
    : lastSyncedAt
      ? `Sinkron ${formatAdminDate(lastSyncedAt)}`
      : "Belum sinkron";

  const adminGreetingName = useMemo(() => {
    const email = String(adminEmail || "").toLowerCase();
    if (email.includes("rojaki")) return "Bos Zaqi";
    if (email.includes("kambingbiru")) return "King Agta";
    if (email) return email.split("@")[0] || "Admin";
    return "Admin";
  }, [adminEmail]);

  function handleSelectTab(id, opts = {}) {
    if (id === "products" && opts?.lowStock) {
      openLowStockProducts();
      return;
    }
    navigateToTab(id);
  }

  return (
    <div className="page admin-page admin-page--app">
      <section className="section admin-section">
        <div className={`admin-shell${sidebarCollapsed ? " is-collapsed" : ""}`}>
          <AdminSidebar
            tabs={ADMIN_TABS}
            activeTabId={tab}
            onSelectTab={handleSelectTab}
            icons={ADMIN_TAB_ICONS}
            greetingName={adminGreetingName}
            adminEmail={adminEmail}
            todayOrders={analyticsSummary.todayOrders}
            liveOrders={orderStats.live}
            newOrderCount={newOrderCount}
            latePaymentCount={orderStats.latePayment}
            stockAlertCount={analyticsSummary.stockAlertTotal}
            outOfStockCount={analyticsSummary.outOfStockCount}
            pendingTestimonialsCount={analyticsSummary.pendingTestimonials}
            flashSaleEndingSoon={flashSaleEndingSoon}
            onLogout={logout}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebarCollapse}
            mobileOpen={mobileNavOpen}
            onCloseMobile={() => setMobileNavOpen(false)}
          />

          <main className="admin-main">
            <AdminTopbar
              activeTab={activeTab}
              loading={loading}
              syncLabel={syncCopy}
              soundEnabled={soundEnabled}
              onToggleSound={toggleSound}
              onRefresh={refreshAll}
              onOpenMobileMenu={() => setMobileNavOpen(true)}
            />

            <AdminMobileNav
              tabs={ADMIN_TABS}
              activeTabId={tab}
              onSelectTab={handleSelectTab}
              icons={ADMIN_TAB_ICONS}
              liveOrders={orderStats.live}
              newOrderCount={newOrderCount}
              latePaymentCount={orderStats.latePayment}
              stockAlertCount={analyticsSummary.stockAlertTotal}
              outOfStockCount={analyticsSummary.outOfStockCount}
              pendingTestimonialsCount={analyticsSummary.pendingTestimonials}
              flashSaleEndingSoon={flashSaleEndingSoon}
              onOpenDrawer={() => setMobileNavOpen(true)}
            />

            <div className="admin-workspace">
              {msg ? (
                <div className={`admin-alert${msgIsError ? " is-error" : ""}`} role="alert">
                  <b>{msgIsError ? "Perlu diperbaiki" : "Info"}</b>
                  <span>{msg}</span>
                  <button
                    type="button"
                    className="admin-alertDismiss"
                    onClick={() => setMsg("")}
                    aria-label="Tutup pemberitahuan"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : null}

              {loading && !lastSyncedAt ? (
                <div className="admin-initialLoad" role="status" aria-label="Memuat dashboard">
                  <div className="admin-initialLoadCard">
                    <div className="skeleton" style={{ height: 20, width: "40%", borderRadius: 8 }} />
                    <div className="skeleton" style={{ height: 14, width: "70%", marginTop: 10, borderRadius: 8 }} />
                    <div className="skeleton" style={{ height: 110, marginTop: 18, borderRadius: 12 }} />
                    <div className="skeleton" style={{ height: 170, marginTop: 12, borderRadius: 12 }} />
                  </div>
                </div>
              ) : null}

              {tab === "overview" ? (
                <OverviewPane
                  analyticsWindow={analyticsWindow}
                  setAnalyticsWindow={setAnalyticsWindow}
                  analyticsLoading={analyticsLoading}
                  analyticsSummary={analyticsSummary}
                  orderStats={orderStats}
                  storePulse={storePulse}
                  visitorStats={visitorStats}
                  cohortReturn={cohortReturn}
                  topPages={topPages}
                  funnelSummary={funnelSummary}
                  funnelUnavailable={funnelUnavailable}
                  funnelSignals={funnelSignals}
                  expiringSubscriptions={expiringSubscriptions}
                  onMarkRenewalReminded={handleMarkRenewalReminded}
                  onSelectOrderBucket={(bucket) => navigateToTab("orders", { bucket })}
                  onOpenCriticalStock={openLowStockProducts}
                  onQuickRestock={handleQuickRestock}
                  onSelectTab={handleSelectTab}
                />
              ) : null}

              {tab === "orders" ? (
                <OrdersPane
                  orders={orders}
                  allKnownOrders={allKnownOrders}
                  filteredOrders={filteredOrders}
                  orderStats={orderStats}
                  orderQuery={orderQuery}
                  setOrderQuery={setOrderQuery}
                  orderBucket={orderBucket}
                  setOrderBucket={setOrderBucket}
                  orderCatalogFilter={orderCatalogFilter}
                  setOrderCatalogFilter={setOrderCatalogFilter}
                  orderToolsOpen={orderToolsOpen}
                  setOrderToolsOpen={setOrderToolsOpen}
                  orderSearchingServer={orderSearchingServer}
                  isSearchingOrders={isSearchingOrders}
                  ordersHasMore={ordersHasMore}
                  ordersLoadingMore={ordersLoadingMore}
                  exportDateFrom={exportDateFrom}
                  setExportDateFrom={setExportDateFrom}
                  exportDateTo={exportDateTo}
                  setExportDateTo={setExportDateTo}
                  selectedOrderIds={selectedOrderIds}
                  setSelectedOrderIds={setSelectedOrderIds}
                  activeOrder={activeOrder}
                  activeOrderWhatsApp={activeOrderWhatsApp}
                  activeOrderBuyerEmail={activeOrderBuyerEmail}
                  setActiveOrderId={setActiveOrderId}
                  adminNoteDrafts={adminNoteDrafts}
                  setAdminNoteDrafts={setAdminNoteDrafts}
                  waNumber={waNumber}
                  onRefreshOrders={() => refreshOrders({ force: true, resetSearch: true })}
                  onLoadMoreOrders={loadMoreOrders}
                  onExportCSV={handleExportCSV}
                  onBulkUpdateStatus={bulkUpdateStatus}
                  onRequestOrderStatusChange={requestOrderStatusChange}
                  onUpdateOrderStatus={updateOrderStatus}
                  onSaveOrderAdminNote={saveOrderAdminNote}
                  onCopyStatusLink={copyStatusLink}
                  onCopyCustomerPhone={copyCustomerPhone}
                  onCopyBuyerEmail={copyBuyerEmail}
                  buildCustomerWaUrl={buildCustomerWaUrl}
                />
              ) : null}

              {tab === "products" ? (
                <ProductsPane
                  products={products}
                  allVariants={allVariants}
                  filteredProducts={filteredProducts}
                  criticalStockProductIds={criticalStockProductIds}
                  productQuery={productQuery}
                  setProductQuery={setProductQuery}
                  productStockFilter={productStockFilter}
                  setProductStockFilter={setProductStockFilter}
                  visibleProductsCount={visibleProductsCount}
                  setVisibleProductsCount={setVisibleProductsCount}
                  selectedProductId={selectedProductId}
                  setSelectedProductId={setSelectedProductId}
                  selectedProduct={selectedProduct}
                  selectedVariants={selectedVariants}
                  productForm={productForm}
                  setProductForm={setProductForm}
                  variantCosts={variantCosts}
                  bucketIcons={BUCKET_ICONS}
                  onOpenLowStockProducts={openLowStockProducts}
                  onOpenCreateProduct={openCreateProduct}
                  onSaveProduct={saveProduct}
                  onDeleteProduct={deleteProduct}
                  onUploadProductIcon={uploadProductIcon}
                  onOpenCreateVariant={openCreateVariant}
                  onOpenEditVariant={openEditVariant}
                  onDeleteVariant={deleteVariant}
                  productModalOpen={productModalOpen}
                  setProductModalOpen={setProductModalOpen}
                  newProduct={newProduct}
                  setNewProduct={setNewProduct}
                  onUploadNewProductIcon={uploadNewProductIcon}
                  onCreateProduct={createProduct}
                  variantModalOpen={variantModalOpen}
                  setVariantModalOpen={setVariantModalOpen}
                  variantMode={variantMode}
                  variantForm={variantForm}
                  setVariantForm={setVariantForm}
                  onSaveVariant={saveVariant}
                />
              ) : null}

              {tab === "promos" ? (
                <PromosPane
                  promos={promos}
                  settings={settings}
                  promoQuery={promoQuery}
                  setPromoQuery={setPromoQuery}
                  promoBulk={promoBulk}
                  setPromoBulk={setPromoBulk}
                  promoFormOpen={promoFormOpen}
                  setPromoFormOpen={setPromoFormOpen}
                  promoFormMode={promoFormMode}
                  promoForm={promoForm}
                  setPromoForm={setPromoForm}
                  promoDeleteTarget={promoDeleteTarget}
                  setPromoDeleteTarget={setPromoDeleteTarget}
                  copiedCode={copiedCode}
                  onOpenCreatePromo={() => {
                    setPromoForm(PROMO_FORM_EMPTY);
                    setPromoFormMode("create");
                    setPromoFormOpen(true);
                  }}
                  onOpenEditPromo={(p) => {
                    setPromoForm({
                      code: p.code,
                      percent: String(p.percent),
                      expired_at: p.expired_at ? toDateKeyWIB(p.expired_at) || p.expired_at.slice(0, 10) : "",
                      max_uses: p.max_uses != null ? String(p.max_uses) : "",
                    });
                    setPromoFormMode("edit");
                    setPromoFormOpen(true);
                  }}
                  onSavePromoForm={savePromoForm}
                  onAddPromoBulk={addPromoBulk}
                  onTogglePromo={togglePromo}
                  onToggleHomePromo={toggleHomePromo}
                  onDeletePromo={(code) => setPromoDeleteTarget(code)}
                  onConfirmDeletePromo={confirmDeletePromo}
                  onCopyPromoCode={(code) => {
                    copyToClipboard(code).catch(() => {});
                    setCopiedCode(code);
                    setTimeout(() => setCopiedCode(""), 1800);
                  }}
                />
              ) : null}

              {tab === "flashsale" ? (
                <FlashSalePane
                  flashSales={flashSales}
                  liveFlashCount={liveFlashCount}
                  allVariants={allVariants}
                  products={products}
                  flashVariantOptions={flashVariantOptions}
                  formatIDR={formatIDR}
                  toast={toast}
                  openConfirm={openConfirm}
                  fetchAllFlashSales={fetchAllFlashSales}
                  createFlashSale={createFlashSale}
                  updateFlashSale={updateFlashSale}
                  deleteFlashSale={deleteFlashSale}
                  setFlashSales={setFlashSales}
                />
              ) : null}

              {tab === "testimonials" ? (
                <TestimonialsPane
                  activeCount={analyticsSummary.activeTestimonials}
                  testimonials={testimonials}
                  products={products}
                  onAddTestimonials={addTestimonials}
                  onUpdateTestimonial={updateTestimonial}
                  onDeleteTestimonial={deleteTestimonial}
                />
              ) : null}

              {tab === "marketing" ? (
                <MarketingPane products={products} settings={settings} />
              ) : null}

              {tab === "settings" ? (
                <SettingsPane
                  settingsWhatsApp={settingsWhatsApp}
                  setSettingsWhatsApp={setSettingsWhatsApp}
                  settingsQrisBase={settingsQrisBase}
                  setSettingsQrisBase={setSettingsQrisBase}
                  settingsQrisImageUrl={settingsQrisImageUrl}
                  setSettingsQrisImageUrl={setSettingsQrisImageUrl}
                  saveWhatsApp={saveWhatsApp}
                  saveQrisSettings={saveQrisSettings}
                  settings={settings}
                  promotionDraftCache={promotionDraftCache}
                  products={products}
                  flashSales={flashSales}
                  setSettings={setSettings}
                  handleSelectTab={handleSelectTab}
                  lastSyncedAt={lastSyncedAt}
                  qrisModeLabel={qrisModeLabel}
                  qrisModeCopy={qrisModeCopy}
                  storePulse={storePulse}
                  analyticsSummary={analyticsSummary}
                  auditLogs={auditLogs}
                  auditLogsLoading={auditLogsLoading}
                  onRefreshAuditLogs={refreshAuditLogs}
                />
              ) : null}
            </div>
          </main>
        </div>
      </section>

      <ConfirmDialog
        open={!!confirmDialog}
        title={confirmDialog?.title}
        message={confirmDialog?.message}
        confirmLabel={confirmDialog?.confirmLabel}
        danger={confirmDialog?.danger}
        prompt={confirmDialog?.prompt}
        promptDefault={confirmDialog?.promptDefault}
        promptLabel={confirmDialog?.promptLabel}
        onConfirm={confirmDialog?.onConfirm}
        onCancel={confirmDialog?.onCancel}
      />
    </div>
  );
}
